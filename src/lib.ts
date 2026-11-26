export const TZ = "Africa/Casablanca";

export const STATUSES = [
  { key: "nouveau", label: "Nouveau", color: "var(--c-blue)" },
  { key: "contacte", label: "Contacté", color: "var(--c-cyan)" },
  { key: "qualifie", label: "Qualifié", color: "var(--c-violet)" },
  { key: "rdv", label: "RDV pris", color: "var(--gold)" },
  { key: "patient", label: "Patient", color: "var(--c-green)" },
  { key: "perdu", label: "Perdu", color: "var(--c-gray)" },
] as const;
export const statusOf = (k: string) => STATUSES.find((s) => s.key === k) || STATUSES[0];

export const SOURCES: Record<string, string> = {
  whatsapp: "WhatsApp", site: "Site web", meta_ads: "Pub Meta", telephone: "Appel", visite: "Visite cabinet",
  recommandation: "Recommandation", manuel: "Saisie manuelle", autre: "Autre",
};
export const TEMPS: Record<string, { label: string; color: string }> = {
  chaud: { label: "Chaud", color: "var(--c-red)" },
  tiede: { label: "Tiède", color: "var(--gold)" },
  froid: { label: "Froid", color: "var(--c-cyan)" },
};
export const RDV_STATUS: Record<string, { label: string; color: string }> = {
  prevu: { label: "Prévu", color: "var(--c-blue)" },
  confirme: { label: "Confirmé", color: "var(--gold)" },
  venu: { label: "Venu", color: "var(--c-green)" },
  absent: { label: "Absent", color: "var(--c-red)" },
  annule: { label: "Annulé", color: "var(--c-gray)" },
};

export function displayName(l: { name?: string; wa_name?: string; phone?: string | null }) {
  return l.name || l.wa_name || (l.phone ? fmtPhone(l.phone) : "Sans nom");
}

export function initials(name: string) {
  const parts = name.replace(/[^\p{L}\s]/gu, " ").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return (parts[0][0] + (parts[1]?.[0] || "")).toUpperCase();
}

const AV = ["#b8913c", "#3f7cd9", "#8b5cf6", "#0ea5a4", "#d9468f", "#e0803a", "#4f9d5a"];
export function avatarColor(seed: string | number) {
  const s = String(seed);
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return AV[h % AV.length];
}

export function fmtPhone(p?: string | null) {
  if (!p) return "";
  if (p.startsWith("212") && p.length === 12) return `+212 ${p.slice(3, 4)} ${p.slice(4, 6)} ${p.slice(6, 8)} ${p.slice(8, 10)} ${p.slice(10)}`;
  if (p.startsWith("33") && p.length === 11) return `+33 ${p.slice(2, 3)} ${p.slice(3, 5)} ${p.slice(5, 7)} ${p.slice(7, 9)} ${p.slice(9)}`;
  return "+" + p;
}

export function relTime(d?: string | null) {
  if (!d) return "";
  const diff = (Date.now() - new Date(d).getTime()) / 1000;
  if (diff < 60) return "à l'instant";
  if (diff < 3600) return `il y a ${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `il y a ${Math.floor(diff / 3600)} h`;
  const days = Math.floor(diff / 86400);
  if (days === 1) return "hier";
  if (days < 30) return `il y a ${days} j`;
  return new Date(d).toLocaleDateString("fr-FR", { timeZone: TZ, day: "numeric", month: "short" });
}

export function shortTime(d?: string | null) {
  if (!d) return "";
  const date = new Date(d);
  const now = new Date();
  const sameDay = date.toLocaleDateString("fr-FR", { timeZone: TZ }) === now.toLocaleDateString("fr-FR", { timeZone: TZ });
  if (sameDay) return date.toLocaleTimeString("fr-FR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
  const diff = (now.getTime() - date.getTime()) / 864e5;
  if (diff < 6) return date.toLocaleDateString("fr-FR", { timeZone: TZ, weekday: "short" });
  return date.toLocaleDateString("fr-FR", { timeZone: TZ, day: "2-digit", month: "2-digit" });
}

export const fmtDate = (d?: string | null, opts: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" }) =>
  d ? new Date(d).toLocaleString("fr-FR", { timeZone: TZ, ...opts }) : "";
export const fmtHour = (d: string | Date) => new Date(d).toLocaleTimeString("fr-FR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });

export function fmtMinutes(m?: number | null) {
  if (m === null || m === undefined) return "—";
  if (m < 60) return `${m} min`;
  if (m < 60 * 24) return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
  return `${Math.round(m / 60 / 24)} j`;
}
export const fmtDH = (n?: number | null) => (n ? `${Math.round(n).toLocaleString("fr-FR")} DH` : "—");

export const daysSince = (d?: string | null) => (d ? Math.floor((Date.now() - new Date(d).getTime()) / 864e5) : 0);

// conversion <input type="datetime-local"> <-> ISO (heure du Maroc)
export function toLocalInput(iso?: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const parts = new Intl.DateTimeFormat("sv-SE", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(d);
  return parts.replace(" ", "T");
}
export function fromLocalInput(v: string) {
  if (!v) return null;
  // calcule le décalage du fuseau à cette date
  const guess = new Date(v + ":00Z");
  const asTz = new Date(guess.toLocaleString("en-US", { timeZone: TZ }));
  const asUtc = new Date(guess.toLocaleString("en-US", { timeZone: "UTC" }));
  return new Date(guess.getTime() - (asTz.getTime() - asUtc.getTime())).toISOString();
}
export function dayKey(d: Date | string) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(d));
}

export const waLink = (phone?: string | null) => (phone ? `https://wa.me/${phone}` : "#");
export const telLink = (phone?: string | null) => (phone ? `tel:+${phone}` : "#");
