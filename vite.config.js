import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

export default defineConfig({
  // Site web (ptisp): publicado em zellen.pt/vivaro (subpasta).
  // APK Android: o workflow define VITE_BASE="./" para os ficheiros carregarem de dentro da app.
  base: process.env.VITE_BASE || "/vivaro/",
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [react()],
});
