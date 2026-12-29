import test from "node:test"; import assert from "node:assert/strict";
import { sanitizeLink } from "../src/bridge.js";
import { syncTasks } from "../src/taskSync.js";
import { recordMed } from "../src/medLogic.js";

test("bridge: só aceita tipos da lista branca e limita valores", () => {
  assert.equal(sanitizeLink({ module_target: "x", action_type: "y", payload_data: {} }), null);
  assert.equal(sanitizeLink({ module_target: "financas", action_type: "drop_database", payload_data: {} }), null);
  const l = sanitizeLink({ module_target: "saude_hidratacao", action_type: "set_daily_goal", payload_data: { goalMl: 99999 } });
  assert.equal(l.payload_data.goalMl, 6000);
  assert.equal(sanitizeLink({ module_target: "saude_hidratacao", action_type: "set_daily_goal", payload_data: { goalMl: "abc" } }), null);
});
test("taskSync: guardar duas vezes não duplica", () => {
  let n = 0; const id = () => `n${++n}`;
  const desired = [{ title: "Pílula", dueAt: new Date(2026, 0, 1, 8).toISOString(), key: "08:00", keepDue: true }];
  let tasks = syncTasks([], { type: "med", id: "m1" }, desired, [], id);
  tasks = syncTasks(tasks, { type: "med", id: "m1" }, desired, [], id);
  tasks = syncTasks(tasks, { type: "med", id: "m1" }, desired, [], id);
  assert.equal(tasks.length, 1);
});
test("taskSync: remover horário apaga a tarefa sobrante", () => {
  let n = 0; const id = () => `n${++n}`; const d = (k) => ({ title: "P", dueAt: new Date(2026, 0, 1, +k.slice(0, 2)).toISOString(), key: k, keepDue: true });
  let tasks = syncTasks([], { type: "med", id: "m1" }, [d("08:00"), d("20:00")], [], id); assert.equal(tasks.length, 2);
  tasks = syncTasks(tasks, { type: "med", id: "m1" }, [d("08:00")], [], id); assert.equal(tasks.length, 1);
});
test("recordMed: desconta stock uma só vez e desfaz ao reverter", () => {
  const h = { meds: [{ id: "m", stock: 10, unitsPerDose: 2 }], medLog: [] };
  const a = recordMed(h, "m", "2026-01-01", "08:00", "taken"); assert.equal(a.meds[0].stock, 8); assert.equal(a.medLog.length, 1);
  const b = recordMed(a, "m", "2026-01-01", "08:00", "taken"); assert.equal(b, a);
  const c = recordMed(a, "m", "2026-01-01", "08:00", "none"); assert.equal(c.meds[0].stock, 10); assert.equal(c.medLog.length, 0);
  assert.equal(recordMed(h, "zzz", "2026-01-01", "08:00", "taken"), h);
});
