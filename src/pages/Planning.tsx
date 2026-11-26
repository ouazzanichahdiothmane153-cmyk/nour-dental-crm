import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Plus, CalendarDays } from "lucide-react";
import { useApi } from "../api";
import { useApp } from "../store";
import { Badge, Empty } from "../ui";
import { RDV_STATUS, TZ, dayKey, fmtHour, fmtPhone, fromLocalInput } from "../lib";

const START_H = 8, END_H = 20, SLOT = 56;

function tzParts(d: string | Date) {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(d));
  return { h: Number(p.find((x) => x.type === "hour")!.value), m: Number(p.find((x) => x.type === "minute")!.value) };
}
function addDays(key: string, n: number) {
  const d = new Date(key + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function mondayOf(key: string) {
  const d = new Date(key + "T12:00:00Z");
  const wd = (d.getUTCDay() + 6) % 7;
  return addDays(key, -wd);
}

export function Planning() {
  const app = useApp();
  const mobile = typeof window !== "undefined" && window.innerWidth < 900;
  const [view, setView] = useState<"week" | "day" | "list">(mobile ? "day" : "week");
  const [anchor, setAnchor] = useState(dayKey(new Date()));
  const [prat, setPrat] = useState("");
  const [sunday, setSunday] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 60000); return () => clearInterval(t); }, []);

  const days = useMemo(() => {
    if (view === "day") return [anchor];
    if (view === "list") return Array.from({ length: 14 }, (_, i) => addDays(anchor, i));
    const m = mondayOf(anchor);
    return Array.from({ length: sunday ? 7 : 6 }, (_, i) => addDays(m, i));
  }, [view, anchor, sunday]);

  const from = fromLocalInput(days[0] + "T00:00")!;
  const to = fromLocalInput(addDays(days[days.length - 1], 1) + "T00:00")!;
  const { data } = useApi<any[]>(`/api/appointments?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&b=${app.bump}`, 30000);
  const appts = (data || []).filter((a) => !prat || a.praticien === prat);
  const today = dayKey(new Date());
  const step = view === "week" ? 7 : view === "list" ? 14 : 1;
  const title = view === "day"
    ? new Date(anchor + "T12:00:00Z").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })
    : `${new Date(days[0] + "T12:00:00Z").toLocaleDateString("fr-FR", { day: "numeric", month: "short" })} – ${new Date(days[days.length - 1] + "T12:00:00Z").toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" })}`;
  const now = tzParts(new Date());

  return (
    <div className="page">
      <div className="page-head">
        <h1>Planning</h1>
        <div className="row">
          <button className="icon-btn" onClick={() => setAnchor(addDays(anchor, -step))}><ChevronLeft size={16} /></button>
          <button className="btn sm" onClick={() => setAnchor(today)}>Aujourd'hui</button>
          <button className="icon-btn" onClick={() => setAnchor(addDays(anchor, step))}><ChevronRight size={16} /></button>
        </div>
        <div className="sub" style={{ textTransform: "capitalize", fontWeight: 700, color: "var(--text)" }}>{title}</div>
        <div className="grow" />
        <div className="tabs">
          <button className={view === "day" ? "on" : ""} onClick={() => setView("day")}>Jour</button>
          <button className={view === "week" ? "on" : ""} onClick={() => setView("week")}>Semaine</button>
          <button className={view === "list" ? "on" : ""} onClick={() => setView("list")}>Liste</button>
        </div>
        {app.settings.praticiens.length > 1 && (
          <select className="select" style={{ width: 170 }} value={prat} onChange={(e) => setPrat(e.target.value)}>
            <option value="">Tous les praticiens</option>{app.settings.praticiens.map((p) => <option key={p}>{p}</option>)}
          </select>
        )}
        {view === "week" && <label className="row small"><input type="checkbox" checked={sunday} onChange={(e) => setSunday(e.target.checked)} /> Dimanche</label>}
        <button className="btn gold" onClick={() => app.newRdv({})}><Plus size={16} /> Nouveau RDV</button>
      </div>

      {view === "list" ? (
        <div className="card">
          {appts.length === 0 && <Empty icon={<CalendarDays size={30} />} title="Aucun rendez-vous sur les 14 prochains jours" />}
          {days.map((d) => {
            const list = appts.filter((a) => dayKey(a.start_at) === d);
            if (!list.length) return null;
            return (
              <div key={d}>
                <div className="section-head" style={{ cursor: "default", textTransform: "capitalize" }}>{new Date(d + "T12:00:00Z").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}<span className="n">{list.length}</span></div>
                {list.map((a) => (
                  <div className="lrow" key={a.id} onClick={() => app.editRdv(a)} style={{ gridTemplateColumns: "70px 1fr 1fr 120px" }}>
                    <b>{fmtHour(a.start_at)}</b>
                    <div><b dir="auto">{a.lead_name || "Patient"}</b> <span className="muted small">{fmtPhone(a.lead_phone)}</span></div>
                    <div className="what">{a.soin || "—"}{a.praticien ? ` · ${a.praticien}` : ""}</div>
                    <Badge color={RDV_STATUS[a.status]?.color}>{RDV_STATUS[a.status]?.label}</Badge>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="card" style={{ overflow: "auto", maxHeight: "calc(100vh - 130px)" }}>
          <div className="cal" style={{ ["--days" as any]: days.length, minWidth: view === "week" ? 760 : 0 }}>
            <div className="cal-head" />
            {days.map((d) => (
              <div key={d} className={`cal-head ${d === today ? "today" : ""}`}>
                <small>{new Date(d + "T12:00:00Z").toLocaleDateString("fr-FR", { weekday: "short" })}</small>
                {new Date(d + "T12:00:00Z").getUTCDate()}
              </div>
            ))}
            <div>{Array.from({ length: END_H - START_H }, (_, i) => <div key={i} className="cal-hour">{String(START_H + i).padStart(2, "0")}:00</div>)}</div>
            {days.map((d) => (
              <div key={d} className="cal-col">
                {Array.from({ length: END_H - START_H }, (_, i) => (
                  <div key={i} className="cal-slot" onClick={() => app.newRdv({ start: `${d}T${String(START_H + i).padStart(2, "0")}:00` })} />
                ))}
                {d === today && now.h >= START_H && now.h < END_H && <div className="now-line" style={{ top: ((now.h - START_H) * 60 + now.m) * (SLOT / 60) }} />}
                {appts.filter((a) => dayKey(a.start_at) === d).map((a) => {
                  const p = tzParts(a.start_at);
                  const top = Math.max(0, ((p.h - START_H) * 60 + p.m) * (SLOT / 60));
                  const h = Math.max(24, a.duration_min * (SLOT / 60) - 2);
                  const st = RDV_STATUS[a.status] || RDV_STATUS.prevu;
                  return (
                    <div key={a.id} className="ev" style={{ top, height: h, ["--bc" as any]: st.color, opacity: a.status === "annule" ? 0.5 : 1 }} onClick={() => app.editRdv(a)} title={`${a.lead_name} · ${a.soin || ""}`}>
                      <b dir="auto">{fmtHour(a.start_at)} {a.lead_name || "Patient"}</b>
                      {h > 34 && <span className="muted">{a.soin || st.label}</span>}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
