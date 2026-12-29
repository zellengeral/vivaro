// Lista chaves t("...") usadas no código que não existem em src/i18n.js (e módulos *I18n.js).
import { readFileSync, readdirSync } from "node:fs";
const dir = new URL("../src/", import.meta.url);
const files = readdirSync(dir);
const src = (f) => readFileSync(new URL(f, dir), "utf8");
const dict = files.filter((f) => /i18n\.js$/i.test(f) || /I18n\.js$/.test(f)).map(src).join("\n");
const used = new Set();
for (const f of files.filter((f) => /\.(jsx|js)$/.test(f) && !/i18n/i.test(f))) {
  for (const m of src(f).matchAll(/\bt\("((?:[^"\\]|\\.)*)"/g)) used.add(m[1]);
}
const missing = [...used].filter((k) => !dict.includes(JSON.stringify(k)) && !dict.includes(`"${k}"`));
console.log(`${used.size} chaves usadas, ${missing.length} sem tradução (caem para o texto em português).`);
if (process.argv.includes("--list")) missing.forEach((k) => console.log("  -", k));
