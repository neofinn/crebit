import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import {verify} from '../src/audit.js';
const db = new Database(process.env.CREBIT_DB || path.join(process.env.CREBIT_DATA_DIR || 'data','crebit.db'),{readonly:true,fileMustExist:true});
const file=process.argv[2];
try { console.log(JSON.stringify(verify(db,file ? JSON.parse(fs.readFileSync(file,'utf8')) : undefined),null,2)); }
catch { console.error('Verification failed: chain, wallet balance or trusted checkpoint mismatch.'); process.exitCode=1; }
finally { db.close(); }
