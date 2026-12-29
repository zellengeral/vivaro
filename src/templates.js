// Modelos de tarefa: incluídos na app + aprendidos com as respostas da IA. Aplicar um modelo é instantâneo e não usa IA.
import { concepts, conceptScore } from "./fuzzy.js";
export const LEARNED_KEY = "vivaro:taskTemplates";

export const TEMPLATES = [
  { id: "viagem", name: "Viagem", keys: ["viagem"], quadrant: 2, dueInDays: 0, reminderHoursBefore: 24, subtasks: ["Definir datas e orçamento", "Reservar transporte", "Reservar alojamento", "Verificar documentos e seguro de viagem", "Planear o roteiro e atividades", "Preparar a mala", "Confirmar reservas na véspera"] },
  { id: "mudanca", name: "Mudança de casa", keys: ["mudanca"], quadrant: 2, dueInDays: 30, reminderHoursBefore: 48, subtasks: ["Escolher a data e pedir orçamentos de transporte", "Comprar caixas e material de embalagem", "Embalar divisão a divisão", "Avisar morada (banco, trabalho, seguros, CTT)", "Transferir contratos (luz, água, gás, internet)", "Limpar a casa antiga e entregar as chaves"] },
  { id: "consulta", name: "Consulta ou exame", keys: ["consulta"], quadrant: 2, dueInDays: 7, reminderHoursBefore: 24, subtasks: ["Marcar a consulta", "Reunir exames e documentos anteriores", "Anotar sintomas e dúvidas", "Confirmar horário e local na véspera", "Registar as indicações do médico"] },
  { id: "aniversario", name: "Festa de aniversário", keys: ["aniversario"], quadrant: 2, dueInDays: 14, reminderHoursBefore: 24, subtasks: ["Definir data, local e orçamento", "Fazer a lista de convidados e enviar convites", "Planear comida e bebida", "Comprar decoração e o bolo", "Preparar música e atividades", "Confirmar presenças"] },
  { id: "irs", name: "Declaração de impostos", keys: ["impostos"], quadrant: 1, dueInDays: 14, reminderHoursBefore: 72, subtasks: ["Reunir recibos e faturas do ano", "Verificar despesas no e-fatura", "Consultar a declaração pré-preenchida", "Preencher e confirmar os valores", "Submeter e guardar o comprovativo"] },
  { id: "documentos", name: "Renovar documentos", keys: ["documentos"], quadrant: 2, dueInDays: 21, reminderHoursBefore: 48, subtasks: ["Verificar a validade e o que é preciso", "Marcar atendimento", "Tirar fotografia e reunir documentos", "Pagar a taxa", "Levantar o documento novo"] },
  { id: "estudar", name: "Estudar para um exame", keys: ["estudar"], quadrant: 1, dueInDays: 14, reminderHoursBefore: 24, subtasks: ["Listar a matéria e os pesos de cada tema", "Montar um calendário de estudo", "Resumir cada tema", "Fazer exercícios e exames antigos", "Rever os pontos fracos", "Descansar e preparar o material na véspera"] },
  { id: "treino", name: "Começar a treinar", keys: ["treino"], quadrant: 2, dueInDays: 7, reminderHoursBefore: 12, subtasks: ["Definir o objetivo e a frequência semanal", "Escolher o local e o equipamento", "Marcar os treinos na agenda", "Fazer o primeiro treino leve", "Registar a evolução ao fim de duas semanas"] },
  { id: "compras", name: "Compras", keys: ["compras"], quadrant: 3, dueInDays: 2, reminderHoursBefore: 2, subtasks: ["Ver o que há em casa", "Fazer a lista por secções", "Verificar promoções", "Fazer as compras", "Arrumar e atualizar o stock"] },
  { id: "limpeza", name: "Arrumação e limpeza", keys: ["limpeza"], quadrant: 3, dueInDays: 3, reminderHoursBefore: 2, subtasks: ["Separar o que doar ou deitar fora", "Arrumar por divisão", "Limpar superfícies e pó", "Aspirar e lavar o chão", "Tratar do lixo e reciclagem"] },
  { id: "carro", name: "Manutenção do carro", keys: ["carro"], quadrant: 2, dueInDays: 14, reminderHoursBefore: 24, subtasks: ["Verificar prazos (inspeção, seguro, revisão)", "Pedir orçamentos", "Marcar na oficina", "Deixar o carro e documentos", "Pagar e guardar a fatura"] },
  { id: "reuniao", name: "Preparar reunião", keys: ["reuniao"], quadrant: 1, dueInDays: 1, reminderHoursBefore: 2, subtasks: ["Definir objetivo e agenda", "Reunir documentos e números", "Enviar convocatória", "Preparar apresentação", "Registar decisões e próximos passos"] },
  { id: "contas", name: "Pagar contas do mês", keys: ["contas"], quadrant: 1, dueInDays: 3, reminderHoursBefore: 24, subtasks: ["Reunir as faturas por pagar", "Confirmar o saldo disponível", "Pagar renda e serviços", "Pagar o cartão de crédito", "Arquivar os comprovativos"] },
];

const readLearned = () => { try { return JSON.parse(localStorage.getItem(LEARNED_KEY) || "[]"); } catch (e) { return []; } };
export const learnedCount = () => readLearned().length;
export const clearLearned = () => { try { localStorage.removeItem(LEARNED_KEY); } catch (e) { /* ignore */ } };

// Devolve o melhor modelo para o título (aprendido > incluído) ou null.
export function findTemplate(title, learned = readLearned()) {
  const text = String(title || "").trim(); if (text.length < 3) return null;
  let best = null;
  learned.forEach((l) => { const sc = conceptScore(text, l.keywords); const cover = conceptScore(l.keywords.join(" "), text); if (l.keywords.length && sc === 1 && cover >= 0.5 && (!best || sc + cover > best.s)) best = { s: sc + cover, t: { id: `l:${l.keywords.join("-")}`, name: l.name, quadrant: l.quadrant, dueInDays: l.dueInDays, reminderHoursBefore: l.reminderHoursBefore, subtasks: l.subtasks, learned: true } }; });
  if (best) return best.t;
  TEMPLATES.forEach((tp) => { const sc = conceptScore(text, tp.keys); if (sc === 1 && !best) best = { s: sc, t: tp }; });
  return best ? best.t : null;
}

// Guarda o esqueleto devolvido pela IA para reutilizar sem IA. Só para títulos curtos; fica apenas no dispositivo.
export function learnTemplate(title, result) {
  const words = String(title || "").trim().split(/\s+/);
  if (words.length > 6 || !result || !Array.isArray(result.subtasks) || result.subtasks.length < 3) return false;
  const keywords = [...new Set(concepts(title))].slice(0, 4).filter((k) => k.length > 2); if (!keywords.length) return false;
  const rec = { keywords, name: String(title).trim().slice(0, 40), quadrant: result.quadrant || 2, dueInDays: result.dueInDays || 0, reminderHoursBefore: result.reminderHoursBefore || 0, subtasks: result.subtasks.slice(0, 8), at: Date.now() };
  try {
    const list = readLearned().filter((l) => l.keywords.join("|") !== keywords.join("|"));
    list.push(rec); localStorage.setItem(LEARNED_KEY, JSON.stringify(list.slice(-60))); return true;
  } catch (e) { return false; }
}
export const templateResult = (tp) => ({ description: "", quadrant: tp.quadrant, dueInDays: tp.dueInDays, reminderHoursBefore: tp.reminderHoursBefore, subtasks: [...tp.subtasks], source: "template", templateName: tp.name });

// Candidatos para a correspondência semântica (embeddings): incluídos + aprendidos.
export function templateCandidates() {
  return [...readLearned().map((l, i) => ({ id: `l${i}`, text: l.name, tp: { ...l, learned: true } })),
    ...TEMPLATES.map((tp) => ({ id: tp.id, text: `${tp.name} ${tp.keys.join(" ")}`, tp }))];
}
