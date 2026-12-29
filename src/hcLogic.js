// Junta os dados do Health Connect na saúde do Vivaro (sem apagar nada do que o utilizador registou à mão).
const day = (iso) => { const d = new Date(iso); const p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };

export function mergeHealthConnect(h, data, now = new Date()) {
  const out = { ...h }; const stats = { weights: 0, sleep: 0, steps: 0 };
  const arr = (k) => (Array.isArray(out[k]) ? [...out[k]] : []);
  const d = data || {};
  // Peso → Biometria (um por dia; o mais recente do dia; não duplica)
  const vitals = arr("vitals");
  const byDay = {};
  (d.weights || []).forEach((w) => { if (!w || !(w.kg > 0)) return; const k = day(w.at); if (!byDay[k] || w.at > byDay[k].at) byDay[k] = w; });
  Object.values(byDay).forEach((w) => {
    const id = `hc-w-${day(w.at)}`; const kg = Math.round(w.kg * 10) / 10;
    const i = vitals.findIndex((v) => v.id === id);
    if (i >= 0) { if (vitals[i].weight !== kg) { vitals[i] = { ...vitals[i], weight: kg, at: w.at }; stats.weights++; } return; }
    if (vitals.some((v) => v.weight && day(v.at) === day(w.at) && !String(v.id).startsWith("hc-"))) return; // já há registo manual nesse dia
    vitals.push({ id, at: w.at, weight: kg, src: "hc" }); stats.weights++;
  });
  out.vitals = vitals;
  // Sono → Sono (não substitui registos manuais)
  const sleep = arr("sleep");
  (d.sleep || []).forEach((s) => {
    if (!s || !(s.minutes >= 30)) return; const hours = Math.round((s.minutes / 60) * 10) / 10; const id = `hc-s-${s.date}`;
    const i = sleep.findIndex((x) => x.id === id);
    if (i >= 0) { if (sleep[i].hours !== hours) { sleep[i] = { ...sleep[i], hours }; stats.sleep++; } return; }
    if (sleep.some((x) => x.date === s.date)) return;
    sleep.push({ id, date: s.date, hours, quality: 3, src: "hc" }); stats.sleep++;
  });
  out.sleep = sleep;
  // Passos
  const steps = arr("steps");
  (d.steps || []).forEach((s) => {
    if (!s || !(s.count > 0)) return; const id = `hc-st-${s.date}`; const i = steps.findIndex((x) => x.id === id);
    if (i >= 0) { if (steps[i].count !== s.count) { steps[i] = { ...steps[i], count: s.count }; stats.steps++; } return; }
    steps.push({ id, date: s.date, count: s.count, src: "hc" }); stats.steps++;
  });
  out.steps = steps.sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-120);
  out.hcLastSync = now.toISOString();
  return { health: out, stats };
}
