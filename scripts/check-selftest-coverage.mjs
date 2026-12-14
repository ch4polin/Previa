// Falha se alguma rota de API não for importada pelo "Testar sistema" (src/lib/selftest.ts).
// Uso: npm run check:selftest
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const root = join(process.cwd(), "src", "app", "api");
const test = readFileSync(join(process.cwd(), "src", "lib", "selftest.ts"), "utf8");
const IGNORE = new Set(["admin/selftest"]); // o próprio executor do teste

const routes = [];
(function walk(d) {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (f === "route.ts") routes.push(relative(root, d).split(sep).join("/"));
  }
})(root);

const missing = routes.filter((r) => !IGNORE.has(r) && !test.includes(`@/app/api/${r}/route`));
console.log(`${routes.length} rotas · ${routes.length - missing.length - IGNORE.size} cobertas`);
if (missing.length) { console.error("SEM TESTE:\n - " + missing.join("\n - ")); process.exit(1); }
