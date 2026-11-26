import { createHmac, timingSafeEqual } from "node:crypto";
import { q, one } from "./db";
import { getSetting, secretSetting, normPhone, HttpError } from "./http";
import { findOrCreateLead, logActivity, markResponded } from "./leads";

const GRAPH = "https://graph.facebook.com/v21.0";
const D360 = "https://waba-v2.360dialog.io";

export interface WaConfig {
  provider: "meta" | "360dialog";
  token?: string; // Meta : jeton d'accès permanent (utilisateur système)
  phone_number_id?: string;
  waba_id?: string;
  api_key?: string; // 360dialog
  app_secret?: string; // Meta : pour vérifier la signature des webhooks
}

export async function waConfig(): Promise<WaConfig> {
  return await getSetting<WaConfig>("whatsapp", { provider: "360dialog" });
}

export function waReady(c: WaConfig) {
  return c.provider === "meta" ? !!(c.token && c.phone_number_id) : !!c.api_key;
}

async function waFetch(c: WaConfig, path: string, init: RequestInit = {}) {
  const headers: Record<string, string> = { "content-type": "application/json", ...(init.headers as any) };
  let url: string;
  if (c.provider === "meta") {
    headers.authorization = `Bearer ${c.token}`;
    url = `${GRAPH}/${path}`;
  } else {
    headers["D360-API-KEY"] = c.api_key || "";
    url = `${D360}/${path}`;
  }
  const res = await fetch(url, { ...init, headers });
  const text = await res.text();
  let data: any = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
  if (!res.ok) {
    const msg = data?.error?.error_data?.details || data?.error?.message || data?.meta?.developer_message || text || res.statusText;
    throw new HttpError(502, `WhatsApp : ${msg}`);
  }
  return data;
}

function messagesPath(c: WaConfig) {
  return c.provider === "meta" ? `${c.phone_number_id}/messages` : "messages";
}

export async function sendText(to: string, text: string) {
  const c = await waConfig();
  if (!waReady(c)) throw new HttpError(400, "WhatsApp n'est pas encore connecté (Paramètres > WhatsApp)");
  const data = await waFetch(c, messagesPath(c), {
    method: "POST",
    body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to, type: "text", text: { body: text, preview_url: true } }),
  });
  return data?.messages?.[0]?.id as string | undefined;
}

export async function sendTemplate(to: string, name: string, language: string, params: string[]) {
  const c = await waConfig();
  if (!waReady(c)) throw new HttpError(400, "WhatsApp n'est pas encore connecté (Paramètres > WhatsApp)");
  const template: any = { name, language: { code: language || "fr" } };
  if (params.length) template.components = [{ type: "body", parameters: params.map((t) => ({ type: "text", text: t })) }];
  const data = await waFetch(c, messagesPath(c), {
    method: "POST",
    body: JSON.stringify({ messaging_product: "whatsapp", to, type: "template", template }),
  });
  return data?.messages?.[0]?.id as string | undefined;
}

export async function listTemplates() {
  const c = await waConfig();
  if (!waReady(c)) return [];
  try {
    let items: any[] = [];
    if (c.provider === "meta") {
      if (!c.waba_id) return [];
      const d = await waFetch(c, `${c.waba_id}/message_templates?limit=100&fields=name,language,status,components`);
      items = d.data || [];
    } else {
      const d = await waFetch(c, "v1/configs/templates");
      items = d.waba_templates || d.data || [];
    }
    return items
      .filter((t) => (t.status || "").toUpperCase() === "APPROVED")
      .map((t) => {
        const bodyC = (t.components || []).find((x: any) => x.type === "BODY");
        const text: string = bodyC?.text || "";
        const vars = (text.match(/\{\{\d+\}\}/g) || []).length;
        return { name: t.name, language: t.language, text, vars };
      });
  } catch {
    return [];
  }
}

export async function fetchMedia(mediaId: string): Promise<Response> {
  const c = await waConfig();
  if (!waReady(c)) throw new HttpError(400, "WhatsApp non connecté");
  const info = await waFetch(c, mediaId);
  let url: string = info.url;
  const headers: Record<string, string> = {};
  if (c.provider === "meta") headers.authorization = `Bearer ${c.token}`;
  else {
    url = url.replace("https://lookaside.fbsbx.com", D360);
    headers["D360-API-KEY"] = c.api_key || "";
  }
  const r = await fetch(url, { headers });
  if (!r.ok) throw new HttpError(502, "Média indisponible");
  return new Response(r.body, {
    headers: { "content-type": info.mime_type || r.headers.get("content-type") || "application/octet-stream", "cache-control": "private, max-age=86400" },
  });
}

// ---------- webhooks ----------
export async function verifySignature(req: Request, raw: string, url: URL): Promise<boolean> {
  const c = await waConfig();
  const key = await secretSetting("webhook_key", 16);
  if (url.searchParams.get("k") === key) return true;
  const sig = req.headers.get("x-hub-signature-256");
  if (c.app_secret && sig) {
    const expected = "sha256=" + createHmac("sha256", c.app_secret).update(raw).digest("hex");
    const a = Buffer.from(sig), b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
  }
  return false;
}

function describe(m: any): { type: string; body: string; media: any } {
  const t = m.type;
  switch (t) {
    case "text": return { type: t, body: m.text?.body || "", media: null };
    case "image": case "video": case "sticker": case "document": case "audio":
      return {
        type: t,
        body: m[t]?.caption || (t === "document" ? m.document?.filename || "" : ""),
        media: { id: m[t]?.id, mime: m[t]?.mime_type, filename: m[t]?.filename, voice: m[t]?.voice },
      };
    case "location":
      return { type: t, body: [m.location?.name, m.location?.address].filter(Boolean).join(" · ") || "Position partagée", media: { lat: m.location?.latitude, lng: m.location?.longitude } };
    case "button": return { type: "text", body: m.button?.text || "", media: null };
    case "interactive":
      return { type: "text", body: m.interactive?.button_reply?.title || m.interactive?.list_reply?.title || "", media: null };
    case "reaction": return { type: t, body: m.reaction?.emoji || "", media: null };
    case "contacts": return { type: t, body: (m.contacts || []).map((x: any) => x.name?.formatted_name).join(", "), media: null };
    default: return { type: t || "unknown", body: "Message non pris en charge", media: null };
  }
}

const PREVIEW: Record<string, string> = { image: "📷 Photo", video: "🎬 Vidéo", audio: "🎤 Vocal", document: "📄 Document", sticker: "Sticker", location: "📍 Position", reaction: "Réaction" };
export const previewOf = (type: string, body: string) => (body ? (PREVIEW[type] && type !== "text" ? `${PREVIEW[type]} · ${body}` : body) : PREVIEW[type] || "");

async function handleInbound(value: any) {
  const contacts = value.contacts || [];
  for (const m of value.messages || []) {
    if (m.type === "reaction" && !m.reaction?.emoji) continue;
    const phone = normPhone(m.from);
    if (!phone) continue;
    const profile = contacts.find((c: any) => c.wa_id === m.from)?.profile?.name || "";
    const referral = m.referral;
    const lead = await findOrCreateLead({
      phone,
      name: profile,
      source: referral ? "meta_ads" : "whatsapp",
      meta: referral ? { ad: { headline: referral.headline, source_url: referral.source_url, source_id: referral.source_id, body: referral.body } } : {},
      via: referral ? "Pub Click-to-WhatsApp" : "WhatsApp",
    });
    const d = describe(m);
    const at = m.timestamp ? new Date(Number(m.timestamp) * 1000) : new Date();
    const ins = await q(
      `INSERT INTO messages(lead_id, wa_id, direction, type, body, media, status, via, created_at)
       VALUES ($1,$2,'in',$3,$4,$5,'received','api',$6) ON CONFLICT (wa_id) DO NOTHING RETURNING id`,
      [lead.id, m.id, d.type, d.body, d.media ? JSON.stringify(d.media) : null, at]
    );
    if (!ins.length) continue;
    await q(
      `UPDATE leads SET last_inbound_at = $2, last_message_at = $2, last_message_preview = $3, unread = unread + 1,
         wa_name = COALESCE(NULLIF($4,''), wa_name),
         name = CASE WHEN name = '' THEN COALESCE(NULLIF($4,''), name) ELSE name END,
         updated_at = now() WHERE id = $1`,
      [lead.id, at, previewOf(d.type, d.body).slice(0, 160), profile]
    );
  }
}

// Messages envoyés depuis l'appli WhatsApp Business du téléphone (coexistence)
async function handleEchoes(value: any) {
  for (const m of value.message_echoes || []) {
    const phone = normPhone(m.to);
    if (!phone) continue;
    const lead = await findOrCreateLead({ phone, name: "", source: "whatsapp", via: "WhatsApp (téléphone)" });
    const d = describe(m);
    const at = m.timestamp ? new Date(Number(m.timestamp) * 1000) : new Date();
    const ins = await q(
      `INSERT INTO messages(lead_id, wa_id, direction, type, body, media, status, via, created_at)
       VALUES ($1,$2,'out',$3,$4,$5,'sent','phone',$6) ON CONFLICT (wa_id) DO NOTHING RETURNING id`,
      [lead.id, m.id, d.type, d.body, d.media ? JSON.stringify(d.media) : null, at]
    );
    if (!ins.length) continue;
    await q(
      `UPDATE leads SET last_outbound_at = $2, last_message_at = GREATEST(COALESCE(last_message_at, $2), $2), last_message_preview = $3, unread = 0, updated_at = now() WHERE id = $1`,
      [lead.id, at, previewOf(d.type, d.body).slice(0, 160)]
    );
    await markResponded(lead.id, null);
  }
}

async function handleStatuses(value: any) {
  const rank: Record<string, number> = { sent: 1, delivered: 2, read: 3, failed: 4 };
  for (const s of value.statuses || []) {
    const err = s.errors?.[0] ? `${s.errors[0].title || ""} ${s.errors[0].error_data?.details || s.errors[0].message || ""}`.trim() : null;
    const cur = await one("SELECT status FROM messages WHERE wa_id = $1", [s.id]);
    if (!cur) continue;
    if ((rank[s.status] || 0) <= (rank[cur.status] || 0) && s.status !== "failed") continue;
    await q("UPDATE messages SET status = $2, error = COALESCE($3, error) WHERE wa_id = $1", [s.id, s.status, err]);
  }
}

async function handleLeadgen(value: any) {
  const cfg = await getSetting<any>("meta_leads", {});
  if (!cfg.page_token) throw new Error("Jeton de Page Facebook manquant (Paramètres > Pubs Meta)");
  const r = await fetch(`${GRAPH}/${value.leadgen_id}?fields=field_data,created_time,ad_name,campaign_name,form_id&access_token=${encodeURIComponent(cfg.page_token)}`);
  const data: any = await r.json();
  if (!r.ok) throw new Error(data?.error?.message || "Lead Meta illisible");
  const fields: Record<string, string> = {};
  for (const f of data.field_data || []) fields[f.name] = (f.values || []).join(", ");
  const name = fields.full_name || [fields.first_name, fields.last_name].filter(Boolean).join(" ") || "";
  const phone = normPhone(fields.phone_number || fields.phone);
  const lead = await findOrCreateLead({
    phone,
    name,
    email: fields.email,
    city: fields.city,
    source: "meta_ads",
    meta: { form: fields, ad_name: data.ad_name, campaign: data.campaign_name, leadgen_id: value.leadgen_id },
    via: `Formulaire pub Meta${data.campaign_name ? " · " + data.campaign_name : ""}`,
    forceNewActivity: true,
  });
  const extra = Object.entries(fields)
    .filter(([k]) => !["full_name", "first_name", "last_name", "phone_number", "email"].includes(k))
    .map(([k, v]) => `${k.replace(/_/g, " ")} : ${v}`)
    .join("\n");
  if (extra) await logActivity(lead.id, null, "system", `Réponses au formulaire :\n${extra}`);
}

export async function handleWebhook(payload: any) {
  for (const entry of payload.entry || []) {
    for (const ch of entry.changes || []) {
      const v = ch.value || {};
      try {
        if (ch.field === "messages") {
          if (v.messages) await handleInbound(v);
          if (v.statuses) await handleStatuses(v);
        } else if (ch.field === "smb_message_echoes") {
          await handleEchoes(v);
        } else if (ch.field === "leadgen") {
          await handleLeadgen(v);
        }
      } catch (e: any) {
        await q("INSERT INTO webhook_log(kind, payload, error) VALUES ($1,$2,$3)", [ch.field, JSON.stringify(v), String(e?.message || e)]);
      }
    }
  }
}
