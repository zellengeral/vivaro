// Cloudflare Worker + Durable Object do Vivaro Sync. Cada "sala" (ou emparelhamento) é um Durable Object.
import { HubCore } from "./hub.js";

const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET,POST,DELETE,OPTIONS", "access-control-allow-headers": "content-type,x-room-secret", "access-control-max-age": "86400" };
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...CORS } });

export class Hub {
  constructor(state) { this.state = state; this.core = new HubCore(state.storage); this.sockets = new Set(); }
  async fetch(req) {
    const url = new URL(req.url); const op = url.pathname; // /pair, /pair/get, /pair/answer, /sync, /ws, /delete
    if (op === "/ws") {
      if (req.headers.get("upgrade") !== "websocket") return json(426, { error: "websocket" });
      const pair = new WebSocketPair(); const [client, server] = Object.values(pair); server.accept(); let authed = false;
      server.addEventListener("message", async (e) => {
        try { const m = JSON.parse(e.data); if (!authed) { if (await this.core.verify(m.secret)) { authed = true; this.sockets.add(server); server.send(JSON.stringify({ hello: 1 })); } else server.close(1008, "auth"); } } catch (err) { /* ignora */ }
      });
      server.addEventListener("close", () => this.sockets.delete(server));
      return new Response(null, { status: 101, webSocket: client });
    }
    let body = {}; if (req.method === "POST") { try { body = await req.json(); } catch (e) { return json(400, { error: "json" }); } }
    const secret = req.headers.get("x-room-secret") || "";
    let r;
    if (op === "/pair" && req.method === "POST") r = await this.core.pairCreate(body);
    else if (op === "/pair/get") r = await this.core.pairGet();
    else if (op === "/pair/answer" && req.method === "POST") r = await this.core.pairAnswer(body);
    else if (op === "/sync" && req.method === "POST") r = await this.core.roomSync(secret, body);
    else if (op === "/delete" && req.method === "DELETE") r = await this.core.roomDelete(secret);
    else r = { status: 404, body: { error: "rota" } };
    if (r.changed) for (const ws of this.sockets) { try { ws.send(JSON.stringify({ seq: r.seqNow })); } catch (e) { this.sockets.delete(ws); } }
    return json(r.status, r.body);
  }
}

export default {
  async fetch(req, env) {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    const u = new URL(req.url); const p = u.pathname.split("/").filter(Boolean);
    if (!p.length) return json(200, { ok: true, name: "vivaro-sync" });
    let name, inner;
    if (p[0] === "pair" && p.length >= 2) { name = "pair:" + p[1]; inner = p[2] === "answer" ? "/pair/answer" : "/pair/get"; }
    else if (p[0] === "pair" && req.method === "POST") { name = null; }
    else if (p[0] === "room" && p[1]) { name = "room:" + p[1]; inner = "/" + (p[2] || ""); }
    if (p[0] === "pair" && p.length === 1 && req.method === "POST") { // criar: o pid vem no corpo
      let b; try { b = await req.clone().json(); } catch (e) { return json(400, { error: "json" }); }
      if (!b || typeof b.pid !== "string") return json(400, { error: "pid" });
      name = "pair:" + b.pid; inner = "/pair";
    }
    if (!name) return json(404, { error: "rota" });
    const stub = env.HUB.get(env.HUB.idFromName(name));
    const r = await stub.fetch(new Request("https://hub" + inner, req));
    if (r.status === 101) return r;
    const h = new Headers(r.headers); Object.entries(CORS).forEach(([k, v]) => h.set(k, v));
    return new Response(r.body, { status: r.status, headers: h });
  },
};
