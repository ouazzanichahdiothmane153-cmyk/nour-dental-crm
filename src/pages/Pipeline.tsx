import { useState } from "react";
import { api, useApi } from "../api";
import { useApp } from "../store";
import { Avatar, useToast } from "../ui";
import { STATUSES, TEMPS, displayName, fmtDH, relTime } from "../lib";

export function Pipeline() {
  const app = useApp();
  const toast = useToast();
  const [soin, setSoin] = useState("");
  const [assigned, setAssigned] = useState("");
  const { data, setData } = useApi<any>(`/api/leads?limit=1000&sort=activity&soin=${encodeURIComponent(soin)}&assigned=${assigned}&b=${app.bump}`);
  const [over, setOver] = useState<string | null>(null);
  const [dragId, setDragId] = useState<number | null>(null);
  const [showLost, setShowLost] = useState(false);
  const items: any[] = data?.items || [];
  const cols = STATUSES.filter((s) => showLost || s.key !== "perdu");

  async function move(id: number, status: string) {
    const lead = items.find((l) => l.id === id);
    if (!lead || lead.status === status) return;
    setData({ ...data, items: items.map((l) => (l.id === id ? { ...l, status } : l)) });
    try {
      await api(`/api/leads/${id}`, { method: "PATCH", body: { status } });
      if (status === "perdu") toast("Marqué perdu. Précisez la raison dans la fiche."); else if (status === "rdv" && !lead.next_rdv) app.newRdv({ lead });
      app.refresh();
    } catch (e: any) { toast(e.message, true); app.refresh(); }
  }

  return (
    <div className="page" style={{ display: "flex", flexDirection: "column" }}>
      <div className="page-head">
        <h1>Pipeline</h1>
        <div className="sub">{items.filter((l) => l.status !== "perdu").length} leads actifs · glissez une carte pour changer son statut</div>
        <div className="grow" />
        <select className="select" style={{ width: 200 }} value={soin} onChange={(e) => setSoin(e.target.value)}>
          <option value="">Tous les soins</option>{app.settings.soins.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select className="select" style={{ width: 170 }} value={assigned} onChange={(e) => setAssigned(e.target.value)}>
          <option value="">Toute l'équipe</option><option value="me">Mes leads</option><option value="none">Non assignés</option>
          {app.team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <label className="row small"><input type="checkbox" checked={showLost} onChange={(e) => setShowLost(e.target.checked)} /> Perdus</label>
      </div>
      <div className="board" style={{ gridTemplateColumns: `repeat(${cols.length}, minmax(230px, 1fr))`, flex: 1 }}>
        {cols.map((s) => {
          const list = items.filter((l) => l.status === s.key);
          const total = list.reduce((a, l) => a + (Number(l.estimated_value) || 0), 0);
          return (
            <div key={s.key} className={`col ${over === s.key ? "over" : ""}`}
              onDragOver={(e) => { e.preventDefault(); setOver(s.key); }} onDragLeave={() => setOver(null)}
              onDrop={(e) => { e.preventDefault(); setOver(null); const id = Number(e.dataTransfer.getData("text/plain")); if (id) move(id, s.key); }}>
              <div className="col-head">
                <span className="dot" style={{ background: s.color }} />{s.label}
                <span className="n">{list.length}{total ? ` · ${fmtDH(total)}` : ""}</span>
              </div>
              <div className="col-body">
                {list.map((l) => (
                  <div key={l.id} className={`kcard ${dragId === l.id ? "dragging" : ""}`} draggable
                    onDragStart={(e) => { e.dataTransfer.setData("text/plain", String(l.id)); setDragId(l.id); }} onDragEnd={() => setDragId(null)}
                    onClick={() => app.openLead(l.id)}>
                    <div className="row" style={{ alignItems: "flex-start" }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <b dir="auto">{displayName(l)}</b>
                        <div className="muted small" dir="auto">{l.soin || "Soin non précisé"}</div>
                      </div>
                      {l.assigned_name && <Avatar name={l.assigned_name} seed={l.assigned_to} size="sm" />}
                    </div>
                    <div className="meta">
                      {l.temperature && <span className="chip" style={{ color: TEMPS[l.temperature]?.color }}>{TEMPS[l.temperature]?.label}</span>}
                      {l.estimated_value && <span className="chip">{fmtDH(Number(l.estimated_value))}</span>}
                      {l.unread > 0 && <span className="chip" style={{ color: "var(--c-green)" }}>{l.unread} non lu{l.unread > 1 ? "s" : ""}</span>}
                      {l.next_rdv && <span className="chip" style={{ color: "var(--gold)" }}>RDV {new Date(l.next_rdv).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}</span>}
                      <span className="chip muted">{relTime(l.last_message_at || l.updated_at)}</span>
                    </div>
                  </div>
                ))}
                {list.length === 0 && <div className="muted small" style={{ textAlign: "center", padding: 20 }}>Déposez une carte ici</div>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
