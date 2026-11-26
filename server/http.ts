import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { q, one, env } from "./db";

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const json = (data: any, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });

export async function body(req: Request): Promise<any> {
  const ct = req.headers.get("content-type") || "";
  if (ct.includes("application/json")) {
    try { return await req.json(); } catch { throw new HttpError(400, "JSON invalide"); }
  }
  if (ct.includes("form")) {
    const fd = await req.formData();
    const o: any = {};
    fd.forEach((v, k) => (o[k] = typeof v === "string" ? v : ""));
    return o;
  }
  const t = await req.text();
  try { return t ? JSON.parse(t) : {}; } catch { return {}; }
}

// ---------- réglages ----------
export async function getSetting<T = any>(key: string, fallback?: T): Promise<T> {
  const r = await one("SELECT value FROM settings WHERE key = $1", [key]);
  return (r ? r.value : fallback) as T;
}
export async function setSetting(key: string, value: any) {
  await q(
    "INSERT INTO settings(key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
    [key, JSON.stringify(value)]
  );
}
export async function secretSetting(key: string, bytes = 32): Promise<string> {
  let v = await getSetting<string | null>(key, null);
  if (!v) {
    v = randomBytes(bytes).toString("hex");
    await q("INSERT INTO settings(key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO NOTHING", [key, JSON.stringify(v)]);
    v = await getSetting<string>(key);
  }
  return v!;
}

// ---------- sessions (cookie signé HMAC) ----------
const COOKIE = "nour_session";
const MAX_AGE = 60 * 60 * 24 * 30;

async function sessionSecret() {
  return env("SESSION_SECRET") || (await secretSetting("session_secret"));
}
const b64 = (s: string) => Buffer.from(s).toString("base64url");

export async function makeToken(uid: number, tv: number) {
  const payload = b64(JSON.stringify({ uid, tv, exp: Math.floor(Date.now() / 1000) + MAX_AGE }));
  const sig = createHmac("sha256", await sessionSecret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function sessionCookie(token: string, secure: boolean) {
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE}${secure ? "; Secure" : ""}`;
}
export function clearCookie(secure: boolean) {
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? "; Secure" : ""}`;
}

export interface User {
  id: number;
  name: string;
  email: string;
  role: "admin" | "agent";
}

export async function currentUser(req: Request): Promise<User | null> {
  const cookie = req.headers.get("cookie") || "";
  const m = cookie.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  if (!m) return null;
  const [payload, sig] = m[1].split(".");
  if (!payload || !sig) return null;
  const expected = createHmac("sha256", await sessionSecret()).update(payload).digest("base64url");
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  let data: any;
  try { data = JSON.parse(Buffer.from(payload, "base64url").toString()); } catch { return null; }
  if (!data.exp || data.exp < Date.now() / 1000) return null;
  const u = await one("SELECT id, name, email, role, active, token_version FROM users WHERE id = $1", [data.uid]);
  if (!u || !u.active || u.token_version !== data.tv) return null;
  return { id: u.id, name: u.name, email: u.email, role: u.role };
}

export function requireAdmin(u: User) {
  if (u.role !== "admin") throw new HttpError(403, "Réservé à l'administrateur");
}

// ---------- téléphones ----------
// Normalise vers le format international sans « + » (ex. 212612345678)
export function normPhone(raw: any): string | null {
  if (raw === null || raw === undefined) return null;
  let d = String(raw).replace(/[^\d+]/g, "");
  if (!d) return null;
  if (d.startsWith("+")) d = d.slice(1);
  else if (d.startsWith("00")) d = d.slice(2);
  else if (/^0[5-7]\d{8}$/.test(d)) d = "212" + d.slice(1);
  else if (/^[5-7]\d{8}$/.test(d)) d = "212" + d;
  d = d.replace(/\D/g, "");
  return d.length >= 8 ? d : null;
}
