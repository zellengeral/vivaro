import test from "node:test"; import assert from "node:assert/strict";
import { LIBRARY, planMeals, parseDiet, DIETS } from "../src/mealPlanner.js";

const seeded = (s) => () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
test("biblioteca: calorias calculadas e etiquetas coerentes", () => {
  assert.ok(LIBRARY.length >= 50);
  const m = LIBRARY.find((x) => x.name.startsWith("Salmão no forno")); assert.ok(!m.veg && m.gf && m.lf);
  assert.ok(LIBRARY.find((x) => x.name === "Lentilhas estufadas com arroz").vegan);
  assert.ok(!LIBRARY.find((x) => x.name === "Papas de aveia com banana").lf);
  LIBRARY.forEach((x) => assert.ok(x.kcal > 40 && x.kcal < 1200, x.name));
});
test("plano: cada dia perto da meta (±10%) para metas típicas", () => {
  for (const kcal of [1500, 1800, 2000, 2400, 2800]) {
    const p = planMeals({ kcalTarget: kcal, days: 14, rng: seeded(kcal) });
    p.forEach((d) => { const t = d.meals.reduce((s, m) => s + m.kcal, 0); assert.ok(Math.abs(t - kcal) / kcal <= 0.1, `${kcal}: ${t} em ${d.date}`); assert.equal(d.meals.length, 4); });
  }
});
test("plano: todas as refeições têm ingredientes com quantidade e não repete no mesmo dia", () => {
  const p = planMeals({ days: 30, rng: seeded(7) }); assert.equal(p.length, 30);
  p.forEach((d) => { assert.equal(new Set(d.meals.map((m) => m.name)).size, 4); d.meals.forEach((m) => m.ingredients.forEach((g) => assert.match(g.quantity, /^\d/))); });
});
test("restrições: vegano e sem glúten (combinadas) são cumpridas", () => {
  for (const diets of [["vegan"], ["gf"], ["lf"], ["veg"], ["nofish"], ["noegg"], ["vegan", "gf"], ["veg", "lf", "noegg"]]) {
    const p = planMeals({ days: 10, diets, rng: seeded(3) });
    const names = new Set(p.flatMap((d) => d.meals.map((m) => m.name)));
    names.forEach((n) => { const m = LIBRARY.find((x) => x.name === n); diets.forEach((k) => assert.ok(m[k], `${n} viola ${k}`)); });
  }
});
test("variedade: não repete a mesma refeição principal em dias seguidos", () => {
  const p = planMeals({ days: 7, rng: seeded(11) });
  for (let i = 1; i < p.length; i++) { const a = new Set(p[i - 1].meals.map((m) => m.name)); p[i].meals.forEach((m) => assert.ok(!a.has(m.name), `${m.name} repetida`)); }
});
test("parseDiet entende pedidos comuns e deteta texto livre", () => {
  assert.deepEqual(parseDiet("vegetariano e sem lactose").diets.sort(), ["lf", "veg"]); assert.equal(parseDiet("vegetariano e sem lactose").unknown, false);
  assert.deepEqual(parseDiet("sem glúten").diets, ["gf"]); assert.equal(parseDiet("").unknown, false);
  assert.equal(parseDiet("quero muita comida mexicana picante").unknown, true);
  assert.ok(DIETS.length === 7);
});
