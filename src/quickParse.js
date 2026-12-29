// Captura rápida em português, 100% local: "pagar renda amanhã às 10h", "gastei 12,50 café", "bebi 300 ml".
// Devolve { type: "task"|"expense"|"income"|"water", ... } — nunca precisa de IA.
const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const p2 = (n) => String(n).padStart(2, "0");
const isoDay = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const WEEKDAYS = { domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6 };

export function parseAmount(text) {
  const m = String(text).match(/(\d{1,3}(?:[.\s]\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(€|eur(?:os?)?)?/i);
  if (!m) return null;
  let raw = m[1].replace(/\s/g, "");
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(raw)) raw = raw.replace(/\./g, "");
  const v = parseFloat(raw.replace(",", "."));
  return Number.isFinite(v) ? { cents: Math.round(v * 100), match: m[0] } : null;
}

function stripSlash(text) {
  const m = text.match(/^\/(tarefa|despesa|gasto|receita|agua|água)\s*(.*)$/i);
  if (!m) return text;
  const c = norm(m[1]), rest = m[2];
  if (c === "tarefa") return rest;
  if (c === "despesa" || c === "gasto") return `gastei ${rest}`;
  if (c === "receita") return `recebi ${rest}`;
  return /ml|cl|dl|\bl\b|litro/i.test(rest) ? `bebi ${rest}` : `bebi ${rest} ml`;
}

function parseWater(n) {
  let m = n.match(/\b(?:bebi|beber|tomei)\b.*?(\d+(?:[.,]\d+)?)\s*(ml|cl|dl|litros?|l)\b/);
  if (!m) m = n.match(/(\d+(?:[.,]\d+)?)\s*(ml|cl|dl|litros?|l)\s*(?:de\s+)?agua\b/);
  if (m) {
    const v = parseFloat(m[1].replace(",", ".")), u = m[2];
    const ml = u === "ml" ? v : u === "cl" ? v * 10 : u === "dl" ? v * 100 : v * 1000;
    return ml >= 20 && ml <= 5000 ? Math.round(ml) : null;
  }
  if (/\b(?:bebi|tomei)\b.*\b(um|1)\s+copo\b/.test(n)) return 250;
  if (/\b(?:bebi|tomei)\b.*\b(uma|1)\s+garrafa\b/.test(n)) return 500;
  return null;
}

// Extrai data/hora de uma frase. Devolve { date: Date|null, hasTime, rest } (rest = texto sem as partes reconhecidas)
export function extractWhen(text, now = new Date()) {
  let n = norm(text), date = null, time = null;
  // apaga o fragmento reconhecido mantendo o comprimento (para depois recortar o texto original pelas mesmas posições)
  const blank = (str) => " ".repeat(str.length); const cut = (re) => { n = n.replace(re, blank); };
  let m;
  if ((m = n.match(/\bdepois de amanha\b/))) { date = addDays(now, 2); cut(/\bdepois de amanha\b/); }
  else if ((m = n.match(/\bamanha\b/))) { date = addDays(now, 1); cut(/\bamanha\b/); }
  else if ((m = n.match(/\bhoje\b/))) { date = new Date(now); cut(/\bhoje\b/); }
  else if ((m = n.match(/\bem (\d+) (dias?|semanas?|meses|mes)\b/))) { const k = +m[1]; date = m[2].startsWith("dia") ? addDays(now, k) : m[2].startsWith("sem") ? addDays(now, 7 * k) : new Date(now.getFullYear(), now.getMonth() + k, now.getDate()); cut(/\bem \d+ (dias?|semanas?|meses|mes)\b/); }
  else if ((m = n.match(/\b(?:(?:na|no|para)\s+)?(?:proxima?\s+)?(segunda|terca|quarta|quinta|sexta|sabado|domingo)(?:[- ]feira)?(?:\s+que vem)?\b/))) {
    const target = WEEKDAYS[m[1]]; let diff = (target - now.getDay() + 7) % 7; if (diff === 0) diff = 7; date = addDays(now, diff);
    cut(/\b(?:(?:na|no|para)\s+)?(?:proxima?\s+)?(segunda|terca|quarta|quinta|sexta|sabado|domingo)(?:[- ]feira)?(?:\s+que vem)?\b/);
  } else if ((m = n.match(/\b(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2,4}))?\b/)) && +m[1] >= 1 && +m[1] <= 31 && +m[2] >= 1 && +m[2] <= 12 && !/\d[:h]\d/.test(m[0])) {
    let y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : now.getFullYear(); date = new Date(y, +m[2] - 1, +m[1]);
    if (!m[3] && date < new Date(now.getFullYear(), now.getMonth(), now.getDate())) date = new Date(y + 1, +m[2] - 1, +m[1]);
    n = n.replace(m[0], blank(m[0]));
  } else if ((m = n.match(/\bdia (\d{1,2})\b/)) && +m[1] >= 1 && +m[1] <= 31) {
    date = new Date(now.getFullYear(), now.getMonth(), +m[1]);
    if (date < new Date(now.getFullYear(), now.getMonth(), now.getDate())) date = new Date(now.getFullYear(), now.getMonth() + 1, +m[1]);
    cut(/\bdia \d{1,2}\b/);
  }
  // hora
  if ((m = n.match(/\bmeio[- ]dia\b/))) { time = [12, 0]; cut(/\bmeio[- ]dia\b/); }
  else if ((m = n.match(/\b(?:as?\s+)?(\d{1,2})\s*(?:h|:)\s*(\d{2})?\s*(?:h|horas?)?(?:\s+(?:da\s+)?(manha|tarde|noite))?\b/)) && +m[1] <= 24 && (!m[2] || +m[2] < 60)) {
    let h = +m[1]; const mi = m[2] ? +m[2] : 0; if (m[3] && m[3] !== "manha" && h < 12) h += 12; time = [h % 24, mi];
    n = n.replace(m[0], blank(m[0]));
  } else if ((m = n.match(/\bas (\d{1,2})(?:\s+(?:horas?\s+)?(?:da\s+)?(manha|tarde|noite))?\b/)) && +m[1] <= 24) {
    let h = +m[1]; if (m[2] && m[2] !== "manha" && h < 12) h += 12; time = [h % 24, 0]; n = n.replace(m[0], blank(m[0]));
  } else if ((m = n.match(/\bem (\d+) (horas?|minutos?)\b/))) {
    const t = new Date(now.getTime() + (m[2].startsWith("h") ? +m[1] * 3600000 : +m[1] * 60000)); date = date || t; time = [t.getHours(), t.getMinutes()]; cut(/\bem \d+ (horas?|minutos?)\b/);
  }
  if (!date && !time) return { date: null, hasTime: false, rest: n };
  let d = date ? new Date(date) : new Date(now);
  if (time) d.setHours(time[0], time[1], 0, 0); else d.setHours(9, 0, 0, 0);
  if (!date && time && d.getTime() <= now.getTime()) d = addDays(d, 1); // só hora: se já passou, é amanhã
  return { date: d, hasTime: !!time, rest: n };
}

const PRO = /\b(reuniao|cliente|trabalho|relatorio|e-?mail|empresa|projeto|fatura ao|orcamento para|apresentacao)\b/;
function recurrenceOf(n) {
  if (/\b(todos os dias|diariamente|todo o dia)\b/.test(n)) return { type: "daily" };
  if (/\b(dias uteis)\b/.test(n)) return { type: "weekday" };
  if (/\b(todas as semanas|semanalmente|todas as (segunda|terca|quarta|quinta|sexta)s?)\b/.test(n)) return { type: "weekly" };
  if (/\b(todos os meses|mensalmente)\b/.test(n)) return { type: "monthly_day" };
  return null;
}

export function parseQuick(input, now = new Date()) {
  const raw = stripSlash(String(input || "").trim());
  if (!raw) return null;
  const n = norm(raw);

  const ml = parseWater(n);
  if (ml) return { type: "water", ml };

  const exp = /\b(gastei|paguei|comprei|gasto|despesa)\b/.exec(n), inc = /\b(recebi|ganhei|receita|entrada de)\b/.exec(n);
  if (exp || inc) {
    const amt = parseAmount(raw.replace(/\d{1,2}[\/]\d{1,2}([\/]\d{2,4})?/g, ""));
    if (amt && amt.cents > 0) {
      let date = isoDay(now), rest = raw;
      if (/\bontem\b/.test(n)) { date = isoDay(addDays(now, -1)); rest = rest.replace(/\bontem\b/i, " "); }
      else if (/\bhoje\b/.test(n)) rest = rest.replace(/\bhoje\b/i, " ");
      rest = rest.replace(amt.match, " ").replace(/\b(gastei|paguei|comprei|gasto|despesa|recebi|ganhei|receita|entrada de)\b/gi, " ").replace(/€|\beuros?\b|\beur\b/gi, " ")
        .replace(/^\s*(?:(?:em|no|na|nos|nas|de|do|da|com|para|a|o)\s+)+/i, "").replace(/\s+/g, " ").trim();
      return { type: inc && !exp ? "income" : "expense", cents: amt.cents, description: rest ? rest[0].toUpperCase() + rest.slice(1) : "", date };
    }
  }

  // tarefa
  const when = extractWhen(raw, now);
  const rec = recurrenceOf(n);
  let mask = when.rest.length === n.length ? when.rest : n;
  [/\b(todos os dias|diariamente|todo o dia|dias uteis|todas as semanas|semanalmente|todos os meses|mensalmente|todas as (?:segunda|terca|quarta|quinta|sexta)s?)\b/g].forEach((re) => { mask = mask.replace(re, (x) => " ".repeat(x.length)); });
  let title = mask.length === raw.length ? [...raw].map((c, i) => (/\s/.test(c) || mask[i] !== " " ? c : " ")).join("") : raw;
  title = title.replace(/^\s*(lembra(?:r)?(?:-me| me)?(?: de| que)?|cria(?:r)? (?:uma )?tarefa(?: para| de)?|nova tarefa:?|tarefa:?)\s+/i, "")
    .replace(/\s+/g, " ").replace(/[,;:\s]+$/, "").replace(/^[,;:\s]+/, "").replace(/\s+(?:a|à|às|as|em|para|no|na|de)$/i, "").trim();
  if (!title) title = raw.slice(0, 60);
  title = title[0].toUpperCase() + title.slice(1);
  return {
    type: "task", title, dueAt: when.date ? when.date.toISOString() : null, hasTime: when.hasTime,
    quadrant: /\burgente\b/.test(n) ? 1 : /\bimportante\b/.test(n) ? 2 : 2, category: PRO.test(n) ? "profissional" : "pessoal", recurrence: rec,
  };
}
