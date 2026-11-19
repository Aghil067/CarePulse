import { useEffect, useState } from 'react';
import API, { errorMessage } from '../services/api';

const lists = { existingConditions: 'Existing conditions', allergies: 'Allergies', medications: 'Medications', medicalHistory: 'Medical history' };

export default function PatientProfilePage() {
  const [profile, setProfile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    API.get('/users/profile').then(({ data }) => setProfile(data)).catch(issue => setError(errorMessage(issue)));
  }, []);

  async function submit(event) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    for (const key of Object.keys(lists)) data[key] = data[key].split('\n').map(value => value.trim()).filter(Boolean);
    setBusy(true);
    setError('');
    setSaved(false);
    try { await API.put('/users/profile', data); setSaved(true); }
    catch (issue) { setError(errorMessage(issue)); }
    finally { setBusy(false); }
  }

  return <div className="stack page"><header className="page-heading"><h1>Your profile</h1><p>Add only details you want to include in future intakes.</p></header>
    {error && <p className="notice error" role="alert">{error}</p>}
    {saved && <p className="notice" role="status">Profile saved.</p>}
    {!profile && !error && <p>Loading profile…</p>}
    {profile && <form className="panel stack" onSubmit={submit} onChange={() => setSaved(false)}>
      <div className="two-column">
        <label>Full name<input name="fullName" defaultValue={profile.fullName} maxLength={120} required /></label>
        <label>Age<input name="age" type="number" min="0" max="130" defaultValue={profile.age ?? ''} /></label>
        <label>Gender<select name="gender" defaultValue={profile.gender || ''}><option value="">Unspecified</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option><option value="prefer_not_to_say">Prefer not to say</option></select></label>
        <label>Height (cm)<input name="heightCm" type="number" min="1" max="300" step="0.1" defaultValue={profile.heightCm ?? ''} /></label>
        <label>Weight (kg)<input name="weightKg" type="number" min="1" max="700" step="0.1" defaultValue={profile.weightKg ?? ''} /></label>
        <label>Blood group<select name="bloodGroup" defaultValue={profile.bloodGroup || ''}>{['', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map(group => <option key={group} value={group}>{group || 'Unspecified'}</option>)}</select></label>
      </div>
      <h2>Health history</h2><p className="muted">Enter one item per line.</p>
      <div className="two-column">{Object.entries(lists).map(([key, label]) => <label key={key}>{label}<textarea name={key} rows={3} defaultValue={profile[key]?.join('\n') || ''} /></label>)}</div>
      <button className="button fit" disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</button>
    </form>}
  </div>;
}
