import "./_setup.mjs";
import test from "node:test"; import assert from "node:assert/strict";
import { cosine, pickBest, bestSemantic, selfTest, _setBackend, resetSemantic } from "../src/semantic.js";
import { mergeHealthConnect } from "../src/hcLogic.js";
import * as D from "../src/durableCore.js";

// "Embeddings" falsos: vetores por tema, para testar a lógica (não a qualidade do modelo real).
const TOPICS = { dentista: [1, 0, 0], consulta: [0.9, 0.1, 0], pao: [0, 1, 0], viagem: [0, 0, 1], ferias: [0.05, 0, 0.95], renda: [0.3, 0.3, 0.3] };
const fake = async (texts) => texts.map((t) => { const k = Object.keys(TOPICS).find((x) => t.toLowerCase().includes(x)); return k ? TOPICS[k] : [0.2, 0.2, 0.2]; });
test("semântica: cosseno e escolha com limiar e margem", () => {
  assert.equal(cosine([1, 0], [1, 0]), 1); assert.equal(cosine([1, 0], [0, 1]), 0); assert.equal(cosine([0, 0], [1, 1]), 0);
  assert.equal(pickBest([{ id: "a", score: 0.5 }], 0.6), null);
  assert.equal(pickBest([{ id: "a", score: 0.8 }, { id: "b", score: 0.79 }], 0.6, 0.04), null); // empate: não adivinha
  assert.equal(pickBest([{ id: "a", score: 0.8 }, { id: "b", score: 0.5 }], 0.6, 0.04).id, "a");
});
test("semântica: bestSemantic usa o plugin quando existe e devolve null quando não", async () => {
  _setBackend(fake, async () => ({ available: true }));
  const r = await bestSemantic("ir ao dentista", [{ id: "c", text: "consulta" }, { id: "p", text: "pao" }, { id: "v", text: "viagem" }]);
  assert.equal(r.id, "c");
  assert.equal(await bestSemantic("comprar pao", [{ id: "c", text: "consulta" }, { id: "v", text: "viagem" }]), null);
  _setBackend(fake, async () => ({ available: false })); assert.equal(await bestSemantic("dentista", [{ id: "c", text: "consulta" }]), null);
  _setBackend(async () => null, async () => ({ available: true })); assert.equal(await bestSemantic("dentista", [{ id: "c", text: "consulta" }]), null);
  _setBackend(async (x) => x.map(() => [1, 0, 0]), async () => ({ available: true })); resetSemantic();
  const st = await selfTest(); assert.equal(st.good, false); // modelo "cego": relacionados = não relacionados → avisa
});
test("Health Connect: junta peso, sono e passos sem duplicar nem apagar registos manuais", () => {
  const h = { vitals: [{ id: "m1", at: "2026-12-20T08:00:00.000Z", weight: 80 }], sleep: [{ id: "s1", date: "2026-12-21", hours: 7, bed: "23:00", wake: "06:00", quality: 4 }], steps: [] };
  const data = { weights: [{ at: "2026-12-20T09:00:00.000Z", kg: 79.8 }, { at: "2026-12-22T07:00:00.000Z", kg: 79.44 }, { at: "2026-12-22T21:00:00.000Z", kg: 79.2 }], sleep: [{ date: "2026-12-21", minutes: 400 }, { date: "2026-12-22", minutes: 450 }, { date: "2026-12-23", minutes: 10 }], steps: [{ date: "2026-12-22", count: 8000 }, { date: "2026-12-23", count: 0 }] };
  const r = mergeHealthConnect(h, data, new Date("2026-12-29T10:00:00Z"));
  assert.equal(r.health.vitals.length, 2); assert.equal(r.health.vitals.find((v) => v.id === "hc-w-2026-12-22").weight, 79.2); // último do dia
  assert.equal(r.health.vitals.find((v) => v.id === "m1").weight, 80);                                                       // manual intacto
  assert.equal(r.health.sleep.length, 2); assert.equal(r.health.sleep.find((s) => s.id === "s1").hours, 7); assert.equal(r.health.sleep.find((s) => s.date === "2026-12-22").hours, 7.5);
  assert.equal(r.health.steps.length, 1); assert.equal(r.health.steps[0].count, 8000); assert.ok(r.health.hcLastSync);
  const again = mergeHealthConnect(r.health, data); assert.equal(again.health.vitals.length, 2); assert.deepEqual(again.stats, { weights: 0, sleep: 0, steps: 0 });
  const upd = mergeHealthConnect(r.health, { steps: [{ date: "2026-12-22", count: 9000 }] }); assert.equal(upd.health.steps[0].count, 9000);
  assert.doesNotThrow(() => mergeHealthConnect({}, null));
});
test("armazenamento duradouro: snapshot, restauro só quando vazio, rotação das cópias diárias", () => {
  const raw = { "vivaro:tasks:v2": JSON.stringify([{ id: 1 }]), "vivaro:theme": "dark" };
  const snap = D.parseSnapshot(D.buildSnapshot(raw, new Date("2026-12-29T10:00:00Z")));
  assert.equal(snap.keys["vivaro:theme"], "dark"); assert.ok(D.hasUserData(snap));
  assert.equal(D.parseSnapshot("lixo"), null); assert.equal(D.parseSnapshot('{"app":"outra"}'), null); assert.equal(D.hasUserData(D.parseSnapshot(D.buildSnapshot({ "vivaro:theme": "dark" }))), false);
  assert.equal(D.storageLooksEmpty(["vivaro:theme", "vivaro:schema"]), true); assert.equal(D.storageLooksEmpty(["vivaro:tasks:v2"]), false);
  const store = { m: {}, setItem(k, v) { this.m[k] = v; } };
  assert.equal(D.applySnapshot({ keys: { "vivaro:a": "1", "outra:b": "2", "vivaro:c": 3 } }, store), 1); assert.deepEqual(store.m, { "vivaro:a": "1" });
  assert.equal(D.hashText("abc") === D.hashText("abc"), true); assert.notEqual(D.hashText("abc"), D.hashText("abd"));
  assert.equal(D.rollName(new Date(2026, 0, 5)), "vivaro-auto-2026-01-05.json");
  const names = Array.from({ length: 10 }, (_, i) => `vivaro-auto-2026-12-${String(i + 1).padStart(2, "0")}.json`).concat(["vivaro-mirror.json"]);
  assert.deepEqual(D.pruneNames(names), ["vivaro-auto-2026-12-01.json", "vivaro-auto-2026-12-02.json", "vivaro-auto-2026-12-03.json"]);
});
