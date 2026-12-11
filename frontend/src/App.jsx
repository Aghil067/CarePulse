import { useContext, useEffect, useState } from 'react';
import { BrowserRouter, Link, Navigate, NavLink, Outlet, Route, Routes, useNavigate } from 'react-router-dom';
import { Activity, AudioLines, ClipboardPlus, Database, FileScan, GitCompareArrows, LayoutDashboard, LogOut, ShieldCheck, Sparkles, UserRound } from 'lucide-react';
import { AuthContext, AuthProvider } from './context/AuthContext';
import DashboardPage from './pages/DashboardPage';
import NewConsultationPage from './pages/NewConsultationPage';
import ConsultationDetailPage from './pages/ConsultationDetailPage';
import ImageAnalysisPage from './pages/ImageAnalysisPage';
import VoiceInputPage from './pages/VoiceInputPage';
import PatientProfilePage from './pages/PatientProfilePage';
import EvidencePage from './pages/EvidencePage';
import ComparePage from './pages/ComparePage';
import API, { errorMessage } from './services/api';

const links = [
  ['Overview', '/dashboard', LayoutDashboard],
  ['Voice AI assistant', '/voice-input', AudioLines],
  ['New intake', '/new-consultation', ClipboardPlus],
  ['Scan workbench', '/image-analysis', FileScan],
  ['Compare records', '/compare', GitCompareArrows],
  ['Processing status', '/evidence', Database],
  ['Your profile', '/patient-profile', UserRound],
];

function Brand() {
  return <Link className="brand" to="/dashboard"><span><Activity size={20} /></span>CarePulse</Link>;
}

function Shell() {
  const { user, loading, logout } = useContext(AuthContext);
  const [aiOnline, setAiOnline] = useState(null);

  useEffect(() => {
    if (!user) return;
    API.get('/ai/status').then(() => setAiOnline(true)).catch(() => setAiOnline(false));
  }, [user]);

  if (loading) return <div className="center-screen">Opening your workspace…</div>;
  if (!user) return <Navigate to="/login" replace />;
  return (
    <div className="app-shell">
      <aside className="rail">
        <Brand />
        <nav aria-label="Workspace">
          {links.map(([label, path, Icon]) => (
            <NavLink key={path} to={path}>
              <Icon size={18} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="rail-footer">
          <div className="rail-user">
            <span className="rail-avatar">{(user.name || 'U')[0].toUpperCase()}</span>
            <div>
              <strong>{user.name}</strong>
              <small>{aiOnline === true ? 'Voice AI + API Online' : aiOnline === false ? 'AI Service Offline' : 'Checking services…'}</small>
            </div>
          </div>
          <button className="sign-out" onClick={logout}><LogOut size={16} /> Sign out</button>
        </div>
      </aside>
      <main className="workspace">
        <header className="workspace-top">
          <div className="button-row">
            <span className="status-pill" data-online={aiOnline === true}>
              <i /> {aiOnline === true ? 'API & Voice AI Online' : aiOnline === false ? 'Python AI Offline' : 'Connecting…'}
            </span>
            <span className="muted">Explainable multimodal intake</span>
          </div>
          <span className="workspace-user">{user.email}</span>
        </header>
        <div className="content"><Outlet /></div>
      </main>
    </div>
  );
}

function SignIn({ registration = false }) {
  const { user, loading, authenticate } = useContext(AuthContext);
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await authenticate(registration ? '/auth/register' : '/auth/login', Object.fromEntries(new FormData(event.currentTarget)));
      navigate('/dashboard', { replace: true });
    } catch (issue) {
      setError(errorMessage(issue));
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <div className="center-screen">Opening your workspace…</div>;
  if (user) return <Navigate to="/dashboard" replace />;
  return (
    <main className="auth-screen">
      <section className="auth-brand">
        <Brand />
        <h1>Explainable Multimodal Health Intake.</h1>
        <p>Talk naturally with Voice AI, inspect scans with OpenCV analytics, and trace every intake summary back to its exact source.</p>
        <ul className="auth-highlights">
          <li><Sparkles size={17} /> Two-way Voice AI Assistant with profile & scan context</li>
          <li><FileScan size={17} /> CLAHE contrast, edge & luminance scan inspection</li>
          <li><ShieldCheck size={17} /> Counterfactual Evidence Replay & PDF / JSON exports</li>
        </ul>
      </section>
      <section className="auth-form">
        <form className="panel stack" onSubmit={submit}>
          <h2>{registration ? 'Create your account' : 'Sign in to CarePulse'}</h2>
          {import.meta.env?.VITE_CAREPULSE_HOSTED_DEMO === 'true' && <p className="notice">Hosted presentation demo. Use fictional examples and avoid identifiable patient information.</p>}
          {registration && <label>Name<input name="name" required autoComplete="name" /></label>}
          <label>Email<input name="email" type="email" required autoComplete="email" /></label>
          <label>Password<input name="password" type="password" minLength={registration ? 8 : undefined} required autoComplete={registration ? 'new-password' : 'current-password'} /></label>
          {error && <p className="notice error" role="alert">{error}</p>}
          <button className="button" disabled={busy}>{busy ? 'Please wait…' : registration ? 'Create account' : 'Sign in'}</button>
          <Link to={registration ? '/login' : '/register'}>{registration ? 'Already have an account? Sign in' : 'Create an account'}</Link>
        </form>
      </section>
    </main>
  );
}

export default function App() {
  return (
    <AuthProvider><BrowserRouter><Routes>
      <Route path="/login" element={<SignIn key="login" />} />
      <Route path="/register" element={<SignIn key="register" registration />} />
      <Route element={<Shell />}>
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/new-consultation" element={<NewConsultationPage />} />
        <Route path="/consultation/:id" element={<ConsultationDetailPage />} />
        <Route path="/image-analysis" element={<ImageAnalysisPage />} />
        <Route path="/voice-input" element={<VoiceInputPage />} />
        <Route path="/patient-profile" element={<PatientProfilePage />} />
        <Route path="/evidence" element={<EvidencePage />} />
        <Route path="/compare" element={<ComparePage />} />
        {['history', 'reports', 'ai-assistant', 'settings', 'about'].map(path => <Route key={path} path={path} element={<Navigate to={['settings', 'about'].includes(path) ? '/evidence' : '/dashboard'} replace />} />)}
      </Route>
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes></BrowserRouter></AuthProvider>
  );
}
