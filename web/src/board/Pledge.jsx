import { moneyIn } from '../api.js';
import { marketFor } from '../markets.js';

export const parsePledge = (raw) => (/^\d+(\.\d{1,2})?$/.test(raw) ? Math.round(Number(raw) * 100) : 0);

/** Drag across what is still needed, or type an exact amount. `value` is the typed text. */
export function Pledge({ gap, currency, label, value, onChange, disabled }) {
  const { step, symbol } = marketFor(currency), money = moneyIn(currency);
  const amount = parsePledge(value), share = Math.min(1, amount / gap);
  function drag(e) {
    const at = Number(e.target.value) / 1000;
    const next = at >= 1 ? gap : Math.min(gap, Math.round((gap * at) / step) * step);
    onChange(next ? String(next / 100) : '');
  }
  return (
    <div className="pledge">
      <div className="pledge-bar" style={{ '--share': share }}>
        <i /><span aria-hidden="true">{amount > 0 ? '' : 'Drag to lend'}</span>
        <input type="range" min="0" max="1000" step="10" value={Math.round(share * 1000)} disabled={disabled} aria-label={`Drag to lend for ${label}`} aria-valuetext={money(amount)} onChange={drag} />
      </div>
      <label className="exact"><span>{symbol}</span><input inputMode="decimal" autoComplete="off" placeholder="0" value={value} disabled={disabled} aria-label={`Amount to lend for ${label}`} aria-invalid={value !== '' && (amount <= 0 || amount > gap)} onChange={(e) => onChange(e.target.value.trim())} /></label>
      {value !== '' && (amount <= 0 || amount > gap) && <p className="field-error" role="alert">Enter an amount up to {money(gap)}.</p>}
    </div>
  );
}
