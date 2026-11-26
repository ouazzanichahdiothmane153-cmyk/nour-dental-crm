import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlarmClock, CalendarCheck, UserPlus, Zap, ChevronDown, ChevronRight, Phone, MessageCircle, Clock, CalendarDays, PartyPopper } from "lucide-react";
import { api, useApi } from "../api";
import { useApp } from "../store";
import { Avatar, Badge, Empty, Spark, StatusBadge, useToast } from "../ui";
import { SOURCES, RDV_STATUS, displayName, fmtPhone, fmtMinutes, relTime, daysSince, fmtHour, telLink, fromLocalInput } from "../lib";

function LeadRow({ l, tag }: { l: any; tag?: React.ReactNode }) {
  const app = useApp();
  const nav = useNavigate();
  const toast = useToast();
  async function snooze(e: React.MouseEvent) {
    e.stopPropagation();
    const d = new Date(Date.now() + 864e5);
    const local = d.toISOString().slice(0, 10) + "T10:00";
    await api(`/api/leads/${l.id}`, { method: "PATCH", body: { next_followup_at: fromLocalInput(local) } });
    toast("Relance reportée à demain 10 h");
    app.refresh();
  }
  return (
    <div className="lrow" onClick={() => app.openLead(l.id)}>
      <div className="who">
        <Avatar name={displayName(l)} seed={l.id} />
        <div style={{ minWidth: 0 }}>
          <b dir="auto">{displayName(l)}</b>
          <span>{l.name ? fmtPhone(l.phone) : SOURCES[l.source]}{l.assigned_name ? ` · ${l.assigned_name}` : ""}</span>
        </div>
      </div>
      <div className="what" dir="auto">{l.soin || l.last_message_preview || SOURCES[l.source]}</div>
      <div className="st"><StatusBadge status={l.status} /></div>
      <div className="hide-m">{tag}</div>
      <div className="acts" onClick={(e) => e.stopPropagation()}>
        {l.phone && <a className="icon-btn" href={telLink(l.phone)} title="Appeler" onClick={() => setTimeout(() => app.newCall({ lead: l }), 400)}><Phone size={15} /></a>}
        {l.phone && <button className="icon-btn" title="WhatsApp" onClick={() => nav(`/messages/${l.id}`)}><MessageCircle size={15} /></button>}
        <button className="icon-btn" title="Relancer demain" onClick={snooze}><Clock size={15} /></button>
      </div>
    </div>
  );
}

function Section({ title, color, items, children, defaultOpen = true }: { title: string; color: string; items: number; children: React.ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="card section">
      <div className="section-head" onClick={() => setOpen(!open)}>
        {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        <span className="dot" style={{ background: color }} />
        {title}
        <span className="n">{items}</span>
      </div>
      {open && children}
    </div>
  );
}

export function Today() {
  const app = useApp();
  const { data } = useApi<any>(`/api/today?b=${app.bump}`, 30000);
  if (!data) return <div className="page"><div className="page-head"><h1>Aujourd'hui</h1></div></div>;
  const { nouveaux, nonLus, relance, rdv, stats, spark } = data;
  const aTraiter = nouveaux.length + nonLus.length + relance.length;
  const sparkVals = spark.map((s: any) => s.n);
  const trend = stats.prev_week_leads ? Math.round(((stats.week_leads - stats.prev_week_leads) / stats.prev_week_leads) * 100) : null;
  const hello = new Date().getHours() < 18 ? "Bonjour" : "Bonsoir";

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Aujourd'hui</h1>
          <div className="sub">{hello} {app.user.name.split(" ")[0]} · {new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}</div>
        </div>
        <div className="grow" />
        <button className="btn" onClick={() => app.newRdv({})}><CalendarDays size={16} /> Nouveau RDV</button>
      </div>

      <div className="kpis">
        <div className="card kpi">
          <div className="k-head"><span className="k-ico" style={{ background: "#ef5a5a" }}><AlarmClock size={17} /></span>À traiter maintenant</div>
          <div className="k-val">{aTraiter}</div>
          <div className="k-sub">{nouveaux.length} nouveaux · {nonLus.length} non lus · {relance.length} à relancer</div>
        </div>
        <div className="card kpi">
          <div className="k-head"><span className="k-ico" style={{ background: "var(--gold-grad)" }}><CalendarCheck size={17} color="#1b1406" /></span>RDV aujourd'hui</div>
          <div className="k-val">{rdv.length}</div>
          <div className="k-sub">{stats.week_rdv} prévus sur les 7 prochains jours</div>
        </div>
        <div className="card kpi">
          <div className="k-head"><span className="k-ico" style={{ background: "#3f7cd9" }}><UserPlus size={17} /></span>Nouveaux leads (7 j)</div>
          <div className="k-val">{stats.week_leads}</div>
          <div className="k-sub">{trend === null ? "Courbe des 14 derniers jours" : `${trend >= 0 ? "+" : ""}${trend} % vs semaine précédente`}</div>
          <Spark data={sparkVals} color="var(--gold)" />
        </div>
        <div className="card kpi">
          <div className="k-head"><span className="k-ico" style={{ background: "#8b5cf6" }}><Zap size={17} /></span>Première réponse</div>
          <div className="k-val">{fmtMinutes(stats.avg_response_min)}</div>
          <div className="k-sub">moyenne 30 j · {stats.month_patients} nouveaux patients ce mois</div>
        </div>
      </div>

      {aTraiter === 0 && rdv.length === 0 && (
        <div className="card"><Empty icon={<PartyPopper size={30} />} title="Tout est à jour">Aucun lead en attente. Les nouveaux messages WhatsApp et formulaires apparaîtront ici.</Empty></div>
      )}

      {rdv.length > 0 && (
        <Section title="Rendez-vous du jour" color="var(--gold)" items={rdv.length}>
          {rdv.map((a: any) => (
            <div className="lrow" key={a.id} onClick={() => app.editRdv(a)}>
              <div className="who">
                <div className="avatar" style={{ background: "var(--gold-soft)", color: "var(--gold-strong)", fontSize: 12 }}>{fmtHour(a.start_at)}</div>
                <div style={{ minWidth: 0 }}><b dir="auto">{a.lead_name || "Patient"}</b><span>{fmtPhone(a.lead_phone)}</span></div>
              </div>
              <div className="what">{a.soin || a.lead_soin || "—"}{a.praticien ? ` · ${a.praticien}` : ""}</div>
              <div className="st"><Badge color={RDV_STATUS[a.status]?.color}>{RDV_STATUS[a.status]?.label}</Badge></div>
              <div className="hide-m muted small">{a.duration_min} min</div>
              <div className="acts" onClick={(e) => e.stopPropagation()}>
                {a.lead_phone && <a className="icon-btn" href={telLink(a.lead_phone)}><Phone size={15} /></a>}
                {a.lead_id && <button className="icon-btn" onClick={() => app.openLead(a.lead_id)} title="Fiche"><ChevronRight size={15} /></button>}
              </div>
            </div>
          ))}
        </Section>
      )}

      {nouveaux.length > 0 && (
        <Section title="Nouveaux leads : à contacter" color="var(--c-blue)" items={nouveaux.length}>
          {nouveaux.map((l: any) => <LeadRow key={l.id} l={l} tag={<span className="tag-warn" style={daysSince(l.created_at) < 1 ? { color: "var(--c-blue)", borderColor: "color-mix(in srgb, var(--c-blue) 45%, transparent)", background: "color-mix(in srgb, var(--c-blue) 10%, transparent)" } : undefined}>{relTime(l.created_at)}</span>} />)}
        </Section>
      )}

      {nonLus.length > 0 && (
        <Section title="Messages non lus" color="var(--c-green)" items={nonLus.length}>
          {nonLus.map((l: any) => <LeadRow key={l.id} l={l} tag={<span className="chip">{l.unread} message{l.unread > 1 ? "s" : ""} · {relTime(l.last_message_at)}</span>} />)}
        </Section>
      )}

      {relance.length > 0 && (
        <Section title="À relancer : le patient n'a pas répondu" color="#ff8b5c" items={relance.length}>
          {relance.map((l: any) => {
            const due = l.next_followup_at && new Date(l.next_followup_at) <= new Date();
            return <LeadRow key={l.id} l={l} tag={<span className="tag-warn">{due ? "Relance prévue" : `À relancer · ${daysSince(l.last_outbound_at || l.updated_at)} j`}</span>} />;
          })}
        </Section>
      )}
    </div>
  );
}
