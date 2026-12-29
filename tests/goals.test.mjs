import test from "node:test"; import assert from "node:assert/strict";
import { normalizeGoals, goalProgress, metricProgress } from "../src/goalsLogic.js";

const goal = (extra = {}) => normalizeGoals([{ id: "g", title: "G", processes: [{ id: "p", actions: [{ id: "a1", done: true }, { id: "a2" }] }], ...extra }])[0];
test("progresso pelo plano = ações feitas / total", () => assert.equal(goalProgress(goal(), []), 0.5));
test("ação concluída via tarefa ligada conta", () => {
  const g = goal(); g.processes[0].actions[1].taskId = "t1";
  assert.equal(goalProgress(g, [{ id: "t1", status: "concluido" }]), 1);
});
test("métrica de peso funciona a perder e a ganhar e limita a 0..1", () => {
  assert.equal(metricProgress({ metric: { type: "weight", start: 90, target: 80 } }, { latestWeight: 85 }), 0.5);
  assert.equal(metricProgress({ metric: { type: "weight", start: 60, target: 70 } }, { latestWeight: 65 }), 0.5);
  assert.equal(metricProgress({ metric: { type: "weight", start: 90, target: 80 } }, { latestWeight: 95 }), 0);
  assert.equal(metricProgress({ metric: { type: "weight", start: 90, target: 80 } }, { latestWeight: 70 }), 1);
  assert.equal(metricProgress({ metric: { type: "weight", start: 90, target: 80 } }, { latestWeight: null }), null);
});
test("métrica de poupança sobrepõe o plano; sem dados volta ao plano", () => {
  const ctx = { latestWeight: null, savedCents: () => 25000, targetCents: () => 100000 };
  assert.equal(goalProgress(goal({ metric: { type: "savings", goalId: "x" } }), [], ctx), 0.25);
  assert.equal(goalProgress(goal({ metric: { type: "weight", start: 90, target: 80 } }), [], ctx), 0.5);
});
