import { q, one } from "./db";

export const STATUSES = ["nouveau", "contacte", "qualifie", "rdv", "patient", "perdu"] as const;
export const STATUS_LABEL: Record<string, string> = {
  nouveau: "Nouveau", contacte: "Contacté", qualifie: "Qualifié", rdv: "RDV pris", patient: "Patient", perdu: "Perdu",
};
export const SOURCE_LABEL: Record<string, string> = {
  whatsapp: "WhatsApp", site: "Site web", meta_ads: "Pub Meta", manuel: "Saisie manuelle", telephone: "Appel", visite: "Visite cabinet", recommandation: "Recommandation", autre: "Autre",
};

export async function logActivity(leadId: number, userId: number | null, type: string, body: string) {
  await q("INSERT INTO activities(lead_id, user_id, type, body) VALUES ($1,$2,$3,$4)", [leadId, userId, type, body]);
}

interface NewLead {
  phone: string | null;
  name?: string;
  email?: string;
  city?: string;
  soin?: string;
  source: string;
  meta?: any;
  notes?: string;
  via: string;
  forceNewActivity?: boolean;
}

// Retrouve un lead par téléphone (ou e-mail) sinon le crée.
export async function findOrCreateLead(n: NewLead) {
  let lead: any = null;
  if (n.phone) lead = await one("SELECT * FROM leads WHERE phone = $1 ORDER BY id LIMIT 1", [n.phone]);
  if (!lead && n.email) lead = await one("SELECT * FROM leads WHERE lower(email) = lower($1) ORDER BY id LIMIT 1", [n.email]);
  if (lead) {
    const meta = { ...(lead.meta || {}), ...(n.meta || {}) };
    await q(
      `UPDATE leads SET name = CASE WHEN name = '' THEN COALESCE($2, '') ELSE name END,
         email = COALESCE(email, $3), city = COALESCE(city, $4), soin = COALESCE(soin, $5), meta = $6::jsonb,
         phone = COALESCE(phone, $7),
         status = CASE WHEN status IN ('perdu') AND $8 THEN 'nouveau' ELSE status END,
         updated_at = now() WHERE id = $1`,
      [lead.id, n.name || null, n.email || null, n.city || null, n.soin || null, JSON.stringify(meta), n.phone, !!n.forceNewActivity]
    );
    if (n.forceNewActivity) await logActivity(lead.id, null, "system", `Nouvelle demande reçue via ${n.via}`);
    return await one("SELECT * FROM leads WHERE id = $1", [lead.id]);
  }
  const created = await one(
    `INSERT INTO leads(name, phone, email, city, soin, source, meta, notes, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,'nouveau') RETURNING *`,
    [n.name || "", n.phone, n.email || null, n.city || null, n.soin || null, n.source, JSON.stringify(n.meta || {}), n.notes || null]
  );
  await logActivity(created.id, null, "system", `Lead créé automatiquement via ${n.via}`);
  return created;
}

// Première réponse au lead : on mesure le délai et on le passe en « Contacté »
export async function markResponded(leadId: number, userId: number | null) {
  await q(
    `UPDATE leads SET first_response_at = COALESCE(first_response_at, now()) WHERE id = $1`,
    [leadId]
  );
  const r = await q(`UPDATE leads SET status = 'contacte', updated_at = now() WHERE id = $1 AND status = 'nouveau' RETURNING id`, [leadId]);
  if (r.length) await logActivity(leadId, userId, "status", "Statut : Nouveau → Contacté");
}

export const LEAD_FIELDS = [
  "name", "phone", "email", "source", "soin", "status", "temperature", "city", "country", "assigned_to",
  "estimated_value", "notes", "lost_reason", "next_followup_at",
] as const;

export const LEAD_SELECT = `
  l.*, u.name AS assigned_name,
  (SELECT a.start_at FROM appointments a WHERE a.lead_id = l.id AND a.start_at >= now() AND a.status IN ('prevu','confirme') ORDER BY a.start_at LIMIT 1) AS next_rdv
`;
