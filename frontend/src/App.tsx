import { FormEvent, Fragment, ReactNode, useCallback, useEffect, useState } from 'react';
import {
  Activity, AlertTriangle, ArrowRight, ArrowUpRight, Award, BarChart3, Bot, BookOpen,
  BrainCircuit,
  Check, CheckCircle2, ChevronDown, ChevronRight, CircleHelp, Code2, FileText,
  Filter, Flag, FlaskConical, Globe2, LayoutDashboard, LockKeyhole, LogOut,
  Menu, Plus, Radar, RefreshCw, Search, Send, Shield, ShieldAlert, ShieldCheck,
  Siren, Sparkles, Swords, Target, Terminal, Trash2, Users, X, Zap,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import i18n from './i18n';
import {
  api, asList, clearTokens, errorMessage, getTokens, isStaff, jsonBody, saveTokens,
  type User,
} from './api';

type PageId = 'overview' | 'labs' | 'ctf' | 'soc' | 'vulnerabilities' | 'ai' | 'minds' | 'analytics' | 'war-room' | 'users';
type Resource<T> = { data: T; loading: boolean; error: string; reload: () => void };
type Lab = {
  id: number; title: string; description?: string; difficulty: string; difficulty_display?: string;
  category: string; category_display?: string; status?: string; objectives?: string;
  scenario?: string; hints?: string; solution?: string; created_by_username?: string;
  created_at?: string; published_at?: string; docker_image?: string | null;
};
type LabSession = { id: number; lab: number; status: 'RUNNING' | 'COMPLETED' | 'ABANDONED'; solved: boolean };
type LabStartResponse = {
  session: LabSession;
  docker?: { url: string; status: string } | null;
  docker_url?: string | null;
};
type Challenge = {
  id: number; title: string; description?: string; category: string; category_display?: string;
  difficulty: string; difficulty_display?: string; points: number; hints?: string; docker_image?: string | null;
};
type Leader = { rank: number; username: string; score: number };
type AnalyticsStats = {
  total_students: number; total_labs_completed: number; total_ctfs_solved: number;
  total_vulns_resolved: number; top_students: Leader[];
  competition: { red_team: number; blue_team: number };
};
type CompetitionSession = { id: number; title: string; start_time: string; end_time: string; is_active: boolean };
type CompetitionStudent = { id: number; username: string };
type CompetitionAssignment = { user_id: number; username: string; team: 'RED' | 'BLUE' };
type CompetitionRoster = { students: CompetitionStudent[]; assignments: CompetitionAssignment[] };
type CompetitionScoreboard = {
  red_team_total: number; blue_team_total: number;
  top_red_players: { username: string; points: number }[];
  top_blue_players: { username: string; points: number }[];
};
type Alert = { id: number; title: string; description: string; severity: string; status: string; status_display?: string; created_at: string };
type Event = { id: number; event_type: string; source_ip: string; target_asset: string; severity: string; timestamp: string; payload?: string };
type Incident = { id: number; title: string; description: string; severity: string; status: string; status_display?: string; assigned_to_username?: string; created_at: string };
type IncidentHistory = { id: number; action: string; details: string; performed_by_username?: string; timestamp: string };
type IncidentEvidence = { id: number; description: string; file_hash: string; added_by_username?: string; created_at: string };
type Vulnerability = {
  id: number; cve_id: string; title: string; description: string; severity: string; status: string;
  cvss_score: number; epss_score?: number | null; is_kev: boolean; affected_product: string;
  status_display?: string; target_lab?: number | null;
};
type Bulletin = { id: number; title: string; source: string; vulnerability_count: number; created_at: string };
type SocStats = { events: { total: number; critical: number }; alerts: { total: number; unresolved: number }; incidents: { total: number; open: number; resolved: number } };
type AdminUser = { id: number; username: string; email: string; role: User['role']; is_active: boolean; date_joined: string };
type MindsCourse = { id: number; title: string; description: string; created_at: string };
type MindsCertificate = { course_title: string; score: number; certificate_id: string; completed_at: string };
type MindsLesson = { id: number; title: string; content: string; order: number };
type MindsQuestion = {
  id: number; question_text: string; option_a: string; option_b: string; option_c: string; option_d: string;
};
type MindsCourseDetail = MindsCourse & { lessons: MindsLesson[]; questions: MindsQuestion[] };
type QuizResult = { score: number; passed: boolean; certificate_id: string | null };

const navGroups = [
  { label: 'ESPACE APPRENTISSAGE', items: [{ id: 'overview', name: 'Vue d’ensemble', icon: LayoutDashboard }, { id: 'labs', name: 'Laboratoires', icon: FlaskConical }, { id: 'ctf', name: 'Challenges CTF', icon: Flag }] },
  { label: 'KRYPTON MINDS', items: [{ id: 'minds', name: 'KRYPTON MINDS', icon: BrainCircuit }] },
  { label: 'ESPACE OPÉRATIONS', items: [{ id: 'soc', name: 'Centre SOC', icon: Radar }, { id: 'vulnerabilities', name: 'Vulnérabilités', icon: ShieldAlert }, { id: 'ai', name: 'KRAKEN', icon: Bot }] },
];

function useResource<T>(path: string, initialData: T, enabled = true): Resource<T> {
  const [data, setData] = useState<T>(() => initialData);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision((value) => value + 1), []);
  useEffect(() => {
    let active = true;
    if (!enabled) {
      setLoading(false);
      setError('');
      return () => { active = false; };
    }
    setLoading(true);
    setError('');
    api<T>(path).then((value) => {
      if (active) setData(value);
    }).catch((reason: unknown) => {
      if (active) setError(errorMessage(reason));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [path, revision, enabled]);
  return { data, loading, error, reload };
}

function App() {
  const { t, i18n } = useTranslation();
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(Boolean(getTokens()?.access));
  const [page, setPage] = useState<PageId>('overview');
  const [mobileNav, setMobileNav] = useState(false);
  const [toast, setToast] = useState('');

  useEffect(() => {
    if (!getTokens()?.access) { setChecking(false); return; }
    api<User>('/accounts/me/').then(setUser).catch(() => {
      clearTokens();
      setUser(null);
    }).finally(() => setChecking(false));
  }, []);

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(''), 3500);
  }, []);

  const onAuthenticated = (profile: User) => setUser(profile);
  const logout = () => {
    const refresh = getTokens()?.refresh;
    if (refresh) {
      void api('/accounts/logout/', { method: 'POST', body: jsonBody({ refresh }) })
        .catch((error: unknown) => console.warn('Backend logout failed; the local session was cleared.', error));
    }
    clearTokens();
    setUser(null);
    setPage('overview');
  };

  if (checking) return <div className="boot-screen"><div className="brand-mark"><Shield size={23} /></div><span className="loader" />{t('common.loading')}</div>;
  if (!user) return <AuthScreen onAuthenticated={onAuthenticated} />;

  const changePage = (next: PageId) => { setPage(next); setMobileNav(false); };
  return (
    <div className="app-shell">
      {mobileNav && <button className="mobile-backdrop" aria-label={t('sidebar.menuClose')} onClick={() => setMobileNav(false)} />}
      <aside className={`sidebar ${mobileNav ? 'sidebar-open' : ''}`}>
        <div className="brand-lockup"><div className="brand-mark"><Shield size={21} strokeWidth={2.5} /></div><span>KRYPT<span className="brand-accent">ON</span></span><span className="brand-version">v1.0</span></div>
        <div className="workspace-label">{t('sidebar.workspace')}</div>
        {navGroups.map((group) => (
          <div className="nav-group" key={group.label}>
            <div className="nav-heading">{group.label === 'ESPACE APPRENTISSAGE' ? t('sidebar.learning') : group.label === 'KRYPTON MINDS' ? t('sidebar.minds') : t('sidebar.operations')}</div>
            {group.items.map(({ id, icon: Icon }) => (
              <button key={id} className={`nav-item ${page === id ? 'active' : ''}`} onClick={() => changePage(id as PageId)}>
                <Icon size={17} strokeWidth={1.8} /><span>{t(`sidebar.${id}`)}</span>{page === id && <ChevronRight className="nav-chevron" size={15} />}
              </button>
            ))}
          </div>
        ))}
        {isStaff(user) && <div className="nav-group"><div className="nav-heading">{t('sidebar.analytics')}</div><button className={`nav-item ${page === 'analytics' ? 'active' : ''}`} onClick={() => changePage('analytics')}><BarChart3 size={17} /><span>{t('sidebar.dashboard')}</span>{page === 'analytics' && <ChevronRight className="nav-chevron" size={15} />}</button></div>}
        {isStaff(user) && <div className="nav-group"><div className="nav-heading">{t('sidebar.warZone')}</div><button className={`nav-item ${page === 'war-room' ? 'active' : ''}`} onClick={() => changePage('war-room')}><Swords size={17} /><span>{t('sidebar.warZone')}</span>{page === 'war-room' && <ChevronRight className="nav-chevron" size={15} />}</button></div>}
        {(user.role === 'ADMIN') && <div className="nav-group"><div className="nav-heading">{t('sidebar.administration')}</div><button className={`nav-item ${page === 'users' ? 'active' : ''}`} onClick={() => changePage('users')}><Users size={17} /><span>{t('sidebar.users')}</span>{page === 'users' && <ChevronRight className="nav-chevron" size={15} />}</button></div>}
        <div className="sidebar-bottom">
          <div className="system-status"><span className="status-dot" /><span>{t('sidebar.operational')}</span><ArrowUpRight size={14} /></div>
          <div className="profile-row"><div className="avatar">{initials(user)}</div><div className="profile-info"><strong>{user.first_name || user.username}</strong><span>{t(`common.${user.role === 'ADMIN' ? 'admin' : user.role === 'TRAINER' ? 'trainer' : 'student'}`)}</span></div><button className="icon-button logout-button" title={t('sidebar.logout')} onClick={logout}><LogOut size={17} /></button></div>
        </div>
      </aside>
      <main className="main-area">
        <header className="topbar">
          <button className="icon-button menu-button" aria-label={t('sidebar.menuOpen')} onClick={() => setMobileNav(true)}><Menu size={20} /></button>
          <div className="breadcrumb"><span>{t('sidebar.workspaceBreadcrumb')}</span><ChevronRight size={14} /><strong>{navName(page)}</strong></div>
          <div className="topbar-actions"><span className="today-label">{new Intl.DateTimeFormat(i18n.language, { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date())}</span><label className="language-select" title={t('language.label')}><Globe2 size={15} /><select aria-label={t('language.label')} value={i18n.language} onChange={(event) => void i18n.changeLanguage(event.target.value)}><option value="fr">Français</option><option value="en">English</option></select></label><div className="topbar-user"><div className="topbar-avatar">{initials(user)}</div><span>{user.first_name || user.username}</span></div><button className="button button-secondary topbar-logout" onClick={logout} aria-label={t('sidebar.logout')}><LogOut size={15} /><span>{t('sidebar.logout')}</span></button></div>
        </header>
        <div className="page-container">
          {page === 'overview' && <Overview user={user} onNavigate={changePage} />}
          {page === 'labs' && <LabsPage user={user} notify={notify} />}
          {page === 'ctf' && <CtfPage user={user} notify={notify} />}
          {page === 'soc' && <SocPage user={user} notify={notify} />}
          {page === 'vulnerabilities' && <VulnerabilitiesPage user={user} notify={notify} />}
          {page === 'ai' && <AiPage user={user} notify={notify} />}
          {page === 'minds' && <MindsPage user={user} notify={notify} />}
          {page === 'analytics' && isStaff(user) && <AnalyticsPage />}
          {page === 'war-room' && isStaff(user) && <WarRoomPage notify={notify} />}
          {page === 'users' && user.role === 'ADMIN' && <UsersPage user={user} notify={notify} />}
        </div>
      </main>
      {toast && <div className="toast"><CheckCircle2 size={17} />{toast}</div>}
    </div>
  );
}

function AuthScreen({ onAuthenticated }: { onAuthenticated: (user: User) => void }) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [resetStep, setResetStep] = useState<'email' | 'code' | 'password'>('email');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const headlineLines = t('auth.headline').split('<br>');

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    const form = new FormData(event.currentTarget);
    try {
      if (mode === 'login') {
        const tokens = await api<{ access: string; refresh: string }>('/accounts/login/', { method: 'POST', body: jsonBody({ username: form.get('username'), password: form.get('password') }) });
        saveTokens(tokens);
        onAuthenticated(await api<User>('/accounts/me/'));
      } else if (mode === 'register') {
        await api('/accounts/register/', { method: 'POST', body: jsonBody({ username: form.get('username'), email: form.get('email'), first_name: form.get('first_name'), last_name: form.get('last_name'), password: form.get('password'), password_confirm: form.get('password_confirm') }) });
        setMode('login');
        setError(t('auth.registerSuccess'));
      } else if (resetStep === 'email') {
        await api('/accounts/password/request-code/', { method: 'POST', body: jsonBody({ email: form.get('email') }) });
        setEmail(String(form.get('email') || ''));
        setResetStep('code');
      } else if (resetStep === 'code') {
        const submittedCode = String(form.get('code') || '');
        await api('/accounts/password/verify-code/', { method: 'POST', body: jsonBody({ email, code: submittedCode }) });
        setCode(submittedCode);
        setResetStep('password');
      } else {
        await api('/accounts/password/reset/', { method: 'POST', body: jsonBody({ email, code, new_password: form.get('password'), new_password_confirm: form.get('password_confirm') }) });
        setMode('login');
        setResetStep('email');
        setError(t('auth.resetSuccess'));
      }
    } catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(false); }
  };

  const title = mode === 'login' ? t('auth.loginTitle') : mode === 'register' ? t('auth.registerTitle') : t('auth.resetTitle');
  return (
    <div className="auth-layout">
      <section className="auth-visual">
        <div className="auth-brand"><div className="brand-mark"><Shield size={22} strokeWidth={2.5} /></div><span>KRYPT<span className="brand-accent">ON</span></span></div>
        <div className="auth-visual-content">
          <div className="auth-kicker"><span className="status-dot" />{t('auth.kicker')}</div>
          <h1>{headlineLines.map((line, index) => <Fragment key={`${index}-${line}`}>{index === 1 ? <span>{line}</span> : line}{index < headlineLines.length - 1 && <br />}</Fragment>)}</h1>
          <p>{t('auth.intro')}</p>
          <div className="auth-feature"><div className="feature-icon"><Terminal size={18} /></div><span>{t('auth.labsFeature')}</span><Check size={17} /></div>
          <div className="auth-feature"><div className="feature-icon"><Radar size={18} /></div><span>{t('auth.socFeature')}</span><Check size={17} /></div>
        </div>
        <div className="auth-footer"><span>© 2026 KRYPTON</span><span>SECURE LEARNING ENVIRONMENT</span></div>
        <div className="auth-grid-decoration" />
      </section>
      <section className="auth-panel">
        <div className="auth-panel-top"><span>{t('auth.secure')}</span><LockKeyhole size={15} /></div>
        <div className="auth-form-wrap">
          <div className="eyebrow"><span className="eyebrow-line" />{t('auth.memberAccess')}</div>
          <h2>{title}</h2>
          <p className="muted">{mode === 'login' ? t('auth.loginDescription') : mode === 'register' ? t('auth.registerDescription') : t('auth.resetDescription')}</p>
          {mode !== 'reset' && <div className="auth-tabs"><button className={mode === 'login' ? 'selected' : ''} onClick={() => { setMode('login'); setError(''); }}>{t('auth.loginTab')}</button><button className={mode === 'register' ? 'selected' : ''} onClick={() => { setMode('register'); setError(''); }}>{t('auth.registerTab')}</button></div>}
          {mode === 'reset' && <div className="reset-steps"><span className={resetStep === 'email' ? 'current' : 'complete'}>01 <small>{t('auth.resetEmail')}</small></span><i /><span className={resetStep === 'code' ? 'current' : resetStep === 'password' ? 'complete' : ''}>02 <small>{t('auth.resetCode')}</small></span><i /><span className={resetStep === 'password' ? 'current' : ''}>03 <small>{t('auth.resetNewPassword')}</small></span></div>}
          <form onSubmit={submit} className="auth-form">
            {mode === 'login' && <><Field label="Nom d’utilisateur" name="username" placeholder="votre.identifiant" required autoComplete="username" /><Field label="Mot de passe" name="password" type="password" placeholder="Votre mot de passe" required autoComplete="current-password" /><button className="text-link forgot-link" type="button" onClick={() => { setMode('reset'); setError(''); }}>{t('auth.forgotPassword')}</button></>}
            {mode === 'register' && <><div className="form-grid"><Field label="Prénom" name="first_name" placeholder="Prénom" /><Field label="Nom" name="last_name" placeholder="Nom" /></div><Field label="Nom d’utilisateur" name="username" placeholder="votre.identifiant" required autoComplete="username" /><Field label="Adresse email" name="email" type="email" placeholder="vous@exemple.com" required autoComplete="email" /><Field label="Mot de passe" name="password" type="password" placeholder={t('auth.minimumPassword')} required minLength={8} autoComplete="new-password" /><Field label="Confirmer le mot de passe" name="password_confirm" type="password" placeholder={t('auth.repeatPassword')} required autoComplete="new-password" /></>}
            {mode === 'reset' && resetStep === 'email' && <Field label="Adresse email" name="email" type="email" placeholder="vous@exemple.com" required defaultValue={email} />}
            {mode === 'reset' && resetStep === 'code' && <Field label="Code de vérification" name="code" placeholder="Code à 6 chiffres" required minLength={6} maxLength={6} />}
            {mode === 'reset' && resetStep === 'password' && <><Field label="Nouveau mot de passe" name="password" type="password" required minLength={8} /><Field label="Confirmer le mot de passe" name="password_confirm" type="password" required minLength={8} /></>}
            {error && <div className={`form-message ${error.startsWith('Compte') || error.startsWith('Mot de passe') ? 'success-message' : ''}`}>{error}</div>}
            <button className="button button-primary auth-submit" disabled={busy}>{busy ? <><span className="button-spinner" />{t('auth.processing')}</> : <>{mode === 'login' ? t('auth.submitLogin') : mode === 'register' ? t('auth.submitRegister') : resetStep === 'email' ? t('auth.sendCode') : resetStep === 'code' ? t('auth.verifyCode') : t('auth.updatePassword')}<ArrowRight size={17} /></>}</button>
          </form>
          {mode === 'reset' && <button className="text-link back-link" onClick={() => { setMode('login'); setResetStep('email'); setError(''); }}>{t('auth.backToLogin')}</button>}
          <div className="auth-security"><ShieldCheck size={15} />{t('auth.jwtProtected')}</div>
        </div>
      </section>
    </div>
  );
}

function Overview({ user, onNavigate }: { user: User; onNavigate: (page: PageId) => void }) {
  const { t, i18n } = useTranslation();
  const [stats, setStats] = useState<SocStats | null>(null);
  const [labs, setLabs] = useState<Lab[]>([]);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [failures, setFailures] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    Promise.allSettled([
      api<SocStats>('/soc/dashboard/'),
      api<Lab[]>('/labs/'),
      api<Alert[]>('/soc/alerts/'),
    ]).then((results) => {
      if (!active) return;
      const errors: string[] = [];
      if (results[0].status === 'fulfilled') setStats(results[0].value); else errors.push(`SOC : ${errorMessage(results[0].reason)}`);
      if (results[1].status === 'fulfilled') setLabs(asList(results[1].value)); else errors.push(`Labs : ${errorMessage(results[1].reason)}`);
      if (results[2].status === 'fulfilled') setAlerts(asList(results[2].value)); else errors.push(`Alertes : ${errorMessage(results[2].reason)}`);
      setFailures(errors);
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  const activeLabs = labs.filter((lab) => lab.status === 'PUBLISHED' || !lab.status).length;
  const greetingName = user.first_name || user.username;
  return (
    <>
      <div className="welcome-strip"><div><div className="eyebrow"><span className="eyebrow-line" />{t('overview.title')}</div><h1>{t('overview.welcome')}, {greetingName}<span className="greeting-dot">.</span></h1><p>{t('overview.description')}</p></div><div className="welcome-art"><div className="radar-circle radar-one" /><div className="radar-circle radar-two" /><div className="radar-core"><Shield size={28} /></div><div className="radar-signal signal-a" /><div className="radar-signal signal-b" /></div><div className="welcome-date"><span>{t('overview.sessionActive', { defaultValue: 'SESSION ACTIVE' })}</span><strong>{new Intl.DateTimeFormat(i18n.language, { day: '2-digit', month: 'long', year: 'numeric' }).format(new Date())}</strong><div><span className="status-dot" />{t(`common.${user.role === 'ADMIN' ? 'admin' : user.role === 'TRAINER' ? 'trainer' : 'student'}`)}</div></div></div>
      {failures.length > 0 && <div className="inline-warning"><AlertTriangle size={17} /><div><strong>{t('overview.partialUnavailable', { defaultValue: 'Some metrics are unavailable.' })}</strong><span>{failures.join(' · ')}</span></div></div>}
      <div className="section-heading"><div><h2>{t('overview.title')}</h2><p>{t('overview.activity', { defaultValue: 'Platform activity' })}</p></div><button className="button button-quiet" onClick={() => window.location.reload()}><RefreshCw size={15} />{t('soc.refresh')}</button></div>
      {loading ? <Loading /> : <div className="stats-grid">
        <StatCard label={t('overview.labs', { defaultValue: 'LABS' })} value={activeLabs} detail={t('overview.total', { defaultValue: '{{count}} total', count: labs.length })} icon={FlaskConical} tone="blue" trend={t('overview.activeCatalog', { defaultValue: 'Active catalog' })} />
        <StatCard label={t('overview.socEvents', { defaultValue: 'SOC EVENTS' })} value={stats?.events.total ?? '—'} detail={t('overview.critical', { defaultValue: '{{count}} critical', count: stats?.events.critical ?? 0 })} icon={Activity} tone="red" trend={t('overview.activeMonitoring', { defaultValue: 'Active monitoring' })} />
        <StatCard label={t('overview.alertsToHandle', { defaultValue: 'ALERTS TO HANDLE' })} value={stats?.alerts.unresolved ?? '—'} detail={t('overview.generated', { defaultValue: '{{count}} generated', count: stats?.alerts.total ?? 0 })} icon={Siren} tone="amber" trend={t('overview.operationalPriority', { defaultValue: 'Operational priority' })} />
        <StatCard label={t('overview.openIncidents', { defaultValue: 'OPEN INCIDENTS' })} value={stats?.incidents.open ?? '—'} detail={t('overview.resolved', { defaultValue: '{{count}} resolved', count: stats?.incidents.resolved ?? 0 })} icon={ShieldAlert} tone="blue" trend={t('overview.investigations', { defaultValue: 'Investigation tracking' })} />
      </div>}
      <div className="overview-lower">
        <section className="panel activity-panel"><div className="panel-heading"><div><div className="eyebrow">{t('overview.monitoring', { defaultValue: 'MONITORING' })}</div><h3>{t('soc.latestAlerts')}</h3></div><button className="text-link" onClick={() => onNavigate('soc')}>{t('overview.viewSoc', { defaultValue: 'View SOC' })} <ArrowRight size={14} /></button></div>
          {alerts.length === 0 ? <Empty icon={ShieldCheck} title={t('overview.allQuiet', { defaultValue: 'All clear' })} description={t('overview.noRecentAlerts', { defaultValue: 'No recent alerts to display.' })} /> : <div className="activity-list">{alerts.slice(0, 4).map((alert) => <div className="activity-item" key={alert.id}><div className={`severity-indicator ${severityTone(alert.severity)}`}><Siren size={15} /></div><div className="activity-copy"><strong>{alert.title}</strong><span>{alert.status_display || alert.status} · {formatDate(alert.created_at)}</span></div><SeverityBadge value={alert.severity} /></div>)}</div>}
        </section>
        <section className="panel quick-panel"><div className="panel-heading"><div><div className="eyebrow">{t('overview.shortcuts', { defaultValue: 'SHORTCUTS' })}</div><h3>{t('overview.quickAccess')}</h3></div><Zap size={17} className="heading-accent" /></div><div className="quick-links"><QuickLink icon={BookOpen} title={t('overview.exploreLabs')} subtitle={t('overview.safePractice', { defaultValue: 'Practice in a safe environment' })} onClick={() => onNavigate('labs')} /><QuickLink icon={Flag} title={t('overview.launchChallenge', { defaultValue: 'Launch a challenge' })} subtitle={t('overview.testCtf', { defaultValue: 'Test your CTF skills' })} onClick={() => onNavigate('ctf')} /><QuickLink icon={Radar} title={t('overview.openSoc')} subtitle={t('overview.followSoc', { defaultValue: 'Follow events and alerts' })} onClick={() => onNavigate('soc')} /></div></section>
      </div>
      <div className="bottom-note"><ShieldCheck size={15} /><span>{t('overview.isolatedEnvironment', { defaultValue: 'Isolated environment for learning and defensive analysis.' })}</span><span className="note-divider" />{t('overview.actionsLogged', { defaultValue: 'Actions are logged.' })}</div>
    </>
  );
}

function LabsPage({ user, notify }: { user: User; notify: (message: string) => void }) {
  const { t } = useTranslation();
  const resource = useResource<Lab[]>('/labs/', []);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('ALL');
  const [selected, setSelected] = useState<Lab | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [sessions, setSessions] = useState<{ lab: number; solved: boolean }[]>([]);
  const [sessionError, setSessionError] = useState('');
  const staff = isStaff(user);
  useEffect(() => { if (user.role === 'STUDENT') api<{ lab: number; solved: boolean }[]>('/sessions/').then(setSessions).catch((error: unknown) => setSessionError(errorMessage(error))); }, [user.role]);
  const labs = asList(resource.data).filter((lab) => {
    const matchesText = `${lab.title} ${lab.category_display || lab.category}`.toLowerCase().includes(query.toLowerCase());
    const matchesFilter = filter === 'ALL' || lab.difficulty === filter || lab.category === filter || lab.status === filter;
    return matchesText && matchesFilter;
  });
  const filters = ['ALL', 'EASY', 'MEDIUM', 'HARD', ...(staff ? ['REVIEW'] : [])];
  return (
    <>
      <PageHeader eyebrow={t('labs.eyebrow')} title={t('labs.title')} description={t('labs.description')} action={staff ? <button className="button button-primary" onClick={() => setCreateOpen(true)}><Plus size={16} />{t('labs.newLab')}</button> : undefined} />
      <ErrorBox message={sessionError} />
      <div className="catalog-toolbar"><label className="search-field"><Search size={16} /><input placeholder={t('labs.search')} value={query} onChange={(event) => setQuery(event.target.value)} /></label><div className="filter-pills"><Filter size={15} />{filters.map((item) => <button key={item} className={filter === item ? 'selected' : ''} onClick={() => setFilter(item)}>{item === 'ALL' ? t('labs.all') : item === 'REVIEW' ? t('labs.review') : difficultyName(item)}</button>)}</div></div>
      <ErrorBox message={resource.error} />
      {resource.loading ? <Loading /> : labs.length === 0 ? <Empty icon={FlaskConical} title={t('labs.emptyTitle')} description={t('labs.emptyDescription')} /> : <div className="lab-grid">{labs.map((lab, index) => <article className="lab-card" key={lab.id}>
        <div className="lab-card-top"><span className={`lab-icon lab-icon-${index % 4}`}><FlaskConical size={18} /></span><span className={`difficulty-pill ${difficultyTone(lab.difficulty)}`}><span />{lab.difficulty_display || difficultyName(lab.difficulty)}</span>{staff && lab.status && <span className={`status-tag ${lab.status.toLowerCase()}`}>{statusName(lab.status)}</span>}</div>
        <div className="lab-category">{lab.category_display || categoryName(lab.category)}</div><h3>{lab.title}</h3><p className="lab-description">{lab.description || 'Découvrez ce laboratoire et ses objectifs pédagogiques.'}</p>
        <div className="lab-card-meta"><span><Target size={14} />{lab.category_display || categoryName(lab.category)}</span>{lab.created_by_username && <span>Par {lab.created_by_username}</span>}</div>
        <div className="lab-card-footer">{sessions.some((session) => session.lab === lab.id && session.solved) && <span className="solved-mark"><CheckCircle2 size={14} />{t('labs.completed')}</span>}<button className="text-link" onClick={() => setSelected(lab)}>{t('labs.explore')} <ArrowRight size={14} /></button></div>
      </article>)}</div>}
      {selected && <LabDialog lab={selected} user={user} onClose={() => setSelected(null)} onUpdated={() => { resource.reload(); setSelected(null); }} notify={notify} />}
      {createOpen && <LabCreateDialog onClose={() => setCreateOpen(false)} onCreated={() => { resource.reload(); setCreateOpen(false); notify(t('labs.newLabCreated')); }} />}
    </>
  );
}

function LabDialog({ lab, user, onClose, onUpdated, notify }: { lab: Lab; user: User; onClose: () => void; onUpdated: () => void; notify: (message: string) => void }) {
  const { t } = useTranslation();
  const [details, setDetails] = useState<Lab | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [flag, setFlag] = useState('');
  const [message, setMessage] = useState('');
  const [sessionStarted, setSessionStarted] = useState(false);
  const [solved, setSolved] = useState(false);
  const [dockerUrl, setDockerUrl] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    const load = async () => {
      const labDetails = await api<Lab>(`/labs/${lab.id}/`);
      if (!active) return;
      setDetails(labDetails);
      const sessions = await api<LabSession[]>('/sessions/');
      if (!active) return;
      const current = asList(sessions).find((session) => session.lab === lab.id);
      setSolved(user.role === 'STUDENT' && Boolean(current?.solved));
      setSessionStarted(current?.status === 'RUNNING');
      if (current?.status === 'RUNNING' && labDetails.docker_image) {
        const running = await api<LabStartResponse>(`/labs/${lab.id}/start/`, { method: 'POST' });
        if (active) setDockerUrl(running.docker?.url || running.docker_url || null);
      }
    };
    load().catch((error: unknown) => { if (active) setMessage(errorMessage(error)); }).finally(() => { if (active) setDetailsLoading(false); });
    return () => { active = false; };
  }, [lab.id, user.role]);
  const act = async (action: string, method = 'POST', body?: unknown) => {
    setBusy(true); setMessage('');
    try {
      const result = await api<LabStartResponse & { detail?: string; solved?: boolean }>(`/labs/${lab.id}/${action}/`, { method, ...(body ? { body: jsonBody(body) } : {}) });
      if (action === 'start') {
        setSessionStarted(result.session?.status === 'RUNNING');
        setSolved(result.session?.status === 'COMPLETED');
        const url = result.docker?.url || result.docker_url || null;
        setDockerUrl(url);
        if (url) {
          notify(t('labs.started'));
          setMessage(t('labs.ready'));
        } else {
          setMessage(result.session?.status === 'RUNNING' ? t('labs.sessionStarted') : '');
        }
        return;
      }
      if (action === 'stop') {
        setSessionStarted(false);
        setDockerUrl(null);
        setMessage(result.detail || t('labs.stopped'));
        return;
      }
      if (action === 'submit-flag') { setSolved(Boolean(result.solved)); if (result.solved) setDockerUrl(null); setMessage(result.detail || t('labs.answerSent')); }
      else { notify(result.detail || t('common.actionDone')); onUpdated(); }
    } catch (error) { setMessage(errorMessage(error)); }
    finally { setBusy(false); }
  };
  const staff = isStaff(user);
  return <Modal title={details?.title || lab.title} onClose={onClose} wide>
    <div className="lab-dialog-layout">
      <div className="lab-dialog-body">
        {detailsLoading ? <Loading /> : !details ? <ErrorBox message={message} /> : <div className="dialog-content">
          <div className="dialog-meta">
            <span className={`difficulty-pill ${difficultyTone(details.difficulty)}`}><span />{difficultyName(details.difficulty)}</span>
            <span className="category-chip">{categoryName(details.category)}</span>
            {details.status && <span className={`status-tag ${details.status.toLowerCase()}`}>{statusName(details.status)}</span>}
          </div>
          <p className="dialog-description">{details.description}</p>
          {details.scenario && <div className="detail-block"><h4>{t('labs.scenario')}</h4><p>{details.scenario}</p></div>}
          {details.objectives && <div className="detail-block"><h4>{t('labs.objectives')}</h4><p className="preserve-lines">{details.objectives}</p></div>}
          {!staff && <div className="detail-block hints-block">
            <h4><CircleHelp size={15} />{t('labs.hints')}</h4>
            <p className="preserve-lines">{details.hints || t('labs.noHints')}</p>
          </div>}
          {solved && <div className="solution-box"><CheckCircle2 size={17} /><div><strong>{t('labs.completed')}</strong>{details.solution && <p className="preserve-lines">{details.solution}</p>}</div></div>}
        </div>}
      </div>
      {message && <div className={`form-message lab-dialog-message ${solved || sessionStarted ? 'success-message' : ''}`} role="status">{message}</div>}
      {!detailsLoading && details && <footer className="lab-dialog-footer">
        {!staff && !solved && details.status === 'PUBLISHED' && (sessionStarted ? <>
          <form className="flag-submit-form lab-flag-form" onSubmit={(event) => { event.preventDefault(); void act('submit-flag', 'POST', { flag }); }}>
            <Field label={t('labs.flagAnswer')} value={flag} onChange={(event) => setFlag(event.target.value)} placeholder="KRYPTON{...}" required />
            <button className="button button-primary" disabled={busy || !flag.trim()}>{busy ? t('labs.sending') : t('labs.validateFlag')}<ArrowRight size={15} /></button>
          </form>
          {(dockerUrl || details.docker_image) && <div className="docker-lab-link">
            <span>{dockerUrl ? t('labs.ready') : t('labs.active')}</span>
            {dockerUrl && <a className="button button-primary button-small" href={dockerUrl} target="_blank" rel="noopener noreferrer">{t('labs.openEnvironment')}<ArrowUpRight size={14} /></a>}
            <button className="button button-secondary" disabled={busy} onClick={() => void act('stop')}>{busy ? t('labs.stopping') : t('labs.stop')}</button>
          </div>}
        </> : <button className="button button-primary start-lab-button" disabled={busy} onClick={() => void act('start')}>{busy ? 'Démarrage…' : 'Start Lab'}<ArrowRight size={15} /></button>)}
        {staff && <div className="workflow-actions">
          {details.status === 'DRAFT' && <button className="button button-primary" disabled={busy} onClick={() => void act('submit-for-review')}>{t('labs.submitReview')} <ArrowRight size={15} /></button>}
          {details.status === 'REVIEW' && <>
            <button className="button button-primary" disabled={busy} onClick={() => void act('approve')}>{t('labs.approve')} <Check size={15} /></button>
            <button className="button button-secondary" disabled={busy} onClick={() => void act('reject')}>{t('labs.reject')}</button>
          </>}
          {details.status === 'PUBLISHED' && (sessionStarted ? <>
            <span className="docker-lab-status">{dockerUrl ? t('labs.ready') : t('labs.testSessionActive')}</span>
            {dockerUrl && <a className="button button-primary button-small" href={dockerUrl} target="_blank" rel="noopener noreferrer">{t('labs.openEnvironment')}<ArrowUpRight size={14} /></a>}
            <button className="button button-secondary" disabled={busy} onClick={() => void act('stop')}>{busy ? t('labs.stopping') : t('labs.stopTest')}</button>
          </> : <button className="button button-primary" disabled={busy} onClick={() => void act('start')}>{busy ? t('labs.starting') : t('labs.start')}<ArrowRight size={15} /></button>)}
        </div>}
      </footer>}
    </div>
  </Modal>;
}

function LabCreateDialog({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const { t } = useTranslation();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const create = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true); setError('');
    const form = new FormData(event.currentTarget);
    try {
      await api('/labs/', { method: 'POST', body: jsonBody({ title: form.get('title'), description: form.get('description'), category: form.get('category'), difficulty: form.get('difficulty'), objectives: form.get('objectives'), scenario: form.get('scenario'), hints: form.get('hints'), flag: form.get('flag'), solution: form.get('solution'), docker_image: form.get('docker_image') || null }) });
      onCreated();
    } catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(false); }
  };
  return <Modal title={t('labs.createTitle')} onClose={onClose} wide><form className="dialog-form" onSubmit={create}><div className="form-grid"><Field label="Titre" name="title" required /><SelectField label="Catégorie" name="category" options={[['WEB','Web Security'],['CRYPTO','Cryptographie'],['FORENSICS','Forensics'],['NETWORKING','Networking'],['REVERSE','Reverse Engineering'],['OSINT','OSINT']]} /><SelectField label="Difficulté" name="difficulty" options={[['EASY','Facile'],['MEDIUM','Moyen'],['HARD','Difficile']]} /></div><Field label="Description" name="description" required multiline /><Field label={t('labs.dockerImageLabel')} name="docker_image" placeholder="nginx:alpine" /><Field label={t('labs.objectives')} name="objectives" multiline /><Field label={t('labs.scenario')} name="scenario" multiline /><div className="form-grid"><Field label={t('labs.hints')} name="hints" multiline /><Field label={t('labs.expectedFlag')} name="flag" /></div><Field label={t('labs.solution')} name="solution" multiline />{error && <div className="form-message">{error}</div>}<div className="modal-actions"><button type="button" className="button button-secondary" onClick={onClose}>{t('common.cancel')}</button><button className="button button-primary" disabled={busy}>{busy ? t('labs.creating') : t('labs.createDraft')}<Plus size={15} /></button></div></form></Modal>;
}

function CtfPage({ user, notify }: { user: User; notify: (message: string) => void }) {
  const { t } = useTranslation();
  const challengesResource = useResource<Challenge[]>('/ctf/challenges/', []);
  const leaderboardResource = useResource<Leader[]>('/ctf/leaderboard/', []);
  const [selected, setSelected] = useState<Challenge | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [category, setCategory] = useState('ALL');
  const [query, setQuery] = useState('');
  const [startingChallengeId, setStartingChallengeId] = useState<number | null>(null);
  const [activeChallengeUrls, setActiveChallengeUrls] = useState<Record<number, string>>({});
  const [containerError, setContainerError] = useState('');
  const challenges = asList(challengesResource.data).filter((challenge) => (category === 'ALL' || challenge.category === category) && challenge.title.toLowerCase().includes(query.toLowerCase()));
  const leaderboard = asList(leaderboardResource.data).slice(0, 5);
  const categories = ['ALL', ...Array.from(new Set(asList(challengesResource.data).map((challenge) => challenge.category)))];

  const startChallenge = async (challenge: Challenge) => {
    const challengeWindow = window.open('about:blank', '_blank');
    setStartingChallengeId(challenge.id);
    setContainerError('');
    try {
      const result = await api<{ url: string; status: string }>(
        `/ctf/challenges/${challenge.id}/start-container/`,
        { method: 'POST' },
      );
      setActiveChallengeUrls((current) => ({ ...current, [challenge.id]: result.url }));
      if (challengeWindow) {
        challengeWindow.opener = null;
        challengeWindow.location.href = result.url;
      } else {
        notify(t('ctf.started'));
      }
    } catch (reason: unknown) {
      challengeWindow?.close();
      setContainerError(errorMessage(reason));
    } finally {
      setStartingChallengeId(null);
    }
  };

  const stopChallenge = async (challenge: Challenge) => {
    setStartingChallengeId(challenge.id);
    setContainerError('');
    try {
      await api(`/ctf/challenges/${challenge.id}/stop-container/`, { method: 'POST' });
      setActiveChallengeUrls((current) => {
        const updated = { ...current };
        delete updated[challenge.id];
        return updated;
      });
      notify(t('ctf.stopped'));
    } catch (reason: unknown) {
      setContainerError(errorMessage(reason));
    } finally {
      setStartingChallengeId(null);
    }
  };

  return <>
    <PageHeader eyebrow={t('ctf.eyebrow')} title={t('ctf.title')} description={t('ctf.description')} action={isStaff(user) && <button className="button button-primary" onClick={() => setCreateOpen(true)}><Plus size={16} />{t('ctf.newChallenge')}</button>} />
    <div className="ctf-banner"><div className="ctf-banner-icon"><Flag size={21} /></div><div><div className="eyebrow">{t('ctf.dailyMission')}</div><h3>{t('ctf.bannerTitle')}</h3><p>{t('ctf.bannerDescription')}</p></div><div className="banner-decoration"><Code2 size={62} /></div></div>
    <div className="ctf-layout"><section className="ctf-main"><div className="catalog-toolbar ctf-toolbar"><label className="search-field"><Search size={16} /><input placeholder={t('ctf.search')} value={query} onChange={(event) => setQuery(event.target.value)} /></label><div className="filter-pills">{categories.map((item) => <button key={item} className={category === item ? 'selected' : ''} onClick={() => setCategory(item)}>{item === 'ALL' ? t('common.all') : categoryName(item)}</button>)}</div></div><ErrorBox message={challengesResource.error} /><ErrorBox message={containerError} />{challengesResource.loading ? <Loading /> : challenges.length === 0 ? <Empty icon={Flag} title={t('ctf.emptyTitle')} description={t('ctf.emptyDescription')} /> : <div className="challenge-list">{challenges.map((challenge) => <article className="challenge-card" key={challenge.id}><div className="challenge-icon"><Terminal size={18} /></div><div className="challenge-copy"><div className="challenge-tags"><span>{challenge.category_display || categoryName(challenge.category)}</span><span className={`difficulty-text ${difficultyTone(challenge.difficulty)}`}>{difficultyName(challenge.difficulty)}</span></div><h3>{challenge.title}</h3><p>{challenge.description || t('ctf.openDescription', { defaultValue: 'Open this challenge to view its description.' })}</p></div><div className="challenge-points"><strong>{challenge.points}</strong><span>PTS</span></div><div className="challenge-actions"><button className="button button-secondary challenge-open" onClick={() => setSelected(challenge)}>{t('ctf.details')} <ArrowRight size={14} /></button>{challenge.docker_image && (activeChallengeUrls[challenge.id] ? <><a className="button button-primary challenge-open" href={activeChallengeUrls[challenge.id]} target="_blank" rel="noopener noreferrer">{t('ctf.open')} <ArrowUpRight size={13} /></a><button className="button button-secondary challenge-open" disabled={startingChallengeId === challenge.id} onClick={() => void stopChallenge(challenge)}>{startingChallengeId === challenge.id ? t('ctf.stopping') : t('ctf.stop')}</button></> : <button className="button button-primary challenge-open" disabled={startingChallengeId === challenge.id} onClick={() => void startChallenge(challenge)}>{startingChallengeId === challenge.id ? t('ctf.starting') : t('ctf.start')}<ArrowRight size={14} /></button>)}</div></article>)}</div>}</section>
      <aside className="panel leaderboard-panel"><div className="panel-heading"><div><div className="eyebrow">{t('ctf.hallOfFame')}</div><h3>{t('ctf.leaderboard')}</h3></div><Award className="heading-accent" size={19} /></div><ErrorBox message={leaderboardResource.error} />{leaderboardResource.loading ? <Loading /> : leaderboard.length === 0 ? <Empty icon={Award} title={t('ctf.noScore')} description={t('ctf.firstSolver')} /> : <div className="leaderboard-list">{leaderboard.map((entry) => <div className={`leaderboard-entry ${entry.rank === 1 ? 'top-rank' : ''}`} key={entry.rank}><span className={`rank-number rank-${entry.rank}`}>{entry.rank === 1 ? <Award size={15} /> : `0${entry.rank}`}</span><div className="avatar avatar-small">{entry.username.slice(0, 2).toUpperCase()}</div><strong>{entry.username}</strong><span className="leader-score">{entry.score}<small> pts</small></span></div>)}</div>}<div className="leaderboard-foot">{t('ctf.leaderboardFoot')} <ArrowUpRight size={14} /></div></aside></div>
    {selected && <ChallengeDialog challenge={selected} onClose={() => setSelected(null)} notify={notify} onSolved={leaderboardResource.reload} />}
    {createOpen && <CreateChallengeDialog onClose={() => setCreateOpen(false)} onCreated={() => { challengesResource.reload(); setCreateOpen(false); notify(t('ctf.created')); }} />}
  </>;
}

function CreateChallengeDialog({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const { t } = useTranslation();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const create = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true); setError('');
    const form = new FormData(event.currentTarget);
    try {
      await api('/ctf/challenges/', { method: 'POST', body: jsonBody({ title: form.get('title'), description: form.get('description'), category: form.get('category'), difficulty: form.get('difficulty'), points: Number(form.get('points')), hints: form.get('hints'), flag: form.get('flag'), docker_image: form.get('docker_image') || null, is_active: true }) });
      onCreated();
    } catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(false); }
  };
  return <Modal title={t('ctf.createTitle')} onClose={onClose}><form className="dialog-form" onSubmit={create}><Field label="Titre" name="title" required /><Field label="Description" name="description" required multiline /><div className="form-grid"><SelectField label="Catégorie" name="category" options={[['WEB','Web Security'],['CRYPTO','Cryptographie'],['FORENSICS','Forensics'],['NETWORKING','Networking'],['REVERSE','Reverse Engineering'],['OSINT','OSINT']]} /><SelectField label="Difficulté" name="difficulty" options={[['EASY','Facile'],['MEDIUM','Moyen'],['HARD','Difficile']]} /></div><div className="form-grid"><Field label="Points" name="points" type="number" defaultValue="100" required /><Field label={t('ctf.expectedFlag')} name="flag" required /></div><Field label={t('ctf.dockerImage')} name="docker_image" placeholder="nginx:alpine" /><Field label="Indices" name="hints" multiline />{error && <div className="form-message">{error}</div>}<div className="modal-actions"><button type="button" className="button button-secondary" onClick={onClose}>{t('common.cancel')}</button><button className="button button-primary" disabled={busy}>{busy ? t('ctf.creating') : t('ctf.createChallenge')}<Plus size={15} /></button></div></form></Modal>;
}

function ChallengeDialog({ challenge, onClose, notify, onSolved }: { challenge: Challenge; onClose: () => void; notify: (message: string) => void; onSolved: () => void }) {
  const { t } = useTranslation();
  const [details, setDetails] = useState<Challenge>(challenge);
  const [flag, setFlag] = useState('');
  const [message, setMessage] = useState('');
  const [correct, setCorrect] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api<Challenge>(`/ctf/challenges/${challenge.id}/`).then(setDetails).catch((error: unknown) => setMessage(errorMessage(error))); }, [challenge.id]);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true); setMessage('');
    try {
      const response = await api<{ detail: string; is_correct?: boolean; total_score?: number }>(`/ctf/challenges/${challenge.id}/submit/`, { method: 'POST', body: jsonBody({ flag }) });
      setCorrect(Boolean(response.is_correct)); setMessage(response.is_correct ? `${response.detail} ${t('ctf.totalScore', { score: response.total_score ?? 0 })}` : response.detail);
      if (response.is_correct) { onSolved(); notify(t('ctf.correctFlag')); }
    } catch (error) { setMessage(errorMessage(error)); }
    finally { setBusy(false); }
  };
  return <Modal title={details.title} onClose={onClose}>  <div className="dialog-content"><div className="dialog-meta"><span className="category-chip">{categoryName(details.category)}</span><span className={`difficulty-text ${difficultyTone(details.difficulty)}`}>{difficultyName(details.difficulty)}</span><span className="points-chip"><Award size={14} />{details.points} {t('ctf.points')}</span></div><p className="dialog-description">{details.description || t('ctf.descriptionFallback')}</p>{details.hints && <div className="detail-block hints-block"><h4><CircleHelp size={15} />{t('ctf.hint')}</h4><p className="preserve-lines">{details.hints}</p></div>}<form className="flag-submit-form" onSubmit={submit}><Field label="Flag" value={flag} onChange={(event) => setFlag(event.target.value)} placeholder="KRYPTON{...}" required /><button className="button button-primary" disabled={busy || !flag.trim()}>{busy ? t('ctf.verifying') : t('ctf.submitFlag')}<Send size={14} /></button></form>{message && <div className={`form-message ${correct ? 'success-message' : ''}`}>{message}</div>}</div></Modal>;
}

function SocPage({ user, notify }: { user: User; notify: (message: string) => void }) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<'overview' | 'alerts' | 'events' | 'incidents'>('overview');
  const [eventOpen, setEventOpen] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState<Record<string, unknown> | null>(null);
  const statsResource = useResource<SocStats>('/soc/dashboard/', {
    events: { total: 0, critical: 0 },
    alerts: { total: 0, unresolved: 0 },
    incidents: { total: 0, open: 0, resolved: 0 },
  });
  const alertsResource = useResource<Alert[]>('/soc/alerts/', []);
  const eventsResource = useResource<Event[]>('/soc/events/', []);
  const incidentsResource = useResource<Incident[]>('/soc/incidents/', []);
  const stats = statsResource.data;
  const refresh = () => { statsResource.reload(); alertsResource.reload(); eventsResource.reload(); incidentsResource.reload(); };
  const handleAlert = async (id: number, action: string) => {
    try {
      const response = await api<{ ai_analysis?: unknown }>(`/soc/alerts/${id}/${action === 'acknowledge' ? '' : `${action}/`}`, { method: action === 'promote-to-incident' || action === 'analyze-ai' ? 'POST' : 'PATCH', ...(action === 'analyze-ai' ? {} : { body: jsonBody({ status: 'ACKNOWLEDGED' }) }) });
      if (action === 'analyze-ai') {
        setAiAnalysis(isRecord(response.ai_analysis) ? response.ai_analysis : { résultat: response.ai_analysis });
      } else {
        notify(action === 'promote-to-incident' ? 'Incident créé à partir de l’alerte.' : 'Alerte prise en compte.');
      }
      refresh();
    } catch (error) { notify(errorMessage(error)); }
  };
  const tabs: { id: typeof tab; title: string; count?: number }[] = [{ id: 'overview', title: t('sidebar.overview') }, { id: 'alerts', title: t('soc.alerts'), count: asList(alertsResource.data).length }, { id: 'events', title: t('soc.events'), count: asList(eventsResource.data).length }, { id: 'incidents', title: t('soc.incidents'), count: asList(incidentsResource.data).length }];
  return <>
    <PageHeader eyebrow={t('soc.eyebrow')} title={t('soc.title')} description={t('soc.description')} action={<>{tab === 'events' && <button className="button button-primary" onClick={() => setEventOpen(true)}><Plus size={15} />{t('soc.newEvent')}</button>}<button className="button button-secondary" onClick={refresh}><RefreshCw size={15} />{t('soc.refresh')}</button></>} />
    <div className="soc-stats">{([
      { label: t('soc.events'), value: stats?.events?.total ?? '—', detail: t('soc.criticalCount', { count: stats?.events?.critical ?? 0 }), icon: Activity, tone: 'blue' },
      { label: t('soc.unresolvedAlerts'), value: stats?.alerts?.unresolved ?? '—', detail: t('soc.totalCount', { count: stats?.alerts?.total ?? 0 }), icon: Siren, tone: 'amber' },
      { label: t('soc.activeIncidents'), value: stats?.incidents?.open ?? '—', detail: t('soc.resolvedCount', { count: stats?.incidents?.resolved ?? 0 }), icon: ShieldAlert, tone: 'red' },
    ] as { label: string; value: string | number; detail: string; icon: LucideIcon; tone: string }[]).map(({ label, value, detail, icon: Icon, tone }) => <div className="soc-stat-card" key={label}><span className={`soc-stat-icon ${tone}`}><Icon size={18} /></span><div><span>{label}</span><strong>{String(value)}</strong><small>{detail}</small></div></div>)}</div>
    <div className="tab-bar">{tabs.map((item) => <button key={item.id} className={tab === item.id ? 'selected' : ''} onClick={() => setTab(item.id)}>{item.title}{item.count !== undefined && <span>{item.count}</span>}</button>)}</div>
    {tab === 'overview' && <div className="soc-overview-grid"><section className="panel"><div className="panel-heading"><div><div className="eyebrow">{t('soc.toQualify')}</div><h3>{t('soc.latestAlerts')}</h3></div><button className="text-link" onClick={() => setTab('alerts')}>{t('soc.allAlerts')} <ArrowRight size={14} /></button></div><AlertList alerts={asList(alertsResource.data).slice(0, 5)} loading={alertsResource.loading} user={user} onAction={handleAlert} /></section><section className="panel"><div className="panel-heading"><div><div className="eyebrow">{t('soc.telemetry')}</div><h3>{t('soc.recentActivity')}</h3></div><Activity size={17} className="heading-accent" /></div><EventList events={asList(eventsResource.data).slice(0, 6)} loading={eventsResource.loading} /></section></div>}
    {tab === 'alerts' && <section className="panel table-panel"><div className="panel-heading"><div><div className="eyebrow">{t('soc.triage')}</div><h3>{t('soc.alertQueue')}</h3></div><span className="record-count">{t('soc.records', { count: asList(alertsResource.data).length })}</span></div><ErrorBox message={alertsResource.error} /><AlertList alerts={asList(alertsResource.data)} loading={alertsResource.loading} user={user} onAction={handleAlert} /></section>}
    {tab === 'events' && <section className="panel table-panel"><div className="panel-heading"><div><div className="eyebrow">{t('soc.rawTelemetry')}</div><h3>{t('soc.securityEvents')}</h3></div><span className="record-count">{t('soc.records', { count: asList(eventsResource.data).length })}</span></div><ErrorBox message={eventsResource.error} /><EventList events={asList(eventsResource.data)} loading={eventsResource.loading} /></section>}
    {tab === 'incidents' && <section className="panel table-panel"><div className="panel-heading"><div><div className="eyebrow">{t('soc.incidentResponse')}</div><h3>{t('soc.incidentTracking')}</h3></div><span className="record-count">{t('soc.records', { count: asList(incidentsResource.data).length })}</span></div><ErrorBox message={incidentsResource.error} /><IncidentList incidents={asList(incidentsResource.data)} staff={isStaff(user)} onUpdated={refresh} notify={notify} /></section>}
    {eventOpen && <CreateEventDialog onClose={() => setEventOpen(false)} onCreated={() => { setEventOpen(false); refresh(); notify('Événement de sécurité enregistré.'); }} />}
    {aiAnalysis && <Modal title="Analyse IA de l’alerte" onClose={() => setAiAnalysis(null)} wide><ResultView result={aiAnalysis} /></Modal>}
  </>;
}

function CreateEventDialog({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const { t } = useTranslation();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const create = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true); setError('');
    const form = new FormData(event.currentTarget);
    try {
      await api('/soc/events/', { method: 'POST', body: jsonBody({ event_type: form.get('event_type'), source_ip: form.get('source_ip'), target_asset: form.get('target_asset'), severity: form.get('severity'), payload: form.get('payload') }) });
      onCreated();
    } catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(false); }
  };
  return <Modal title={t('soc.createEventTitle')} onClose={onClose}><form className="dialog-form" onSubmit={create}><Field label="Type d’événement" name="event_type" placeholder="ssh_login_failed" required /><div className="form-grid"><Field label="Adresse IP source" name="source_ip" placeholder="192.0.2.10" required /><Field label="Actif cible" name="target_asset" placeholder="Serveur web" required /></div><SelectField label="Sévérité" name="severity" options={[['LOW','Basse'],['MEDIUM','Moyenne'],['HIGH','Haute'],['CRITICAL','Critique']]} /><Field label="Détails / payload" name="payload" multiline />{error && <div className="form-message">{error}</div>}<div className="modal-actions"><button type="button" className="button button-secondary" onClick={onClose}>{t('common.cancel')}</button><button className="button button-primary" disabled={busy}>{busy ? t('soc.saving') : t('common.save')}<Check size={15} /></button></div></form></Modal>;
}

function AlertList({ alerts, loading, user, onAction }: { alerts: Alert[]; loading: boolean; user: User; onAction: (id: number, action: string) => void }) {
  const { t } = useTranslation();
  if (loading) return <Loading />;
  if (!alerts.length) return <Empty icon={ShieldCheck} title={t('soc.noAlerts')} description={t('soc.noAlertsDescription')} />;
  return <div className="alert-list">{alerts.map((alert) => <article className="alert-row" key={alert.id}><div className={`severity-indicator ${severityTone(alert.severity)}`}><Siren size={15} /></div><div className="alert-main"><div className="alert-title-row"><strong>{alert.title}</strong><SeverityBadge value={alert.severity} /></div><p>{alert.description}</p><div className="table-subtext"><span>{formatDate(alert.created_at)}</span><span className={`status-tag ${alert.status.toLowerCase()}`}>{alert.status_display || statusName(alert.status)}</span></div></div><div className="row-actions">{alert.status === 'NEW' && <button className="button button-small button-secondary" onClick={() => onAction(alert.id, 'acknowledge')}>{t('soc.acknowledge')}</button>}{alert.status !== 'INCIDENT' && <button className="button button-small button-primary" onClick={() => onAction(alert.id, 'promote-to-incident')}>{t('soc.createIncident')}</button>}{isStaff(user) && <button title={t('soc.analyzeWithAi')} className="icon-button" onClick={() => onAction(alert.id, 'analyze-ai')}><Sparkles size={16} /></button>}</div></article>)}</div>;
}

function EventList({ events, loading }: { events: Event[]; loading: boolean }) {
  const { t } = useTranslation();
  if (loading) return <Loading />;
  if (!events.length) return <Empty icon={Activity} title={t('soc.noEvents')} description={t('soc.noEventsDescription')} />;
  return <div className="event-list">{events.map((event) => <div className="event-row" key={event.id}><span className={`event-pulse ${severityTone(event.severity)}`} /><div className="event-copy"><strong>{event.event_type}</strong><span>{event.source_ip} <ArrowRight size={12} /> {event.target_asset}</span></div><SeverityBadge value={event.severity} /><time>{formatDate(event.timestamp)}</time></div>)}</div>;
}

function IncidentList({ incidents, staff, onUpdated, notify }: { incidents: Incident[]; staff: boolean; onUpdated: () => void; notify: (message: string) => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState<number | null>(null);
  const [resolution, setResolution] = useState('');
  const [evidence, setEvidence] = useState('');
  const [busy, setBusy] = useState(false);
  const perform = async (id: number, action: string, body: unknown) => {
    setBusy(true);
    try { await api(`/soc/incidents/${id}/${action}/`, { method: 'PATCH', body: jsonBody(body) }); notify(action === 'resolve' ? t('soc.incidentResolved') : t('soc.incidentUpdated')); onUpdated(); }
    catch (error) { notify(errorMessage(error)); }
    finally { setBusy(false); }
  };
  const addEvidence = async (id: number) => {
    if (!evidence.trim()) return;
    setBusy(true);
    try { await api(`/soc/incidents/${id}/add-evidence/`, { method: 'POST', body: jsonBody({ description: evidence }) }); setEvidence(''); notify(t('soc.evidenceAdded')); onUpdated(); }
    catch (error) { notify(errorMessage(error)); }
    finally { setBusy(false); }
  };
  if (!incidents.length) return <Empty icon={ShieldAlert} title={t('soc.noIncidents')} description={t('soc.noIncidentsDescription')} />;
  return <div className="incident-list">{incidents.map((incident) => <article className="incident-card" key={incident.id}><div className={`incident-severity ${severityTone(incident.severity)}`} /><div className="incident-info"><div className="incident-heading"><strong>{incident.title}</strong><SeverityBadge value={incident.severity} /><span className={`status-tag ${incident.status.toLowerCase()}`}>{incident.status_display || statusName(incident.status)}</span></div><p>{incident.description}</p><div className="table-subtext"><span>{t('soc.createdAt', { date: formatDate(incident.created_at) })}</span>{incident.assigned_to_username && <span>{t('soc.assignedTo', { name: incident.assigned_to_username })}</span>}</div>{open === incident.id && <><div className="incident-controls">{incident.status !== 'RESOLVED' && <><label className="inline-field"><input placeholder={t('soc.evidencePlaceholder')} value={evidence} onChange={(event) => setEvidence(event.target.value)} /><button className="button button-small button-secondary" disabled={busy || !evidence.trim()} onClick={() => void addEvidence(incident.id)}>{t('soc.addEvidence')}</button></label><label className="inline-field"><input placeholder={t('soc.resolutionPlaceholder')} value={resolution} onChange={(event) => setResolution(event.target.value)} /><button className="button button-small button-primary" disabled={busy || !resolution.trim()} onClick={() => void perform(incident.id, 'resolve', { resolution })}>{t('soc.resolve')}</button></label></>}{staff && <button className="button button-small button-secondary" onClick={() => { const userId = window.prompt(t('soc.analystIdPrompt')); if (userId) void perform(incident.id, 'assign', { user_id: userId }); }}>{t('soc.assignAnalyst')}</button>}</div><IncidentDetails id={incident.id} /></>}</div><button className="icon-button" title={t('soc.incidentActions')} onClick={() => setOpen(open === incident.id ? null : incident.id)}><ChevronDown size={17} /></button></article>)}</div>;
}

function IncidentDetails({ id }: { id: number }) {
  const { t } = useTranslation();
  const history = useResource<IncidentHistory[]>(`/soc/incidents/${id}/history/`, []);
  const evidence = useResource<IncidentEvidence[]>(`/soc/incidents/${id}/evidences/`, []);
  return <div className="incident-audit"><div><strong>{t('soc.history')}</strong>{history.loading ? <span>{t('common.loading')}</span> : history.error ? <span className="audit-error">{history.error}</span> : asList(history.data).length ? asList(history.data).map((entry) => <span key={entry.id}>{entry.action} · {entry.performed_by_username || t('common.system')} · {formatDate(entry.timestamp)}{entry.details && ` — ${entry.details}`}</span>) : <span>{t('soc.noActions')}</span>}</div><div><strong>{t('soc.evidence')}</strong>{evidence.loading ? <span>{t('common.loading')}</span> : evidence.error ? <span className="audit-error">{evidence.error}</span> : asList(evidence.data).length ? asList(evidence.data).map((item) => <span key={item.id}>{item.description}{item.file_hash && ` · ${t('soc.hash')}: ${item.file_hash}`} · {formatDate(item.created_at)}</span>) : <span>{t('soc.noEvidence')}</span>}</div></div>;
}

function VulnerabilitiesPage({ user, notify }: { user: User; notify: (message: string) => void }) {
  const { t } = useTranslation();
  const vulnResource = useResource<Vulnerability[]>('/vulnerabilities/list/', []);
  const bulletinResource = useResource<Bulletin[]>('/vulnerabilities/bulletins/', []);
  const [tab, setTab] = useState<'vulnerabilities' | 'bulletins'>('vulnerabilities');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Vulnerability | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const staff = isStaff(user);
  const vulns = asList(vulnResource.data).filter((vuln) => `${vuln.cve_id} ${vuln.title} ${vuln.affected_product}`.toLowerCase().includes(query.toLowerCase()));
  const scrape = async (id: number) => {
    try { const result = await api<{ detail: string }>(`/vulnerabilities/bulletins/${id}/scrape/`, { method: 'POST' }); notify(result.detail); vulnResource.reload(); bulletinResource.reload(); }
    catch (error) { notify(errorMessage(error)); }
  };
  return <>
    <PageHeader eyebrow={t('vulnerabilities.eyebrow')} title={t('vulnerabilities.title')} description={t('vulnerabilities.description')} action={staff && <button className="button button-primary" onClick={() => setCreateOpen(true)}><Plus size={16} />{t('vulnerabilities.newBulletin')}</button>} />
    <div className="vuln-summary"><div className="vuln-summary-main"><div className="vuln-summary-icon"><ShieldAlert size={20} /></div><div><div className="eyebrow">{t('vulnerabilities.exposure')}</div><strong>{t('vulnerabilities.count', { count: asList(vulnResource.data).length })}</strong><span>{t('vulnerabilities.inventory')}</span></div></div><div className="risk-meter"><span>{t('vulnerabilities.critical')}</span><strong>{asList(vulnResource.data).filter((vuln) => vuln.severity === 'CRITICAL').length.toString().padStart(2, '0')}</strong><span className="meter-track"><i style={{ width: `${Math.min(100, asList(vulnResource.data).filter((vuln) => vuln.severity === 'CRITICAL').length * 15)}%` }} /></span></div><div className="risk-meter"><span>{t('vulnerabilities.kev')}</span><strong>{asList(vulnResource.data).filter((vuln) => vuln.is_kev).length.toString().padStart(2, '0')}</strong><span className="risk-caption">{t('vulnerabilities.cisaKev')}</span></div></div>
    <div className="tab-bar"><button className={tab === 'vulnerabilities' ? 'selected' : ''} onClick={() => setTab('vulnerabilities')}>{t('vulnerabilities.title')} <span>{asList(vulnResource.data).length}</span></button><button className={tab === 'bulletins' ? 'selected' : ''} onClick={() => setTab('bulletins')}>{t('vulnerabilities.bulletins')} <span>{asList(bulletinResource.data).length}</span></button></div>
    {tab === 'vulnerabilities' && <section className="panel table-panel"><div className="panel-heading"><div><div className="eyebrow">{t('vulnerabilities.cveRegistry')}</div><h3>{t('vulnerabilities.monitored')}</h3></div><label className="search-field compact-search"><Search size={15} /><input placeholder={t('vulnerabilities.search')} value={query} onChange={(event) => setQuery(event.target.value)} /></label></div><ErrorBox message={vulnResource.error} />{vulnResource.loading ? <Loading /> : vulns.length === 0 ? <Empty icon={ShieldCheck} title={t('vulnerabilities.emptyTitle')} description={t('vulnerabilities.noMatch')} /> : <div className="table-wrap"><table><thead><tr><th>{t('vulnerabilities.identifierProduct')}</th><th>{t('vulnerabilities.severity')}</th><th>CVSS</th><th>{t('vulnerabilities.status')}</th><th>{t('vulnerabilities.risk')}</th><th /></tr></thead><tbody>{vulns.map((vuln) => <tr key={vuln.id}><td><button className="cve-link" onClick={() => setSelected(vuln)}>{vuln.cve_id}</button><span className="cell-secondary">{vuln.affected_product}</span></td><td><SeverityBadge value={vuln.severity} /></td><td><span className={`cvss-score ${severityTone(vuln.severity)}`}>{vuln.cvss_score.toFixed(1)}</span></td><td><span className={`status-tag ${vuln.status.toLowerCase()}`}>{vuln.status_display || statusName(vuln.status)}</span></td><td>{vuln.is_kev && <span className="kev-chip"><AlertTriangle size={12} />KEV</span>}</td><td><button className="text-link" onClick={() => setSelected(vuln)}>{t('common.details')} <ArrowRight size={13} /></button></td></tr>)}</tbody></table></div>}</section>}
    {tab === 'bulletins' && <section className="panel table-panel"><div className="panel-heading"><div><div className="eyebrow">{t('vulnerabilities.sources')}</div><h3>{t('vulnerabilities.bulletinTitle')}</h3></div><span className="record-count">{t('vulnerabilities.bulletinCount', { count: asList(bulletinResource.data).length })}</span></div><ErrorBox message={bulletinResource.error} />{bulletinResource.loading ? <Loading /> : asList(bulletinResource.data).length === 0 ? <Empty icon={FileText} title={t('vulnerabilities.noBulletins')} description={t('vulnerabilities.noBulletinsDescription')} /> : <div className="bulletin-list">{asList(bulletinResource.data).map((bulletin) => <div className="bulletin-row" key={bulletin.id}><div className="bulletin-icon"><FileText size={17} /></div><div className="bulletin-copy"><strong>{bulletin.title}</strong><span>{bulletin.source} · {formatDate(bulletin.created_at)}</span></div><span className="bulletin-count">{bulletin.vulnerability_count} CVE</span>{staff && <button className="button button-small button-secondary" onClick={() => void scrape(bulletin.id)}><RefreshCw size={13} />{t('vulnerabilities.importNvd')}</button>}</div>)}</div>}</section>}
    {selected && <VulnerabilityDialog vulnerability={selected} onClose={() => setSelected(null)} notify={notify} />}
    {createOpen && <CreateBulletinDialog onClose={() => setCreateOpen(false)} onCreated={() => { bulletinResource.reload(); setCreateOpen(false); notify(t('vulnerabilities.bulletinCreated')); }} />}
  </>;
}

function VulnerabilityDialog({ vulnerability, onClose, notify }: { vulnerability: Vulnerability; onClose: () => void; notify: (message: string) => void }) {
  const { t } = useTranslation();
  const [recommendation, setRecommendation] = useState('');
  const [patch, setPatch] = useState('');
  const [busy, setBusy] = useState(false);
  const getRecommendation = async () => {
    setBusy(true);
    try { const result = await api<{ ai_recommendation: string }>(`/vulnerabilities/list/${vulnerability.id}/ai-recommendation/`, { method: 'POST' }); setRecommendation(result.ai_recommendation); }
    catch (error) { notify(errorMessage(error)); }
    finally { setBusy(false); }
  };
  const remediate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true);
    const form = new FormData(event.currentTarget);
    try { await api('/vulnerabilities/remediations/', { method: 'POST', body: jsonBody({ vulnerability: vulnerability.id, patch_details: form.get('patch_details'), proof_of_fix: form.get('proof_of_fix') }) }); notify(t('vulnerabilities.remediationSaved')); onClose(); }
    catch (error) { notify(errorMessage(error)); }
    finally { setBusy(false); }
  };
  return <Modal title={vulnerability.cve_id} onClose={onClose} wide><div className="dialog-content"><div className="dialog-meta"><SeverityBadge value={vulnerability.severity} /><span className={`status-tag ${vulnerability.status.toLowerCase()}`}>{vulnerability.status_display || statusName(vulnerability.status)}</span><span className={`cvss-score ${severityTone(vulnerability.severity)}`}>CVSS {vulnerability.cvss_score.toFixed(1)}</span>{vulnerability.is_kev && <span className="kev-chip"><AlertTriangle size={12} />KEV</span>}</div><h3 className="vuln-dialog-title">{vulnerability.title}</h3><p className="dialog-description">{vulnerability.description}</p><div className="product-line"><Globe2 size={15} />{t('vulnerabilities.affectedProduct')} <strong>{vulnerability.affected_product}</strong></div><button className="button button-secondary ai-recommendation-button" onClick={() => void getRecommendation()} disabled={busy}><Sparkles size={15} />{busy ? t('vulnerabilities.analyzing') : t('vulnerabilities.aiRecommendation')}</button>{recommendation && <div className="recommendation-box"><div className="eyebrow">{t('vulnerabilities.aiRecommendation')}</div><p className="preserve-lines">{recommendation}</p></div>}<form className="dialog-form remediation-form" onSubmit={remediate}><div className="eyebrow">{t('vulnerabilities.declareRemediation')}</div><Field label="Détails du correctif" name="patch_details" value={patch} onChange={(event) => setPatch(event.target.value)} required multiline /><Field label="Preuve de correction (optionnel)" name="proof_of_fix" multiline /><button className="button button-primary" disabled={busy || !patch.trim()}>{t('vulnerabilities.saveRemediation')} <Check size={15} /></button></form></div></Modal>;
}

function CreateBulletinDialog({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const { t } = useTranslation();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const create = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true); setError('');
    const form = new FormData(event.currentTarget);
    try { await api('/vulnerabilities/bulletins/', { method: 'POST', body: jsonBody({ title: form.get('title'), source: form.get('source') }) }); onCreated(); }
    catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(false); }
  };
  return <Modal title={t('vulnerabilities.createBulletin')} onClose={onClose}><form className="dialog-form" onSubmit={create}><Field label={t('vulnerabilities.bulletinName')} name="title" placeholder={t('vulnerabilities.bulletinPlaceholder')} required /><Field label={t('vulnerabilities.source')} name="source" defaultValue="NVD" required />{error && <div className="form-message">{error}</div>}<div className="modal-actions"><button type="button" className="button button-secondary" onClick={onClose}>{t('common.cancel')}</button><button className="button button-primary" disabled={busy}>{busy ? t('vulnerabilities.creating') : t('vulnerabilities.createBulletin')}<Plus size={15} /></button></div></form></Modal>;
}

function MindsPage({ user, notify }: { user: User; notify: (message: string) => void }) {
  const { t } = useTranslation();
  const coursesResource = useResource<MindsCourse[]>('/minds/courses/', []);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [selectedCourse, setSelectedCourse] = useState<MindsCourse | null>(null);
  const [activeTab, setActiveTab] = useState<'catalog' | 'certificates'>('catalog');
  const [deletedCourseIds, setDeletedCourseIds] = useState<Set<number>>(() => new Set());
  const [deletingCourseIds, setDeletingCourseIds] = useState<Set<number>>(() => new Set());
  const [deleteError, setDeleteError] = useState('');
  const courses = asList(coursesResource.data).filter((course) => !deletedCourseIds.has(course.id));

  const deleteCourse = async (course: MindsCourse) => {
    if (!window.confirm(t('minds.deleteConfirm'))) return;
    setDeletingCourseIds((current) => new Set(current).add(course.id));
    setDeleteError('');
    try {
      await api(`/minds/courses/${course.id}/`, { method: 'DELETE' });
      setDeletedCourseIds((current) => new Set(current).add(course.id));
      notify(t('minds.deleteSuccess'));
    } catch (reason: unknown) {
      setDeleteError(errorMessage(reason));
    } finally {
      setDeletingCourseIds((current) => {
        const updated = new Set(current);
        updated.delete(course.id);
        return updated;
      });
    }
  };

  return <>
    <PageHeader
      eyebrow={t('minds.eyebrow')}
      title={t('minds.title')}
      description={t('minds.description')}
      action={isStaff(user) && <button className="button button-primary" onClick={() => setGenerateOpen(true)}><Sparkles size={16} />{t('minds.generate')}</button>}
    />
    <section className="minds-hero">
      <div className="minds-hero-icon"><BrainCircuit size={25} /></div>
      <div><div className="eyebrow">{t('minds.heroEyebrow')}</div><h2>{t('minds.heroTitle')}</h2><p>{t('minds.heroDescription')}</p></div>
      <div className="minds-hero-decoration"><BookOpen size={64} /></div>
    </section>
    <div className="minds-tabs" role="tablist" aria-label={t('minds.eyebrow')}>
      <button className={activeTab === 'catalog' ? 'selected' : ''} type="button" role="tab" aria-selected={activeTab === 'catalog'} onClick={() => setActiveTab('catalog')}><BookOpen size={15} />{t('minds.catalog')}</button>
      <button className={activeTab === 'certificates' ? 'selected' : ''} type="button" role="tab" aria-selected={activeTab === 'certificates'} onClick={() => { setSelectedCourse(null); setActiveTab('certificates'); }}><Award size={15} />{t('minds.certifications')}</button>
    </div>
    {activeTab === 'certificates' ? <MyMindsCertificates /> : <>
      <div className="minds-section-heading"><div><h2>{t('minds.catalogTitle')}</h2><p>{t('minds.courseCount', { count: courses.length })}</p></div></div>
      <ErrorBox message={coursesResource.error} />
      <ErrorBox message={deleteError} />
      {coursesResource.loading ? <Loading /> : courses.length === 0
        ? <Empty icon={BrainCircuit} title={t('minds.emptyTitle')} description={t('minds.emptyDescription')} />
        : <div className="minds-course-grid">{courses.map((course, index) => (
          <article className={`minds-course-card ${isStaff(user) ? 'minds-course-card-staff' : ''}`} key={course.id}>
            <button className="minds-course-card-main" type="button" onClick={() => setSelectedCourse(course)}>
              <span className={`minds-course-icon minds-course-icon-${index % 3}`}><BookOpen size={20} /></span>
              <span className="minds-course-card-content"><span className="eyebrow">PARCOURS · {String(index + 1).padStart(2, '0')}</span><strong>{course.title}</strong><span className="minds-course-description">{course.description}</span></span>
              <span className="minds-course-card-footer"><span>{formatDate(course.created_at)}</span><span>{t('minds.explore')} <ArrowRight size={14} /></span></span>
            </button>
            {isStaff(user) && <button
              className="minds-course-delete"
              type="button"
              aria-label={`${t('minds.deleteCourse')} ${course.title}`}
              title={t('minds.deleteCourse')}
              disabled={deletingCourseIds.has(course.id)}
              onClick={() => void deleteCourse(course)}
            >
              {deletingCourseIds.has(course.id) ? <span className="button-spinner" /> : <Trash2 size={15} />}
            </button>}
          </article>
        ))}</div>}
      {generateOpen && <GenerateMindsCourseDialog
        onClose={() => setGenerateOpen(false)}
        onCreated={() => {
          coursesResource.reload();
          setGenerateOpen(false);
          notify(t('minds.generated'));
        }}
      />}
      {selectedCourse && <MindsCourseDialog
        course={selectedCourse}
        user={user}
        onClose={() => setSelectedCourse(null)}
      />}
    </>}
  </>;
}

function MyMindsCertificates() {
  const { t } = useTranslation();
  const certificatesResource = useResource<MindsCertificate[]>('/minds/my-certificates/', []);
  const certificates = asList(certificatesResource.data);

  return <>
    <div className="minds-section-heading">
      <div><h2>{t('minds.certifications')}</h2><p>{t('minds.certificateCount', { count: certificates.length })}</p></div>
    </div>
    <ErrorBox message={certificatesResource.error} />
    {certificatesResource.loading ? <Loading /> : certificates.length === 0
      ? <Empty icon={Award} title={t('minds.emptyCertificates')} description={t('minds.emptyCertificatesDescription')} />
      : <div className="minds-certificates-grid">{certificates.map((certificate) => (
        <article className="minds-certificate-card" key={certificate.certificate_id}>
          <div className="minds-certificate-card-brand"><BrainCircuit size={18} /><span>KRYPTON MINDS</span><Award size={19} /></div>
          <div className="minds-certificate-card-kicker">{t('minds.certificateTitle')}</div>
          <h3>{certificate.course_title}</h3>
          <div className="minds-certificate-card-meta">
            <span><strong>{certificate.score}%</strong> {t('minds.score')}</span>
            <span>{formatDate(certificate.completed_at)}</span>
          </div>
          <div className="minds-certificate-card-id">ID · {certificate.certificate_id}</div>
        </article>
      ))}</div>}
  </>;
}

function GenerateMindsCourseDialog({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    const form = new FormData(event.currentTarget);
    try {
      await api('/minds/generate/', {
        method: 'POST',
        body: jsonBody({ topic: form.get('topic') }),
      });
      onCreated();
    } catch (result: unknown) {
      setError(errorMessage(result));
    } finally {
      setBusy(false);
    }
  };
  return <Modal title={t('minds.generateTitle')} onClose={onClose}>
    <form className="dialog-form minds-generate-form" onSubmit={submit}>
      <div className="minds-modal-intro"><BrainCircuit size={22} /><p>{t('minds.generateIntro')}</p></div>
      <Field label={t('minds.topic')} name="topic" placeholder={t('minds.topicPlaceholder')} required multiline />
      {error && <div className="form-message">{error}</div>}
      <div className="modal-actions"><button type="button" className="button button-secondary" onClick={onClose}>{t('common.cancel')}</button><button className="button button-primary" disabled={busy}>{busy ? <><span className="button-spinner" />{t('minds.generating')}</> : <><Sparkles size={15} />{t('minds.generateCourse')}</>}</button></div>
    </form>
  </Modal>;
}

function MindsCourseDialog({ course, user, onClose }: { course: MindsCourse; user: User; onClose: () => void }) {
  const { t } = useTranslation();
  const [details, setDetails] = useState<MindsCourseDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedLessonId, setSelectedLessonId] = useState<number | null>(null);
  const [readLessonIds, setReadLessonIds] = useState<Set<number>>(() => new Set());
  const [quizStarted, setQuizStarted] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [result, setResult] = useState<QuizResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState(600);
  const [timeExpired, setTimeExpired] = useState(false);

  useEffect(() => {
    let active = true;
    api<MindsCourseDetail>(`/minds/courses/${course.id}/`)
      .then((data) => { if (active) setDetails(data); })
      .catch((reason: unknown) => { if (active) setError(errorMessage(reason)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [course.id]);

  const submitQuiz = async (event?: FormEvent<HTMLFormElement>, automatic = false) => {
    event?.preventDefault();
    if (!details) return;
    if (!automatic && details.questions.some((question) => !answers[String(question.id)])) {
      setError(t('minds.answerAll'));
      return;
    }
    setSubmitting(true);
    setError('');
    setResult(null);
    try {
      const quizResult = await api<QuizResult>(`/minds/courses/${course.id}/submit-quiz/`, {
        method: 'POST',
        body: jsonBody({ answers }),
      });
      setResult(quizResult);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    if (!quizStarted || result || submitting) return;
    let timer = 0;
    timer = window.setInterval(() => {
      setRemainingSeconds((seconds) => {
        if (seconds <= 1) {
          window.clearInterval(timer);
          return 0;
        }
        return seconds - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [quizStarted, result, submitting]);

  useEffect(() => {
    if (!quizStarted || remainingSeconds !== 0 || timeExpired || result || submitting) return;
    setTimeExpired(true);
    void submitQuiz(undefined, true);
  }, [quizStarted, remainingSeconds, timeExpired, result, submitting]);

  const startQuiz = () => {
    setAnswers({});
    setError('');
    setResult(null);
    setRemainingSeconds(600);
    setTimeExpired(false);
    setQuizStarted(true);
  };
  const retryQuiz = () => {
    setAnswers({});
    setError('');
    setResult(null);
    setRemainingSeconds(600);
    setTimeExpired(false);
  };

  const studentName = [user.first_name, user.last_name].filter(Boolean).join(' ') || user.username;
  const lessons = details?.lessons.slice().sort((a, b) => a.order - b.order) || [];
  const allLessonsRead = lessons.length > 0 && lessons.every((lesson) => readLessonIds.has(lesson.id));
  const selectedLesson = lessons.find((lesson) => lesson.id === selectedLessonId);
  const timerLabel = `${String(Math.floor(remainingSeconds / 60)).padStart(2, '0')}:${String(remainingSeconds % 60).padStart(2, '0')}`;

  return <Modal title={details?.title || course.title} onClose={onClose} wide>
    {loading ? <Loading /> : error && !details ? <ErrorBox message={error} /> : details && <div className="minds-course-modal">
      <div className="minds-course-modal-intro"><span className="eyebrow">{t('minds.courseEyebrow')}</span><p>{details.description}</p></div>
      {result?.passed ? <div className="minds-certificate">
        <div className="minds-certificate-inner">
          <div className="minds-certificate-brand"><BrainCircuit size={21} /><span>KRYPTON MINDS</span></div>
          <div className="minds-certificate-kicker">{t('minds.certificateTitle')}</div>
          <h2>{t('minds.certificateTitle')}</h2>
          <p className="minds-certificate-award">{t('minds.presentedTo')}</p>
          <div className="minds-certificate-student">{studentName}</div>
          <p className="minds-certificate-copy">{t('minds.completedCourse')}</p>
          <div className="minds-certificate-course">{details.title}</div>
          <div className="minds-certificate-score">{t('minds.finalScore')} <strong>{result.score}%</strong></div>
          <div className="minds-certificate-id">{t('minds.certificateId')} · {result.certificate_id}</div>
          <div className="minds-certificate-seal"><Award size={23} /><span>{t('minds.verified')}</span></div>
        </div>
      </div> : <form className="minds-course-content" onSubmit={(event) => { void submitQuiz(event, timeExpired); }}>
        {!quizStarted ? <>
          <div className="minds-reading-layout">
            <section className="minds-reading-sidebar">
              <div className="minds-modal-section-title"><BookOpen size={17} /><div><h3>{t('minds.lessons')}</h3><span>{t('minds.readCount', { read: readLessonIds.size, total: lessons.length })}</span></div></div>
              <nav className="minds-lesson-list" aria-label={t('minds.courseLessons')}>
                {lessons.map((lesson, index) => (
                  <button
                    className={`minds-lesson-link ${selectedLessonId === lesson.id ? 'selected' : ''}`}
                    key={lesson.id}
                    type="button"
                    onClick={() => {
                      setSelectedLessonId(lesson.id);
                      setReadLessonIds((current) => new Set(current).add(lesson.id));
                    }}
                  >
                    <span className="minds-lesson-number">{String(index + 1).padStart(2, '0')}</span>
                    <span className="minds-lesson-link-title">{lesson.title}</span>
                    {readLessonIds.has(lesson.id) && <CheckCircle2 className="minds-lesson-read" size={17} aria-label={t('minds.lessonRead')} />}
                  </button>
                ))}
              </nav>
              <div className="minds-reading-progress" aria-live="polite">
                <span>{t('minds.readProgress', { read: readLessonIds.size, total: lessons.length })}</span>
                <div><span style={{ width: `${lessons.length ? (readLessonIds.size / lessons.length) * 100 : 0}%` }} /></div>
              </div>
            </section>
            <section className="minds-reading-panel" aria-live="polite">
              {selectedLesson ? <>
                <span className="eyebrow">{t('minds.lessonNumber', { number: String(lessons.findIndex((lesson) => lesson.id === selectedLesson.id) + 1).padStart(2, '0') })}</span>
                <h3>{selectedLesson.title}</h3>
                <div className="minds-reading-text">{selectedLesson.content}</div>
              </> : <div className="minds-reading-empty"><BookOpen size={24} /><p>{t('minds.selectLesson')}</p></div>}
            </section>
          </div>
          <div className="minds-reading-actions">
            <span>{allLessonsRead ? t('minds.allLessonsRead') : t('minds.readAllToUnlock')}</span>
            <button className="button button-primary" type="button" disabled={!allLessonsRead} onClick={startQuiz}>
              <CheckCircle2 size={15} />{t('minds.startQuiz')}<ArrowRight size={15} />
            </button>
          </div>
        </> : <>
          <section className="minds-quiz">
            <div className="minds-quiz-heading">
              <div className="minds-modal-section-title"><CheckCircle2 size={17} /><div><h3>{t('minds.quizTitle')}</h3><span>{t('minds.passThreshold')}</span></div></div>
              <div className={`minds-quiz-timer ${remainingSeconds <= 60 ? 'urgent' : ''}`} role="timer" aria-label={`Temps restant : ${timerLabel}`}>
                <span>{t('minds.minutesRemaining')}</span><strong>{timerLabel}</strong>
              </div>
            </div>
            {timeExpired && <div className="minds-quiz-timeout" role="status">{t('minds.timeExpired')}</div>}
            {details.questions.map((question, index) => {
              const options: [string, string][] = [
                ['A', question.option_a], ['B', question.option_b],
                ['C', question.option_c], ['D', question.option_d],
              ];
              return <fieldset className="minds-question" key={question.id}>
                <legend><span>{String(index + 1).padStart(2, '0')}</span>{question.question_text}</legend>
                <div className="minds-options">{options.map(([option, label]) => (
                  <label className={`minds-option ${answers[String(question.id)] === option ? 'selected' : ''}`} key={option}>
                    <input
                      type="radio"
                      name={`question-${question.id}`}
                      value={option}
                      checked={answers[String(question.id)] === option}
                      disabled={submitting || Boolean(result) || timeExpired}
                      onChange={() => setAnswers((current) => ({ ...current, [String(question.id)]: option }))}
                    />
                    <span className="minds-option-letter">{option}</span><span>{label}</span>
                  </label>
                ))}</div>
              </fieldset>;
            })}
            {error && <div className="minds-quiz-error" role="alert">{error}</div>}
            {result && !result.passed && <>
              <div className="minds-quiz-error" role="alert">{t('minds.quizFailed', { score: result.score })}</div>
              <button className="button button-secondary minds-retry-quiz" type="button" onClick={retryQuiz}>{t('minds.retryQuiz')}</button>
            </>}
            {!result && <button className="button button-primary minds-submit-quiz" disabled={submitting || details.questions.length === 0} type="submit">
              {submitting ? t('minds.grading') : timeExpired && error ? t('minds.resubmitQuiz') : t('minds.submitQuiz')}<ArrowRight size={15} />
            </button>}
          </section>
        </>}
      </form>}
    </div>}
  </Modal>;
}

function AiPage({ user, notify }: { user: User; notify: (message: string) => void }) {
  const [tab, setTab] = useState<'lab' | 'alert'>('lab');
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState<{ ollama_available: boolean; model: string } | null>(null);
  useEffect(() => { api<{ ollama_available: boolean; model: string }>('/ai/status/').then(setStatus).catch(() => setStatus({ ollama_available: false, model: '—' })); }, []);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true); setError(''); setResult(null);
    const form = new FormData(event.currentTarget);
    const payload = tab === 'lab'
      ? { topic: form.get('topic'), difficulty: form.get('difficulty'), audience: form.get('audience'), constraints: form.get('constraints'), save: form.get('save') === 'on' }
      : { alert_type: form.get('alert_type'), initial_severity: form.get('initial_severity'), source: form.get('source'), target: form.get('target'), events: String(form.get('events') || '').split('\n').filter(Boolean) };
    try { setResult(await api<Record<string, unknown>>(tab === 'lab' ? '/ai/generate-lab/' : '/ai/analyze-alert/', { method: 'POST', body: jsonBody(payload) })); if (tab === 'lab' && payload.save) notify('Laboratoire généré et enregistré comme brouillon.'); }
    catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(false); }
  };
  if (!isStaff(user)) return <><PageHeader eyebrow="AGENT DE SÉCURITÉ" title="KRAKEN" description="Outils IA réservés aux formateurs et aux administrateurs." /><div className="access-denied"><LockKeyhole size={24} /><h3>Accès réservé à l’équipe pédagogique</h3><p>La génération de laboratoires et l’analyse d’alertes sont disponibles pour les formateurs et les administrateurs.</p></div></>;
  return <>
    <PageHeader eyebrow="AGENT DE SÉCURITÉ" title="KRAKEN" description="Agent IA KRYPTON pour la création pédagogique et l’analyse des alertes." />
    <div className={`ai-status ${status?.ollama_available ? 'online' : status ? 'offline' : ''}`}><span className="status-dot" /><span>{status ? status.ollama_available ? `Ollama connecté · ${status.model}` : 'Ollama indisponible — vérifiez que le service est démarré.' : 'Vérification du service Ollama…'}</span><Bot size={17} /></div>
    <div className="ai-workspace"><section className="panel ai-form-panel"><div className="ai-tabs"><button className={tab === 'lab' ? 'selected' : ''} onClick={() => { setTab('lab'); setResult(null); setError(''); }}><FlaskConical size={16} />Générer un lab</button><button className={tab === 'alert' ? 'selected' : ''} onClick={() => { setTab('alert'); setResult(null); setError(''); }}><Radar size={16} />Analyser une alerte</button></div><div className="ai-form-intro"><span className="ai-spark"><Sparkles size={18} /></span><div><h3>{tab === 'lab' ? 'Concepteur pédagogique' : 'Analyste SOC'}</h3><p>{tab === 'lab' ? 'Décrivez le sujet, l’IA prépare un scénario de laboratoire complet.' : 'Fournissez les signaux observés pour obtenir une analyse structurée.'}</p></div></div>
      <form className="dialog-form" onSubmit={submit}>{tab === 'lab' ? <><Field label="Sujet du laboratoire" name="topic" placeholder="Ex. Sécuriser une API contre les injections" required multiline /><div className="form-grid"><SelectField label="Difficulté" name="difficulty" options={[['EASY','Facile'],['MEDIUM','Moyen'],['HARD','Difficile']]} /><Field label="Public cible" name="audience" defaultValue="étudiants débutants" /></div><Field label="Contraintes supplémentaires" name="constraints" placeholder="Outils imposés, durée, contexte…" /><label className="checkbox-field"><input name="save" type="checkbox" /><span>Enregistrer le laboratoire généré comme brouillon</span></label></> : <><Field label="Type d’alerte" name="alert_type" required placeholder="Ex. Tentatives de connexion multiples" /><div className="form-grid"><SelectField label="Sévérité initiale" name="initial_severity" options={[['LOW','Basse'],['MEDIUM','Moyenne'],['HIGH','Haute'],['CRITICAL','Critique']]} /><Field label="Adresse source" name="source" placeholder="10.0.0.15" required /></div><Field label="Cible / actif" name="target" placeholder="Serveur web" required /><Field label="Événements observés (un par ligne)" name="events" multiline placeholder="Détails des événements…" /></>}
        {error && <div className="form-message">{error}</div>}<button className="button button-primary ai-submit" disabled={busy || status?.ollama_available === false}>{busy ? <><span className="button-spinner" />Analyse en cours…</> : <><Sparkles size={16} />{tab === 'lab' ? 'Générer le laboratoire' : 'Analyser l’alerte'}<ArrowRight size={15} /></>}</button></form>
      </section><section className="panel ai-result-panel"><div className="panel-heading"><div><div className="eyebrow">SORTIE DU MODÈLE</div><h3>Résultat</h3></div><span className="result-live"><span className="status-dot" />LIVE</span></div>{result ? <ResultView result={result} /> : <div className="result-empty"><div className="result-empty-icon"><Bot size={27} /></div><h3>En attente d’analyse</h3><p>Configurez les paramètres puis lancez une génération. Le résultat s’affichera ici.</p><div className="result-decoration"><span /><span /><span /></div></div>}</section></div>
  </>;
}

function ResultView({ result }: { result: Record<string, unknown> }) {
  const entries = Object.entries(result).filter(([, value]) => value !== null && value !== undefined);
  return <div className="result-output">{entries.map(([key, value]) => <div className="result-field" key={key}><div className="eyebrow">{key.replace(/_/g, ' ')}</div><p className="preserve-lines">{Array.isArray(value) ? value.join('\n• ') : typeof value === 'object' ? JSON.stringify(value, null, 2) : String(value)}</p></div>)}</div>;
}

function AnalyticsPage() {
  const { t } = useTranslation();
  const resource = useResource<AnalyticsStats>('/analytics/dashboard/', {
    total_students: 0,
    total_labs_completed: 0,
    total_ctfs_solved: 0,
    total_vulns_resolved: 0,
    top_students: [],
    competition: { red_team: 0, blue_team: 0 },
  });
  const stats = resource.data;

  return <>
    <PageHeader eyebrow={t('analytics.eyebrow')} title={t('analytics.title')} description={t('analytics.description')} />
    <ErrorBox message={resource.error} />
    {resource.loading ? <Loading /> : <>
      <div className="stats-grid analytics-stats-grid">
        <StatCard label={t('analytics.students')} value={stats.total_students} detail={t('analytics.studentAccounts')} icon={Users} tone="blue" trend={t('analytics.community')} />
        <StatCard label={t('analytics.labsCompleted')} value={stats.total_labs_completed} detail={t('analytics.resolvedSessions')} icon={FlaskConical} tone="amber" trend={t('analytics.practice')} />
        <StatCard label={t('analytics.ctfSolved')} value={stats.total_ctfs_solved} detail={t('analytics.validatedChallenges')} icon={Flag} tone="red" trend={t('analytics.redTeam')} />
        <StatCard label={t('analytics.vulnerabilitiesResolved')} value={stats.total_vulns_resolved} detail={t('analytics.resolvedStatus')} icon={ShieldCheck} tone="blue" trend={t('analytics.blueTeam')} />
      </div>
      <section className="competition-panel">
        <div className="panel-heading"><div><div className="eyebrow">{t('analytics.competition')}</div><h3>{t('analytics.scoreboard')}</h3></div><BarChart3 size={19} className="heading-accent" /></div>
        <div className="competition-scoreboard">
          <article className="competition-team red-team">
            <div className="competition-team-heading"><span className="competition-team-icon"><Flag size={19} /></span><span>{t('analytics.redTeam').toUpperCase()}</span></div>
            <strong>{stats.competition.red_team.toLocaleString()}</strong>
            <span className="competition-team-unit">{t('analytics.ctfPoints')}</span>
          </article>
          <div className="competition-vs">VS</div>
          <article className="competition-team blue-team">
            <div className="competition-team-heading"><span className="competition-team-icon"><ShieldCheck size={19} /></span><span>{t('analytics.blueTeam').toUpperCase()}</span></div>
            <strong>{stats.competition.blue_team.toLocaleString()}</strong>
            <span className="competition-team-unit">{t('analytics.incidentsResolved')}</span>
          </article>
        </div>
      </section>
      <section className="panel analytics-leaderboard">
        <div className="panel-heading"><div><div className="eyebrow">{t('analytics.hallOfFame')}</div><h3>{t('analytics.topStudents')}</h3></div><Award className="heading-accent" size={19} /></div>
        {stats.top_students.length === 0
          ? <Empty icon={Award} title={t('analytics.noScore')} description={t('analytics.noScoreDescription')} />
          : <div className="leaderboard-list">{stats.top_students.map((student) => (
            <div className={`leaderboard-entry ${student.rank === 1 ? 'top-rank' : ''}`} key={student.rank}>
              <span className={`rank-number rank-${student.rank}`}>{student.rank === 1 ? <Award size={15} /> : `0${student.rank}`}</span>
              <div className="avatar avatar-small">{student.username.slice(0, 2).toUpperCase()}</div>
              <strong>{student.username}</strong>
              <span className="leader-score">{student.score}<small> pts</small></span>
            </div>
          ))}</div>}
      </section>
    </>}
  </>;
}

function WarRoomPage({ notify }: { notify: (message: string) => void }) {
  const { t } = useTranslation();
  const sessionsResource = useResource<CompetitionSession[]>('/competitions/sessions/', []);
  const [selectedSessionId, setSelectedSessionId] = useState<number | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [assignError, setAssignError] = useState('');
  const [assigning, setAssigning] = useState(false);
  const sessions = asList(sessionsResource.data);
  const selectedSession = sessions.find((session) => session.id === selectedSessionId);
  const rosterResource = useResource<CompetitionRoster>(
    selectedSessionId ? `/competitions/${selectedSessionId}/assignments/` : '',
    { students: [], assignments: [] },
    selectedSessionId !== null,
  );
  const scoreboardResource = useResource<CompetitionScoreboard>(
    selectedSessionId ? `/competitions/${selectedSessionId}/scoreboard/` : '',
    { red_team_total: 0, blue_team_total: 0, top_red_players: [], top_blue_players: [] },
    selectedSessionId !== null,
  );

  useEffect(() => {
    if (selectedSessionId === null && sessions.length > 0) {
      setSelectedSessionId(sessions[0].id);
    } else if (!sessionsResource.loading && selectedSessionId !== null && !sessions.some((session) => session.id === selectedSessionId)) {
      setSelectedSessionId(sessions[0]?.id ?? null);
    }
  }, [sessions, selectedSessionId, sessionsResource.loading]);

  useEffect(() => {
    if (selectedSessionId === null) return;
    const timer = window.setInterval(() => scoreboardResource.reload(), 5000);
    return () => window.clearInterval(timer);
  }, [selectedSessionId, scoreboardResource.reload]);

  const assignStudent = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (selectedSessionId === null) return;
    const formElement = event.currentTarget;
    setAssigning(true);
    setAssignError('');
    const form = new FormData(formElement);
    try {
      await api(`/competitions/${selectedSessionId}/assignments/`, {
        method: 'POST',
        body: jsonBody({
          user_id: Number(form.get('user_id')),
          team: form.get('team'),
        }),
      });
      formElement.reset();
      rosterResource.reload();
      scoreboardResource.reload();
      notify(t('warZone.assigned'));
    } catch (reason: unknown) {
      setAssignError(errorMessage(reason));
    } finally {
      setAssigning(false);
    }
  };

  const scoreboard = scoreboardResource.data;
  return <>
    <PageHeader
      eyebrow={t('warZone.eyebrow')}
      title={t('warZone.title')}
      description={t('warZone.description')}
      action={<button className="button button-primary" onClick={() => setCreateOpen(true)}><Plus size={16} />{t('warZone.createSession')}</button>}
    />
    <ErrorBox message={sessionsResource.error} />
    {sessionsResource.loading ? <Loading /> : sessions.length === 0 ? <section className="war-room-empty panel">
      <Swords size={28} />
      <h2>{t('warZone.emptyTitle')}</h2>
      <p>{t('warZone.emptyDescription')}</p>
      <button className="button button-primary" onClick={() => setCreateOpen(true)}><Plus size={15} />{t('warZone.createSession')}</button>
    </section> : <>
      <section className="war-room-toolbar panel">
        <label className="field">
          <span>{t('warZone.activeSession')}</span>
          <select value={selectedSessionId ?? ''} onChange={(event) => setSelectedSessionId(Number(event.target.value))}>
            {sessions.map((session) => <option value={session.id} key={session.id}>{session.title}{session.is_active ? ' · ACTIVE' : ''}</option>)}
          </select>
        </label>
        {selectedSession && <div className="war-room-session-dates">
          <span><strong>{t('warZone.start')}</strong>{formatDateTime(selectedSession.start_time)}</span>
          <span><strong>{t('warZone.end')}</strong>{formatDateTime(selectedSession.end_time)}</span>
          <span className={`status-tag ${selectedSession.is_active ? 'published' : 'draft'}`}>{selectedSession.is_active ? 'ACTIVE' : 'INACTIVE'}</span>
        </div>}
      </section>

      <ErrorBox message={rosterResource.error || assignError} />
      <section className="war-room-assignment panel">
        <div className="panel-heading">
          <div><div className="eyebrow">{t('warZone.teamRoster')}</div><h3>{t('warZone.assignStudents')}</h3></div>
          <Users size={18} className="heading-accent" />
        </div>
        {rosterResource.loading ? <Loading /> : rosterResource.data.students.length === 0
          ? <Empty icon={Users} title={t('warZone.noStudents')} description={t('warZone.noStudentsDescription')} />
          : <form className="war-room-assignment-form" onSubmit={(event) => void assignStudent(event)}>
            <label className="field">
              <span>{t('warZone.student')}</span>
              <select name="user_id" required defaultValue="">
                <option value="" disabled>{t('warZone.selectStudent')}</option>
                {rosterResource.data.students.map((student) => <option value={student.id} key={student.id}>{student.username}</option>)}
              </select>
            </label>
            <label className="field">
              <span>{t('warZone.team')}</span>
              <select name="team" defaultValue="RED">
                <option value="RED">{t('warZone.redTeam')}</option>
                <option value="BLUE">{t('warZone.blueTeam')}</option>
              </select>
            </label>
            <button className="button button-primary" disabled={assigning}>{assigning ? t('warZone.saving') : t('warZone.assign')}<ArrowRight size={14} /></button>
          </form>}
        <div className="war-room-rosters">
          <TeamRoster title={t('warZone.redTeam')} team="RED" assignments={rosterResource.data.assignments} />
          <TeamRoster title={t('warZone.blueTeam')} team="BLUE" assignments={rosterResource.data.assignments} />
        </div>
      </section>

      <section className="war-room-scoreboard panel">
        <div className="panel-heading">
          <div><div className="eyebrow">{t('warZone.liveScoreboard')}</div><h3>{selectedSession?.title || t('warZone.scoreboard')}</h3></div>
          <button className="icon-button" title={t('warZone.refreshScore')} onClick={scoreboardResource.reload}><RefreshCw size={16} /></button>
        </div>
        {scoreboardResource.error && <ErrorBox message={scoreboardResource.error} />}
        {scoreboardResource.loading ? <Loading /> : <div className="war-room-score-grid">
          <TeamScoreCard
            team="RED"
            total={scoreboard.red_team_total}
            players={scoreboard.top_red_players}
          />
          <div className="competition-vs">VS</div>
          <TeamScoreCard
            team="BLUE"
            total={scoreboard.blue_team_total}
            players={scoreboard.top_blue_players}
          />
        </div>}
      </section>
    </>}
    {createOpen && <CompetitionSessionDialog
      onClose={() => setCreateOpen(false)}
      onCreated={(session) => {
        sessionsResource.reload();
        setSelectedSessionId(session.id);
        setCreateOpen(false);
        notify(t('warZone.sessionCreated'));
      }}
    />}
  </>;
}

function TeamRoster({ title, team, assignments }: { title: string; team: 'RED' | 'BLUE'; assignments: CompetitionAssignment[] }) {
  const { t } = useTranslation();
  const players = assignments.filter((assignment) => assignment.team === team);
  return <section className={`war-room-roster ${team === 'RED' ? 'red-team' : 'blue-team'}`}>
    <h4>{title}<span>{players.length}</span></h4>
    {players.length === 0 ? <p>{t('warZone.noPlayers')}</p> : <ul>{players.map((player) => <li key={player.user_id}><span>{player.username}</span><CheckCircle2 size={14} /></li>)}</ul>}
  </section>;
}

function TeamScoreCard({ team, total, players }: { team: 'RED' | 'BLUE'; total: number; players: { username: string; points: number }[] }) {
  const { t } = useTranslation();
  const red = team === 'RED';
  return <article className={`war-room-team-score ${red ? 'red-team' : 'blue-team'}`}>
    <div className="war-room-team-title"><span>{red ? <Swords size={18} /> : <ShieldCheck size={18} />}</span>{red ? t('warZone.redTeam') : t('warZone.blueTeam')}</div>
    <strong className="war-room-team-total">{total.toLocaleString()}</strong>
    <span className="war-room-team-caption">{t('warZone.totalPoints')}</span>
    <div className="war-room-player-list">
      {players.length === 0 ? <p>{t('warZone.noScore')}</p> : players.map((player, index) => (
        <div className="war-room-player-row" key={player.username}><span>{String(index + 1).padStart(2, '0')} · {player.username}</span><strong>{player.points} pts</strong></div>
      ))}
    </div>
  </article>;
}

function CompetitionSessionDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (session: CompetitionSession) => void }) {
  const { t } = useTranslation();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const createSession = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    const form = new FormData(event.currentTarget);
    try {
      const session = await api<CompetitionSession>('/competitions/sessions/', {
        method: 'POST',
        body: jsonBody({
          title: form.get('title'),
          start_time: new Date(String(form.get('start_time'))).toISOString(),
          end_time: new Date(String(form.get('end_time'))).toISOString(),
          is_active: form.get('is_active') === 'on',
        }),
      });
      onCreated(session);
    } catch (reason: unknown) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  };

  return <Modal title={t('warZone.createSession')} onClose={onClose}>
    <form className="dialog-form" onSubmit={(event) => void createSession(event)}>
      <Field label={t('warZone.sessionTitle')} name="title" placeholder={t('warZone.sessionPlaceholder')} required />
      <div className="form-grid">
        <Field label={t('warZone.start')} name="start_time" type="datetime-local" required />
        <Field label={t('warZone.end')} name="end_time" type="datetime-local" required />
      </div>
      <label className="checkbox-field"><input type="checkbox" name="is_active" defaultChecked /><span>{t('warZone.activateSession')}</span></label>
      {error && <div className="form-message" role="alert">{error}</div>}
      <div className="modal-actions">
        <button type="button" className="button button-secondary" onClick={onClose}>{t('common.cancel')}</button>
        <button className="button button-primary" disabled={busy}>{busy ? t('warZone.creating') : t('warZone.createSession')}<Plus size={15} /></button>
      </div>
    </form>
  </Modal>;
}

function UsersPage({ user, notify }: { user: User; notify: (message: string) => void }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('TOUS');
  const resource = useResource<AdminUser[]>(`/accounts/users/${filter !== 'TOUS' ? `?role=${filter}` : ''}`, []);
  const users = asList(resource.data).filter((item) => `${item.username} ${item.email}`.toLowerCase().includes(query.toLowerCase()));
  const updateRole = async (id: number, role: string) => {
    try { await api(`/accounts/users/${id}/role/`, { method: 'PATCH', body: jsonBody({ role }) }); notify(t('users.roleUpdated')); resource.reload(); }
    catch (error) { notify(errorMessage(error)); }
  };
  const toggleActive = async (id: number) => {
    try { await api(`/accounts/users/${id}/toggle-active/`, { method: 'PATCH' }); notify(t('users.accountUpdated')); resource.reload(); }
    catch (error) { notify(errorMessage(error)); }
  };
  const deleteUser = async (item: AdminUser) => {
    if (!window.confirm(t('users.deleteConfirm', { username: item.username }))) return;
    try { await api(`/accounts/users/${item.id}/`, { method: 'DELETE', body: jsonBody({ confirm: true }) }); notify(t('users.deleted', { username: item.username })); resource.reload(); }
    catch (error) { notify(errorMessage(error)); }
  };
  return <>
    <PageHeader eyebrow={t('users.eyebrow')} title={t('sidebar.users')} description={t('users.description')} />
    <section className="panel table-panel"><div className="panel-heading"><div><div className="eyebrow">{t('users.directory')}</div><h3>{t('users.accounts')}</h3></div><span className="record-count">{t('users.accountCount', { count: users.length })}</span></div><div className="users-toolbar"><label className="search-field"><Search size={15} /><input placeholder={t('users.search')} value={query} onChange={(event) => setQuery(event.target.value)} /></label><select className="table-select" value={filter} onChange={(event) => setFilter(event.target.value)}><option value="TOUS">{t('users.allRoles')}</option><option value="STUDENT">{t('common.student')}</option><option value="TRAINER">{t('users.trainers')}</option><option value="ADMIN">{t('common.admin')}</option></select></div><ErrorBox message={resource.error} />{resource.loading ? <Loading /> : <div className="table-wrap"><table><thead><tr><th>{t('users.user')}</th><th>{t('users.role')}</th><th>{t('users.state')}</th><th>{t('users.joined')}</th><th>{t('users.actions')}</th></tr></thead><tbody>{users.map((item) => <tr key={item.id}><td><div className="user-cell"><div className="avatar avatar-small">{item.username.slice(0, 2).toUpperCase()}</div><div><strong>{item.username}</strong><span className="cell-secondary">{item.email}</span></div></div></td><td><select className="table-select role-select" disabled={item.id === user.id} value={item.role} onChange={(event) => void updateRole(item.id, event.target.value)}><option value="STUDENT">{t('common.student')}</option><option value="TRAINER">{t('users.trainers')}</option><option value="ADMIN">{t('common.admin')}</option></select></td><td><span className={`status-tag ${item.is_active ? 'published' : 'closed'}`}>{item.is_active ? t('users.active') : t('users.disabled')}</span></td><td>{formatDate(item.date_joined)}</td><td><div className="row-actions"><button className="button button-small button-secondary" disabled={item.id === user.id} onClick={() => void toggleActive(item.id)}>{item.is_active ? t('users.disable') : t('users.activate')}</button><button className="button button-small button-secondary delete-user-button" disabled={item.id === user.id} onClick={() => void deleteUser(item)}>{t('users.delete')}</button></div></td></tr>)}</tbody></table></div>}</section>
  </>;
}

function PageHeader({ eyebrow, title, description, action }: { eyebrow: string; title: string; description: string; action?: ReactNode }) {
  const { t } = useTranslation();
  return <div className="page-header"><div><div className="eyebrow"><span className="eyebrow-line" />{t(`text.${eyebrow}`, { defaultValue: eyebrow })}</div><h1>{t(`text.${title}`, { defaultValue: title })}</h1><p>{t(`text.${description}`, { defaultValue: description })}</p></div>{action && <div className="page-header-action">{action}</div>}</div>;
}

function StatCard({ label, value, detail, icon: Icon, tone, trend }: { label: string; value: ReactNode; detail: string; icon: LucideIcon; tone: string; trend: string }) {
  const { t } = useTranslation();
  return <article className="stat-card"><div className="stat-card-top"><span className={`stat-icon ${tone}`}><Icon size={18} /></span><span className={`stat-indicator ${tone}`}><ArrowUpRight size={13} /></span></div><div className="stat-label">{t(`text.${label}`, { defaultValue: label })}</div><div className="stat-value">{value}</div><div className="stat-bottom"><span>{t(`text.${detail}`, { defaultValue: detail })}</span><span className="stat-divider" /><span>{t(`text.${trend}`, { defaultValue: trend })}</span></div><div className={`stat-accent ${tone}`} /></article>;
}

function QuickLink({ icon: Icon, title, subtitle, onClick }: { icon: LucideIcon; title: string; subtitle: string; onClick: () => void }) {
  const { t } = useTranslation();
  return <button className="quick-link" onClick={onClick}><span className="quick-icon"><Icon size={17} /></span><span className="quick-copy"><strong>{t(`text.${title}`, { defaultValue: title })}</strong><small>{t(`text.${subtitle}`, { defaultValue: subtitle })}</small></span><ArrowRight size={15} className="quick-arrow" /></button>;
}

function Field({ label, name, value, onChange, placeholder, type = 'text', required, autoComplete, defaultValue, minLength, maxLength, multiline }: { label: string; name?: string; value?: string; onChange?: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void; placeholder?: string; type?: string; required?: boolean; autoComplete?: string; defaultValue?: string; minLength?: number; maxLength?: number; multiline?: boolean }) {
  const { t } = useTranslation();
  return <label className="field"><span>{t(`fields.${label}`, { defaultValue: label })}{required && <i> *</i>}</span>{multiline ? <textarea name={name} value={value} onChange={onChange} placeholder={placeholder ? t(`fields.${placeholder}`, { defaultValue: placeholder }) : undefined} required={required} defaultValue={defaultValue} rows={3} /> : <input name={name} type={type} value={value} onChange={onChange} placeholder={placeholder ? t(`fields.${placeholder}`, { defaultValue: placeholder }) : undefined} required={required} autoComplete={autoComplete} defaultValue={defaultValue} minLength={minLength} maxLength={maxLength} />}</label>;
}

function SelectField({ label, name, options }: { label: string; name: string; options: [string, string][] }) {
  const { t } = useTranslation();
  return <label className="field"><span>{t(`fields.${label}`, { defaultValue: label })}</span><select name={name} defaultValue={options[0][0]}>{options.map(([value, name]) => <option value={value} key={value}>{t(`text.${name}`, { defaultValue: name })}</option>)}</select></label>;
}

function Modal({ title, children, onClose, wide }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  const { t } = useTranslation();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className={`modal-card ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>  <div className="modal-heading"><div><span className="eyebrow">{t('common.workspace')}</span><h2>{t(`text.${title}`, { defaultValue: title })}</h2></div><button className="icon-button" onClick={onClose} aria-label={t('common.close')}><X size={19} /></button></div>{children}</section></div>;
}

function Loading() {
  const { t } = useTranslation();
  return <div className="loading-state"><span className="loader" />{t('common.loading')}</div>;
}

function ErrorBox({ message }: { message: string }) {
  return message ? <div className="inline-warning error-warning"><AlertTriangle size={16} /><span>{message}</span></div> : null;
}

function Empty({ icon: Icon, title, description }: { icon: LucideIcon; title: string; description: string }) {
  const { t } = useTranslation();
  return <div className="empty-state"><span className="empty-icon"><Icon size={20} /></span><strong>{t(`text.${title}`, { defaultValue: title })}</strong><p>{t(`text.${description}`, { defaultValue: description })}</p></div>;
}

function SeverityBadge({ value }: { value: string }) {
  return <span className={`severity-badge ${severityTone(value)}`}><i />{severityName(value)}</span>;
}

function difficultyName(value: string) { return i18n.t(`values.difficulty.${value}`, { defaultValue: value }); }
function categoryName(value: string) { return i18n.t(`values.category.${value}`, { defaultValue: value }); }
function severityName(value: string) { return i18n.t(`values.severity.${value}`, { defaultValue: value }); }
function statusName(value: string) { return i18n.t(`values.status.${value}`, { defaultValue: value }); }
function severityTone(value: string) { return value.toLowerCase(); }
function difficultyTone(value: string) { return value.toLowerCase(); }
function formatDate(value: string) { return new Intl.DateTimeFormat(i18n.language, { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(value)); }
function formatDateTime(value: string) { return new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)); }
function initials(user: User) { return `${user.first_name?.[0] || user.username[0] || 'C'}${user.last_name?.[0] || user.username[1] || 'L'}`.toUpperCase(); }
function navName(id: PageId) { return i18n.t(`sidebar.${id === 'war-room' ? 'warZone' : id}`); }
function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null && !Array.isArray(value); }

export default App;
