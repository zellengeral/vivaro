// Junção por item (sem servidor): cada item (tarefa, transação, registo…) tem data de alteração `u`; ganha a mais recente.
// Apagar = lápide (d=1). Funciona sobre o estado atual da app sem exigir que os módulos guardem datas.
export const MODS = ["tasks", "health", "finance", "goals"];

export function hash(s) { let h1 = 5381, h2 = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = (h1 * 33) ^ c; h2 = (h2 * 33) ^ c; } return ((h1 >>> 0).toString(36) + (h2 >>> 0).toString(36)); }
const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
const isColl = (a) => Array.isArray(a) && a.every(isObj);       // lista de objetos = coleção; lista de valores simples = registo
export const itemId = (it) => (it && (typeof it.id === "string" || typeof it.id === "number") ? String(it.id) : "h" + hash(JSON.stringify(it)));
export const KEY = (mod, path, kind, id) => `${mod}|${path}|${kind}|${id}`;
export function parseKey(k) { const [mod, path, kind, ...rest] = k.split("|"); return { mod, path, kind, id: rest.join("|") }; }

// Campos com imagens/anexos grandes não viajam (ficam só no dispositivo onde foram criados)
export const LOCAL_MARK = "@local";
const heavy = (v) => { try { const s = JSON.stringify(v); return s && s.length > 3000 && s.includes('"data:'); } catch (e) { return false; } };
export function strip(item) { if (!isObj(item)) return item; let out = null; for (const k of Object.keys(item)) if (heavy(item[k])) { out = out || { ...item }; out[k] = LOCAL_MARK; } return out || item; }

// Lista plana de todas as unidades sincronizáveis do estado de um módulo.
export function flatten(mod, state) {
  const out = new Map();
  const walk = (obj, path, depth) => {
    for (const [k, v] of Object.entries(obj)) {
      const p = path ? `${path}.${k}` : k;
      if (Array.isArray(v) && v.length && isColl(v)) v.forEach((it) => out.set(KEY(mod, p, "i", itemId(it)), it));
      else if (Array.isArray(v) && !v.length) { /* vazio: nada a sincronizar */ }
      else if (isObj(v) && depth < 3) walk(v, p, depth + 1);
      else if (v !== undefined) out.set(KEY(mod, p, "r", ""), v);
    }
  };
  if (Array.isArray(state)) state.forEach((it) => { if (isObj(it)) out.set(KEY(mod, "", "i", itemId(it)), it); });
  else if (isObj(state)) walk(state, "", 0);
  return out;
}

// Compara o estado atual com o que já foi registado e devolve as operações a enviar (altera `meta`).
export function detect(mod, state, meta, now, baseline = false) {
  const ops = []; const cur = flatten(mod, state); const pre = mod + "|";
  for (const [k, v] of cur) {
    const h = hash(JSON.stringify(v)); const m = meta[k];
    if (!m || m.h !== h || m.d) {
      const u = baseline && !m ? 1 : Math.max(now, (m ? m.u : 0) + 1);
      meta[k] = { u, d: 0, h }; ops.push({ k, u, d: 0, v: strip(v) });
    }
  }
  for (const k of Object.keys(meta)) {
    if (k.startsWith(pre) && !meta[k].d && !cur.has(k)) {
      if (parseKey(k).kind === "r") continue;                       // registos nunca são apagados
      const u = Math.max(now, meta[k].u + 1); meta[k] = { u, d: 1, h: "" }; ops.push({ k, u, d: 1 });
    }
  }
  return ops;
}

const setPath = (root, path, value) => { const parts = path.split("."); let o = root; for (let i = 0; i < parts.length - 1; i++) { o[parts[i]] = isObj(o[parts[i]]) ? { ...o[parts[i]] } : {}; o = o[parts[i]]; } o[parts[parts.length - 1]] = value; };
const getPath = (root, path) => path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), root);

// Aplica operações recebidas (já decifradas) ao estado; devolve { state, changed } e atualiza `meta`.
export function applyOps(mod, state, meta, ops) {
  let changed = false;
  const isArr = Array.isArray(state);
  let next = isArr ? [...state] : { ...(state || {}) };
  for (const op of ops) {
    const m = meta[op.k]; const h = op.d ? "" : hash(JSON.stringify(op.v));
    if (m && (m.u > op.u || (m.u === op.u && (m.h === h || m.h > h)))) continue;     // o local é mais recente (ou empate: desempata pelo hash)
    const { path, kind, id } = parseKey(op.k);
    if (kind === "r") {
      if (op.d) { meta[op.k] = { u: op.u, d: 1, h: "" }; continue; }
      const val = op.v === LOCAL_MARK ? getPath(next, path) : op.v;
      if (val !== undefined) { setPath(next, path, val); changed = true; }
    } else {
      let list = isArr ? next : getPath(next, path);
      list = Array.isArray(list) ? [...list] : [];
      const idx = list.findIndex((it) => itemId(it) === id);
      if (op.d) { if (idx >= 0) { list.splice(idx, 1); changed = true; } }
      else {
        let val = op.v;
        if (idx >= 0 && isObj(val)) {
          const old = list[idx]; val = { ...val };
          for (const f of Object.keys(val)) if (val[f] === LOCAL_MARK) { if (old[f] !== undefined) val[f] = old[f]; else delete val[f]; }
          for (const f of Object.keys(old)) if (!(f in val) && heavy(old[f])) val[f] = old[f];       // anexos locais nunca se perdem
        }
        else if (isObj(val)) { val = { ...val }; for (const f of Object.keys(val)) if (val[f] === LOCAL_MARK) delete val[f]; }
        if (idx >= 0) list[idx] = val; else list.push(val);
        changed = true;
      }
      if (isArr) next = list; else setPath(next, path, list);
    }
    meta[op.k] = { u: op.u, d: op.d ? 1 : 0, h: op.d ? "" : hash(JSON.stringify(getItemForMeta(next, op, id))) };
  }
  return { state: changed ? next : state, changed };
}
// o hash guardado é o do item tal como ficou no estado (para a deteção local não o tratar como alteração)
function getItemForMeta(state, op, id) {
  const { path, kind } = parseKey(op.k);
  if (kind === "r") return getPath(state, path);
  const list = Array.isArray(state) ? state : getPath(state, path);
  return (Array.isArray(list) ? list.find((it) => itemId(it) === id) : undefined);
}
