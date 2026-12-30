// Lógica do servidor de sincronização (sem dependências do Cloudflare → testável em Node).
// O servidor só guarda blocos CIFRADOS pelos dispositivos; não consegue ler tarefas, finanças ou saúde.
const enc = new TextEncoder();
const hex = async (s) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s)))].map((b) => b.toString(16).padStart(2, "0")).join("");
export const LIMITS = { pairTtlMs: 180000, maxOps: 500, maxCipher: 350000, maxItems: 50000, pageSize: 500 };
const ID = /^[A-Za-z0-9_-]{16,64}$/;
const fail = (status, error) => ({ status, body: { error } });
const ok = (body) => ({ status: 200, body });

export class HubCore {
  constructor(storage, now = () => Date.now()) { this.st = storage; this.now = now; }

  /* ----- emparelhamento (QR) ----- */
  async pairCreate({ pid, pk }) {
    if (!ID.test(pid || "") || typeof pk !== "string" || pk.length < 80 || pk.length > 100) return fail(400, "pedido inválido");
    if (await this.st.get("pair")) return fail(409, "já existe");
    await this.st.put("pair", { pk, created: this.now() }); return ok({ ok: true, ttl: LIMITS.pairTtlMs });
  }
  async pairGet() {
    const p = await this.st.get("pair"); if (!p) return fail(404, "não encontrado");
    if (this.now() - p.created > LIMITS.pairTtlMs) { await this.st.delete("pair"); return fail(404, "expirou"); }
    return ok({ pk: p.pk, answer: p.answer || null });
  }
  async pairAnswer({ pk2, blob }) {
    const p = await this.st.get("pair"); if (!p || this.now() - p.created > LIMITS.pairTtlMs) return fail(404, "expirou");
    if (p.answer) return fail(409, "já respondido");
    if (typeof pk2 !== "string" || pk2.length < 80 || pk2.length > 100 || typeof blob !== "string" || blob.length > 2000) return fail(400, "pedido inválido");
    p.answer = { pk2, blob }; await this.st.put("pair", p); return ok({ ok: true });
  }
  async pairClear() { await this.st.delete("pair"); return ok({ ok: true }); }

  /* ----- sala de sincronização ----- */
  async verify(secret) { const m = await this.st.get("meta"); return !!m && typeof secret === "string" && m.hash === (await hex(secret)); }
  async roomSync(secret, { since = 0, ops = [] } = {}) {
    if (typeof secret !== "string" || secret.length < 20 || secret.length > 128) return fail(401, "sem autorização");
    let meta = await this.st.get("meta");
    if (!meta) meta = { hash: await hex(secret), seq: 0, count: 0, created: this.now() };
    else if (meta.hash !== (await hex(secret))) return fail(401, "sem autorização");
    if (!Array.isArray(ops) || ops.length > LIMITS.maxOps) return fail(413, "demasiadas operações");
    let accepted = 0;
    for (const op of ops) {
      if (!op || !ID.test(op.id || "") || !Number.isFinite(op.u)) return fail(400, "operação inválida");
      if (!op.d && (typeof op.c !== "string" || op.c.length > LIMITS.maxCipher)) return fail(413, "item demasiado grande");
      const cur = await this.st.get("o:" + op.id);
      if (cur && cur.u >= op.u) continue;                        // o que está no servidor é igual ou mais recente
      if (!cur && meta.count >= LIMITS.maxItems) return fail(413, "limite de itens");
      meta.seq += 1; if (!cur) meta.count += 1;
      if (cur) await this.st.delete("s:" + String(cur.seq).padStart(10, "0"));
      await this.st.put("o:" + op.id, { u: op.u, d: op.d ? 1 : 0, c: op.d ? "" : op.c, seq: meta.seq });
      await this.st.put("s:" + String(meta.seq).padStart(10, "0"), op.id); accepted++;
    }
    await this.st.put("meta", meta);
    const out = []; let more = false;
    const idx = await this.st.list({ prefix: "s:", start: "s:" + String(Math.max(0, Number(since) || 0) + 1).padStart(10, "0"), limit: LIMITS.pageSize + 1 });
    for (const [key, id] of idx) {
      if (out.length >= LIMITS.pageSize) { more = true; break; }
      const o = await this.st.get("o:" + id); if (o) out.push({ id, u: o.u, d: o.d, c: o.c, seq: o.seq });
    }
    const last = out.length ? out[out.length - 1].seq : Math.max(since, 0);
    return { status: 200, body: { seq: more ? last : meta.seq, ops: out, more, accepted }, changed: accepted > 0, seqNow: meta.seq };
  }
  async roomDelete(secret) {
    if (!(await this.verify(secret))) return fail(401, "sem autorização");
    await this.st.deleteAll(); return ok({ ok: true });
  }
}
