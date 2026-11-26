import { useEffect, useState } from "react";
import { Users, MessageCircle, Globe, Megaphone, ListChecks, UserCog, Plus, KeyRound, CheckCircle2, AlertTriangle, Trash2, Sun, Moon, LogOut, Lock, Wand2 } from "lucide-react";
import { api, useApi } from "../api";
import { useApp } from "../store";
import { Avatar, Badge, CopyField, Modal, useToast } from "../ui";
import { PasswordModal } from "../App";
import { fmtDate, relTime } from "../lib";

const genPassword = () => {
  const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const a = new Uint32Array(12);
  crypto.getRandomValues(a);
  return Array.from(a, (n) => chars[n % chars.length]).join("");
};

// ---------------- Équipe ----------------
function UserModal({ user, onClose, onSaved }: { user?: any; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const editing = !!user?.id;
  const [f, setF] = useState({ name: user?.name || "", email: user?.email || "", password: "", role: user?.role || "agent", active: user?.active ?? true });
  const [err, setErr] = useState("");
  const [shown, setShown] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    try {
      const body: any = { ...f };
      if (editing && !body.password) delete body.password;
      if (editing) await api(`/api/users/${user.id}`, { method: "PATCH", body }); else await api("/api/users", { body });
      toast(editing ? "Compte mis à jour" : "Compte créé");
      onSaved();
    } catch (e: any) { setErr(e.message); }
  }
  return (
    <Modal title={editing ? `Modifier ${user.name}` : "Nouveau compte"} onClose={onClose} width={460}>
      <form className="stack" onSubmit={submit}>
        <div className="field"><label>Nom affiché</label><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus placeholder="Ex. Salma (accueil)" /></div>
        <div className="field"><label>Identifiant de connexion</label><input className="input" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="salma ou salma@nourdentalclinic.com" autoComplete="off" /></div>
        <div className="field">
          <label>{editing ? "Nouveau mot de passe (laisser vide pour ne pas changer)" : "Mot de passe (8 caractères min.)"}</label>
          <div className="row">
            <input className="input" type={shown ? "text" : "password"} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete="new-password" />
            <button type="button" className="btn" onClick={() => { setF({ ...f, password: genPassword() }); setShown(true); }} title="Générer"><Wand2 size={15} /> Générer</button>
          </div>
          {shown && f.password && <div className="help">Notez-le et transmettez-le à la personne : il ne sera plus affiché ensuite.</div>}
        </div>
        <div className="field"><label>Rôle</label>
          <div className="tabs">
            <button type="button" className={f.role === "agent" ? "on" : ""} onClick={() => setF({ ...f, role: "agent" })}>Équipe</button>
            <button type="button" className={f.role === "admin" ? "on" : ""} onClick={() => setF({ ...f, role: "admin" })}>Administrateur</button>
          </div>
          <div className="help">Équipe : leads, messages, RDV et statistiques. Administrateur : en plus, les comptes, les réglages WhatsApp, l'export et la suppression.</div>
        </div>
        {editing && <label className="row small"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Compte actif (décocher pour bloquer l'accès)</label>}
        {err && <div className="err">{err}</div>}
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button type="button" className="btn ghost" onClick={onClose}>Annuler</button>
          <button className="btn gold">{editing ? "Enregistrer" : "Créer le compte"}</button>
        </div>
      </form>
    </Modal>
  );
}

function Team() {
  const app = useApp();
  const { data, reload } = useApi<any[]>("/api/users");
  const [modal, setModal] = useState<any>(null);
  return (
    <div className="card">
      <div className="row card-pad" style={{ paddingBottom: 6 }}>
        <div style={{ flex: 1 }}><h3 style={{ margin: 0 }}>Comptes de l'équipe</h3><div className="muted small">Chaque personne a son identifiant et son mot de passe. Ses messages et notes portent son nom.</div></div>
        <button className="btn gold" onClick={() => setModal({})}><Plus size={16} /> Ajouter</button>
      </div>
      <table className="tbl">
        <thead><tr><th>Nom</th><th>Identifiant</th><th>Rôle</th><th className="hide-m">Dernière connexion</th><th /></tr></thead>
        <tbody>
          {data?.map((u) => (
            <tr key={u.id} style={{ opacity: u.active ? 1 : 0.5 }}>
              <td><div className="row"><Avatar name={u.name} seed={u.id} size="sm" /><b>{u.name}</b>{u.id === app.user.id && <span className="chip">vous</span>}</div></td>
              <td className="muted">{u.email}</td>
              <td>{u.active ? <Badge color={u.role === "admin" ? "var(--gold)" : "var(--c-blue)"}>{u.role === "admin" ? "Admin" : "Équipe"}</Badge> : <Badge color="var(--c-gray)">Bloqué</Badge>}</td>
              <td className="hide-m muted small">{u.last_login_at ? relTime(u.last_login_at) : "jamais"}</td>
              <td style={{ textAlign: "right" }}><button className="btn sm" onClick={() => setModal(u)}><UserCog size={14} /> Gérer</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      {modal && <UserModal user={modal} onClose={() => setModal(null)} onSaved={() => { setModal(null); reload(); app.refresh(); }} />}
    </div>
  );
}

// ---------------- WhatsApp ----------------
function WhatsApp({ s, reload }: { s: any; reload: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ ...s.whatsapp });
  const [tpl, setTpl] = useState(s.rdv_template || { name: "", language: "fr", vars: 3 });
  const [busy, setBusy] = useState("");
  useEffect(() => setF({ ...s.whatsapp }), [s.whatsapp]);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });

  async function save() {
    setBusy("save");
    try { await api("/api/settings", { method: "PUT", body: { whatsapp: f, rdv_template: tpl.name ? tpl : null } }); toast("Réglages WhatsApp enregistrés"); reload(); }
    catch (e: any) { toast(e.message, true); } finally { setBusy(""); }
  }
  async function test() {
    setBusy("test");
    try {
      await save();
      const r = await api("/api/settings/whatsapp/test", { method: "POST" });
      const num = r.info?.display_phone_number ? ` (${r.info.display_phone_number}${r.info.verified_name ? " · " + r.info.verified_name : ""})` : "";
      if (r.subscribed && r.subscribed !== "ok") toast(`Connexion OK${num}, mais abonnement aux messages refusé : ${r.subscribed}`, true);
      else toast(`Connexion WhatsApp OK${num}${r.subscribed === "ok" ? " · réception des messages activée" : ""}`);
    }
    catch (e: any) { toast(e.message, true); } finally { setBusy(""); }
  }
  async function registerHook() {
    setBusy("hook");
    try { await api("/api/settings/whatsapp/register-webhook", { method: "POST" }); toast("Webhook enregistré chez 360dialog"); }
    catch (e: any) { toast(e.message, true); } finally { setBusy(""); }
  }

  return (
    <div className="stack">
      <div className="card card-pad">
        <div className="row" style={{ marginBottom: 12 }}>
          <h3 style={{ margin: 0, flex: 1 }}>Connexion du numéro WhatsApp</h3>
          {s.whatsapp.ready
            ? <Badge color="var(--c-green)">Identifiants enregistrés</Badge>
            : <Badge color="var(--c-gray)">Non connecté</Badge>}
        </div>
        {s.whatsapp.ready && s.whatsapp.last_message_at && <div className="ok row" style={{ marginBottom: 10 }}><CheckCircle2 size={15} /> Dernier message reçu {relTime(s.whatsapp.last_message_at)}</div>}
        <div className="field" style={{ marginBottom: 14 }}>
          <label>Fournisseur</label>
          <div className="tabs">
            <button className={f.provider === "360dialog" ? "on" : ""} onClick={() => setF({ ...f, provider: "360dialog" })}>360dialog (garde l'appli sur le téléphone)</button>
            <button className={f.provider === "meta" ? "on" : ""} onClick={() => setF({ ...f, provider: "meta" })}>Meta Cloud API directe</button>
          </div>
        </div>
        {f.provider === "360dialog" ? (
          <div className="stack">
            <div className="help">
              Le numéro du cabinet est déjà sur WhatsApp Business : avec 360dialog en mode <b>coexistence</b>, l'équipe garde l'appli sur le téléphone ET reçoit les messages ici. Les réponses envoyées depuis le téléphone s'affichent aussi dans le CRM.
              <ol>
                <li>Créer un compte sur hub.360dialog.com et connecter le numéro avec l'option « Connect your existing WhatsApp Business app » (scanner le QR code avec le téléphone du cabinet).</li>
                <li>Dans le hub, générer une <b>clé API</b> pour ce numéro et la coller ci-dessous.</li>
                <li>Cliquer sur « Enregistrer le webhook » : le CRM se branche tout seul.</li>
              </ol>
              Ouvrir l'appli WhatsApp Business sur le téléphone au moins une fois tous les 13 jours, sinon la coexistence se coupe.
            </div>
            <div className="field"><label>Clé API 360dialog</label><input className="input" value={f.api_key} onChange={set("api_key")} placeholder="Coller la clé API" autoComplete="off" /></div>
          </div>
        ) : (
          <div className="stack">
            <div className="help">Mode direct avec votre propre application Meta. Attention : un numéro déjà utilisé dans l'appli WhatsApp Business doit d'abord y être supprimé (l'historique du téléphone est perdu). Pour garder l'appli, utilisez 360dialog.</div>
            <div className="grid2">
              <div className="field"><label>Phone number ID</label><input className="input" value={f.phone_number_id} onChange={set("phone_number_id")} /></div>
              <div className="field"><label>WhatsApp Business Account ID</label><input className="input" value={f.waba_id} onChange={set("waba_id")} /></div>
            </div>
            <div className="field"><label>Jeton d'accès permanent (utilisateur système)</label><input className="input" value={f.token} onChange={set("token")} autoComplete="off" /></div>
            <div className="field"><label>App secret (vérifie la signature des webhooks)</label><input className="input" value={f.app_secret} onChange={set("app_secret")} autoComplete="off" /></div>
            <div className="field"><label>URL de rappel à coller dans Meta (WhatsApp &gt; Configuration)</label><CopyField value={s.webhook.url} /></div>
            <div className="field"><label>Jeton de vérification</label><CopyField value={s.webhook.verify_token} /></div>
            <div className="help">Abonnez le webhook aux champs <b>messages</b> (et <b>smb_message_echoes</b> si disponible).</div>
          </div>
        )}
        <div className="row wrap" style={{ marginTop: 16 }}>
          <button className="btn gold" onClick={save} disabled={!!busy}>Enregistrer</button>
          <button className="btn" onClick={test} disabled={!!busy}>Tester la connexion</button>
          {f.provider === "360dialog" && <button className="btn" onClick={registerHook} disabled={!!busy || !s.whatsapp.ready}>Enregistrer le webhook</button>}
        </div>
      </div>

      <div className="card card-pad">
        <h3>Modèle de confirmation de RDV</h3>
        <div className="help" style={{ marginBottom: 12 }}>Utilisé quand vous cochez « Envoyer la confirmation » et que le patient n'a pas écrit depuis plus de 24 h. Créez-le dans le gestionnaire de modèles (catégorie Utilité), par exemple : « Bonjour {"{{1}}"}, votre rendez-vous à Nour Dental Clinic est confirmé le {"{{2}}"} à {"{{3}}"}. »</div>
        <div className="grid3">
          <div className="field"><label>Nom du modèle</label><input className="input" value={tpl.name} onChange={(e) => setTpl({ ...tpl, name: e.target.value })} placeholder="confirmation_rdv" /></div>
          <div className="field"><label>Langue</label><input className="input" value={tpl.language} onChange={(e) => setTpl({ ...tpl, language: e.target.value })} /></div>
          <div className="field"><label>Variables (prénom, date, heure)</label><select className="select" value={tpl.vars} onChange={(e) => setTpl({ ...tpl, vars: Number(e.target.value) })}>{[0, 1, 2, 3].map((n) => <option key={n} value={n}>{n}</option>)}</select></div>
        </div>
        <button className="btn" style={{ marginTop: 12 }} onClick={save}>Enregistrer</button>
      </div>

      {s.errors?.length > 0 && (
        <div className="card card-pad">
          <h3 className="row"><AlertTriangle size={16} color="var(--c-red)" /> Dernières erreurs de réception</h3>
          {s.errors.map((e: any, i: number) => <div key={i} className="small" style={{ marginBottom: 6 }}><span className="muted">{fmtDate(e.created_at)} · {e.kind}</span> — {e.error}</div>)}
        </div>
      )}
    </div>
  );
}

// ---------------- Formulaire site ----------------
function SiteForm({ s }: { s: any }) {
  const html = `<form action="${s.site.endpoint}" method="POST">
  <input type="hidden" name="_redirect" value="https://nourdentalclinic.com/merci">
  <input type="text" name="website_url" style="display:none" tabindex="-1" autocomplete="off">
  <input name="name" placeholder="Nom complet" required>
  <input name="phone" type="tel" placeholder="Téléphone / WhatsApp" required>
  <select name="soin">
    <option>Implants dentaires</option><option>Facettes / Smile design</option>
    <option>Blanchiment</option><option>Orthodontie / Aligneurs</option><option>Autre</option>
  </select>
  <textarea name="message" placeholder="Votre message"></textarea>
  <button type="submit">Être rappelé</button>
</form>`;
  const js = `fetch("${s.site.endpoint}", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ name, phone, soin, message, utm_source, page: location.pathname })
});`;
  return (
    <div className="card card-pad stack">
      <h3 style={{ margin: 0 }}>Formulaire du site nourdentalclinic.com</h3>
      <div className="help">Chaque envoi crée un lead (source « Site web ») ou complète la fiche si le numéro existe déjà. Champs reconnus : name, phone, email, soin, message, ville, pays, utm_source, utm_campaign, page.</div>
      <div className="field"><label>Adresse d'envoi</label><CopyField value={s.site.endpoint} /></div>
      <div className="field"><label>Formulaire HTML prêt à coller</label><pre className="copy" style={{ margin: 0 }}><code style={{ whiteSpace: "pre", overflow: "auto", display: "block" }}>{html}</code></pre><button className="btn sm" style={{ alignSelf: "flex-start" }} onClick={() => navigator.clipboard.writeText(html)}>Copier le HTML</button></div>
      <div className="field"><label>Ou en JavaScript</label><pre className="copy" style={{ margin: 0 }}><code style={{ whiteSpace: "pre", overflow: "auto", display: "block" }}>{js}</code></pre></div>
    </div>
  );
}

// ---------------- Pubs Meta ----------------
function MetaAds({ s, reload }: { s: any; reload: () => void }) {
  const toast = useToast();
  const [token, setToken] = useState(s.meta_leads.page_token);
  async function save() {
    try { await api("/api/settings", { method: "PUT", body: { meta_leads: { page_token: token } } }); toast("Jeton enregistré"); reload(); } catch (e: any) { toast(e.message, true); }
  }
  return (
    <div className="stack">
      <div className="card card-pad stack">
        <h3 style={{ margin: 0 }}>Pubs « Click to WhatsApp »</h3>
        <div className="help">Rien à faire : quand un patient écrit depuis une pub Facebook ou Instagram, le lead est marqué « Pub Meta » avec le titre de la pub.</div>
      </div>
      <div className="card card-pad stack">
        <h3 style={{ margin: 0 }}>Formulaires instantanés (Lead Ads)</h3>
        <div className="help">
          <b>Option 1, directe :</b> dans votre application Meta, abonnez la Page Nour Dental au champ <b>leadgen</b> avec l'URL ci-dessous, puis collez un jeton de Page (permission leads_retrieval).
        </div>
        <div className="field"><label>URL de rappel</label><CopyField value={s.webhook.url} /></div>
        <div className="field"><label>Jeton de vérification</label><CopyField value={s.webhook.verify_token} /></div>
        <div className="field"><label>Jeton d'accès de la Page</label><input className="input" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" /></div>
        <button className="btn gold" style={{ alignSelf: "flex-start" }} onClick={save}>Enregistrer</button>
        <div className="help"><b>Option 2, sans code :</b> avec Make ou Zapier (déclencheur « Facebook Lead Ads »), envoyez une requête POST vers l'adresse ci-dessous avec les champs name, phone, email, soin et <code>source=meta_ads</code>.</div>
        <CopyField value={s.site.endpoint} />
      </div>
    </div>
  );
}

// ---------------- Listes ----------------
function Lists({ s, reload }: { s: any; reload: () => void }) {
  const app = useApp();
  const toast = useToast();
  const [f, setF] = useState({
    soins: s.soins.join("\n"), praticiens: s.praticiens.join("\n"), lost_reasons: s.lost_reasons.join("\n"), relance_days: s.relance_days,
  });
  const [quick, setQuick] = useState<{ title: string; text: string }[]>(s.quick_replies || []);
  async function save() {
    const lines = (v: string) => v.split("\n").map((x) => x.trim()).filter(Boolean);
    try {
      await api("/api/settings", { method: "PUT", body: { soins: lines(f.soins), praticiens: lines(f.praticiens), lost_reasons: lines(f.lost_reasons), relance_days: Number(f.relance_days), quick_replies: quick } });
      toast("Listes enregistrées"); reload(); app.reloadSettings();
    } catch (e: any) { toast(e.message, true); }
  }
  return (
    <div className="stack">
      <div className="card card-pad stack">
        <h3 style={{ margin: 0 }}>Listes</h3>
        <div className="grid3">
          <div className="field"><label>Soins (un par ligne)</label><textarea className="textarea" style={{ minHeight: 230 }} value={f.soins} onChange={(e) => setF({ ...f, soins: e.target.value })} /></div>
          <div className="field"><label>Praticiens</label><textarea className="textarea" style={{ minHeight: 230 }} value={f.praticiens} onChange={(e) => setF({ ...f, praticiens: e.target.value })} /></div>
          <div className="field"><label>Raisons de perte</label><textarea className="textarea" style={{ minHeight: 230 }} value={f.lost_reasons} onChange={(e) => setF({ ...f, lost_reasons: e.target.value })} /></div>
        </div>
        <div className="field" style={{ maxWidth: 360 }}>
          <label>Relancer un lead sans réponse après</label>
          <select className="select" value={f.relance_days} onChange={(e) => setF({ ...f, relance_days: e.target.value })}>{[1, 2, 3, 4, 5, 7, 10, 14].map((d) => <option key={d} value={d}>{d} jour{d > 1 ? "s" : ""}</option>)}</select>
        </div>
      </div>
      <div className="card card-pad stack">
        <h3 style={{ margin: 0 }}>Réponses rapides WhatsApp</h3>
        <div className="help">Accessibles avec le bouton éclair dans les conversations. <code>{"{prenom}"}</code> est remplacé par le prénom du patient.</div>
        {quick.map((q, i) => (
          <div key={i} className="row" style={{ alignItems: "flex-start" }}>
            <input className="input" style={{ width: 200 }} value={q.title} placeholder="Titre" onChange={(e) => setQuick(quick.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} />
            <textarea className="textarea" style={{ minHeight: 42 }} value={q.text} dir="auto" onChange={(e) => setQuick(quick.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} />
            <button className="icon-btn" onClick={() => setQuick(quick.filter((_, j) => j !== i))}><Trash2 size={15} /></button>
          </div>
        ))}
        <button className="btn sm" style={{ alignSelf: "flex-start" }} onClick={() => setQuick([...quick, { title: "", text: "" }])}><Plus size={14} /> Ajouter une réponse</button>
      </div>
      <button className="btn gold" style={{ alignSelf: "flex-start" }} onClick={save}>Enregistrer les listes</button>
    </div>
  );
}

// ---------------- Page ----------------
export function SettingsPage({ theme, setTheme, onLogout, accountOnly }: { theme: string; setTheme: (t: string) => void; onLogout: () => void; accountOnly?: boolean }) {
  const app = useApp();
  const toast = useToast();
  const [tab, setTab] = useState(accountOnly ? "compte" : "equipe");
  const { data: s, reload } = useApi<any>(accountOnly ? null : "/api/settings");
  const [pwd, setPwd] = useState(false);
  const tabs: [string, string, any][] = accountOnly ? [] : [
    ["equipe", "Équipe", Users], ["whatsapp", "WhatsApp", MessageCircle], ["site", "Formulaire site", Globe],
    ["meta", "Pubs Meta", Megaphone], ["listes", "Listes", ListChecks],
  ];
  return (
    <div className="page">
      <div className="page-head"><h1>{accountOnly ? "Mon compte" : "Paramètres"}</h1></div>
      {!accountOnly && (
        <div className="tabs" style={{ marginBottom: 16, flexWrap: "wrap" }}>
          {tabs.map(([k, l, I]) => <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}><I size={15} /> {l}</button>)}
          <button className={tab === "compte" ? "on" : ""} onClick={() => setTab("compte")}><KeyRound size={15} /> Mon compte</button>
        </div>
      )}
      <div style={{ maxWidth: 980 }}>
        {tab === "equipe" && <Team />}
        {tab === "whatsapp" && s && <WhatsApp s={s} reload={reload} />}
        {tab === "site" && s && <SiteForm s={s} />}
        {tab === "meta" && s && <MetaAds s={s} reload={reload} />}
        {tab === "listes" && s && <Lists s={s} reload={reload} />}
        {tab === "compte" && (
          <div className="card card-pad stack" style={{ maxWidth: 460 }}>
            <div className="row"><Avatar name={app.user.name} seed={app.user.id} size="lg" /><div><b>{app.user.name}</b><div className="muted small">{app.user.email} · {app.user.role === "admin" ? "Administrateur" : "Équipe"}</div></div></div>
            <div className="theme-switch">
              <button className={theme === "light" ? "on" : ""} onClick={() => setTheme("light")}><Sun size={14} /> Clair</button>
              <button className={theme === "dark" ? "on" : ""} onClick={() => setTheme("dark")}><Moon size={14} /> Sombre</button>
            </div>
            <button className="btn" onClick={() => setPwd(true)}><Lock size={15} /> Changer mon mot de passe</button>
            <button className="btn ghost danger" onClick={onLogout}><LogOut size={15} /> Se déconnecter</button>
          </div>
        )}
      </div>
      {pwd && <PasswordModal onClose={() => setPwd(false)} onDone={() => { setPwd(false); toast("Mot de passe modifié"); }} />}
    </div>
  );
}
