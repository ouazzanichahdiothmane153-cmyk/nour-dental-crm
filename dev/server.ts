// Serveur local : API + PGlite (base en mémoire ou dossier .pglite)
import http from "node:http";
import { PGlite } from "@electric-sql/pglite";
import { setDb } from "../server/db";
import { handle } from "../server/api";

const pg = new PGlite(process.env.PGDATA || "./.pglite");
setDb({
  async query(text, params = []) { return (await pg.query(text, params)).rows as any[]; },
  async migrate(sql) { await pg.exec(sql); },
});

http.createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const url = `http://${req.headers.host}${req.url}`;
  const r = new Request(url, {
    method: req.method,
    headers: req.headers as any,
    body: ["GET", "HEAD"].includes(req.method!) ? undefined : Buffer.concat(chunks),
  });
  const out = await handle(r, req.socket.remoteAddress || "");
  const headers: Record<string, string> = {};
  out.headers.forEach((v, k) => (headers[k] = v));
  res.writeHead(out.status, headers);
  res.end(Buffer.from(await out.arrayBuffer()));
}).listen(8788, () => console.log("API locale sur :8788"));
