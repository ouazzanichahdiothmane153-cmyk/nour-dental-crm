import { useEffect, useState } from "react";
import { Search, Trash2 } from "lucide-react";
import { api } from "./api";
import { useApp } from "./store";
import { Modal, useToast } from "./ui";
import { SOURCES, STATUSES, TEMPS, RDV_STATUS, displayName, fmtPhone, toLocalInput, fromLocalInput } from "./lib";

// ---------------- Lead ----------------
export function LeadForm({ initial, onClose, onSaved }: { initial?: any; onClose: () => void; onSaved: (lead: any) => void }) {
  const { settings, team } = useApp();
  const toast = useToast();
  const editing = !!initial?.id;
  const [f, setF] = useState<any>({
    name: "", phone: "", email: "", soin: "", source: "manuel", status: "nouveau", temperature: "", assigned_to: "",
    city: "", country: "", estimated_value: "", notes: "", ...initial,
    phone_display: initial?.phone ? (initial.phone.startsWith("212") ? "0" + initial.phone.slice(3) : "+" + initial.phone) : initial?.phone_display || "",
  });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    const payload: any = { ...f, phone: f.phone_display };
    delete payload.phone_display;
    if (editing) for (const k of ["id", "created_at", "updated_at", "meta", "activities", "assigned_name", "next_rdv"]) delete payload[k];
    try {
      const lead = editing ? await api(`/api/leads/${initial.id}`, { method: "PATCH", body: payload }) : await api("/api/leads", { body: payload });
      toast(editing ? "Lead mis à jour" : "Lead ajouté");
      onSaved(lead);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  return (
    <Modal title={editing ? "Modifier le lead" : "Nouveau lead"} onClose={onClose} width={620}>
      <form className="stack" onSubmit={submit}>
        <div className="grid2">
          <div className="field"><label>Nom complet</label><input className="input" value={f.name} onChange={set("name")} autoFocus dir="auto" /></div>
          <div className="field"><label>Téléphone / WhatsApp</label><input className="input" value={f.phone_display} onChange={set("phone_display")} placeholder="06 12 34 56 78 ou +33…" inputMode="tel" /></div>
        </div>
        <div className="grid2">
          <div className="field"><label>Soin demandé</label>
            <select className="select" value={f.soin || ""} onChange={set("soin")}><option value="">—</option>{settings.soins.map((s) => <option key={s}>{s}</option>)}</select>
          </div>
          <div className="field"><label>Source</label>
            <select className="select" value={f.source} onChange={set("source")}>{Object.entries(SOURCES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </div>
        </div>
        <div className="grid3">
          <div className="field"><label>Statut</label>
            <select className="select" value={f.status} onChange={set("status")}>{STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select>
          </div>
          <div className="field"><label>Température</label>
            <select className="select" value={f.temperature || ""} onChange={set("temperature")}><option value="">—</option>{Object.entries(TEMPS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
          </div>
          <div className="field"><label>Assigné à</label>
            <select className="select" value={f.assigned_to || ""} onChange={set("assigned_to")}><option value="">Personne</option>{team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
          </div>
        </div>
        <div className="grid3">
          <div className="field"><label>Ville</label><input className="input" value={f.city || ""} onChange={set("city")} dir="auto" /></div>
          <div className="field"><label>Pays</label><input className="input" value={f.country || ""} onChange={set("country")} placeholder="Maroc, France…" /></div>
          <div className="field"><label>Valeur estimée (DH)</label><input className="input" type="number" min="0" value={f.estimated_value || ""} onChange={set("estimated_value")} /></div>
        </div>
        <div className="field"><label>E-mail</label><input className="input" type="email" value={f.email || ""} onChange={set("email")} /></div>
        <div className="field"><label>Notes</label><textarea className="textarea" value={f.notes || ""} onChange={set("notes")} dir="auto" /></div>
        {err && <div className="err">{err}</div>}
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button type="button" className="btn ghost" onClick={onClose}>Annuler</button>
          <button className="btn gold" disabled={busy}>{editing ? "Enregistrer" : "Ajouter le lead"}</button>
        </div>
      </form>
    </Modal>
  );
}

// ---------------- Recherche patient ----------------
function LeadPicker({ value, onChange }: { value: any; onChange: (lead: any | null) => void }) {
  const [qv, setQ] = useState("");
  const [items, setItems] = useState<any[]>([]);
  useEffect(() => {
    if (qv.trim().length < 2) { setItems([]); return; }
    const t = setTimeout(() => api(`/api/leads?q=${encodeURIComponent(qv)}&limit=8&sort=activity`).then((r) => setItems(r.items)).catch(() => {}), 220);
    return () => clearTimeout(t);
  }, [qv]);
  if (value) {
    return (
      <div className="row" style={{ border: "1px solid var(--border)", borderRadius: 11, padding: "6px 6px 6px 12px", background: "var(--surface-2)" }}>
        <div style={{ flex: 1 }}><b>{displayName(value)}</b> <span className="muted small">{fmtPhone(value.phone)}</span></div>
        <button type="button" className="btn sm ghost" onClick={() => onChange(null)}>Changer</button>
      </div>
    );
  }
  return (
    <div style={{ position: "relative" }}>
      <div className="search"><Search size={15} /><input className="input" placeholder="Rechercher un patient (nom ou téléphone)…" value={qv} onChange={(e) => setQ(e.target.value)} /></div>
      {items.length > 0 && (
        <div className="card" style={{ position: "absolute", left: 0, right: 0, top: 42, zIndex: 5, padding: 4, boxShadow: "var(--shadow)" }}>
          {items.map((l) => (
            <div key={l.id} className="conv" onClick={() => { onChange(l); setQ(""); }}>
              <div className="c-mid"><b>{displayName(l)}</b> <span className="muted small">{fmtPhone(l.phone)}</span></div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------- Rendez-vous ----------------
export function RdvForm({ initial, onClose, onSaved }: { initial?: any; onClose: () => void; onSaved: () => void }) {
  const { settings } = useApp();
  const toast = useToast();
  const editing = !!initial?.id;
  const defaultStart = () => {
    const d = new Date(Date.now() + 864e5);
    d.setUTCMinutes(0, 0, 0);
    return toLocalInput(d.toISOString());
  };
  const [lead, setLead] = useState<any>(initial?.lead || (initial?.lead_id ? { id: initial.lead_id, name: initial.lead_name, phone: initial.lead_phone } : null));
  const [newP, setNewP] = useState({ name: "", phone: "" });
  const [f, setF] = useState<any>({
    start: initial?.start_at ? toLocalInput(initial.start_at) : initial?.start || defaultStart(),
    duration_min: initial?.duration_min || 30,
    soin: initial?.soin || initial?.lead?.soin || "",
    praticien: initial?.praticien || settings.praticiens[0] || "",
    status: initial?.status || "prevu",
    notes: initial?.notes || "",
    notify: false,
  });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    const payload: any = {
      start_at: fromLocalInput(f.start), duration_min: Number(f.duration_min), soin: f.soin, praticien: f.praticien,
      status: f.status, notes: f.notes, notify: f.notify,
    };
    try {
      let r: any;
      if (editing) r = await api(`/api/appointments/${initial.id}`, { method: "PATCH", body: payload });
      else {
        if (lead) payload.lead_id = lead.id; else { payload.name = newP.name; payload.phone = newP.phone; }
        r = await api("/api/appointments", { body: payload });
      }
      if (r.warning) toast(r.warning, true); else toast(editing ? "Rendez-vous mis à jour" : f.notify ? "RDV créé et confirmation envoyée" : "Rendez-vous créé");
      onSaved();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  async function remove() {
    if (!confirm("Supprimer ce rendez-vous ?")) return;
    await api(`/api/appointments/${initial.id}`, { method: "DELETE" });
    toast("Rendez-vous supprimé");
    onSaved();
  }

  return (
    <Modal title={editing ? "Rendez-vous" : "Nouveau rendez-vous"} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <div className="field">
          <label>Patient</label>
          {editing ? <div><b>{initial.lead_name || "—"}</b> <span className="muted small">{fmtPhone(initial.lead_phone)}</span></div> : <LeadPicker value={lead} onChange={setLead} />}
        </div>
        {!editing && !lead && (
          <div className="grid2">
            <div className="field"><label>Ou nouveau patient : nom</label><input className="input" value={newP.name} onChange={(e) => setNewP({ ...newP, name: e.target.value })} dir="auto" /></div>
            <div className="field"><label>Téléphone</label><input className="input" value={newP.phone} onChange={(e) => setNewP({ ...newP, phone: e.target.value })} inputMode="tel" placeholder="06…" /></div>
          </div>
        )}
        <div className="grid2">
          <div className="field"><label>Date et heure</label><input className="input" type="datetime-local" value={f.start} onChange={set("start")} required step={900} /></div>
          <div className="field"><label>Durée</label>
            <select className="select" value={f.duration_min} onChange={set("duration_min")}>{[15, 30, 45, 60, 90, 120, 180].map((m) => <option key={m} value={m}>{m < 60 ? `${m} min` : `${m / 60} h${m % 60 ? " 30" : ""}`}</option>)}</select>
          </div>
        </div>
        <div className="grid2">
          <div className="field"><label>Soin</label>
            <select className="select" value={f.soin} onChange={set("soin")}><option value="">—</option>{settings.soins.map((s) => <option key={s}>{s}</option>)}</select>
          </div>
          <div className="field"><label>Praticien</label>
            <select className="select" value={f.praticien} onChange={set("praticien")}><option value="">—</option>{settings.praticiens.map((s) => <option key={s}>{s}</option>)}</select>
          </div>
        </div>
        {editing && (
          <div className="field"><label>Statut</label>
            <div className="status-pick">
              {Object.entries(RDV_STATUS).map(([k, v]) => (
                <button type="button" key={k} className={f.status === k ? "on" : ""} style={{ ["--bc" as any]: v.color }} onClick={() => setF({ ...f, status: k })}>{v.label}</button>
              ))}
            </div>
          </div>
        )}
        <div className="field"><label>Notes</label><textarea className="textarea" style={{ minHeight: 60 }} value={f.notes} onChange={set("notes")} dir="auto" /></div>
        <label className="row small" style={{ cursor: "pointer" }}>
          <input type="checkbox" checked={f.notify} onChange={set("notify")} /> Envoyer la confirmation au patient sur WhatsApp
        </label>
        {err && <div className="err">{err}</div>}
        <div className="row">
          {editing && <button type="button" className="btn ghost danger" onClick={remove}><Trash2 size={15} /> Supprimer</button>}
          <div style={{ flex: 1 }} />
          <button type="button" className="btn ghost" onClick={onClose}>Annuler</button>
          <button className="btn gold" disabled={busy}>{editing ? "Enregistrer" : "Créer le RDV"}</button>
        </div>
      </form>
    </Modal>
  );
}

// ---------------- Appel ----------------
const OUTCOMES = ["A répondu", "Pas de réponse", "À rappeler", "RDV pris", "Pas intéressé"];

export function CallForm({ initial, onClose, onSaved }: { initial?: any; onClose: () => void; onSaved: (leadId: number, outcome: string) => void }) {
  const { settings } = useApp();
  const toast = useToast();
  const [lead, setLead] = useState<any>(initial?.lead || null);
  const [newP, setNewP] = useState({ name: "", phone: "", soin: "" });
  const [outcome, setOutcome] = useState("A répondu");
  const [note, setNote] = useState("");
  const [followup, setFollowup] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      let id = lead?.id;
      if (!id) {
        const l = await api("/api/leads", { body: { name: newP.name, phone: newP.phone, soin: newP.soin, source: "telephone", status: "contacte" } });
        id = l.id;
      }
      await api(`/api/leads/${id}/activities`, { body: { type: "call", outcome, body: note } });
      const patch: any = {};
      if (followup) patch.next_followup_at = fromLocalInput(followup);
      if (outcome === "Pas intéressé") { patch.status = "perdu"; patch.lost_reason = "Pas intéressé"; }
      if (Object.keys(patch).length) await api(`/api/leads/${id}`, { method: "PATCH", body: patch });
      toast("Appel enregistré");
      onSaved(id, outcome);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  return (
    <Modal title="Nouvel appel" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <div className="field"><label>Patient existant</label><LeadPicker value={lead} onChange={setLead} /></div>
        {!lead && (
          <>
            <div className="grid2">
              <div className="field"><label>Ou nouveau : nom</label><input className="input" value={newP.name} onChange={(e) => setNewP({ ...newP, name: e.target.value })} dir="auto" /></div>
              <div className="field"><label>Téléphone</label><input className="input" value={newP.phone} onChange={(e) => setNewP({ ...newP, phone: e.target.value })} inputMode="tel" placeholder="06…" /></div>
            </div>
            <div className="field"><label>Soin demandé</label>
              <select className="select" value={newP.soin} onChange={(e) => setNewP({ ...newP, soin: e.target.value })}><option value="">—</option>{settings.soins.map((s) => <option key={s}>{s}</option>)}</select>
            </div>
          </>
        )}
        <div className="field"><label>Résultat</label>
          <div className="status-pick">{OUTCOMES.map((o) => <button type="button" key={o} className={outcome === o ? "on" : ""} style={{ ["--bc" as any]: "var(--gold)" }} onClick={() => setOutcome(o)}>{o}</button>)}</div>
        </div>
        <div className="field"><label>Compte rendu</label><textarea className="textarea" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ce que le patient a demandé, budget, disponibilités…" dir="auto" /></div>
        {(outcome === "À rappeler" || outcome === "Pas de réponse") && (
          <div className="field"><label>Rappeler le</label><input className="input" type="datetime-local" value={followup} onChange={(e) => setFollowup(e.target.value)} /></div>
        )}
        {err && <div className="err">{err}</div>}
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button type="button" className="btn ghost" onClick={onClose}>Annuler</button>
          <button className="btn gold" disabled={busy || (!lead && !newP.phone && !newP.name)}>{outcome === "RDV pris" ? "Enregistrer et fixer le RDV" : "Enregistrer l'appel"}</button>
        </div>
      </form>
    </Modal>
  );
}
