// Cardápio local: biblioteca de refeições + montagem por calorias e restrições. Sem IA, instantâneo e grátis.
// As calorias e as etiquetas (vegetariano, sem glúten…) são CALCULADAS a partir dos ingredientes (nada escrito à mão).
// Alimentos: [nome, kcal, unidade, flags]. kcal por 100 g / 100 ml; para "un" / "c.sopa" / "c.chá" é por unidade.
// flags: M carne · F peixe · E ovo · D lacticínios · G glúten · H mel
const FOODS = {
  aveia: ["Flocos de aveia", 370, "g", "G"], leite: ["Leite meio-gordo", 46, "ml", "D"], soja: ["Bebida de soja", 40, "ml", ""],
  iogNat: ["Iogurte natural", 60, "g", "D"], iogGrego: ["Iogurte grego", 97, "g", "D"], qFresco: ["Queijo fresco", 98, "g", "D"], qCottage: ["Queijo cottage", 98, "g", "D"], qFlamengo: ["Queijo flamengo", 350, "g", "D"],
  paoInt: ["Pão integral", 250, "g", "G"], wrap: ["Wrap integral", 130, "un", "G"], banana: ["Banana", 100, "un", ""], maca: ["Maçã", 75, "un", ""], laranja: ["Laranja", 65, "un", ""], kiwi: ["Kiwi", 45, "un", ""],
  morangos: ["Morangos", 32, "g", ""], nozes: ["Nozes", 650, "g", ""], amendoas: ["Amêndoas", 600, "g", ""], mantAmend: ["Manteiga de amendoim", 600, "g", ""], chia: ["Sementes de chia", 490, "g", ""],
  ovo: ["Ovo", 75, "un", "E"], fiambre: ["Fiambre de peru", 110, "g", "M"], atum: ["Atum em conserva (natural)", 130, "g", "F"], salmao: ["Salmão", 200, "g", "F"], bacalhau: ["Bacalhau demolhado", 110, "g", "F"], pescada: ["Pescada", 85, "g", "F"],
  frango: ["Peito de frango", 120, "g", "M"], peru: ["Bife de peru", 110, "g", "M"], carnePicada: ["Carne picada magra", 170, "g", "M"], bife: ["Bife de vaca", 140, "g", "M"], porco: ["Lombo de porco", 150, "g", "M"],
  tofu: ["Tofu", 120, "g", ""], grao: ["Grão-de-bico cozido", 130, "g", ""], feijao: ["Feijão cozido", 110, "g", ""], lentilhas: ["Lentilhas cozidas", 115, "g", ""],
  arroz: ["Arroz (cru)", 350, "g", ""], massa: ["Massa integral (crua)", 360, "g", "G"], quinoa: ["Quinoa (crua)", 370, "g", ""], cuscuz: ["Cuscuz (cru)", 360, "g", "G"],
  batata: ["Batata", 77, "g", ""], batataDoce: ["Batata-doce", 86, "g", ""], abobora: ["Abóbora", 26, "g", ""],
  brocolos: ["Brócolos", 34, "g", ""], cenoura: ["Cenoura", 41, "g", ""], courgette: ["Courgette", 17, "g", ""], espinafres: ["Espinafres", 23, "g", ""], tomate: ["Tomate", 18, "g", ""], alface: ["Alface", 15, "g", ""],
  pimento: ["Pimento", 26, "g", ""], cebola: ["Cebola", 40, "g", ""], couve: ["Couve", 30, "g", ""], cogumelos: ["Cogumelos", 22, "g", ""], feijaoVerde: ["Feijão-verde", 31, "g", ""],
  azeite: ["Azeite", 90, "c.sopa", ""], azeiteCha: ["Azeite", 45, "c.chá", ""], mel: ["Mel", 21, "c.chá", "H"], hummus: ["Hummus", 230, "g", ""], abacate: ["Abacate", 160, "g", ""], chocNegro: ["Chocolate negro (70%)", 600, "g", ""],
};
// Condimentos não escalam com a porção
const FIXED = new Set(["azeite", "azeiteCha", "mel"]);

// [slots, nome, [[alimento, quantidade], …]]  (B pequeno-almoço · S lanche · M almoço/jantar)
const MEALS = [
  ["B", "Papas de aveia com banana", [["aveia", 50], ["leite", 250], ["banana", 1]]],
  ["B", "Iogurte grego com aveia e morangos", [["iogGrego", 170], ["aveia", 30], ["morangos", 100]]],
  ["B", "Tosta integral com queijo fresco e tomate", [["paoInt", 60], ["qFresco", 60], ["tomate", 80]]],
  ["B", "Ovos mexidos com pão integral", [["ovo", 2], ["paoInt", 50], ["azeiteCha", 1]]],
  ["B", "Panquecas de aveia e banana", [["aveia", 50], ["ovo", 1], ["banana", 1], ["leite", 60]]],
  ["B", "Pão com manteiga de amendoim e banana", [["paoInt", 60], ["mantAmend", 20], ["banana", 1]]],
  ["B", "Batido de iogurte, banana e morangos", [["iogNat", 125], ["banana", 1], ["morangos", 100], ["aveia", 20]]],
  ["B", "Tosta de abacate e ovo", [["paoInt", 50], ["abacate", 60], ["ovo", 1]]],
  ["B", "Iogurte natural com nozes e mel", [["iogNat", 170], ["nozes", 20], ["mel", 1]]],
  ["B", "Papas de aveia com bebida de soja, maçã e chia", [["aveia", 50], ["soja", 250], ["maca", 1], ["chia", 10]]],
  ["B", "Tosta de hummus e tomate", [["paoInt", 60], ["hummus", 40], ["tomate", 80]]],
  ["B", "Queijo cottage com kiwi e amêndoas", [["qCottage", 150], ["kiwi", 2], ["amendoas", 15]]],
  ["B", "Omelete de espinafres e queijo", [["ovo", 2], ["espinafres", 50], ["qFlamengo", 20]]],
  ["B", "Iogurte grego com laranja e nozes", [["iogGrego", 170], ["laranja", 1], ["nozes", 15]]],
  ["B", "Pão com fiambre de peru e queijo", [["paoInt", 60], ["fiambre", 40], ["qFlamengo", 20]]],
  ["B", "Pudim de chia com bebida de soja e morangos", [["chia", 30], ["soja", 200], ["morangos", 100]]],
  ["B", "Salada de fruta com nozes e chia", [["banana", 1], ["laranja", 1], ["kiwi", 1], ["nozes", 15], ["chia", 10]]],
  ["S", "Maçã com amêndoas", [["maca", 1], ["amendoas", 15]]],
  ["S", "Iogurte natural com morangos", [["iogNat", 125], ["morangos", 100]]],
  ["S", "Banana", [["banana", 1]]],
  ["S", "Cenoura com hummus", [["cenoura", 100], ["hummus", 40]]],
  ["S", "Laranja e nozes", [["laranja", 1], ["nozes", 15]]],
  ["S", "Tosta com manteiga de amendoim", [["paoInt", 30], ["mantAmend", 15]]],
  ["S", "Kiwi com iogurte grego", [["kiwi", 1], ["iogGrego", 100]]],
  ["S", "Ovo cozido com tomate", [["ovo", 1], ["tomate", 100]]],
  ["S", "Chocolate negro com amêndoas", [["chocNegro", 15], ["amendoas", 15]]],
  ["S", "Queijo cottage com maçã", [["qCottage", 100], ["maca", 1]]],
  ["M", "Frango grelhado com arroz e brócolos", [["frango", 130], ["arroz", 70], ["brocolos", 150], ["azeite", 1]]],
  ["M", "Salmão no forno com batata e espinafres", [["salmao", 120], ["batata", 200], ["espinafres", 100], ["azeite", 1]]],
  ["M", "Massa integral com atum e tomate", [["massa", 80], ["atum", 80], ["tomate", 150], ["cebola", 40], ["azeite", 1]]],
  ["M", "Bacalhau com grão e espinafres", [["bacalhau", 150], ["grao", 120], ["espinafres", 100], ["azeite", 1]]],
  ["M", "Pescada cozida com batata e feijão-verde", [["pescada", 160], ["batata", 200], ["feijaoVerde", 120], ["azeite", 1]]],
  ["M", "Bife de peru com quinoa e legumes salteados", [["peru", 130], ["quinoa", 60], ["courgette", 100], ["pimento", 80], ["azeite", 1]]],
  ["M", "Lentilhas estufadas com arroz", [["lentilhas", 200], ["arroz", 50], ["cenoura", 80], ["cebola", 40], ["azeite", 1]]],
  ["M", "Tofu salteado com legumes e arroz", [["tofu", 150], ["arroz", 70], ["brocolos", 100], ["cenoura", 80], ["azeite", 1]]],
  ["M", "Omelete com batata cozida e salada", [["ovo", 3], ["batata", 150], ["alface", 60], ["tomate", 80], ["azeite", 1]]],
  ["M", "Massa com carne picada e molho de tomate", [["carnePicada", 120], ["massa", 80], ["tomate", 200], ["cebola", 40], ["azeite", 1]]],
  ["M", "Lombo de porco com puré de batata-doce e couve", [["porco", 130], ["batataDoce", 200], ["couve", 100], ["azeite", 1]]],
  ["M", "Wrap de frango com salada", [["wrap", 2], ["frango", 100], ["alface", 50], ["tomate", 60], ["iogNat", 40]]],
  ["M", "Salada de grão com atum e ovo", [["grao", 150], ["atum", 70], ["ovo", 1], ["tomate", 100], ["alface", 60], ["azeite", 1]]],
  ["M", "Feijão estufado com legumes e arroz", [["feijao", 200], ["cenoura", 80], ["couve", 100], ["arroz", 50], ["azeite", 1]]],
  ["M", "Sopa de legumes com ovo cozido e pão", [["batata", 150], ["cenoura", 80], ["courgette", 100], ["couve", 60], ["ovo", 1], ["paoInt", 40]]],
  ["M", "Creme de abóbora com tosta de queijo", [["abobora", 250], ["batata", 80], ["paoInt", 40], ["qFlamengo", 30]]],
  ["M", "Risoto de cogumelos", [["arroz", 80], ["cogumelos", 150], ["qFlamengo", 20], ["cebola", 40], ["azeite", 1]]],
  ["M", "Cuscuz com frango e legumes", [["cuscuz", 70], ["frango", 120], ["pimento", 80], ["courgette", 100], ["azeite", 1]]],
  ["M", "Bife de vaca com batata assada e salada", [["bife", 130], ["batata", 200], ["alface", 60], ["tomate", 80], ["azeite", 1]]],
  ["M", "Salmão com quinoa e brócolos", [["salmao", 120], ["quinoa", 60], ["brocolos", 150]]],
  ["M", "Caril de grão com espinafres e arroz", [["grao", 200], ["arroz", 60], ["espinafres", 80], ["tomate", 100], ["soja", 100], ["azeite", 1]]],
  ["M", "Frango estufado com batata-doce e cenoura", [["frango", 130], ["batataDoce", 200], ["cenoura", 80], ["azeite", 1]]],
  ["M", "Salada morna de quinoa, grão e legumes", [["quinoa", 70], ["pimento", 80], ["courgette", 100], ["grao", 80], ["azeite", 1]]],
  ["M", "Tortilha de batata e legumes", [["ovo", 3], ["batata", 200], ["cebola", 40], ["courgette", 80], ["azeite", 1]]],
];

const unitLabel = (u) => (u === "un" ? "un." : u);
const fmtQty = (q, u) => (u === "un" || u === "c.sopa" || u === "c.chá" ? `${Number.isInteger(q) ? q : q.toFixed(1).replace(".", ",")} ${unitLabel(u)}` : `${Math.round(q)} ${u}`);
const kcalOf = (key, q) => { const f = FOODS[key]; return (f[2] === "un" || f[2] === "c.sopa" || f[2] === "c.chá") ? f[1] * q : (f[1] * q) / 100; };
const flagsOf = (ings) => ings.reduce((s, [k]) => s + FOODS[k][3], "");

export const LIBRARY = MEALS.map(([slot, name, ings], i) => {
  const fl = flagsOf(ings);
  return { id: `m${i}`, slots: slot === "M" ? ["lunch", "dinner"] : slot === "B" ? ["breakfast"] : ["snack"], name, ings,
    kcal: Math.round(ings.reduce((s, [k, q]) => s + kcalOf(k, q), 0)),
    veg: !/[MF]/.test(fl), vegan: !/[MFEDH]/.test(fl), gf: !/G/.test(fl), lf: !/D/.test(fl), nofish: !/F/.test(fl), noegg: !/E/.test(fl) };
});

export const DIETS = [["", "Sem restrições"], ["veg", "Vegetariano"], ["vegan", "Vegano"], ["gf", "Sem glúten"], ["lf", "Sem lactose"], ["nofish", "Sem peixe"], ["noegg", "Sem ovos"]];

// Interpreta uma nota livre ("vegetariano, sem lactose") → { diets:[…], unknown:bool }. unknown = há pedidos que a biblioteca não sabe cumprir.
export function parseDiet(note) {
  const raw = String(note || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const diets = new Set(); let rest = raw;
  const rules = [[/\bvegan[oa]?s?\b/g, "vegan"], [/\bvegetarian[oa]?s?\b/g, "veg"], [/\bsem carne\b/g, "veg"], [/\b(sem gluten|celiac[oa]?s?|intolerancia ao gluten)\b/g, "gf"],
    [/\b(sem lactose|intolerancia (a|ao) lactose|intolerant[ea] (a|ao) lactose)\b/g, "lf"], [/\b(sem peixe|sem marisco)\b/g, "nofish"], [/\bsem ovos?\b/g, "noegg"]];
  rules.forEach(([re, d]) => { if (re.test(rest)) { diets.add(d); rest = rest.replace(re, " "); } });
  const stop = new Set(["quero", "preciso", "com", "para", "dias", "dia", "plano", "refeicoes", "refeicao", "comida", "pratos", "simples", "rapidas", "rapido", "facil", "faceis", "saudavel", "saudaveis", "por", "favor", "uma", "um", "que", "mais", "menos", "bastante", "muito"]);
  const words = rest.split(/[^a-z]+/).filter((w) => w.length > 3 && !stop.has(w));
  return { diets: [...diets], unknown: words.length > 0 };
}

function scaleMeal(meal, target) {
  const scalable = meal.ings.filter(([k]) => !FIXED.has(k)).reduce((s, [k, q]) => s + kcalOf(k, q), 0);
  const fixed = meal.kcal - scalable;
  const f = Math.max(0.6, Math.min(2.2, scalable > 0 ? (target - fixed) / scalable : 1));
  const ingredients = [], list = [];
  let total = 0;
  meal.ings.forEach(([k, q]) => {
    const u = FOODS[k][2]; let nq = q;
    if (!FIXED.has(k)) { nq = q * f; if (u === "un") nq = Math.max(1, nq < 3 ? Math.round(nq * 2) / 2 : Math.round(nq)); else nq = Math.max(5, Math.round(nq / 5) * 5); }
    total += kcalOf(k, nq); list.push([k, nq]);
    ingredients.push({ item: FOODS[k][0], quantity: fmtQty(nq, u) });
  });
  return { name: meal.name, kcal: Math.round(total), ingredients };
}

const SPLIT = { breakfast: 0.25, lunch: 0.35, snack: 0.1, dinner: 0.3 };

// opts: { kcalTarget, days, diets:[], startDate: Date, rng: ()=>number }
export function planMeals({ kcalTarget = 2000, days = 7, diets = [], startDate = new Date(), rng = Math.random } = {}) {
  const target = Math.max(1000, Math.min(4500, Number(kcalTarget) || 2000));
  const ok = (m) => diets.every((d) => m[d]);
  const pools = {};
  ["breakfast", "lunch", "snack", "dinner"].forEach((s) => { pools[s] = LIBRARY.filter((m) => m.slots.includes(s) && ok(m)); if (!pools[s].length) throw new Error("Sem refeições na biblioteca para estas restrições."); });
  const recent = []; // ids usados nos últimos dias (por ordem)
  const base = new Date(startDate); base.setHours(12, 0, 0, 0);
  const out = [];
  for (let d = 0; d < days; d++) {
    const usedToday = new Set(); const meals = [];
    ["breakfast", "lunch", "snack", "dinner"].forEach((slot) => {
      const slotT = target * SPLIT[slot];
      const scored = pools[slot].filter((m) => !usedToday.has(m.id)).map((m) => {
        const idx = recent.lastIndexOf(m.id); const age = idx < 0 ? 99 : recent.length - idx;
        const fit = Math.abs(Math.log(m.kcal / slotT));
        return { m, s: fit + (age < 12 ? (12 - age) * 0.12 : 0) + rng() * 0.45 };
      }).sort((a, b) => a.s - b.s);
      const pick = (scored[0] || { m: pools[slot][0] }).m;
      usedToday.add(pick.id); recent.push(pick.id);
      meals.push({ slot, ...scaleMeal(pick, slotT) });
    });
    const dt = new Date(base); dt.setDate(dt.getDate() + d);
    const p2 = (n) => String(n).padStart(2, "0");
    out.push({ date: `${dt.getFullYear()}-${p2(dt.getMonth() + 1)}-${p2(dt.getDate())}`, meals });
  }
  return out;
}
