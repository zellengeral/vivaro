// Assistente local: responde a perguntas sobre os próprios dados e a pedidos simples SEM IA.
// Devolve { text, action? } ou null (→ a pergunta vai para a IA).
import { norm, conceptScore, hasConcept, dice } from "./fuzzy.js";
import { parseQuick } from "./quickParse.js";
import * as F from "./financeLogic.js";
import { buildToday } from "./todayLogic.js";

const p2 = (n) => String(n).padStart(2, "0");
const iso = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const addD = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const OPEN = (t) => t.status !== "concluido" && t.status !== "cancelado";
const money = (c, fin) => F.fmtMoney(c, (fin && fin.currency) || "EUR", "pt-PT");
const list = (arr, max = 8) => arr.slice(0, max).map((x) => `• ${x}`).join("\n") + (arr.length > max ? `\n… e mais ${arr.length - max}.` : "");
const when = (t) => (t.dueAt ? new Date(t.dueAt).toLocaleString("pt-PT", { weekday: "short", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "sem prazo");

export const FAQ = [
  [["backup", "copia", "seguranca", "exportar dados"], "Backup: toque no ícone de backup no topo da app. Aí pode exportar um ficheiro (simples ou cifrado com palavra-passe) e restaurá-lo. A app avisa se passarem 7 dias sem backup."],
  [["pin", "bloqueio", "bloquear"], "PIN: em Backup e segurança → «Definir PIN» (4 a 8 dígitos). A app bloqueia ao abrir e após 1 minuto em segundo plano."],
  [["captura rapida", "criar rapido", "atalho"], "Captura rápida: no ecrã Hoje, escreva por exemplo «pagar renda amanhã 10h», «gastei 12,50 café» ou «bebi 300 ml». Confirme e fica registado, sem usar IA."],
  [["cardapio", "refeicoes", "dieta", "plano alimentar"], "Cardápio: Saúde → Refeições e jejum → «Criar cardápio». Escolha calorias, dias e restrições; é gerado na hora, sem IA."],
  [["categoria", "categorias", "categorizar"], "As categorias aprendem: depois de classificar uma despesa, o Vivaro lembra-se da descrição e sugere a mesma categoria da próxima vez."],
  [["importar extrato", "csv", "extrato"], "Importar extrato: Finanças → Transações → «Importar extrato (CSV)». Escolha a conta e o ficheiro; os movimentos repetidos são ignorados."],
  [["recibo", "fatura foto", "ler recibo"], "Recibo: ao criar uma despesa há «Ler recibo com IA (foto)». Confirme sempre os valores antes de guardar."],
  [["medicamento", "toma", "stock"], "Medicamentos: Saúde → Medicamentos. Ao concluir o lembrete da toma, o Vivaro regista-a e desconta o stock."],
  [["ia", "inteligencia artificial", "gemini", "privacidade"], "A IA (Gemini) é opcional e só envia o que escrever nas funções de IA. Pode desligá-la em Backup e segurança. Muitas funções (captura rápida, cardápio, plano do dia, categorias) funcionam sem IA."],
  [["google agenda", "calendario"], "Para exportar uma tarefa para o Google Agenda use o botão de calendário no cartão da tarefa."],
  [["o que sabes", "ajuda", "o que consegues", "comandos"], "Posso responder sem IA a: «o que tenho hoje/amanhã/esta semana?», «tarefas em atraso», «quanto gastei este mês (em comida)?», «qual o meu saldo?», «quanta água bebi?», «próxima toma», «como estão os objetivos?». Também «cria tarefa …» e «conclui …». Para o resto uso a IA."],
];

function period(n, now) {
  const today = iso(now);
  if (/\bontem\b/.test(n)) return { from: iso(addD(now, -1)), to: iso(addD(now, -1)), label: "ontem" };
  if (/\bhoje\b/.test(n)) return { from: today, to: today, label: "hoje" };
  if (/\b(esta semana|semana)\b/.test(n) || /ultimos 7 dias/.test(n)) return { from: iso(addD(now, -6)), to: today, label: "nos últimos 7 dias" };
  if (/\b(mes passado|mes anterior)\b/.test(n)) { const d = new Date(now.getFullYear(), now.getMonth() - 1, 1); return { from: iso(d), to: iso(new Date(now.getFullYear(), now.getMonth(), 0)), label: "no mês passado" }; }
  if (/\b(este ano|ano)\b/.test(n)) return { from: `${now.getFullYear()}-01-01`, to: today, label: "este ano" };
  return { from: `${today.slice(0, 7)}-01`, to: today, label: "este mês" };
}
function findCategory(n, fin) {
  let best = null;
  (fin.categories || []).forEach((c) => { const sc = Math.max(conceptScore(n, [c.name]), norm(c.name).split(" ").some((w) => w.length > 4 && n.includes(w.slice(0, 5))) ? 0.99 : 0); if (sc >= 0.99 && (!best || (c.parentId ? 1 : 0) > (best.parentId ? 1 : 0))) best = c; });
  return best;
}

// «conclui X» → X (para o assistente tentar a correspondência semântica quando a leve falha)
export function completionQuery(text) {
  const m = norm(text).match(/^(conclui|concluir|completa|completar|marca|marcar|feito|terminei|acabei)\b\s*(?:a |o |como )?(?:tarefa |concluida |feita )?(.*)$/);
  return m && m[2] && m[2].trim().length > 2 ? m[2].trim() : null;
}

export function answerLocal(text, ctx) {
  const { tasks = [], health = {}, finance = null, goals = [], now = new Date() } = ctx || {};
  const n = norm(text); if (!n) return null;
  const isQ = /\?\s*$/.test(String(text)) || /^(o que|que|qual|quais|quanto|quantos|quantas|como|ha|tenho|mostra|diz|lista|ver|quando|ja)\b/.test(n);

  // --- ajuda / FAQ
  for (const [keys, answer] of FAQ) if (isQ || /\bcomo\b/.test(n)) { if (keys.some((k) => ` ${n} `.includes(` ${k} `)) && (/\bcomo\b/.test(n) || /\bonde\b/.test(n) || /\bo que (e|sao|sabes|consegues)\b/.test(n) || /\bposso\b/.test(n))) return { text: answer }; }
  if (/\b(o que sabes|o que consegues)\b/.test(n) || /^(ajuda|comandos|help)$/.test(n)) return { text: FAQ[FAQ.length - 1][1] };

  // --- ações simples
  const create = n.match(/^(cria|criar|adiciona|adicionar|nova tarefa|lembra me|lembrar me|lembra|tarefa)\b/);
  if (create) {
    const body = String(text).replace(/^\s*(cria(?:r)?|adiciona(?:r)?)\s+(?:uma\s+)?(?:tarefa\s*(?:para|de|:)?\s*)?/i, "");
    const r = parseQuick(body, now);
    if (r && r.type === "task") return { text: `Vou criar: «${r.title}»${r.dueAt ? ` para ${when({ dueAt: r.dueAt })}` : ""}.`, action: { type: "quick", parsed: r } };
  }
  const done = n.match(/^(conclui|concluir|completa|completar|marca|marcar|feito|terminei|acabei)\b\s*(?:a |o |como )?(?:tarefa |concluida |feita )?(.*)$/);
  if (done && done[2]) {
    const q = done[2].replace(/^(como )?(concluida|feita|feito)\s*/, "").trim();
    const cands = tasks.filter(OPEN).map((t) => ({ t, s: Math.max(conceptScore(t.title, [q]), conceptScore(q, [t.title]), dice(norm(t.title), q)) })).filter((x) => x.s >= 0.7).sort((a, b) => b.s - a.s);
    if (cands.length === 1 || (cands.length > 1 && cands[0].s - cands[1].s >= 0.2)) return { text: `Concluída: «${cands[0].t.title}».`, action: { type: "complete", id: cands[0].t.id } };
    if (cands.length > 1) return { text: `Encontrei várias tarefas parecidas:\n${list(cands.map((c) => c.t.title), 5)}\nDiga o nome completo da que quer concluir.` };
  }
  if (!isQ && !/\b(tarefas|gastei|gasto|saldo|agua|bebi|objetivos?|proxima|atraso|quanto|quantas?)\b/.test(n)) return null;

  // --- tarefas
  const td = buildToday({ tasks, health, finance, goals, now });
  const open = tasks.filter(OPEN);
  if (/\b(em atraso|atrasad[ao]s?)\b/.test(n)) { const o = td.overdue.length ? td.overdue : open.filter((t) => t.dueAt && new Date(t.dueAt) < now); return { text: o.length ? `Tem ${o.length} tarefa${o.length > 1 ? "s" : ""} em atraso:\n${list(o.map((t) => `${t.title} (${when(t)})`))}` : "Não tem tarefas em atraso. 👏" }; }
  if (/\burgentes?\b/.test(n) && /\btarefas?\b|\btenho\b/.test(n)) { const u = open.filter((t) => t.quadrant === 1); return { text: u.length ? `Tarefas urgentes e importantes (${u.length}):\n${list(u.map((t) => `${t.title} (${when(t)})`))}` : "Não tem tarefas urgentes abertas." }; }
  if (/\b(proxima tarefa|a seguir|seguinte)\b/.test(n)) { const nx = [...open].filter((t) => t.dueAt).sort((a, b) => (a.dueAt < b.dueAt ? -1 : 1))[0]; return { text: nx ? `A próxima é «${nx.title}» (${when(nx)}).` : "Não há tarefas com prazo." }; }
  if (/\bquantas tarefas\b/.test(n)) return { text: `Tem ${open.length} tarefa${open.length === 1 ? "" : "s"} abertas, ${td.focus.length} para hoje (${td.overdue.length} em atraso).` };
  const wantsTasks = hasConcept(n, "tarefas") || /\b(o que tenho|que tenho|o que ha|agenda|compromissos|o que fazer)\b/.test(n);
  if (wantsTasks && /\b(hoje|amanha|semana|depois de amanha)\b/.test(n)) {
    let from, to, label;
    if (/\bdepois de amanha\b/.test(n)) { from = to = iso(addD(now, 2)); label = "depois de amanhã"; }
    else if (/\bamanha\b/.test(n)) { from = to = iso(addD(now, 1)); label = "amanhã"; }
    else if (/\bsemana\b/.test(n)) { from = iso(now); to = iso(addD(now, 6)); label = "nos próximos 7 dias"; }
    else { from = to = iso(now); label = "hoje"; }
    const sel = open.filter((t) => { if (!t.dueAt) return false; const d = iso(new Date(t.dueAt)); return (d >= from && d <= to) || (label === "hoje" && d < from); }).sort((a, b) => (a.dueAt < b.dueAt ? -1 : 1));
    const meds = label === "hoje" ? td.medsDue.map((m) => `💊 ${m.time} ${m.med.name}`) : [];
    const lines = [...sel.map((t) => `${t.title} (${when(t)})`), ...meds];
    return { text: lines.length ? `Para ${label}:\n${list(lines, 10)}` : `Não tem nada agendado para ${label}.` };
  }

  // --- finanças
  if (finance && finance.accounts) {
    if (/\b(saldo|quanto tenho|dinheiro tenho)\b/.test(n)) { const b = F.accountBalances(finance); const tot = F.sumValues(b); return { text: `Saldo atual (efetivado): ${money(tot, finance)}.\n${list(finance.accounts.map((a) => `${a.name}: ${money(b[a.id] || 0, finance)}`), 6)}` }; }
    if (/\b(orcamentos?)\b/.test(n)) { const b = F.budgetStatus(finance, iso(now).slice(0, 7)); return { text: b.length ? `Orçamentos deste mês:\n${list(b.map((x) => { const c = finance.categories.find((y) => y.id === x.categoryId); return `${c ? c.name : "?"}: ${money(x.spentCents, finance)} de ${money(x.limitCents, finance)} (${Math.round(x.pct * 100)}%)`; }))}` : "Ainda não definiu orçamentos." }; }
    if (/\bfaturas?\b/.test(n) && /\b(cartao|pagar|por pagar|vence|vencimento)\b/.test(n)) { const inv = F.computeInvoices(finance).filter((i) => i.remainingCents > 0); return { text: inv.length ? `Faturas por pagar:\n${list(inv.map((i) => `${(finance.cards.find((c) => c.id === i.cardId) || {}).name || "Cartão"}: ${money(i.remainingCents, finance)} até ${i.dueDate}`))}` : "Não há faturas por pagar." }; }
    const spend = hasConcept(n, "gastos") || /\bquanto (gastei|gasto|paguei)\b/.test(n), earn = hasConcept(n, "receitas") && /\bquanto\b/.test(n);
    if (spend || earn) {
      const p = period(n, now); const type = earn && !spend ? "income" : "expense";
      const cat = type === "expense" ? findCategory(n, finance) : null; const ids = cat ? F.categoryAndChildren(finance, cat.id) : null;
      const txs = finance.transactions.filter((x) => x.type === type && x.status === "done" && x.date >= p.from && x.date <= p.to && (!ids || ids.has(x.categoryId)));
      const total = txs.reduce((s, x) => s + x.amountCents, 0);
      let out = type === "income" ? `Recebeu ${money(total, finance)} ${p.label}.` : `Gastou ${money(total, finance)}${cat ? ` em ${cat.name}` : ""} ${p.label} (${txs.length} movimento${txs.length === 1 ? "" : "s"}).`;
      if (type === "expense" && !cat && total) { const m = {}; txs.forEach((x) => { m[x.categoryId || "-"] = (m[x.categoryId || "-"] || 0) + x.amountCents; }); out += "\nMaiores categorias:\n" + list(Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id, c]) => `${(finance.categories.find((y) => y.id === id) || {}).name || "Sem categoria"}: ${money(c, finance)}`)); }
      return { text: out };
    }
  }

  // --- saúde
  if (hasConcept(n, "agua") && /\b(quanta|quanto|bebi|falta|meta)\b/.test(n) && health.hydration) { const w = td.water; return { text: `Hoje bebeu ${w.ml} ml de ${w.goalMl} ml (${Math.round(w.pct * 100)}%).${w.pct < 1 ? ` Faltam ${w.goalMl - w.ml} ml.` : " Meta cumprida! 💧"}` }; }
  if (/\b(proxima toma|proximo medicamento|que medicamentos|ja tomei|medicacao)\b/.test(n) || (hasConcept(n, "medicacao") && /\b(quando|proxim|falta|hoje)\b/.test(n))) {
    return { text: td.medsDue.length ? `Por tomar hoje:\n${list(td.medsDue.map((m) => `${m.time} · ${m.med.name}${m.med.dose ? ` (${m.med.dose})` : ""}${m.late ? " — atrasada" : ""}`))}` : "Não tem tomas pendentes hoje. ✅" };
  }
  if (/\b(meu peso|peso atual|quanto peso)\b/.test(n)) { const v = [...(health.vitals || [])].filter((x) => x.weight).sort((a, b) => (a.at > b.at ? 1 : -1)); const l = v[v.length - 1]; return { text: l ? `Último peso registado: ${l.weight} kg (${new Date(l.at).toLocaleDateString("pt-PT")}).` : "Ainda não há pesos registados na Biometria." }; }
  if (/\bstock\b/.test(n) && td.lowStock) return { text: td.lowStock.length ? `Stock a acabar:\n${list(td.lowStock.map((m) => `${m.name}: ${m.stock || 0} unidades`))}` : "Nenhum medicamento com stock baixo." };

  // --- objetivos
  if (/\bobjetivos?\b/.test(n) && /\b(como|progresso|estao|esta|quantos)\b/.test(n)) {
    const act = goals.filter((g) => !g.archived);
    if (!act.length) return { text: "Ainda não tem objetivos." };
    const lines = act.map((g) => { const all = g.processes.flatMap((p) => p.actions); const d = all.filter((a) => a.done).length; return `${g.title}: ${d}/${all.length} ações`; });
    return { text: `Os seus objetivos:\n${list(lines)}` };
  }
  return null;
}
