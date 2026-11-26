import bcrypt from "bcryptjs";
import { q, one } from "./db";
import {
  HttpError, json, body, currentUser, requireAdmin, makeToken, sessionCookie, clearCookie,
  getSetting, setSetting, secretSetting, normPhone, type User,
} from "./http";
import { LEAD_FIELDS, LEAD_SELECT, STATUSES, STATUS_LABEL, SOURCE_LABEL, logActivity, markResponded, findOrCreateLead } from "./leads";
import { handleWebhook, verifySignature, sendText, sendTemplate, listTemplates, fetchMedia, waConfig, waReady, previewOf } from "./whatsapp";

type Handler = (ctx: Ctx) => Promise<Response>;
interface Ctx { req: Request; url: URL; params: Record<string, string>; user: User; ip: string }
interface Route { method: string; pattern: RegExp; keys: string[]; handler: Handler; public?: boolean }

const routes: Route[] = [];
function route(method: string, path: string, handler: Handler, isPublic = false) {
  const keys: string[] = [];
  const pattern = new RegExp("^" + path.replace(/:(\w+)/g, (_, k) => (keys.push(k), "([^/]+)")) + "/?$");
  routes.push({ method, pattern, keys, handler, public: isPublic });
}

const TZ = "Africa/Casablanca";
const isSecure = (url: URL) => url.protocol === "https:";
const int = (v: any) => (v === null || v === undefined || v === "" ? null : Number(v));

// =============== AUTH ===============
route("GET", "/api/auth/status", async ({ req }) => {
  const n = await one("SELECT count(*)::int AS n FROM users");
  const user = await currentUser(req);
  return json({ setupNeeded: n.n === 0, user });
}, true);

route("POST", "/api/auth/setup", async ({ req, url }) => {
  const n = await one("SELECT count(*)::int AS n FROM users");
  if (n.n > 0) throw new HttpError(403, "Le compte administrateur existe déjà");
  const b = await body(req);
  const email = String(b.email || "").trim().toLowerCase();
  if (!b.name || !email || String(b.password || "").length < 8) throw new HttpError(400, "Nom, identifiant et mot de passe (8 caractères min.) requis");
  const hash = await bcrypt.hash(String(b.password), 10);
  const u = await one(
    "INSERT INTO users(name, email, password_hash, role, last_login_at) VALUES ($1,$2,$3,'admin', now()) RETURNING id, name, email, role, token_version",
    [String(b.name).trim(), email, hash]
  );
  const token = await makeToken(u.id, u.token_version);
  return json({ user: { id: u.id, name: u.name, email: u.email, role: u.role } }, 200, { "set-cookie": sessionCookie(token, isSecure(url)) });
}, true);

route("POST", "/api/auth/login", async ({ req, url, ip }) => {
  const b = await body(req);
  const email = String(b.email || "").trim().toLowerCase();
  const fails = await one(
    "SELECT count(*)::int AS n FROM login_failures WHERE (ip = $1 OR email = $2) AND at > now() - interval '15 minutes'",
    [ip, email]
  );
  if (fails.n >= 8) throw new HttpError(429, "Trop de tentatives. Réessayez dans 15 minutes.");
  const u = await one("SELECT * FROM users WHERE email = $1", [email]);
  const ok = u && u.active && (await bcrypt.compare(String(b.password || ""), u.password_hash));
  if (!ok) {
    await q("INSERT INTO login_failures(ip, email) VALUES ($1,$2)", [ip, email]);
    throw new HttpError(401, "Identifiant ou mot de passe incorrect");
  }
  await q("UPDATE users SET last_login_at = now() WHERE id = $1", [u.id]);
  await q("DELETE FROM login_failures WHERE email = $1 OR at < now() - interval '1 day'", [email]);
  const token = await makeToken(u.id, u.token_version);
  return json({ user: { id: u.id, name: u.name, email: u.email, role: u.role } }, 200, { "set-cookie": sessionCookie(token, isSecure(url)) });
}, true);

route("POST", "/api/auth/logout", async ({ url }) => json({ ok: true }, 200, { "set-cookie": clearCookie(isSecure(url)) }), true);

route("POST", "/api/me/password", async ({ req, user, url }) => {
  const b = await body(req);
  const u = await one("SELECT * FROM users WHERE id = $1", [user.id]);
  if (!(await bcrypt.compare(String(b.current || ""), u.password_hash))) throw new HttpError(400, "Mot de passe actuel incorrect");
  if (String(b.next || "").length < 8) throw new HttpError(400, "Le nouveau mot de passe doit faire 8 caractères minimum");
  const hash = await bcrypt.hash(String(b.next), 10);
  const r = await one("UPDATE users SET password_hash = $2, token_version = token_version + 1 WHERE id = $1 RETURNING token_version", [user.id, hash]);
  const token = await makeToken(user.id, r.token_version);
  return json({ ok: true }, 200, { "set-cookie": sessionCookie(token, isSecure(url)) });
});

// =============== ÉQUIPE ===============
route("GET", "/api/team", async () => json(await q("SELECT id, name, role FROM users WHERE active ORDER BY name")));

route("GET", "/api/users", async ({ user }) => {
  requireAdmin(user);
  return json(await q("SELECT id, name, email, role, active, created_at, last_login_at FROM users ORDER BY created_at"));
});

route("POST", "/api/users", async ({ req, user }) => {
  requireAdmin(user);
  const b = await body(req);
  const email = String(b.email || "").trim().toLowerCase();
  if (!b.name || !email) throw new HttpError(400, "Nom et identifiant requis");
  if (String(b.password || "").length < 8) throw new HttpError(400, "Mot de passe : 8 caractères minimum");
  if (await one("SELECT id FROM users WHERE email = $1", [email])) throw new HttpError(409, "Cet identifiant est déjà utilisé");
  const hash = await bcrypt.hash(String(b.password), 10);
  const u = await one(
    "INSERT INTO users(name, email, password_hash, role) VALUES ($1,$2,$3,$4) RETURNING id, name, email, role, active, created_at",
    [String(b.name).trim(), email, hash, b.role === "admin" ? "admin" : "agent"]
  );
  return json(u, 201);
});

route("PATCH", "/api/users/:id", async ({ req, user, params }) => {
  requireAdmin(user);
  const id = Number(params.id);
  const b = await body(req);
  const target = await one("SELECT * FROM users WHERE id = $1", [id]);
  if (!target) throw new HttpError(404, "Utilisateur introuvable");
  if (id === user.id && (b.active === false || b.role === "agent")) throw new HttpError(400, "Vous ne pouvez pas retirer vos propres droits");
  if (b.name !== undefined) await q("UPDATE users SET name = $2 WHERE id = $1", [id, String(b.name).trim()]);
  if (b.email !== undefined) {
    const email = String(b.email).trim().toLowerCase();
    const clash = await one("SELECT id FROM users WHERE email = $1 AND id <> $2", [email, id]);
    if (clash) throw new HttpError(409, "Cet identifiant est déjà utilisé");
    await q("UPDATE users SET email = $2 WHERE id = $1", [id, email]);
  }
  if (b.role !== undefined) await q("UPDATE users SET role = $2 WHERE id = $1", [id, b.role === "admin" ? "admin" : "agent"]);
  if (b.active !== undefined) await q("UPDATE users SET active = $2, token_version = token_version + 1 WHERE id = $1", [id, !!b.active]);
  if (b.password) {
    if (String(b.password).length < 8) throw new HttpError(400, "Mot de passe : 8 caractères minimum");
    await q("UPDATE users SET password_hash = $2, token_version = token_version + 1 WHERE id = $1", [id, await bcrypt.hash(String(b.password), 10)]);
  }
  return json(await one("SELECT id, name, email, role, active, created_at, last_login_at FROM users WHERE id = $1", [id]));
});

// =============== LEADS ===============
function leadFilters(url: URL, user: User) {
  const where: string[] = [];
  const p: any[] = [];
  const add = (sql: string, v: any) => { p.push(v); where.push(sql.replace("?", "$" + p.length)); };
  const s = url.searchParams;
  if (s.get("q")) {
    const term = `%${s.get("q")!.trim()}%`;
    const digits = s.get("q")!.replace(/\D/g, "");
    p.push(term);
    const i = p.length;
    let cond = `(l.name ILIKE $${i} OR l.email ILIKE $${i} OR l.notes ILIKE $${i} OR l.wa_name ILIKE $${i} OR l.city ILIKE $${i}`;
    if (digits.length >= 3) { p.push(`%${digits.replace(/^0/, "")}%`); cond += ` OR l.phone LIKE $${p.length}`; }
    where.push(cond + ")");
  }
  if (s.get("status")) add("l.status = ANY(string_to_array(?, ','))", s.get("status"));
  if (s.get("source")) add("l.source = ?", s.get("source"));
  if (s.get("soin")) add("l.soin = ?", s.get("soin"));
  if (s.get("temperature")) add("l.temperature = ?", s.get("temperature"));
  if (s.get("assigned") === "me") add("l.assigned_to = ?", user.id);
  else if (s.get("assigned") === "none") where.push("l.assigned_to IS NULL");
  else if (s.get("assigned")) add("l.assigned_to = ?", Number(s.get("assigned")));
  return { where: where.length ? "WHERE " + where.join(" AND ") : "", params: p };
}

route("GET", "/api/leads", async ({ url, user }) => {
  const { where, params } = leadFilters(url, user);
  const limit = Math.min(Number(url.searchParams.get("limit") || 500), 2000);
  const sort = url.searchParams.get("sort") === "activity" ? "COALESCE(l.last_message_at, l.updated_at) DESC" : "l.created_at DESC";
  const rows = await q(`SELECT ${LEAD_SELECT} FROM leads l LEFT JOIN users u ON u.id = l.assigned_to ${where} ORDER BY ${sort} LIMIT ${limit}`, params);
  const total = await one(`SELECT count(*)::int AS n FROM leads l ${where}`, params);
  return json({ items: rows, total: total.n });
});

route("GET", "/api/leads/export", async ({ url, user }) => {
  requireAdmin(user);
  const { where, params } = leadFilters(url, user);
  const rows = await q(`SELECT l.*, u.name AS assigned_name FROM leads l LEFT JOIN users u ON u.id = l.assigned_to ${where} ORDER BY l.created_at DESC`, params);
  const cols: [string, (r: any) => any][] = [
    ["Nom", (r) => r.name], ["Téléphone", (r) => (r.phone ? "+" + r.phone : "")], ["E-mail", (r) => r.email],
    ["Source", (r) => SOURCE_LABEL[r.source] || r.source], ["Soin", (r) => r.soin], ["Statut", (r) => STATUS_LABEL[r.status] || r.status],
    ["Température", (r) => r.temperature], ["Ville", (r) => r.city], ["Pays", (r) => r.country], ["Assigné à", (r) => r.assigned_name],
    ["Valeur estimée (DH)", (r) => r.estimated_value], ["Notes", (r) => r.notes], ["Raison de perte", (r) => r.lost_reason],
    ["Créé le", (r) => new Date(r.created_at).toISOString().slice(0, 16).replace("T", " ")],
  ];
  const esc = (v: any) => { const s = v === null || v === undefined ? "" : String(v); return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = "﻿" + [cols.map((c) => c[0]).join(";"), ...rows.map((r) => cols.map((c) => esc(c[1](r))).join(";"))].join("\n");
  return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="leads-nour-${new Date().toISOString().slice(0, 10)}.csv"` } });
});

route("POST", "/api/leads", async ({ req, user }) => {
  const b = await body(req);
  const phone = normPhone(b.phone);
  if (!b.name && !phone) throw new HttpError(400, "Nom ou téléphone requis");
  if (phone) {
    const dup = await one("SELECT id, name FROM leads WHERE phone = $1", [phone]);
    if (dup) throw new HttpError(409, `Ce numéro existe déjà : ${dup.name || "lead #" + dup.id}`);
  }
  const lead = await one(
    `INSERT INTO leads(name, phone, email, source, soin, status, temperature, city, country, assigned_to, estimated_value, notes, next_followup_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
    [String(b.name || "").trim(), phone, b.email || null, b.source || "manuel", b.soin || null, STATUSES.includes(b.status) ? b.status : "nouveau",
     b.temperature || null, b.city || null, b.country || null, int(b.assigned_to), int(b.estimated_value), b.notes || null, b.next_followup_at || null]
  );
  await logActivity(lead.id, user.id, "system", `Lead créé par ${user.name} (${SOURCE_LABEL[lead.source] || lead.source})`);
  return json(lead, 201);
});

route("GET", "/api/leads/:id", async ({ params }) => {
  const id = Number(params.id);
  const lead = await one(`SELECT ${LEAD_SELECT} FROM leads l LEFT JOIN users u ON u.id = l.assigned_to WHERE l.id = $1`, [id]);
  if (!lead) throw new HttpError(404, "Lead introuvable");
  const activities = await q(
    "SELECT a.*, u.name AS user_name FROM activities a LEFT JOIN users u ON u.id = a.user_id WHERE a.lead_id = $1 ORDER BY a.created_at DESC LIMIT 200",
    [id]
  );
  const appointments = await q("SELECT * FROM appointments WHERE lead_id = $1 ORDER BY start_at DESC", [id]);
  const msgCount = await one("SELECT count(*)::int AS n FROM messages WHERE lead_id = $1", [id]);
  return json({ lead, activities, appointments, messageCount: msgCount.n });
});

route("PATCH", "/api/leads/:id", async ({ req, user, params }) => {
  const id = Number(params.id);
  const before = await one("SELECT l.*, u.name AS assigned_name FROM leads l LEFT JOIN users u ON u.id = l.assigned_to WHERE l.id = $1", [id]);
  if (!before) throw new HttpError(404, "Lead introuvable");
  const b = await body(req);
  const sets: string[] = [];
  const p: any[] = [id];
  for (const f of LEAD_FIELDS) {
    if (!(f in b)) continue;
    let v = b[f];
    if (f === "phone") {
      v = normPhone(v);
      if (v) {
        const dup = await one("SELECT id, name FROM leads WHERE phone = $1 AND id <> $2", [v, id]);
        if (dup) throw new HttpError(409, `Ce numéro appartient déjà à ${dup.name || "lead #" + dup.id}`);
      }
    }
    if (f === "status" && !STATUSES.includes(v)) throw new HttpError(400, "Statut inconnu");
    if (f === "assigned_to" || f === "estimated_value") v = int(v);
    if (v === "") v = null;
    p.push(v);
    sets.push(`${f} = $${p.length}`);
  }
  if (!sets.length) return json(before);
  await q(`UPDATE leads SET ${sets.join(", ")}, updated_at = now() WHERE id = $1`, p);
  if ("status" in b && b.status !== before.status) {
    let txt = `Statut : ${STATUS_LABEL[before.status]} → ${STATUS_LABEL[b.status]}`;
    if (b.status === "perdu" && b.lost_reason) txt += ` (${b.lost_reason})`;
    await logActivity(id, user.id, "status", txt);
    if (before.status === "nouveau") await q("UPDATE leads SET first_response_at = COALESCE(first_response_at, now()) WHERE id = $1", [id]);
  }
  if ("assigned_to" in b && int(b.assigned_to) !== before.assigned_to) {
    const u = int(b.assigned_to) ? await one("SELECT name FROM users WHERE id = $1", [int(b.assigned_to)]) : null;
    await logActivity(id, user.id, "assign", u ? `Assigné à ${u.name}` : "Assignation retirée");
  }
  if ("next_followup_at" in b && b.next_followup_at && b.next_followup_at !== before.next_followup_at) {
    await logActivity(id, user.id, "system", `Relance prévue le ${new Date(b.next_followup_at).toLocaleString("fr-FR", { timeZone: TZ, dateStyle: "medium", timeStyle: "short" })}`);
  }
  return json(await one(`SELECT ${LEAD_SELECT} FROM leads l LEFT JOIN users u ON u.id = l.assigned_to WHERE l.id = $1`, [id]));
});

route("DELETE", "/api/leads/:id", async ({ user, params }) => {
  requireAdmin(user);
  await q("DELETE FROM leads WHERE id = $1", [Number(params.id)]);
  return json({ ok: true });
});

route("POST", "/api/leads/:id/activities", async ({ req, user, params }) => {
  const id = Number(params.id);
  const b = await body(req);
  const type = ["note", "call", "visit", "whatsapp", "whatsapp_in"].includes(b.type) ? b.type : "note";
  const msg = String(b.body || "").trim();
  if (!msg && type === "note") throw new HttpError(400, "Note vide");
  // Mode sans branchement : on garde la trace des échanges faits dans WhatsApp
  if (type === "whatsapp" || type === "whatsapp_in") {
    const out = type === "whatsapp";
    const text = out ? (msg ? `WhatsApp envoyé : ${msg}` : "Conversation WhatsApp ouverte") : msg ? `Réponse du patient : ${msg}` : "Le patient a répondu sur WhatsApp";
    await logActivity(id, user.id, type, text);
    const preview = (msg || (out ? "Message envoyé" : "Le patient a répondu")).slice(0, 160);
    if (out) {
      await q("UPDATE leads SET last_outbound_at = now(), last_message_at = now(), last_message_preview = $2, updated_at = now() WHERE id = $1", [id, preview]);
      await markResponded(id, user.id);
    } else {
      await q("UPDATE leads SET last_inbound_at = now(), last_message_at = now(), last_message_preview = $2, updated_at = now() WHERE id = $1", [id, preview]);
    }
    return json({ ok: true }, 201);
  }
  const labels: Record<string, string> = { call: "Appel", visit: "Visite au cabinet" };
  const text = type === "note" ? msg : `${labels[type]}${b.outcome ? " · " + b.outcome : ""}${msg ? " — " + msg : ""}`;
  await logActivity(id, user.id, type, text);
  if (type === "call" && b.outcome !== "Pas de réponse") await markResponded(id, user.id);
  if (type === "call") await q("UPDATE leads SET last_outbound_at = now(), updated_at = now() WHERE id = $1", [id]);
  return json({ ok: true }, 201);
});

// =============== AUJOURD'HUI ===============
async function relanceDays() {
  return Number(await getSetting("relance_days", 2)) || 2;
}

route("GET", "/api/today", async ({ user }) => {
  const days = await relanceDays();
  const base = `SELECT ${LEAD_SELECT} FROM leads l LEFT JOIN users u ON u.id = l.assigned_to`;
  const nouveaux = await q(`${base} WHERE l.status = 'nouveau' ORDER BY l.created_at DESC LIMIT 100`);
  const nonLus = await q(`${base} WHERE l.unread > 0 AND l.status <> 'nouveau' ORDER BY l.last_message_at DESC LIMIT 100`);
  const relance = await q(
    `${base} WHERE l.status IN ('contacte','qualifie') AND l.unread = 0 AND (
        (l.next_followup_at IS NOT NULL AND l.next_followup_at <= now())
        OR (l.next_followup_at IS NULL
            AND COALESCE(l.last_outbound_at, l.updated_at) < now() - make_interval(days => $1)
            AND (l.last_inbound_at IS NULL OR l.last_inbound_at <= COALESCE(l.last_outbound_at, l.updated_at)))
     ) ORDER BY COALESCE(l.next_followup_at, l.last_outbound_at, l.updated_at) ASC LIMIT 100`,
    [days]
  );
  const rdv = await q(
    `SELECT a.*, l.name AS lead_name, l.phone AS lead_phone, l.soin AS lead_soin FROM appointments a LEFT JOIN leads l ON l.id = a.lead_id
     WHERE (a.start_at AT TIME ZONE '${TZ}')::date = (now() AT TIME ZONE '${TZ}')::date AND a.status <> 'annule' ORDER BY a.start_at`
  );
  const stats = await one(
    `SELECT
       (SELECT count(*)::int FROM leads WHERE created_at > now() - interval '7 days') AS week_leads,
       (SELECT count(*)::int FROM leads WHERE created_at > now() - interval '14 days' AND created_at <= now() - interval '7 days') AS prev_week_leads,
       (SELECT count(*)::int FROM appointments WHERE start_at >= now() AND start_at < now() + interval '7 days' AND status IN ('prevu','confirme')) AS week_rdv,
       (SELECT round(avg(extract(epoch FROM first_response_at - created_at) / 60))::int FROM leads WHERE first_response_at IS NOT NULL AND created_at > now() - interval '30 days') AS avg_response_min,
       (SELECT count(*)::int FROM leads WHERE status = 'patient' AND updated_at > date_trunc('month', now())) AS month_patients`
  );
  const spark = await q(
    `SELECT to_char(d, 'YYYY-MM-DD') AS day, (SELECT count(*)::int FROM leads WHERE (created_at AT TIME ZONE '${TZ}')::date = d) AS n
     FROM generate_series((now() AT TIME ZONE '${TZ}')::date - 13, (now() AT TIME ZONE '${TZ}')::date, interval '1 day') d`
  );
  return json({ nouveaux, nonLus, relance, rdv, stats, spark, relanceDays: days, me: user.id });
});

route("GET", "/api/poll", async () => {
  const r = await one(
    `SELECT (SELECT COALESCE(sum(unread),0)::int FROM leads) AS unread,
            (SELECT COALESCE(max(id),0)::int FROM messages) AS last_message,
            (SELECT count(*)::int FROM leads WHERE status = 'nouveau') AS nouveaux`
  );
  return json(r);
});

// =============== CONVERSATIONS ===============
route("GET", "/api/conversations", async ({ url, user }) => {
  const s = url.searchParams;
  const where = ["l.last_message_at IS NOT NULL"];
  const p: any[] = [];
  if (s.get("filter") === "unread") where.push("l.unread > 0");
  if (s.get("filter") === "mine") { p.push(user.id); where.push(`l.assigned_to = $${p.length}`); }
  if (s.get("q")) {
    p.push(`%${s.get("q")}%`);
    const d = s.get("q")!.replace(/\D/g, "");
    where.push(`(l.name ILIKE $${p.length} OR l.wa_name ILIKE $${p.length}${d.length >= 3 ? ` OR l.phone LIKE '%${d.replace(/^0/, "")}%'` : ""})`);
  }
  const rows = await q(
    `SELECT l.id, l.name, l.wa_name, l.phone, l.status, l.soin, l.unread, l.last_message_at, l.last_message_preview, l.last_inbound_at,
            l.assigned_to, u.name AS assigned_name, (l.last_inbound_at > now() - interval '24 hours') AS window_open
     FROM leads l LEFT JOIN users u ON u.id = l.assigned_to WHERE ${where.join(" AND ")} ORDER BY l.last_message_at DESC LIMIT 300`,
    p
  );
  return json(rows);
});

route("GET", "/api/conversations/:id/messages", async ({ url, params }) => {
  const id = Number(params.id);
  const after = Number(url.searchParams.get("after") || 0);
  const rows = await q(
    `SELECT m.*, u.name AS sent_by_name FROM messages m LEFT JOIN users u ON u.id = m.sent_by WHERE m.lead_id = $1 AND m.id > $2 ORDER BY m.created_at, m.id LIMIT 1000`,
    [id, after]
  );
  const lead = await one("SELECT unread, (last_inbound_at > now() - interval '24 hours') AS window_open, last_inbound_at FROM leads WHERE id = $1", [id]);
  return json({ messages: rows, windowOpen: !!lead?.window_open, lastInbound: lead?.last_inbound_at });
});

route("POST", "/api/conversations/:id/read", async ({ params }) => {
  await q("UPDATE leads SET unread = 0 WHERE id = $1", [Number(params.id)]);
  return json({ ok: true });
});

async function recordOutbound(leadId: number, user: User, waId: string | undefined, type: string, text: string) {
  const m = await one(
    `INSERT INTO messages(lead_id, wa_id, direction, type, body, status, sent_by, via) VALUES ($1,$2,'out',$3,$4,'sent',$5,'crm') RETURNING *`,
    [leadId, waId || null, type, text, user.id]
  );
  await q(
    "UPDATE leads SET last_outbound_at = now(), last_message_at = now(), last_message_preview = $2, unread = 0, updated_at = now() WHERE id = $1",
    [leadId, previewOf(type === "template" ? "text" : type, text).slice(0, 160)]
  );
  await markResponded(leadId, user.id);
  return { ...m, sent_by_name: user.name };
}

route("POST", "/api/conversations/:id/messages", async ({ req, user, params }) => {
  const id = Number(params.id);
  const b = await body(req);
  const lead = await one("SELECT phone, (last_inbound_at > now() - interval '24 hours') AS window_open FROM leads WHERE id = $1", [id]);
  if (!lead?.phone) throw new HttpError(400, "Ce lead n'a pas de numéro de téléphone");
  if (b.template) {
    const params: string[] = (b.params || []).map((x: any) => String(x));
    const waId = await sendTemplate(lead.phone, b.template, b.language || "fr", params);
    const label = `[Modèle « ${b.template} »]${b.preview ? "\n" + b.preview : ""}`;
    return json(await recordOutbound(id, user, waId, "template", label), 201);
  }
  const text = String(b.text || "").trim();
  if (!text) throw new HttpError(400, "Message vide");
  if (!lead.window_open) throw new HttpError(409, "Plus de 24 h depuis le dernier message du patient : WhatsApp impose un modèle approuvé pour relancer.");
  const waId = await sendText(lead.phone, text);
  return json(await recordOutbound(id, user, waId, "text", text), 201);
});

route("GET", "/api/templates", async () => json(await listTemplates()));

route("GET", "/api/media/:id", async ({ params }) => fetchMedia(params.id));

// =============== RENDEZ-VOUS ===============
route("GET", "/api/appointments", async ({ url }) => {
  const from = url.searchParams.get("from") || new Date(Date.now() - 7 * 864e5).toISOString();
  const to = url.searchParams.get("to") || new Date(Date.now() + 30 * 864e5).toISOString();
  const rows = await q(
    `SELECT a.*, l.name AS lead_name, l.phone AS lead_phone, l.status AS lead_status, u.name AS created_by_name
     FROM appointments a LEFT JOIN leads l ON l.id = a.lead_id LEFT JOIN users u ON u.id = a.created_by
     WHERE a.start_at >= $1 AND a.start_at < $2 ORDER BY a.start_at`,
    [from, to]
  );
  return json(rows);
});

function rdvText(name: string, start: Date) {
  const d = start.toLocaleDateString("fr-FR", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" });
  const h = start.toLocaleTimeString("fr-FR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
  return { d, h, text: `Bonjour${name ? " " + name.split(" ")[0] : ""}, votre rendez-vous à Nour Dental Clinic est confirmé pour le ${d} à ${h}. À bientôt !` };
}

async function notifyRdv(leadId: number, start: Date, user: User): Promise<string | null> {
  const lead = await one("SELECT name, phone, (last_inbound_at > now() - interval '24 hours') AS window_open FROM leads WHERE id = $1", [leadId]);
  if (!lead?.phone) return "Pas de numéro : confirmation WhatsApp non envoyée";
  const { d, h, text } = rdvText(lead.name, start);
  try {
    if (lead.window_open) {
      const waId = await sendText(lead.phone, text);
      await recordOutbound(leadId, user, waId, "text", text);
    } else {
      const tpl = await getSetting<any>("rdv_template", null);
      if (!tpl?.name) return "Fenêtre de 24 h fermée et aucun modèle « confirmation RDV » réglé : message non envoyé";
      const first = (lead.name || "").split(" ")[0] || "";
      const waId = await sendTemplate(lead.phone, tpl.name, tpl.language || "fr", [first, d, h].slice(0, Number(tpl.vars ?? 3)));
      await recordOutbound(leadId, user, waId, "template", `[Modèle « ${tpl.name} »]\n${text}`);
    }
    return null;
  } catch (e: any) {
    return e.message || "Échec de l'envoi WhatsApp";
  }
}

route("POST", "/api/appointments", async ({ req, user }) => {
  const b = await body(req);
  let leadId = int(b.lead_id);
  if (!leadId) {
    const phone = normPhone(b.phone);
    if (!b.name && !phone) throw new HttpError(400, "Choisissez un patient ou saisissez un nom / téléphone");
    const lead = await findOrCreateLead({ phone, name: b.name, source: b.source || "telephone", soin: b.soin, via: `prise de RDV par ${user.name}` });
    leadId = lead.id;
  }
  if (!b.start_at) throw new HttpError(400, "Date et heure requises");
  const a = await one(
    `INSERT INTO appointments(lead_id, soin, praticien, start_at, duration_min, status, notes, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
    [leadId, b.soin || null, b.praticien || null, b.start_at, Number(b.duration_min) || 30, b.status || "prevu", b.notes || null, user.id]
  );
  const start = new Date(a.start_at);
  await logActivity(leadId!, user.id, "rdv", `RDV ${rdvText("", start).d} à ${rdvText("", start).h}${a.soin ? " · " + a.soin : ""}${a.praticien ? " · " + a.praticien : ""}`);
  const r = await q(`UPDATE leads SET status = 'rdv', soin = COALESCE(soin, $2), updated_at = now() WHERE id = $1 AND status IN ('nouveau','contacte','qualifie','perdu') RETURNING id`, [leadId, a.soin]);
  if (r.length) await logActivity(leadId!, user.id, "status", "Statut → RDV pris");
  await q("UPDATE leads SET first_response_at = COALESCE(first_response_at, now()) WHERE id = $1", [leadId]);
  let warning: string | null = null;
  if (b.notify) warning = await notifyRdv(leadId!, start, user);
  return json({ ...a, warning }, 201);
});

route("PATCH", "/api/appointments/:id", async ({ req, user, params }) => {
  const id = Number(params.id);
  const before = await one("SELECT * FROM appointments WHERE id = $1", [id]);
  if (!before) throw new HttpError(404, "RDV introuvable");
  const b = await body(req);
  const fields = ["soin", "praticien", "start_at", "duration_min", "status", "notes"];
  const sets: string[] = [];
  const p: any[] = [id];
  for (const f of fields) if (f in b) { p.push(b[f] === "" ? null : b[f]); sets.push(`${f} = $${p.length}`); }
  if (sets.length) await q(`UPDATE appointments SET ${sets.join(", ")} WHERE id = $1`, p);
  const labels: Record<string, string> = { prevu: "Prévu", confirme: "Confirmé", venu: "Venu", absent: "Absent", annule: "Annulé" };
  if (before.lead_id && b.status && b.status !== before.status) {
    await logActivity(before.lead_id, user.id, "rdv", `RDV du ${rdvText("", new Date(before.start_at)).d} : ${labels[b.status] || b.status}`);
    if (b.status === "venu") {
      const r = await q("UPDATE leads SET status = 'patient', updated_at = now() WHERE id = $1 AND status <> 'patient' RETURNING id", [before.lead_id]);
      if (r.length) await logActivity(before.lead_id, user.id, "status", "Statut → Patient");
    }
  }
  if (before.lead_id && b.start_at && new Date(b.start_at).getTime() !== new Date(before.start_at).getTime()) {
    const t = rdvText("", new Date(b.start_at));
    await logActivity(before.lead_id, user.id, "rdv", `RDV déplacé au ${t.d} à ${t.h}`);
  }
  let warning: string | null = null;
  if (b.notify && before.lead_id) warning = await notifyRdv(before.lead_id, new Date(b.start_at || before.start_at), user);
  return json({ ...(await one("SELECT * FROM appointments WHERE id = $1", [id])), warning });
});

route("DELETE", "/api/appointments/:id", async ({ user, params }) => {
  const a = await one("DELETE FROM appointments WHERE id = $1 RETURNING *", [Number(params.id)]);
  if (a?.lead_id) await logActivity(a.lead_id, user.id, "rdv", `RDV du ${rdvText("", new Date(a.start_at)).d} supprimé`);
  return json({ ok: true });
});

// =============== STATISTIQUES ===============
route("GET", "/api/stats", async ({ url }) => {
  const days = Math.min(Math.max(Number(url.searchParams.get("days") || 30), 1), 365);
  const p = [days];
  const W = "created_at > now() - make_interval(days => $1)";
  const bySource = await q(`SELECT source AS key, count(*)::int AS n, count(*) FILTER (WHERE status IN ('rdv','patient'))::int AS conv FROM leads WHERE ${W} GROUP BY source ORDER BY n DESC`, p);
  const byStatus = await q(`SELECT status AS key, count(*)::int AS n FROM leads WHERE ${W} GROUP BY status`, p);
  const bySoin = await q(`SELECT COALESCE(soin,'Non précisé') AS key, count(*)::int AS n, COALESCE(sum(estimated_value),0)::float AS value FROM leads WHERE ${W} GROUP BY 1 ORDER BY n DESC LIMIT 12`, p);
  const byAgent = await q(
    `SELECT COALESCE(u.name,'Non assigné') AS key, count(l.*)::int AS n, count(*) FILTER (WHERE l.status IN ('rdv','patient'))::int AS conv
     FROM leads l LEFT JOIN users u ON u.id = l.assigned_to WHERE l.${W} GROUP BY 1 ORDER BY n DESC`, p);
  const lost = await q(`SELECT COALESCE(lost_reason,'Non précisée') AS key, count(*)::int AS n FROM leads WHERE status = 'perdu' AND ${W} GROUP BY 1 ORDER BY n DESC`, p);
  const series = await q(
    `SELECT to_char(d, 'YYYY-MM-DD') AS day,
       (SELECT count(*)::int FROM leads WHERE (created_at AT TIME ZONE '${TZ}')::date = d) AS leads,
       (SELECT count(*)::int FROM appointments WHERE (start_at AT TIME ZONE '${TZ}')::date = d AND status <> 'annule') AS rdv
     FROM generate_series((now() AT TIME ZONE '${TZ}')::date - ($1::int - 1), (now() AT TIME ZONE '${TZ}')::date, interval '1 day') d`, p);
  const totals = await one(
    `SELECT count(*)::int AS leads,
       count(*) FILTER (WHERE status IN ('rdv','patient'))::int AS rdv_or_patient,
       count(*) FILTER (WHERE status = 'patient')::int AS patients,
       round(avg(extract(epoch FROM first_response_at - created_at) / 60) FILTER (WHERE first_response_at IS NOT NULL))::int AS avg_response_min,
       COALESCE(sum(estimated_value) FILTER (WHERE status NOT IN ('perdu')),0)::float AS pipeline_value
     FROM leads WHERE ${W}`, p);
  const rdv = await one(
    `SELECT count(*)::int AS total, count(*) FILTER (WHERE status = 'venu')::int AS venus, count(*) FILTER (WHERE status = 'absent')::int AS absents,
            count(*) FILTER (WHERE status = 'annule')::int AS annules
     FROM appointments WHERE start_at > now() - make_interval(days => $1) AND start_at <= now()`, p);
  return json({ days, bySource, byStatus, bySoin, byAgent, lost, series, totals, rdv });
});

// =============== PARAMÈTRES ===============
const mask = (v?: string) => (v ? "••••" + v.slice(-4) : "");

route("GET", "/api/settings", async ({ user, url }) => {
  const base = {
    soins: await getSetting("soins", []),
    praticiens: await getSetting("praticiens", []),
    lost_reasons: await getSetting("lost_reasons", []),
    relance_days: await getSetting("relance_days", 2),
    quick_replies: await getSetting("quick_replies", []),
    wa_connected: waReady(await waConfig()),
  };
  if (user.role !== "admin") return json(base);
  const wa = await waConfig();
  const ml = await getSetting<any>("meta_leads", {});
  const origin = `${url.protocol}//${url.host}`;
  const key = await secretSetting("webhook_key", 16);
  const verify = await secretSetting("verify_token", 12);
  const siteKey = await secretSetting("site_key", 12);
  const lastHook = await one("SELECT created_at FROM messages WHERE via IN ('api','phone') ORDER BY id DESC LIMIT 1");
  const errors = await q("SELECT kind, error, created_at FROM webhook_log ORDER BY id DESC LIMIT 5");
  return json({
    ...base,
    rdv_template: await getSetting("rdv_template", null),
    whatsapp: {
      provider: wa.provider, phone_number_id: wa.phone_number_id || "", waba_id: wa.waba_id || "",
      token: mask(wa.token), api_key: mask(wa.api_key), app_secret: mask(wa.app_secret), ready: waReady(wa),
      last_message_at: lastHook?.created_at || null,
    },
    meta_leads: { page_token: mask(ml.page_token) },
    webhook: {
      url: `${origin}/api/webhooks/meta?k=${key}`,
      verify_token: verify,
    },
    site: { endpoint: `${origin}/api/public/lead?key=${siteKey}`, key: siteKey },
    errors,
  });
});

route("PUT", "/api/settings", async ({ req, user }) => {
  requireAdmin(user);
  const b = await body(req);
  for (const k of ["soins", "praticiens", "lost_reasons"]) {
    if (Array.isArray(b[k])) await setSetting(k, b[k].map((x: any) => String(x).trim()).filter(Boolean));
  }
  if (Array.isArray(b.quick_replies)) await setSetting("quick_replies", b.quick_replies.filter((x: any) => x?.title && x?.text).map((x: any) => ({ title: String(x.title).slice(0, 60), text: String(x.text).slice(0, 2000) })));
  if (b.relance_days !== undefined) await setSetting("relance_days", Math.max(1, Number(b.relance_days) || 2));
  if (b.rdv_template !== undefined) await setSetting("rdv_template", b.rdv_template?.name ? b.rdv_template : null);
  const keep = (v: any) => typeof v === "string" && v.trim() !== "" && !v.startsWith("••••");
  if (b.whatsapp) {
    const cur: any = await waConfig();
    const n = { ...cur };
    if (b.whatsapp.provider) n.provider = b.whatsapp.provider === "meta" ? "meta" : "360dialog";
    for (const f of ["phone_number_id", "waba_id"]) if (typeof b.whatsapp[f] === "string") n[f] = b.whatsapp[f].trim();
    for (const f of ["token", "api_key", "app_secret"]) if (keep(b.whatsapp[f])) n[f] = b.whatsapp[f].trim();
    await setSetting("whatsapp", n);
  }
  if (b.meta_leads && keep(b.meta_leads.page_token)) await setSetting("meta_leads", { page_token: b.meta_leads.page_token.trim() });
  return json({ ok: true });
});

// Test de connexion WhatsApp
route("POST", "/api/settings/whatsapp/test", async ({ user }) => {
  requireAdmin(user);
  const c = await waConfig();
  if (!waReady(c)) throw new HttpError(400, "Renseignez d'abord les identifiants");
  const r = c.provider === "meta"
    ? await fetch(`https://graph.facebook.com/v21.0/${c.phone_number_id}?fields=display_phone_number,verified_name,quality_rating`, { headers: { authorization: `Bearer ${c.token}` } })
    : await fetch("https://waba-v2.360dialog.io/v1/configs/webhook", { headers: { "D360-API-KEY": c.api_key! } });
  const d: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new HttpError(400, d?.error?.message || d?.meta?.developer_message || "Identifiants refusés");
  // Meta : abonne l'application au compte WhatsApp pour recevoir les messages
  let subscribed: string | null = null;
  if (c.provider === "meta" && c.waba_id) {
    const s = await fetch(`https://graph.facebook.com/v21.0/${c.waba_id}/subscribed_apps`, { method: "POST", headers: { authorization: `Bearer ${c.token}` } });
    const sd: any = await s.json().catch(() => ({}));
    subscribed = s.ok ? "ok" : sd?.error?.message || "échec";
  }
  return json({ ok: true, info: d, subscribed });
});

// Enregistre l'URL du webhook chez 360dialog
route("POST", "/api/settings/whatsapp/register-webhook", async ({ user, url }) => {
  requireAdmin(user);
  const c = await waConfig();
  if (c.provider !== "360dialog" || !c.api_key) throw new HttpError(400, "Disponible uniquement avec 360dialog");
  const key = await secretSetting("webhook_key", 16);
  const hook = `${url.protocol}//${url.host}/api/webhooks/meta?k=${key}`;
  const r = await fetch("https://waba-v2.360dialog.io/v1/configs/webhook", {
    method: "POST", headers: { "D360-API-KEY": c.api_key, "content-type": "application/json" }, body: JSON.stringify({ url: hook }),
  });
  const d: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new HttpError(400, d?.meta?.developer_message || "360dialog a refusé l'URL");
  return json({ ok: true, url: hook });
});

// =============== WEBHOOKS & PUBLIC ===============
route("GET", "/api/webhooks/meta", async ({ url }) => {
  const verify = await secretSetting("verify_token", 12);
  if (url.searchParams.get("hub.mode") === "subscribe" && url.searchParams.get("hub.verify_token") === verify) {
    return new Response(url.searchParams.get("hub.challenge") || "", { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}, true);

route("POST", "/api/webhooks/meta", async ({ req, url }) => {
  const raw = await req.text();
  if (!(await verifySignature(req, raw, url))) return new Response("Bad signature", { status: 401 });
  let payload: any;
  try { payload = JSON.parse(raw); } catch { return new Response("ok"); }
  await handleWebhook(payload);
  return new Response("ok");
}, true);

function cors(req: Request): Record<string, string> {
  const origin = req.headers.get("origin");
  return origin ? { "access-control-allow-origin": origin, vary: "Origin", "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "content-type" } : {};
}

route("OPTIONS", "/api/public/lead", async ({ req }) => new Response(null, { status: 204, headers: cors(req) }), true);

route("POST", "/api/public/lead", async ({ req, url }) => {
  const siteKey = await secretSetting("site_key", 12);
  const b = await body(req);
  if ((url.searchParams.get("key") || b.key) !== siteKey) return json({ error: "Clé invalide" }, 401, cors(req));
  if (b._gotcha || b.website_url) return json({ ok: true }, 200, cors(req)); // pot de miel anti-spam
  const name = String(b.name || b.nom || b.full_name || [b.prenom, b.firstname].filter(Boolean).join(" ") || "").trim().slice(0, 120);
  const phone = normPhone(b.phone || b.telephone || b.tel || b.whatsapp);
  const email = String(b.email || "").trim().slice(0, 200) || undefined;
  if (!phone && !email) return json({ error: "Téléphone ou e-mail requis" }, 400, cors(req));
  const soin = String(b.soin || b.service || b.treatment || "").trim().slice(0, 120) || undefined;
  const message = String(b.message || b.msg || "").trim().slice(0, 2000);
  const source = ["site", "meta_ads", "autre"].includes(b.source) ? b.source : "site";
  const extra: any = {};
  for (const k of ["utm_source", "utm_medium", "utm_campaign", "page", "city", "ville", "pays", "country"]) if (b[k]) extra[k] = String(b[k]).slice(0, 200);
  const lead = await findOrCreateLead({
    phone, name, email, soin, source, city: b.city || b.ville, meta: { form: extra },
    via: source === "site" ? "le formulaire du site" : source === "meta_ads" ? "une pub Meta" : "un formulaire",
    forceNewActivity: true,
  });
  if (message) await logActivity(lead.id, null, "note", `Message du formulaire : ${message}`);
  if (b.country || b.pays) await q("UPDATE leads SET country = COALESCE(country, $2) WHERE id = $1", [lead.id, b.country || b.pays]);
  const redirect = b._redirect || url.searchParams.get("redirect");
  if (redirect && /^https?:\/\//.test(redirect)) return new Response(null, { status: 303, headers: { location: redirect } });
  return json({ ok: true }, 200, cors(req));
}, true);

// =============== DISPATCH ===============
export async function handle(req: Request, ip = ""): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  try {
    let methodMismatch = false;
    for (const r of routes) {
      const m = path.match(r.pattern);
      if (!m) continue;
      if (r.method !== req.method) { methodMismatch = true; continue; }
      const params: Record<string, string> = {};
      r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
      let user: User | null = null;
      if (!r.public) {
        user = await currentUser(req);
        if (!user) return json({ error: "Session expirée, reconnectez-vous" }, 401);
        if (req.method !== "GET") {
          // protection CSRF simple : l'origine doit être le CRM lui-même
          const origin = req.headers.get("origin");
          if (origin && new URL(origin).host !== url.host) return json({ error: "Origine refusée" }, 403);
        }
      }
      return await r.handler({ req, url, params, user: user as User, ip });
    }
    return json({ error: methodMismatch ? "Méthode non autorisée" : "Introuvable" }, methodMismatch ? 405 : 404);
  } catch (e: any) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: "Erreur serveur : " + (e?.message || e) }, 500);
  }
}
