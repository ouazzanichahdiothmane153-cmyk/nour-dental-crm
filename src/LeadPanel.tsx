import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Phone, MessageCircle, CalendarPlus, Pencil, X, StickyNote, PhoneCall, ArrowRightLeft, CalendarDays, Bot, UserCheck, Trash2, Send, Mail } from "lucide-react";
import { api, useApi } from "./api";
import { useApp } from "./store";
import { Avatar, Badge, useToast } from "./ui";
import { LeadForm } from "./forms";
import { STATUSES, SOURCES, TEMPS, RDV_STATUS, displayName, fmtPhone, fmtDate, relTime, telLink, toLocalInput, fromLocalInput } from "./lib";

const TL_ICON: Record<string, any> = { whatsapp: MessageCircle, whatsapp_in: MessageCircle, note: StickyNote, call: PhoneCall, status: ArrowRightLeft, rdv: CalendarDays, system: Bot, assign: UserCheck, visit: UserCheck };

export function LeadPanel({ id, onClose, compact }: { id: number; onClose?: () => void; compact?: boolean }) {
  const app = useApp();
  const toast = useToast();
  const nav = useNavigate();
  const { data, reload, setData } = useApi<any>(`/api/leads/${id}?b=${app.bump}`);
  const [note, setNote] = useState("");
  const [editing, setEditing] = useState(false);

  if (!data) return <div className="panel"><div className="empty">Chargement…</div></div>;
  const { lead, activities, appointments } = data;
  const name = displayName(lead);

  async function patch(body: any, msg?: string) {
    try {
      const l = await api(`/api/leads/${id}`, { method: "PATCH", body });
      setData({ ...data, lead: l });
      if (msg) toast(msg);
      reload();
      app.refresh();
    } catch (e: any) { toast(e.message, true); }
  }

  async function addNote() {
    if (!note.trim()) return;
    await api(`/api/leads/${id}/activities`, { body: { type: "note", body: note } });
    setNote("");
    reload();
  }

  async function remove() {
    if (!confirm(`Supprimer définitivement ${name} et tout son historique ?`)) return;
    await api(`/api/leads/${id}`, { method: "DELETE" });
    toast("Lead supprimé");
    app.refresh();
    onClose?.();
  }

  return (
    <div className="panel" style={{ height: "100%" }}>
      <div className="panel-top">
        <div className="name-row">
          <Avatar name={name} seed={lead.id} size="lg" />
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 dir="auto">{name}</h2>
            <div className="muted small">{fmtPhone(lead.phone)}{lead.wa_name && lead.name && lead.wa_name !== lead.name ? ` · WhatsApp : ${lead.wa_name}` : ""}</div>
          </div>
          {onClose && <button className="icon-btn" onClick={onClose} aria-label="Fermer"><X size={16} /></button>}
        </div>
        <div className="row wrap" style={{ marginTop: 14 }}>
          {lead.phone && <a className="btn sm" href={telLink(lead.phone)} onClick={() => setTimeout(() => app.newCall({ lead }), 400)}><Phone size={14} /> Appeler</a>}
          {lead.phone && !compact && <button className="btn sm" onClick={() => app.whatsapp(lead)}><MessageCircle size={14} /> WhatsApp</button>}
          <button className="btn sm" onClick={() => app.newRdv({ lead })}><CalendarPlus size={14} /> RDV</button>
          <button className="btn sm ghost" onClick={() => setEditing(true)}><Pencil size={14} /> Modifier</button>
        </div>
      </div>

      <div className="panel-scroll">
        <div className="panel-sec">
          <h4>Statut</h4>
          <div className="status-pick">
            {STATUSES.map((s) => (
              <button key={s.key} className={lead.status === s.key ? "on" : ""} style={{ ["--bc" as any]: s.color }} onClick={() => lead.status !== s.key && patch({ status: s.key }, `Statut : ${s.label}`)}>
                {s.label}
              </button>
            ))}
          </div>
          {lead.status === "perdu" && (
            <select className="select" style={{ marginTop: 10 }} value={lead.lost_reason || ""} onChange={(e) => patch({ lost_reason: e.target.value })}>
              <option value="">Raison de la perte…</option>
              {app.settings.lost_reasons.map((r) => <option key={r}>{r}</option>)}
            </select>
          )}
        </div>

        <div className="panel-sec">
          <h4>Qualification</h4>
          <dl className="kv">
            <dt>Soin</dt>
            <dd><select className="select" value={lead.soin || ""} onChange={(e) => patch({ soin: e.target.value })}><option value="">—</option>{app.settings.soins.map((s) => <option key={s}>{s}</option>)}</select></dd>
            <dt>Température</dt>
            <dd className="status-pick">
              {Object.entries(TEMPS).map(([k, v]) => (
                <button key={k} className={lead.temperature === k ? "on" : ""} style={{ ["--bc" as any]: v.color }} onClick={() => patch({ temperature: lead.temperature === k ? null : k })}>{v.label}</button>
              ))}
            </dd>
            <dt>Assigné à</dt>
            <dd><select className="select" value={lead.assigned_to || ""} onChange={(e) => patch({ assigned_to: e.target.value }, "Assignation mise à jour")}><option value="">Personne</option>{app.team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></dd>
            <dt>Relancer le</dt>
            <dd><input className="input" type="datetime-local" value={toLocalInput(lead.next_followup_at)} onChange={(e) => patch({ next_followup_at: fromLocalInput(e.target.value) })} /></dd>
            <dt>Valeur estimée</dt>
            <dd><input className="input" type="number" min="0" placeholder="DH" defaultValue={lead.estimated_value || ""} onBlur={(e) => String(lead.estimated_value || "") !== e.target.value && patch({ estimated_value: e.target.value })} /></dd>
            <dt>Source</dt><dd>{SOURCES[lead.source] || lead.source}{lead.meta?.ad?.headline ? ` · ${lead.meta.ad.headline}` : ""}{lead.meta?.campaign ? ` · ${lead.meta.campaign}` : ""}</dd>
            {(lead.city || lead.country) && <><dt>Ville / pays</dt><dd>{[lead.city, lead.country].filter(Boolean).join(", ")}</dd></>}
            {lead.email && <><dt>E-mail</dt><dd><a href={`mailto:${lead.email}`} className="row"><Mail size={13} /> {lead.email}</a></dd></>}
            <dt>Créé</dt><dd>{fmtDate(lead.created_at)}</dd>
          </dl>
          {lead.notes && <div className="small" style={{ marginTop: 12, whiteSpace: "pre-wrap", background: "var(--surface-2)", padding: 10, borderRadius: 10 }} dir="auto">{lead.notes}</div>}
        </div>

        {appointments.length > 0 && (
          <div className="panel-sec">
            <h4>Rendez-vous</h4>
            <div className="stack" style={{ gap: 8 }}>
              {appointments.map((a: any) => (
                <div key={a.id} className="row" style={{ cursor: "pointer" }} onClick={() => app.editRdv({ ...a, lead_name: name, lead_phone: lead.phone })}>
                  <CalendarDays size={15} className="muted" />
                  <div style={{ flex: 1 }}><b>{fmtDate(a.start_at, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</b> <span className="muted small">{a.soin}</span></div>
                  <Badge color={RDV_STATUS[a.status]?.color}>{RDV_STATUS[a.status]?.label}</Badge>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="panel-sec">
          <h4>Historique</h4>
          <div className="row" style={{ alignItems: "flex-end", marginBottom: 14 }}>
            <textarea className="textarea" style={{ minHeight: 42 }} rows={1} placeholder="Ajouter une note…" value={note} onChange={(e) => setNote(e.target.value)} dir="auto"
              onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) addNote(); }} />
            <button className="icon-btn" style={{ height: 42, width: 42 }} onClick={addNote} disabled={!note.trim()} aria-label="Ajouter"><Send size={15} /></button>
          </div>
          <div className="timeline">
            {activities.map((a: any) => {
              const I = TL_ICON[a.type] || StickyNote;
              return (
                <div className="tl" key={a.id}>
                  <div className="tl-ico"><I size={14} /></div>
                  <div style={{ minWidth: 0 }}>
                    <div className="tl-body" dir="auto">{a.body}</div>
                    <div className="tl-meta">{a.user_name || "Automatique"} · {relTime(a.created_at)}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {app.user.role === "admin" && (
          <div className="panel-sec" style={{ borderBottom: 0 }}>
            <button className="btn sm ghost danger" onClick={remove}><Trash2 size={14} /> Supprimer ce lead</button>
          </div>
        )}
      </div>
      {editing && <LeadForm initial={lead} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); reload(); app.refresh(); }} />}
    </div>
  );
}
