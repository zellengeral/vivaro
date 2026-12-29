// Corre todos os tests/*.test.mjs com o runner nativo; evita globs (o Node 20 não os suporta).
import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
const dir = new URL("../tests/", import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith(".test.mjs")).sort().map((f) => new URL(f, dir).pathname);
if (!files.length) { console.error("Sem testes em tests/"); process.exit(1); }
process.exit(spawnSync(process.execPath, ["--test", ...files], { stdio: "inherit" }).status ?? 1);
