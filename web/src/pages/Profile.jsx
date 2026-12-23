import { useEffect, useState } from 'react';
import { api, toMinor } from '../api.js';
import { marketFor } from '../markets.js';
import { useAuth } from '../auth.jsx';

const EMPTY = {
  fullName: '', dob: '', pan: '', cibilScore: '', monthlyIncome: '', employmentType: 'salaried',
  employer: '', addressLine: '', city: '', state: '', pincode: '', existingEmi: '',
};

export function Profile() {
  const { user, profile, refresh } = useAuth();
  const [f, setF] = useState(EMPTY);
  const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (profile) {
      setF({
        fullName: profile.full_name || '', dob: profile.dob || '', pan: profile.pan || '',
        cibilScore: profile.cibil_score ?? '', monthlyIncome: profile.monthly_income != null ? profile.monthly_income / 100 : '',
        employmentType: profile.employment_type || 'salaried', employer: profile.employer || '',
        addressLine: profile.address_line || '', city: profile.city || '', state: profile.state || '',
        pincode: profile.pincode || '', existingEmi: profile.existing_emi ? profile.existing_emi / 100 : '',
      });
    }
  }, [profile]);
  const market = marketFor(user?.currency);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  if (user?.role !== 'borrower') {
    return <div className="empty"><h3>Credit profiles are for borrowers</h3><p>Lenders don't need a profile to fund loans.</p></div>;
  }

  async function submit(e) {
    e.preventDefault(); setErr(''); setMsg(''); setBusy(true);
    try {
      await api('PUT', '/api/profile', {
        fullName: f.fullName, dob: f.dob || null, pan: f.pan || null,
        cibilScore: f.cibilScore ? Number(f.cibilScore) : null,
        monthlyIncome: f.monthlyIncome ? toMinor(f.monthlyIncome) : null,
        employmentType: f.employmentType, employer: f.employer || null,
        addressLine: f.addressLine, city: f.city, state: f.state, pincode: f.pincode,
        existingEmi: f.existingEmi ? toMinor(f.existingEmi) : 0,
      });
      await refresh();
      setMsg('Credit profile saved. Lenders will see this on your requests.');
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }

  return (
    <div className="page-narrow" style={{ margin: '0 auto' }}>
      <div className="heading-row">
        <div>
          <h1>Your credit profile</h1>
          <p>Use fictional details only. Requests show your city, self-reported {market.scoreText} and income, not your street address. Scores are not verified.</p>
        </div>
        {profile?.cibil_score != null && <span className="stamp-note">{market.score} {profile.cibil_score}</span>}
      </div>
      <form className="form sheet" style={{ padding: 28 }} onSubmit={submit}>
        {err && <div className="error-box">{err}</div>}
        {msg && <div className="success-box">{msg}</div>}
        <div className="row">
          <div className="field"><label>Full name{market.currency === 'INR' && ' (as on PAN)'}</label><input required value={f.fullName} onChange={set('fullName')} /></div>

        </div>
        <div className="row-3">
          <div className="field"><label>{market.score}</label><input required type="number" min="300" max={market.maxScore} value={f.cibilScore} onChange={set('cibilScore')} placeholder={`300–${market.maxScore}`} /><span className="hint">From your latest credit report.</span></div>
          <div className="field"><label>Monthly income ({market.symbol})</label><input type="number" required min="0" value={f.monthlyIncome} onChange={set('monthlyIncome')} /></div>
          <div className="field"><label>Existing monthly {market.instalment} ({market.symbol})</label><input type="number" min="0" value={f.existingEmi} onChange={set('existingEmi')} /></div>
        </div>
        <div className="row-3">
          <div className="field"><label>Employment</label>
            <select value={f.employmentType} onChange={set('employmentType')}>
              <option value="salaried">Salaried</option><option value="self_employed">Self-employed</option>
              <option value="business">Business owner</option><option value="student">Student</option><option value="other">Other</option>
            </select>
          </div>
          <div className="field"><label>Employer / business</label><input value={f.employer} onChange={set('employer')} /></div>
          <div className="field"><label>Date of birth</label><input type="date" value={f.dob} onChange={set('dob')} /></div>
        </div>
        <div className="field"><label>Address</label><input required value={f.addressLine} onChange={set('addressLine')} placeholder="House / street / locality" /></div>
        <div className="row-3">
          <div className="field"><label>City</label><input required value={f.city} onChange={set('city')} /></div>
          <div className="field"><label>State</label><input required value={f.state} onChange={set('state')} /></div>
          <div className="field"><label>{market.postcode}</label><input required value={f.pincode} onChange={set('pincode')} maxLength={market.postcodeLength} /></div>
        </div>
        <button className="btn primary" disabled={busy} style={{ justifySelf: 'start' }}>{busy ? 'Saving…' : 'Save profile'}</button>
      </form>
    </div>
  );
}
