import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Search, Plus, Download, Users } from "lucide-react";
import { useApi } from "../api";
import { useApp } from "../store";
import { Avatar, Badge, Empty, StatusBadge } from "../ui";
import { STATUSES, SOURCES, TEMPS, displayName, fmtPhone, relTime, fmtDH } from "../lib";

export function Leads() {
  const app = useApp();
  const [sp, setSp] = useSearchParams();
  const inputRef = useRef<HTMLInputElement>(null);
  const [qv, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [f, setF] = useState({ status: "", source: "", soin: "", assigned: "", temperature: "" });

  useEffect(() => { const t = setTimeout(() => setDebounced(qv), 250); return () => clearTimeout(t); }, [qv]);
  useEffect(() => {
    if (sp.get("focus")) { inputRef.current?.focus(); sp.delete("focus"); setSp(sp, { replace: true }); }
  }, [sp]);

  const params = new URLSearchParams({ q: debounced, ...f, limit: "500" });
  const { data } = useApi<any>(`/api/leads?${params}&b=${app.bump}`);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });

  return (
    <div className="page">
      <div className="page-head">
        <h1>Leads</h1>
        <div className="sub">{data ? `${data.total} au total` : ""}</div>
        <div className="grow" />
        {app.user.role === "admin" && <a className="btn" href={`/api/leads/export?${params}`}><Download size={16} /> Export CSV</a>}
        <button className="btn gold" onClick={() => app.newLead({})}><Plus size={16} /> Nouveau lead</button>
      </div>
      <div className="row wrap" style={{ marginBottom: 14 }}>
        <div className="search" style={{ flex: "1 1 260px" }}><Search size={15} /><input ref={inputRef} className="input" placeholder="Rechercher un nom, un numéro, une note…" value={qv} onChange={(e) => setQ(e.target.value)} /></div>
        <select className="select" style={{ width: 150 }} value={f.status} onChange={set("status")}><option value="">Tous statuts</option>{STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select>
        <select className="select" style={{ width: 150 }} value={f.source} onChange={set("source")}><option value="">Toutes sources</option>{Object.entries(SOURCES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select className="select" style={{ width: 180 }} value={f.soin} onChange={set("soin")}><option value="">Tous les soins</option>{app.settings.soins.map((s) => <option key={s}>{s}</option>)}</select>
        <select className="select" style={{ width: 130 }} value={f.temperature} onChange={set("temperature")}><option value="">Température</option>{Object.entries(TEMPS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
        <select className="select" style={{ width: 160 }} value={f.assigned} onChange={set("assigned")}><option value="">Toute l'équipe</option><option value="me">Mes leads</option><option value="none">Non assignés</option>{app.team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
      </div>
      <div className="card" style={{ overflow: "auto" }}>
        {data && data.items.length === 0 ? (
          <Empty icon={<Users size={30} />} title={debounced || Object.values(f).some(Boolean) ? "Aucun résultat" : "Aucun lead pour l'instant"}>
            {debounced || Object.values(f).some(Boolean) ? "Essayez d'autres filtres." : "Ajoutez un lead à la main ou connectez WhatsApp et le formulaire du site dans les Paramètres."}
          </Empty>
        ) : (
          <table className="tbl">
            <thead><tr><th>Nom</th><th className="hide-m">Téléphone</th><th>Statut</th><th className="hide-m">Soin</th><th className="hide-m">Source</th><th className="hide-m">Assigné</th><th className="hide-m">Valeur</th><th className="hide-m">Activité</th></tr></thead>
            <tbody>
              {data?.items.map((l: any) => (
                <tr key={l.id} className="click" onClick={() => app.openLead(l.id)}>
                  <td><div className="row" style={{ gap: 10 }}><Avatar name={displayName(l)} seed={l.id} size="sm" /><div><b dir="auto">{displayName(l)}</b>{l.temperature && <div className="small" style={{ color: TEMPS[l.temperature].color }}>{TEMPS[l.temperature].label}</div>}</div></div></td>
                  <td className="hide-m muted">{fmtPhone(l.phone)}</td>
                  <td><StatusBadge status={l.status} /></td>
                  <td className="hide-m">{l.soin || <span className="muted">—</span>}</td>
                  <td className="hide-m"><Badge color="var(--c-gray)" plain>{SOURCES[l.source] || l.source}</Badge></td>
                  <td className="hide-m">{l.assigned_name || <span className="muted">—</span>}</td>
                  <td className="hide-m">{l.estimated_value ? fmtDH(Number(l.estimated_value)) : <span className="muted">—</span>}</td>
                  <td className="hide-m muted small">{relTime(l.last_message_at || l.updated_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
