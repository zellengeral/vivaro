// Registo de tomas (puro e idempotente): evita descontar o stock duas vezes no mesmo horário.
const uidM = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const arr = (h, k) => (Array.isArray(h && h[k]) ? h[k] : []);

export function recordMed(h, medId, day, time, status, nowISO = new Date().toISOString()) {
  const slot = `${day}|${time}`;
  const med = arr(h, "meds").find((m) => m.id === medId);
  if (!med) return h;
  const prev = arr(h, "medLog").find((x) => x.medId === medId && x.slot === slot);
  if (status === "none" && !prev) return h;
  if (prev && prev.status === status) return h; // nada a fazer
  const dose = med.unitsPerDose || 1;
  let delta = 0;
  if (status === "taken" && !(prev && prev.status === "taken")) delta -= dose;
  if (prev && prev.status === "taken" && status !== "taken") delta += dose; // desfazer toma devolve o stock
  const meds = delta === 0 ? arr(h, "meds") : arr(h, "meds").map((x) => (x.id === medId ? { ...x, stock: Math.max(0, (x.stock || 0) + delta) } : x));
  const rest = arr(h, "medLog").filter((x) => !(x.medId === medId && x.slot === slot));
  const medLog = status === "none" ? rest : [...rest, { id: uidM(), medId, at: nowISO, slot, status }].slice(-1500); // "none" = desfazer
  return { ...h, medLog, meds };
}
