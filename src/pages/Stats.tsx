import { useState } from "react";
import { useApi } from "../api";
import { useApp } from "../store";
import { STATUSES, SOURCES, fmtMinutes, fmtDH } from "../lib";

function DayBars({ series, field, label }: { series: any[]; field: string; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...series.map((s) => s[field]));
  const W = 1000, H = 180, gap = 2;
  const bw = W / series.length;
  const ticks = [0, Math.ceil(max / 2), max];
  return (
    <div style={{ position: "relative" }}>
      <svg viewBox={`0 0 ${W} ${H + 22}`} width="100%" style={{ display: "block", overflow: "visible" }} onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => {
          const y = H - (t / max) * (H - 10);
          return <g key={t}><line x1="0" x2={W} y1={y} y2={y} stroke="var(--border)" strokeWidth="1" /><text x={W} y={y - 4} textAnchor="end" fontSize="11" fill="var(--muted)">{t}</text></g>;
        })}
        {series.map((s, i) => {
          const v = s[field];
          const h = (v / max) * (H - 10);
          const x = i * bw + gap / 2;
          const w = Math.max(1, bw - gap);
          const r = Math.min(4, w / 2, h);
          return (
            <g key={s.day} onMouseEnter={() => setHover(i)}>
              <rect x={i * bw} y="0" width={bw} height={H} fill="transparent" />
              {v > 0 && <path d={`M${x},${H} V${H - h + r} Q${x},${H - h} ${x + r},${H - h} H${x + w - r} Q${x + w},${H - h} ${x + w},${H - h + r} V${H} Z`} fill="var(--gold)" opacity={hover === null || hover === i ? 1 : 0.45} />}
            </g>
          );
        })}
        {[0, Math.floor(series.length / 2), series.length - 1].map((i) => series[i] && (
          <text key={i} x={i * bw + bw / 2} y={H + 16} fontSize="11" fill="var(--muted)" textAnchor={i === 0 ? "start" : i === series.length - 1 ? "end" : "middle"}>
            {new Date(series[i].day + "T12:00:00Z").toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}
          </text>
        ))}
        {hover !== null && <line x1={hover * bw + bw / 2} x2={hover * bw + bw / 2} y1="0" y2={H} stroke="var(--border-strong)" strokeDasharray="3 3" pointerEvents="none" />}
      </svg>
      {hover !== null && series[hover] && (
        <div className="card" style={{ position: "absolute", top: -6, left: `clamp(0px, calc(${((hover + 0.5) / series.length) * 100}% - 70px), calc(100% - 140px))`, width: 140, padding: "8px 10px", pointerEvents: "none", boxShadow: "var(--shadow)", fontSize: 12 }}>
          <div className="muted">{new Date(series[hover].day + "T12:00:00Z").toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" })}</div>
          <b>{series[hover][field]} {label}</b>
        </div>
      )}
    </div>
  );
}

function HBars({ rows, fmt = (r: any) => String(r.n), labelOf = (k: string) => k }: { rows: any[]; fmt?: (r: any) => string; labelOf?: (k: string) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  if (!rows.length) return <div className="muted small">Pas encore de données sur la période.</div>;
  return (
    <div className="bars">
      {rows.map((r) => (
        <div className="bar-row" key={r.key} title={`${labelOf(r.key)} : ${fmt(r)}`}>
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{labelOf(r.key)}</span>
          <div className="bar-track"><div className="bar-fill" style={{ width: `${(r.n / max) * 100}%` }} /></div>
          <b style={{ textAlign: "right", fontSize: 12.5 }}>{fmt(r)}</b>
        </div>
      ))}
    </div>
  );
}

export function Stats() {
  const app = useApp();
  const [days, setDays] = useState(30);
  const { data } = useApi<any>(`/api/stats?days=${days}&b=${app.bump}`);
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "—");

  return (
    <div className="page">
      <div className="page-head">
        <h1>Tableau de bord</h1>
        <div className="grow" />
        <div className="tabs">
          {[[7, "7 jours"], [30, "30 jours"], [90, "3 mois"], [365, "12 mois"]].map(([d, l]) => <button key={d} className={days === d ? "on" : ""} onClick={() => setDays(Number(d))}>{l}</button>)}
        </div>
      </div>
      {data && (
        <>
          <div className="kpis" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))" }}>
            {[
              ["Leads reçus", data.totals.leads, "sur la période"],
              ["Taux de prise de RDV", pct(data.totals.rdv_or_patient, data.totals.leads), `${data.totals.rdv_or_patient} leads avec RDV ou soignés`],
              ["Nouveaux patients", data.totals.patients, pct(data.totals.patients, data.totals.leads) + " des leads"],
              ["Première réponse", fmtMinutes(data.totals.avg_response_min), "délai moyen"],
              ["Taux d'absence", pct(data.rdv.absents, data.rdv.absents + data.rdv.venus), `${data.rdv.venus} venus · ${data.rdv.absents} absents`],
              ["Valeur en cours", fmtDH(data.totals.pipeline_value), "estimations des leads actifs"],
            ].map(([t, v, s]) => (
              <div className="card kpi" key={t as string}><div className="k-head">{t}</div><div className="k-val" style={{ fontSize: 28 }}>{v}</div><div className="k-sub">{s}</div></div>
            ))}
          </div>

          <div className="card card-pad" style={{ marginBottom: 14 }}>
            <h3>Leads reçus par jour</h3>
            <DayBars series={data.series} field="leads" label="leads" />
          </div>

          <div className="grid2" style={{ marginBottom: 14 }}>
            <div className="card card-pad">
              <h3>Par source</h3>
              <HBars rows={data.bySource} labelOf={(k) => SOURCES[k] || k} fmt={(r) => `${r.n} · ${pct(r.conv, r.n)}`} />
              <div className="muted small" style={{ marginTop: 10 }}>Nombre de leads · part qui a pris RDV</div>
            </div>
            <div className="card card-pad">
              <h3>Où en sont les leads</h3>
              <HBars rows={STATUSES.map((s) => ({ key: s.key, n: data.byStatus.find((b: any) => b.key === s.key)?.n || 0 }))} labelOf={(k) => STATUSES.find((s) => s.key === k)?.label || k} />
            </div>
          </div>
          <div className="grid2" style={{ marginBottom: 14 }}>
            <div className="card card-pad"><h3>Soins demandés</h3><HBars rows={data.bySoin} /></div>
            <div className="card card-pad"><h3>Par membre de l'équipe</h3><HBars rows={data.byAgent} fmt={(r) => `${r.n} · ${pct(r.conv, r.n)}`} /></div>
          </div>
          <div className="card card-pad"><h3>Raisons de perte</h3><HBars rows={data.lost} /></div>
        </>
      )}
    </div>
  );
}
