// Gera o VIPFLIX.zip (cópia fiel do repositório) e o embute em src/lib/repo-zip.generated.ts.
// Ele só é entregue pela rota /api/admin/repo (exige login do painel); nunca fica em public/.
// Roda automaticamente antes do build/deploy, então o zip sempre acompanha a versão do sistema.
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { deflateRawSync } from "node:zlib";

const root = process.cwd();
const OUT = join(root, "src", "lib", "repo-zip.generated.ts");
const TOP = "VIPFLIX";

// Espelho do repositório: entra tudo que o Git versionaria (regras do .gitignore), sem exceção além disso.
// Ficam de fora só o que o Git também ignora (node_modules, builds, .env com segredos) e o próprio zip.
const rules = readFileSync(join(root, ".gitignore"), "utf8").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#")).map((l) => {
  const neg = l.startsWith("!");
  let g = neg ? l.slice(1) : l;
  const dirOnly = g.endsWith("/");
  g = g.replace(/\/+$/, "");
  const anchored = g.startsWith("/") || g.includes("/");
  g = g.replace(/^\//, "");
  const re = g.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*\*/g, "\u0000").replace(/\*/g, "[^/]*").replace(/\?/g, "[^/]").replace(/\u0000/g, ".*");
  return { neg, dirOnly, rx: new RegExp(anchored ? `^${re}$` : `(^|/)${re}$`) };
});
function ignored(rel, isDir) {
  const segs = rel.split("/");
  let res = false;
  for (let i = 1; i <= segs.length; i++) {
    const path = segs.slice(0, i).join("/");
    const dir = i < segs.length || isDir;
    for (const r of rules) if ((!r.dirOnly || dir) && r.rx.test(path)) res = !r.neg;
    if (res && i < segs.length) return true; // pasta ignorada: tudo dentro também
  }
  return res;
}

const files = [];
(function walk(d) {
  for (const n of readdirSync(d).sort()) {
    const p = join(d, n);
    const rel = relative(root, p).split(sep).join("/");
    if (n === ".git" || rel === "src/lib/repo-zip.generated.ts") continue;
    const dir = statSync(p).isDirectory();
    if (ignored(rel, dir)) continue;
    if (dir) walk(p);
    else files.push({ rel, data: readFileSync(p) });
  }
})(root);

const T = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const d = new Date();
const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
const date = (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xffff;

const parts = [];
const central = [];
let offset = 0;
for (const f of files) {
  const name = Buffer.from(`${TOP}/${f.rel}`);
  const comp = deflateRawSync(f.data, { level: 9 });
  const crc = crc32(f.data);
  const h = Buffer.alloc(30);
  h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8);
  h.writeUInt16LE(time, 10); h.writeUInt16LE(date, 12); h.writeUInt32LE(crc, 14);
  h.writeUInt32LE(comp.length, 18); h.writeUInt32LE(f.data.length, 22); h.writeUInt16LE(name.length, 26);
  parts.push(h, name, comp);
  const c = Buffer.alloc(46);
  c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10);
  c.writeUInt16LE(time, 12); c.writeUInt16LE(date, 14); c.writeUInt32LE(crc, 16);
  c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(f.data.length, 24); c.writeUInt16LE(name.length, 28);
  c.writeUInt32LE(offset, 42);
  central.push(c, name);
  offset += h.length + name.length + comp.length;
}
const cd = Buffer.concat(central);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
const zip = Buffer.concat([...parts, cd, end]);
writeFileSync(OUT, `// Gerado por scripts/make-opensource.mjs. Não editar.\nexport const REPO_ZIP_B64 = "${zip.toString("base64")}";\n`);
console.log(`VIPFLIX.zip embutido: ${files.length} arquivos, ${(zip.length / 1024).toFixed(0)} KB`);
