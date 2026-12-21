import { createHash } from 'node:crypto';

// Fixed field order, explicit nulls, integer paise, UTF-8 JSON. Keep v1 stable.
const zero = '0'.repeat(64);
const keys = ['id','user_id','loan_id','type','amount','balance_after','note','created_at'];
const digest = (prev,...fields) => createHash('sha256').update(JSON.stringify(['crebit:ledger:v1',prev,...fields])).digest('hex');
const fail = () => { throw new Error('Ledger verification failed. Stop writes and compare with a trusted backup.'); };

export function verify(db, checkpoint) {
  return db.transaction(() => {
    let prev=zero, height=0, pinned=checkpoint == null;
    if (checkpoint != null) {
      if (checkpoint.format !== 'crebit:ledger:v1' || !Number.isSafeInteger(checkpoint.height) || checkpoint.height<0 || !/^[a-f0-9]{64}$/.test(checkpoint.head)) fail();
      pinned=checkpoint.height===0 && checkpoint.head===zero;
    }
    const wallets=new Map();
    for (const r of db.prepare('SELECT l.*, b.prev,b.hash FROM ledger l LEFT JOIN ledger_blocks b ON b.entry_id=l.id ORDER BY l.id').iterate()) {
      if (r.prev!==prev || r.hash!==digest(prev,...keys.map(k=>r[k]))) fail();
      if (r.balance_after!==null) {
        const balance=(wallets.get(r.user_id)??0)+r.amount;
        if (!Number.isSafeInteger(balance)||balance!==r.balance_after||balance<0) fail();
        wallets.set(r.user_id,balance);
      }
      height++; prev=r.hash;
      if(checkpoint && height===checkpoint.height && prev===checkpoint.head) pinned=true;
    }
    if(!pinned || db.prepare('SELECT COUNT(*) n FROM ledger_blocks').get().n!==height) fail();
    for(const r of db.prepare('SELECT id,wallet_balance FROM users').iterate()) if((wallets.get(r.id)??0)!==r.wallet_balance) fail();
    return {format:'crebit:ledger:v1',height,head:prev};
  })();
}

export function installAudit(db) {
  db.function('crebit_digest',{varargs:true,deterministic:true},digest);
  db.pragma('recursive_triggers = ON');
  db.transaction(()=>{
    if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='ledger_blocks'").get()) {
      db.exec('CREATE TABLE ledger_blocks(entry_id INTEGER PRIMARY KEY REFERENCES ledger(id), prev TEXT NOT NULL, hash TEXT NOT NULL UNIQUE)');
      // Existing entries form a one-time baseline. This does not authenticate prior history.
      let prev=zero;
      const insert=db.prepare('INSERT INTO ledger_blocks VALUES (?,?,?)');
      for(const r of db.prepare('SELECT * FROM ledger ORDER BY id').iterate()) {
        const hash=digest(prev,...keys.map(k=>r[k])); insert.run(r.id,prev,hash); prev=hash;
      }
    }
    for(const table of ['ledger','ledger_blocks']) for(const op of ['UPDATE','DELETE']) db.exec(`CREATE TRIGGER IF NOT EXISTS ${table}_no_${op} BEFORE ${op} ON ${table} BEGIN SELECT RAISE(ABORT,'Append-only ledger'); END`);
    db.exec(`CREATE TRIGGER IF NOT EXISTS crebit_append AFTER INSERT ON ledger BEGIN
      SELECT CASE WHEN NEW.id <= COALESCE((SELECT max(entry_id) FROM ledger_blocks),0) THEN RAISE(ABORT,'Ledger order violation') END;
      INSERT INTO ledger_blocks(entry_id,prev,hash) SELECT NEW.id,p,crebit_digest(p,${keys.map(k=>'NEW.'+k).join(',')}) FROM (SELECT COALESCE((SELECT hash FROM ledger_blocks ORDER BY entry_id DESC LIMIT 1),'${zero}') AS p);
    END`);
    verify(db);
  }).immediate();
}
