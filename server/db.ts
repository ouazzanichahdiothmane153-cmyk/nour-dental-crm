// Accès base de données : Netlify Database (Postgres) en production,
// PGlite en local pour les tests. Toutes les requêtes passent par query().
import { SCHEMA_SQL, SCHEMA_VERSION } from "./schema";

export type Row = Record<string, any>;
export interface Db {
  query(text: string, params?: any[]): Promise<Row[]>;
  // exécute un script SQL (plusieurs instructions) sous verrou
  migrate(sql: string): Promise<void>;
}

let current: Db | null = null;
let schemaReady: Promise<void> | null = null;

export function setDb(db: Db) {
  current = db;
  schemaReady = null;
}

export function env(name: string): string | undefined {
  const g: any = globalThis as any;
  try {
    if (g.Netlify?.env?.get) {
      const v = g.Netlify.env.get(name);
      if (v !== undefined) return v;
    }
  } catch {}
  return process.env[name];
}

async function netlifyDb(): Promise<Db> {
  const { getDatabase } = await import("@netlify/database");
  const custom = env("DATABASE_URL");
  const conn = custom ? getDatabase({ connectionString: custom }) : getDatabase();
  const pool: any = conn.pool;
  return {
    async query(text, params = []) {
      const r = await pool.query(text, params);
      return r.rows;
    },
    async migrate(sql) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("SELECT pg_advisory_xact_lock(424242)");
        await client.query(sql);
        await client.query("COMMIT");
      } catch (e) {
        try { await client.query("ROLLBACK"); } catch {}
        throw e;
      } finally {
        client.release();
      }
    },
  };
}

export async function db(): Promise<Db> {
  if (!current) current = await netlifyDb();
  if (!schemaReady) {
    const d = current;
    schemaReady = (async () => {
            try {
        const r = await d.query("SELECT value FROM settings WHERE key = 'schema_version'");
        if (r[0] && Number(r[0].value) >= SCHEMA_VERSION) return;
      } catch {}
      await d.migrate(SCHEMA_SQL);
    })().catch((e) => {
      schemaReady = null;
      throw e;
    });
  }
  await schemaReady;
  return current;
}

export async function q(text: string, params: any[] = []) {
  return (await db()).query(text, params);
}
export async function one(text: string, params: any[] = []) {
  const rows = await q(text, params);
  return rows[0] ?? null;
}
