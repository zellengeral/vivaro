// Correspondência aproximada em português, sem modelo: sinónimos por conceito + radicais + tolerância a gralhas.
// (Não é compreensão semântica real; é uma aproximação leve que cobre variações comuns de palavras.)
export const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
const STOP = new Set(["de", "da", "do", "das", "dos", "a", "o", "as", "os", "e", "um", "uma", "para", "com", "em", "no", "na", "nos", "nas", "ao", "aos", "por", "que", "meu", "minha", "me", "ao", "pra", "ir", "fazer", "preciso", "tenho", "quero"]);
// grupo → palavras que significam o mesmo (já sem acentos)
const GROUPS = {
  viagem: "viagem viagens viajar viajo ferias voo voos aviao hotel hostel bilhete bilhetes mala malas",
  mudanca: "mudanca mudancas mudar mudei mudo transportadora",
  consulta: "consulta consultas medico medica doutor doutora clinica dentista dentario dentaria oftalmologista exame exames analises hospital",
  aniversario: "aniversario aniversarios festa festas anos parabens",
  impostos: "irs iva impostos imposto declaracao fiscal financas",
  documentos: "passaporte cartao cidadao conducao documento documentos validade renovar renovacao",
  estudar: "estudar estudo exame teste prova faculdade universidade trabalho escolar",
  treino: "treino treinar correr corrida ginasio exercicio maratona caminhada",
  compras: "supermercado compras comprar",
  limpeza: "limpar limpeza arrumar arrumacao organizar",
  carro: "carro viatura inspecao revisao oficina pneus automovel",
  reuniao: "reuniao reunioes apresentacao",
  contas: "contas pagamentos faturas fatura pagar renda",
  comida: "comida alimentacao alimentos refeicoes",
  transporte: "transporte transportes combustivel gasolina gasoleo",
  saude: "saude farmacia",
  lazer: "lazer diversao",
  tarefas: "tarefas tarefa afazeres pendentes",
  gastos: "gastei gasto gastos despesa despesas gastou paguei",
  receitas: "recebi receita receitas rendimento rendimentos ganhei salario",
  agua: "agua bebi hidratacao",
  medicacao: "medicamento medicamentos medicacao comprimido comprimidos pilula remedio remedios toma tomas tomei",
};
const WORD2G = {}; Object.entries(GROUPS).forEach(([g, ws]) => ws.split(" ").forEach((w) => { WORD2G[w] = "c:" + g; }));
const stem = (w) => (w.length > 5 ? w.slice(0, 5) : w);
export function dice(a, b) {
  if (a === b) return 1; if (a.length < 2 || b.length < 2) return 0;
  const bg = (x) => { const m = new Map(); for (let i = 0; i < x.length - 1; i++) { const k = x.slice(i, i + 2); m.set(k, (m.get(k) || 0) + 1); } return m; };
  const A = bg(a), B = bg(b); let inter = 0; A.forEach((v, k) => { inter += Math.min(v, B.get(k) || 0); });
  return (2 * inter) / (a.length - 1 + b.length - 1);
}
export function concepts(text) {
  const out = [];
  norm(text).split(" ").forEach((w) => { if (!w || STOP.has(w)) return; out.push(WORD2G[w] || (w.length > 3 && WORD2G[w.replace(/s$/, "")]) || stem(w)); });
  return out;
}
const same = (a, b) => a === b || (a.length >= 5 && b.length >= 5 && !a.startsWith("c:") && !b.startsWith("c:") && dice(a, b) >= 0.8);
// Fração dos conceitos de `keys` presentes em `text`
export function conceptScore(text, keys) {
  const k = [...new Set(concepts(Array.isArray(keys) ? keys.join(" ") : keys))]; if (!k.length) return 0;
  const t = concepts(text);
  return k.filter((x) => t.some((y) => same(x, y))).length / k.length;
}
export const hasConcept = (text, group) => concepts(text).includes("c:" + group);
