import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Search, Send, ArrowLeft, Check, CheckCheck, AlertCircle, FileText, MapPin, PanelRightOpen, PanelRightClose, Zap, LayoutTemplate, MessageCircle, Smartphone, Phone } from "lucide-react";
import { api, useApi } from "../api";
import { useApp } from "../store";
import { Avatar, Empty, Modal, StatusBadge, useToast } from "../ui";
import { LeadPanel } from "../LeadPanel";
import { WaComposer } from "../WaSend";
import { ExternalLink, UserPlus } from "lucide-react";
import { displayName, fmtPhone, shortTime, fmtHour, dayKey, fmtDate, telLink } from "../lib";

function Ticks({ m }: { m: any }) {
  if (m.direction !== "out") return null;
  if (m.status === "failed") return <AlertCircle size={13} color="var(--c-red)" />;
  if (m.status === "read") return <CheckCheck size={14} color="#53bdeb" />;
  if (m.status === "delivered") return <CheckCheck size={14} />;
  return <Check size={14} />;
}

function MsgContent({ m }: { m: any }) {
  const media = m.media || {};
  const src = media.id ? `/api/media/${media.id}` : "";
  switch (m.type) {
    case "image": case "sticker":
      return <>{src && <a href={src} target="_blank" rel="noreferrer"><img src={src} alt="" loading="lazy" /></a>}{m.body && <div dir="auto">{m.body}</div>}</>;
    case "audio":
      return src ? <audio controls preload="none" src={src} /> : <i>Vocal</i>;
    case "video":
      return <>{src && <video controls preload="none" src={src} style={{ maxWidth: 260, borderRadius: 10 }} />}{m.body && <div dir="auto">{m.body}</div>}</>;
    case "document":
      return <a className="row" href={src} target="_blank" rel="noreferrer"><FileText size={18} /> {m.body || "Document"}</a>;
    case "location":
      return <a className="row" href={`https://maps.google.com/?q=${media.lat},${media.lng}`} target="_blank" rel="noreferrer"><MapPin size={16} /> {m.body}</a>;
    case "reaction":
      return <span style={{ fontSize: 22 }}>{m.body}</span>;
    default:
      return <div dir="auto">{m.body}</div>;
  }
}

function TemplateModal({ lead, onClose, onSent }: { lead: any; onClose: () => void; onSent: () => void }) {
  const toast = useToast();
  const { data: tpls } = useApi<any[]>("/api/templates");
  const [sel, setSel] = useState<any>(null);
  const [manual, setManual] = useState({ name: "", language: "fr" });
  const [vars, setVars] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const first = (lead.name || lead.wa_name || "").split(" ")[0];

  function pick(t: any) { setSel(t); setVars(Array.from({ length: t.vars }, (_, i) => (i === 0 ? first : ""))); }
  const preview = sel ? sel.text.replace(/\{\{(\d+)\}\}/g, (_: string, n: string) => vars[Number(n) - 1] || `{{${n}}}`) : "";

  async function send() {
    setBusy(true);
    try {
      const t = sel || { name: manual.name, language: manual.language };
      await api(`/api/conversations/${lead.id}/messages`, { body: { template: t.name, language: t.language, params: vars, preview } });
      toast("Modèle envoyé");
      onSent();
    } catch (e: any) { toast(e.message, true); } finally { setBusy(false); }
  }

  return (
    <Modal title="Envoyer un modèle WhatsApp" onClose={onClose}>
      <div className="stack">
        <div className="help">Après 24 h sans message du patient, WhatsApp n'autorise que les modèles approuvés par Meta. Une fois qu'il répond, vous pouvez à nouveau écrire librement.</div>
        {tpls && tpls.length > 0 ? (
          <div className="stack" style={{ gap: 6 }}>
            {tpls.map((t) => (
              <div key={t.name + t.language} className={`conv ${sel === t ? "on" : ""}`} onClick={() => pick(t)} style={{ border: "1px solid var(--border)" }}>
                <div className="c-mid"><b>{t.name}</b> <span className="muted small">{t.language}</span><div className="c-prev" style={{ whiteSpace: "normal" }}>{t.text}</div></div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid2">
            <div className="field"><label>Nom du modèle</label><input className="input" value={manual.name} onChange={(e) => setManual({ ...manual, name: e.target.value })} placeholder="relance_patient" /></div>
            <div className="field"><label>Langue</label><input className="input" value={manual.language} onChange={(e) => setManual({ ...manual, language: e.target.value })} placeholder="fr, ar, en_US" /></div>
          </div>
        )}
        {sel && sel.vars > 0 && (
          <div className="stack" style={{ gap: 8 }}>
            {vars.map((v, i) => <div className="field" key={i}><label>Variable {`{{${i + 1}}}`}</label><input className="input" value={v} onChange={(e) => setVars(vars.map((x, j) => (j === i ? e.target.value : x)))} /></div>)}
          </div>
        )}
        {preview && <div className="bubble out" style={{ maxWidth: "100%" }} dir="auto">{preview}</div>}
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button className="btn ghost" onClick={onClose}>Annuler</button>
          <button className="btn gold" disabled={busy || (!sel && !manual.name)} onClick={send}><Send size={15} /> Envoyer</button>
        </div>
      </div>
    </Modal>
  );
}

function Chat({ lead, onBack, panel, setPanel }: { lead: any; onBack: () => void; panel: boolean; setPanel: (v: boolean) => void }) {
  const app = useApp();
  const toast = useToast();
  const [msgs, setMsgs] = useState<any[]>([]);
  const [windowOpen, setWindowOpen] = useState(true);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [tplOpen, setTplOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const lastId = useRef(0);
  const stick = useRef(true);
  const quick: { title: string; text: string }[] = (app.settings as any).quick_replies || [];

  async function load(initial = false) {
    try {
      const r = await api(`/api/conversations/${lead.id}/messages?after=${initial ? 0 : lastId.current}`);
      setWindowOpen(r.windowOpen);
      if (initial) setMsgs(r.messages);
      else if (r.messages.length) setMsgs((m) => [...m.filter((x) => !r.messages.some((y: any) => y.id === x.id)), ...r.messages]);
      if (r.messages.length) lastId.current = Math.max(lastId.current, ...r.messages.map((m: any) => m.id));
      if ((initial && lead.unread) || (!initial && r.messages.some((m: any) => m.direction === "in"))) { await api(`/api/conversations/${lead.id}/read`, { method: "POST" }); app.refresh(); }
    } catch {}
  }

  useEffect(() => {
    lastId.current = 0; stick.current = true; setMsgs([]);
    load(true);
    const t = setInterval(() => document.visibilityState === "visible" && load(), 4000);
    return () => clearInterval(t);
  }, [lead.id]);

  // rafraîchir les statuts (lu / distribué) de temps en temps
  useEffect(() => {
    const t = setInterval(() => document.visibilityState === "visible" && api(`/api/conversations/${lead.id}/messages?after=0`).then((r) => setMsgs(r.messages)).catch(() => {}), 20000);
    return () => clearInterval(t);
  }, [lead.id]);

  useLayoutEffect(() => {
    const el = bodyRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [msgs]);

  async function send() {
    const t = text.trim();
    if (!t || sending) return;
    setSending(true);
    try {
      const m = await api(`/api/conversations/${lead.id}/messages`, { body: { text: t } });
      setText("");
      stick.current = true;
      setMsgs((x) => [...x, m]);
      lastId.current = Math.max(lastId.current, m.id);
      app.refresh();
    } catch (e: any) {
      toast(e.message, true);
      if (String(e.message).includes("24 h")) setWindowOpen(false);
    } finally { setSending(false); }
  }

  let lastDay = "";
  const name = displayName(lead);
  return (
    <div className="chat card">
      <div className="chat-head">
        <button className="icon-btn show-m" onClick={onBack}><ArrowLeft size={16} /></button>
        <Avatar name={name} seed={lead.id} />
        <div className="grow" style={{ cursor: "pointer" }} onClick={() => app.openLead(lead.id)}>
          <b dir="auto">{name}</b>
          <span className="muted small">{fmtPhone(lead.phone)}<span className="hide-m"> · {windowOpen ? "fenêtre de réponse ouverte" : "modèle requis pour écrire"}</span></span>
        </div>
        <StatusBadge status={lead.status} />
        {lead.phone && <a className="icon-btn" href={telLink(lead.phone)} title="Appeler"><Phone size={15} /></a>}
        <button className="icon-btn hide-m" onClick={() => setPanel(!panel)} title="Fiche du lead">{panel ? <PanelRightClose size={16} /> : <PanelRightOpen size={16} />}</button>
      </div>
      <div className="chat-body" ref={bodyRef} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}>
        {msgs.length === 0 && <div className="empty">Aucun message pour l'instant.</div>}
        {msgs.map((m) => {
          const dk = dayKey(m.created_at);
          const sep = dk !== lastDay ? (lastDay = dk, <div className="day-sep" key={"d" + dk}>{fmtDate(m.created_at, { weekday: "long", day: "numeric", month: "long" })}</div>) : null;
          return (
            <div key={m.id} style={{ display: "contents" }}>
              {sep}
              <div className={`bubble ${m.direction} ${m.status === "failed" ? "failed" : ""}`} title={m.error || ""}>
                {m.direction === "out" && (m.sent_by_name || m.via === "phone") && (
                  <div className="b-by">{m.via === "phone" ? <span className="row" style={{ gap: 4 }}><Smartphone size={11} /> Téléphone du cabinet</span> : m.sent_by_name}</div>
                )}
                <MsgContent m={m} />
                <div className="b-meta">{fmtHour(m.created_at)} <Ticks m={m} /></div>
                {m.status === "failed" && m.error && <div className="err small">{m.error}</div>}
              </div>
            </div>
          );
        })}
      </div>
      {!windowOpen && (
        <div className="window-note">
          <LayoutTemplate size={16} />
          <div style={{ flex: 1 }}>Le patient n'a pas écrit depuis plus de 24 h. Relancez-le avec un modèle approuvé.</div>
          <button className="btn sm gold" onClick={() => setTplOpen(true)}>Choisir un modèle</button>
        </div>
      )}
      <div className="composer" style={{ position: "relative" }}>
        {quick.length > 0 && <button className="icon-btn" style={{ height: 42, width: 42 }} title="Réponses rapides" onClick={() => setQuickOpen(!quickOpen)}><Zap size={16} /></button>}
        {quickOpen && (
          <div className="card" style={{ position: "absolute", bottom: 60, left: 12, width: 340, maxHeight: 300, overflowY: "auto", padding: 6, boxShadow: "var(--shadow)", zIndex: 5 }}>
            {quick.map((q, i) => (
              <div key={i} className="conv" onClick={() => { setText(q.text.replace(/\{prenom\}/g, (lead.name || lead.wa_name || "").split(" ")[0])); setQuickOpen(false); }}>
                <div className="c-mid"><b>{q.title}</b><div className="c-prev">{q.text}</div></div>
              </div>
            ))}
          </div>
        )}
        <textarea
          className="textarea" rows={1} dir="auto" placeholder={windowOpen ? "Écrire un message…" : "Fenêtre fermée : utilisez un modèle"}
          value={text} disabled={!windowOpen} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
          style={{ height: Math.min(160, 42 + (text.split("\n").length - 1) * 20) }}
        />
        {windowOpen
          ? <button className="btn gold" style={{ height: 42 }} onClick={send} disabled={!text.trim() || sending}><Send size={16} /></button>
          : <button className="btn" style={{ height: 42 }} onClick={() => setTplOpen(true)}><LayoutTemplate size={16} /></button>}
      </div>
      {tplOpen && <TemplateModal lead={lead} onClose={() => setTplOpen(false)} onSent={() => { setTplOpen(false); load(); app.refresh(); }} />}
    </div>
  );
}

// Mode sans branchement : liste des leads + écriture via WhatsApp Web / l'appli
function WaInbox() {
  const app = useApp();
  const nav = useNavigate();
  const toast = useToast();
  const { id } = useParams();
  const [qv, setQ] = useState("");
  const [add, setAdd] = useState({ name: "", phone: "" });
  const [adding, setAdding] = useState(false);
  const { data } = useApi<any>(`/api/leads?sort=activity&limit=300&q=${encodeURIComponent(qv)}&b=${app.bump}`);
  const list: any[] = (data?.items || []).filter((l: any) => l.phone);
  const selectedId = id ? Number(id) : null;
  const { data: detail, reload } = useApi<any>(selectedId ? `/api/leads/${selectedId}?b=${app.bump}` : null);
  const lead = detail?.lead;
  const history = (detail?.activities || []).filter((a: any) => a.type === "whatsapp" || a.type === "whatsapp_in" || a.type === "call");

  async function quickAdd(e: React.FormEvent) {
    e.preventDefault();
    try {
      const l = await api("/api/leads", { body: { name: add.name, phone: add.phone, source: "whatsapp" } });
      setAdd({ name: "", phone: "" }); setAdding(false);
      toast("Contact ajouté");
      app.refresh();
      nav(`/messages/${l.id}`);
    } catch (e: any) { toast(e.message, true); }
  }

  return (
    <div className={`inbox ${lead ? "has-chat with-panel" : ""}`}>
      <div className="conv-list card">
        <div className="head">
          <div className="row"><h1 style={{ margin: 0, fontSize: 22, flex: 1 }}>WhatsApp</h1>
            <a className="btn sm" href="https://web.whatsapp.com" target="nour-whatsapp" rel="noreferrer"><ExternalLink size={14} /> WhatsApp Web</a>
          </div>
          <div className="search"><Search size={15} /><input className="input" placeholder="Nom ou numéro…" value={qv} onChange={(e) => setQ(e.target.value)} /></div>
          {adding ? (
            <form className="stack" style={{ gap: 8 }} onSubmit={quickAdd}>
              <input className="input" placeholder="Numéro WhatsApp (06…, +33…)" value={add.phone} onChange={(e) => setAdd({ ...add, phone: e.target.value })} inputMode="tel" autoFocus />
              <input className="input" placeholder="Nom (facultatif)" value={add.name} onChange={(e) => setAdd({ ...add, name: e.target.value })} dir="auto" />
              <div className="row"><button className="btn gold sm" disabled={!add.phone}>Ajouter</button><button type="button" className="btn sm ghost" onClick={() => setAdding(false)}>Annuler</button></div>
            </form>
          ) : (
            <button className="btn sm" onClick={() => setAdding(true)}><UserPlus size={14} /> Nouveau contact WhatsApp</button>
          )}
        </div>
        <div className="conv-items">
          {data && list.length === 0 && <Empty icon={<MessageCircle size={28} />} title={qv ? "Aucun résultat" : "Aucun contact"}>Quand quelqu'un écrit au cabinet sur WhatsApp, ajoutez-le ici avec son numéro.</Empty>}
          {list.map((c) => (
            <div key={c.id} className={`conv ${c.id === selectedId ? "on" : ""}`} onClick={() => nav(`/messages/${c.id}`)}>
              <Avatar name={displayName(c)} seed={c.id} />
              <div className="c-mid">
                <div className="c-top"><b dir="auto">{displayName(c)}</b><span>{shortTime(c.last_message_at || c.updated_at)}</span></div>
                <div className="c-prev" dir="auto">{c.last_message_preview || c.soin || fmtPhone(c.phone)}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
      {lead ? (
        <div className="chat card">
          <div className="chat-head">
            <button className="icon-btn show-m" onClick={() => nav("/messages")}><ArrowLeft size={16} /></button>
            <Avatar name={displayName(lead)} seed={lead.id} />
            <div className="grow" style={{ cursor: "pointer" }} onClick={() => app.openLead(lead.id)}><b dir="auto">{displayName(lead)}</b><span className="muted small">{fmtPhone(lead.phone)}</span></div>
            <StatusBadge status={lead.status} />
            <a className="icon-btn" href={telLink(lead.phone)} title="Appeler"><Phone size={15} /></a>
          </div>
          <div style={{ padding: 16, borderBottom: "1px solid var(--border)" }}>
            <WaComposer lead={lead} onLogged={reload} />
          </div>
          <div className="chat-body" style={{ gap: 8 }}>
            {history.length === 0 && <div className="empty">Aucun échange noté pour l'instant.</div>}
            {[...history].reverse().map((a: any) => (
              <div key={a.id} className={`bubble ${a.type === "whatsapp_in" ? "in" : "out"}`}>
                <div className="b-by">{a.type === "whatsapp_in" ? "Patient" : a.type === "call" ? "Appel" : a.user_name}</div>
                <div dir="auto">{a.body.replace(/^(WhatsApp envoyé|Réponse du patient) : /, "")}</div>
                <div className="b-meta">{fmtDate(a.created_at, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="chat card hide-m"><Empty icon={<MessageCircle size={34} />} title="Choisissez un contact">Écrivez depuis le CRM : le message s'ouvre dans WhatsApp Web, prêt à envoyer, et reste dans l'historique du lead.</Empty></div>
      )}
      {lead && <div className="card side-panel" style={{ overflow: "hidden" }}><LeadPanel key={lead.id} id={lead.id} compact /></div>}
    </div>
  );
}

export function Messages() {
  const app = useApp();
  if (!app.settings.wa_connected) return <WaInbox />;
  return <ConnectedMessages />;
}

function ConnectedMessages() {
  const app = useApp();
  const nav = useNavigate();
  const { id } = useParams();
  const [filter, setFilter] = useState("all");
  const [qv, setQ] = useState("");
  const [panel, setPanel] = useState(() => { try { return localStorage.getItem("panel") !== "0"; } catch { return true; } });
  const setPanelP = (v: boolean) => { setPanel(v); try { localStorage.setItem("panel", v ? "1" : "0"); } catch {} };
  const { data: convs } = useApi<any[]>(`/api/conversations?filter=${filter}&q=${encodeURIComponent(qv)}&b=${app.bump}`, 6000);
  const selectedId = id ? Number(id) : null;
  const fromList = convs?.find((c) => c.id === selectedId);
  const { data: leadData } = useApi<any>(selectedId && !fromList ? `/api/leads/${selectedId}` : null);
  const selected = fromList || leadData?.lead;

  return (
    <div className={`inbox ${selected ? "has-chat" : ""} ${selected && panel ? "with-panel" : ""}`}>
      <div className="conv-list card">
        <div className="head">
          <div className="row"><h1 style={{ margin: 0, fontSize: 22 }}>Messages</h1>{app.poll.unread > 0 && <span className="chip">{app.poll.unread} non lus</span>}</div>
          <div className="search"><Search size={15} /><input className="input" placeholder="Nom ou numéro…" value={qv} onChange={(e) => setQ(e.target.value)} /></div>
          <div className="tabs">
            {[["all", "Tous"], ["unread", "Non lus"], ["mine", "Mes leads"]].map(([k, l]) => <button key={k} className={filter === k ? "on" : ""} onClick={() => setFilter(k)}>{l}</button>)}
          </div>
        </div>
        <div className="conv-items">
          {convs?.length === 0 && <Empty icon={<MessageCircle size={28} />} title="Aucune conversation">{filter === "all" && !qv ? "Les messages WhatsApp reçus arriveront ici dès que le numéro sera connecté (Paramètres)." : "Rien ne correspond."}</Empty>}
          {convs?.map((c) => (
            <div key={c.id} className={`conv ${c.id === selectedId ? "on" : ""} ${c.unread ? "unread" : ""}`} onClick={() => nav(`/messages/${c.id}`)}>
              <Avatar name={displayName(c)} seed={c.id} />
              <div className="c-mid">
                <div className="c-top"><b dir="auto">{displayName(c)}</b><span>{shortTime(c.last_message_at)}</span></div>
                <div className="row" style={{ gap: 6 }}>
                  <div className="c-prev" style={{ flex: 1 }} dir="auto">{c.last_message_preview}</div>
                  {c.unread > 0 && <span className="unread-n">{c.unread}</span>}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
      {selected ? (
        <Chat key={selected.id} lead={selected} onBack={() => nav("/messages")} panel={panel} setPanel={setPanelP} />
      ) : (
        <div className="chat card hide-m"><Empty icon={<MessageCircle size={34} />} title="Sélectionnez une conversation">Les réponses partent depuis le numéro WhatsApp du cabinet.</Empty></div>
      )}
      {selected && panel && <div className="card side-panel" style={{ overflow: "hidden" }}><LeadPanel key={selected.id} id={selected.id} compact /></div>}
    </div>
  );
}
