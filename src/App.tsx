import { useCallback, useEffect, useState } from "react";
import { BrowserRouter, NavLink, Route, Routes, Navigate, useNavigate, useLocation } from "react-router-dom";
import { Plus, Search, Sun, Moon, Columns3, List, BarChart3, CalendarDays, MessageCircle, LogOut, Lock, Settings as Cog, Phone } from "lucide-react";
import { api, setUnauthorizedHandler, useApi } from "./api";
import { Ctx, type User, type Settings, type TeamMember } from "./store";
import { Avatar, Modal, ToastProvider, useToast } from "./ui";
import { LeadForm, RdvForm, CallForm } from "./forms";
import { LeadPanel } from "./LeadPanel";
import { WaModal } from "./WaSend";
import { Login, Setup } from "./pages/Auth";
import { Today } from "./pages/Today";
import { Messages } from "./pages/Messages";
import { Pipeline } from "./pages/Pipeline";
import { Leads } from "./pages/Leads";
import { Planning } from "./pages/Planning";
import { Stats } from "./pages/Stats";
import { SettingsPage } from "./pages/Settings";

function useTheme() {
  const [theme, setTheme] = useState<string>(() => { try { return localStorage.getItem("theme") || "dark"; } catch { return "dark"; } });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem("theme", theme); } catch {}
  }, [theme]);
  return [theme, setTheme] as const;
}

export default function App() {
  const [theme, setTheme] = useTheme();
  const [state, setState] = useState<{ loading: boolean; setupNeeded: boolean; user: User | null }>({ loading: true, setupNeeded: false, user: null });

  useEffect(() => {
    api("/api/auth/status").then((r) => setState({ loading: false, setupNeeded: r.setupNeeded, user: r.user })).catch(() => setState({ loading: false, setupNeeded: false, user: null }));
    setUnauthorizedHandler(() => setState((s) => ({ ...s, user: null })));
  }, []);

  const setUser = (u: User | null) => setState((s) => ({ ...s, user: u, setupNeeded: false }));

  return (
    <ToastProvider>
      <BrowserRouter>
        {state.loading ? null : !state.user ? (
          state.setupNeeded ? <Setup onDone={setUser} /> : <Login onDone={setUser} />
        ) : (
          <Shell user={state.user} setUser={setUser} theme={theme} setTheme={setTheme} />
        )}
      </BrowserRouter>
    </ToastProvider>
  );
}

function Shell({ user, setUser, theme, setTheme }: { user: User; setUser: (u: User | null) => void; theme: string; setTheme: (t: string) => void }) {
  const nav = useNavigate();
  const loc = useLocation();
  const toast = useToast();
  const [bump, setBump] = useState(0);
  const refresh = useCallback(() => setBump((b) => b + 1), []);
  const settingsQ = useApi<Settings>("/api/settings");
  const teamQ = useApi<TeamMember[]>(`/api/team?b=${bump}`);
  const pollQ = useApi<any>("/api/poll", 8000);
  const leadsCount = useApi<any>(`/api/leads?limit=1&b=${bump}`);
  const [openLeadId, setOpenLeadId] = useState<number | null>(null);
  const [leadModal, setLeadModal] = useState<any>(null);
  const [rdvModal, setRdvModal] = useState<any>(null);
  const [callModal, setCallModal] = useState<any>(null);
  const [pwd, setPwd] = useState(false);
  const [waLead, setWaLead] = useState<any>(null);

  // nouveaux messages -> rafraîchit les pages
  const [lastMsg, setLastMsg] = useState(0);
  useEffect(() => {
    const lm = pollQ.data?.last_message || 0;
    if (lastMsg && lm > lastMsg) refresh();
    setLastMsg(lm);
    document.title = pollQ.data?.unread ? `(${pollQ.data.unread}) Nour CRM` : "Nour CRM";
  }, [pollQ.data?.last_message, pollQ.data?.unread]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "n" || e.key === "N") { e.preventDefault(); setLeadModal({}); }
      if (e.key === "/") { e.preventDefault(); nav("/leads?focus=1"); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [nav]);

  if (!settingsQ.data) return null;

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    setUser(null);
  }

  const ctx = {
    user, setUser, settings: settingsQ.data, reloadSettings: settingsQ.reload, team: teamQ.data || [],
    poll: pollQ.data || { unread: 0, last_message: 0, nouveaux: 0 }, bump, refresh,
    openLead: (id: number) => setOpenLeadId(id),
    newLead: (prefill?: any) => setLeadModal(prefill || {}),
    newRdv: (prefill?: any) => setRdvModal(prefill || {}),
    editRdv: (rdv: any) => setRdvModal(rdv),
    newCall: (prefill?: any) => setCallModal(prefill || {}),
    whatsapp: (lead: any) => { if (settingsQ.data?.wa_connected) { setOpenLeadId(null); nav(`/messages/${lead.id}`); } else setWaLead(lead); },
  };
  const unread = pollQ.data?.unread || 0;
  const todayCount = pollQ.data?.nouveaux || 0;

  const links = [
    { to: "/", icon: Sun, label: "Aujourd'hui", pill: todayCount, end: true },
    { to: "/messages", icon: MessageCircle, label: settingsQ.data.wa_connected ? "Messages" : "WhatsApp", pill: unread },
    { to: "/pipeline", icon: Columns3, label: "Pipeline" },
    { to: "/leads", icon: List, label: "Leads", count: leadsCount.data?.total },
    { to: "/planning", icon: CalendarDays, label: "Planning" },
    { to: "/stats", icon: BarChart3, label: "Tableau de bord" },
  ];

  return (
    <Ctx.Provider value={ctx}>
      <div className="app">
        <aside className="sidebar">
          <div className="brand">
            <img src="/logo.png" alt="Nour" />
            <div><b>NOUR CRM</b><span>Dental Clinic · Fès</span></div>
          </div>
          <button className="btn gold block nav-btn-primary" onClick={() => setLeadModal({})}><Plus size={17} /> Nouveau lead <span className="kbd">N</span></button>
          <nav className="nav">
            <NavLink to="/leads?focus=1" className={() => ""}><Search size={18} /> Rechercher <span className="count"><span className="kbd">/</span></span></NavLink>
            <div style={{ height: 8 }} />
            {links.map((l) => (
              <NavLink key={l.to} to={l.to} end={l.end}>
                <l.icon size={18} /> {l.label}
                {l.pill ? <span className="pill">{l.pill}</span> : l.count !== undefined ? <span className="count">{l.count}</span> : null}
              </NavLink>
            ))}
            {user.role === "admin" && <NavLink to="/parametres"><Cog size={18} /> Paramètres</NavLink>}
          </nav>
          <div className="spacer" />
          <hr />
          <div className="theme-switch">
            <button className={theme === "light" ? "on" : ""} onClick={() => setTheme("light")}><Sun size={14} /> Clair</button>
            <button className={theme === "dark" ? "on" : ""} onClick={() => setTheme("dark")}><Moon size={14} /> Sombre</button>
          </div>
          <div className="me">
            <Avatar name={user.name} seed={user.id} />
            <div><b>{user.name}</b><span>{user.role === "admin" ? "Administrateur" : "Équipe"}</span></div>
          </div>
          <button className="side-link" onClick={() => setPwd(true)}><Lock size={17} /> Mot de passe</button>
          <button className="side-link" onClick={logout}><LogOut size={17} /> Se déconnecter</button>
        </aside>

        <main className="main">
          <Routes>
            <Route path="/" element={<Today />} />
            <Route path="/messages" element={<Messages />} />
            <Route path="/messages/:id" element={<Messages />} />
            <Route path="/pipeline" element={<Pipeline />} />
            <Route path="/leads" element={<Leads />} />
            <Route path="/planning" element={<Planning />} />
            <Route path="/stats" element={<Stats />} />
            <Route path="/parametres" element={user.role === "admin" ? <SettingsPage theme={theme} setTheme={setTheme} onLogout={logout} /> : <Navigate to="/" />} />
            <Route path="/compte" element={<SettingsPage theme={theme} setTheme={setTheme} onLogout={logout} accountOnly />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </main>

        <nav className="mobile-nav">
          {links.slice(0, 5).map((l) => (
            <NavLink key={l.to} to={l.to} end={l.end}><l.icon size={20} />{l.label.replace("Aujourd'hui", "Jour")}{l.pill ? <span className="pill">{l.pill}</span> : null}</NavLink>
          ))}
          <NavLink to={user.role === "admin" ? "/parametres" : "/compte"}><Cog size={20} />Plus</NavLink>
        </nav>

        {!loc.pathname.startsWith("/messages") && <button className="btn gold fab hide-m" onClick={() => setCallModal({})}><Phone size={18} /> Nouvel appel</button>}
      </div>

      {openLeadId && (
        <>
          <div className="overlay" onClick={() => setOpenLeadId(null)} />
          <div className="drawer card"><LeadPanel key={openLeadId} id={openLeadId} onClose={() => setOpenLeadId(null)} /></div>
        </>
      )}
      {leadModal && (
        <LeadForm initial={leadModal} onClose={() => setLeadModal(null)} onSaved={(l) => { setLeadModal(null); refresh(); if (!leadModal.id) setOpenLeadId(l.id); }} />
      )}
      {rdvModal && <RdvForm initial={rdvModal} onClose={() => setRdvModal(null)} onSaved={() => { setRdvModal(null); refresh(); }} />}
      {callModal && (
        <CallForm initial={callModal} onClose={() => setCallModal(null)} onSaved={(id, outcome) => {
          setCallModal(null); refresh();
          if (outcome === "RDV pris") api(`/api/leads/${id}`).then((r) => setRdvModal({ lead: r.lead }));
        }} />
      )}
      {waLead && <WaModal lead={waLead} onClose={() => setWaLead(null)} />}
      {pwd && <PasswordModal onClose={() => setPwd(false)} onDone={() => { setPwd(false); toast("Mot de passe modifié"); }} />}
    </Ctx.Provider>
  );
}

export function PasswordModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ current: "", next: "", confirm: "" });
  const [err, setErr] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (f.next !== f.confirm) return setErr("Les deux mots de passe ne correspondent pas");
    try { await api("/api/me/password", { body: f }); onDone(); } catch (e: any) { setErr(e.message); }
  }
  return (
    <Modal title="Changer mon mot de passe" onClose={onClose} width={420}>
      <form className="stack" onSubmit={submit}>
        <div className="field"><label>Mot de passe actuel</label><input className="input" type="password" autoComplete="current-password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} /></div>
        <div className="field"><label>Nouveau mot de passe (8 caractères min.)</label><input className="input" type="password" autoComplete="new-password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} /></div>
        <div className="field"><label>Confirmer</label><input className="input" type="password" autoComplete="new-password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} /></div>
        {err && <div className="err">{err}</div>}
        <button className="btn gold">Enregistrer</button>
      </form>
    </Modal>
  );
}
