import { useState } from "react";
import { api } from "../api";
import type { User } from "../store";

export function Login({ onDone }: { onDone: (u: User) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    try { onDone((await api("/api/auth/login", { body: { email, password } })).user); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <div className="auth">
      <div className="auth-card card">
        <img src="/logo.png" alt="Nour Dental & Aesthetic Clinic" />
        <h1>Espace équipe</h1>
        <div className="muted small">Leads, conversations WhatsApp et rendez-vous</div>
        <form className="stack" onSubmit={submit}>
          <div className="field"><label>Identifiant</label><input className="input" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus /></div>
          <div className="field"><label>Mot de passe</label><input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
          {err && <div className="err">{err}</div>}
          <button className="btn gold block" disabled={busy || !email || !password}>{busy ? "Connexion…" : "Se connecter"}</button>
          <div className="muted small" style={{ textAlign: "center" }}>Mot de passe oublié ? Demandez à l'administrateur de le réinitialiser.</div>
        </form>
      </div>
    </div>
  );
}

export function Setup({ onDone }: { onDone: (u: User) => void }) {
  const [f, setF] = useState({ name: "", email: "", password: "", confirm: "" });
  const [err, setErr] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (f.password !== f.confirm) return setErr("Les deux mots de passe ne correspondent pas");
    try { onDone((await api("/api/auth/setup", { body: f })).user); } catch (e: any) { setErr(e.message); }
  }
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  return (
    <div className="auth">
      <div className="auth-card card">
        <img src="/logo.png" alt="Nour Dental & Aesthetic Clinic" />
        <h1>Première connexion</h1>
        <div className="muted small">Créez le compte administrateur. Vous pourrez ensuite ajouter les comptes de l'équipe.</div>
        <form className="stack" onSubmit={submit}>
          <div className="field"><label>Votre nom</label><input className="input" value={f.name} onChange={set("name")} autoFocus /></div>
          <div className="field"><label>Identifiant (e-mail ou pseudo)</label><input className="input" autoComplete="username" value={f.email} onChange={set("email")} /></div>
          <div className="field"><label>Mot de passe (8 caractères min.)</label><input className="input" type="password" autoComplete="new-password" value={f.password} onChange={set("password")} /></div>
          <div className="field"><label>Confirmer le mot de passe</label><input className="input" type="password" autoComplete="new-password" value={f.confirm} onChange={set("confirm")} /></div>
          {err && <div className="err">{err}</div>}
          <button className="btn gold block">Créer le compte administrateur</button>
        </form>
      </div>
    </div>
  );
}
