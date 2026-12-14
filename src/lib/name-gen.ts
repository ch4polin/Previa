// Gerador de nomes de usuário "humanizados". Cada grupo (System e Usuário) usa a MESMA estrutura
// com listas próprias e sem nomes em comum; cada gerador guarda o que usou por último para não repetir.
export type Gender = "m" | "f";
export type NamePool = {
  first: Record<Gender, string[]>;
  nick: Record<Gender, string[]>;
  mood: Record<Gender, string[]>;
  surname: string[];
  alias: string[];
  prefix: string[];
};

const MAX = 20;
const rnd = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
const pick = <T,>(l: T[]) => l[Math.floor(rnd() * l.length)];
const cap = (v: string) => v.charAt(0).toUpperCase() + v.slice(1);

/** Sufixo numérico variado: nenhum, 2 dígitos, ano curto ou ano completo de nascimento. */
function suffix(): string {
  const r = rnd();
  if (r < 0.45) return "";
  if (r < 0.7) return String(2 + Math.floor(rnd() * 98));
  if (r < 0.85) return String(85 + Math.floor(rnd() * 21)).slice(-2); // 85..105 -> 85..99, 00..05
  return String(1985 + Math.floor(rnd() * 22));
}

type Fmt = { id: string; make: (p: NamePool, g: Gender, base: string) => string };
const FORMATS: Fmt[] = [
  { id: "nome.sobrenome", make: (p, g, b) => `${b}.${pick(p.surname)}` },
  { id: "NomeSobrenome", make: (p, g, b) => `${cap(b)}${cap(pick(p.surname))}` },
  { id: "nome_sobrenome", make: (p, g, b) => `${b}_${pick(p.surname)}` },
  { id: "apelido", make: (p, g) => pick(p.nick[g]) },
  { id: "nome+humor", make: (p, g, b) => `${b}${pick(p.mood[g])}` },
  { id: "Humor+Nome", make: (p, g, b) => `${cap(pick(p.mood[g]))}${cap(b)}` },
  { id: "prefixo.nome", make: (p, g, b) => `${pick(p.prefix)}.${b}` },
  { id: "alias_nome", make: (p, g, b) => `${pick(p.alias)}_${b}` },
  { id: "xNome_sobrenome", make: (p, g, b) => `x${cap(b)}_${pick(p.surname)}` },
];

export type GenOptions = { numbers?: boolean; stretch?: boolean };

/** Alonga a última letra (ex.: "gatinha" -> "gatinhaa"), jeito comum de nick brasileiro. */
const stretch = (n: string) => (/[aeiou]$/i.test(n) ? n + n.slice(-1) : n);

export function createNameGenerator(pool: NamePool, validate: (n: string) => string, opts: GenOptions = {}) {
  const numbers = opts.numbers !== false;
  const formats = opts.stretch ? [...FORMATS, { id: "apelido+humor", make: (p: NamePool, g: Gender) => `${pick(p.nick[g])}${pick(p.mood[g])}` }] : FORMATS;
  const recentFmt: string[] = [];
  const recentBase: string[] = [];
  const recentName: string[] = [];
  const keep = (arr: string[], v: string, n: number) => {
    arr.push(v);
    while (arr.length > n) arr.shift();
  };

  return function generate(gender?: Gender): string {
    const g: Gender = gender || (rnd() < 0.5 ? "f" : "m");
    for (let i = 0; i < 60; i++) {
      const fmt = pick(formats.filter((f) => !recentFmt.includes(f.id)));
      const firsts = pool.first[g].filter((n) => !recentBase.includes(n));
      const base = pick(firsts.length ? firsts : pool.first[g]).toLowerCase();
      let name = fmt.make(pool, g, base) + (numbers ? suffix() : "");
      if (opts.stretch && rnd() < 0.3) name = stretch(name);
      if (!/[A-Z]/.test(name.slice(1))) name = rnd() < 0.4 ? cap(name) : name.toLowerCase(); // mistura como no dia a dia
      if (name.length > MAX || name.length < 3 || validate(name) || recentName.includes(name.toLowerCase())) continue;
      keep(recentFmt, fmt.id, 3);
      keep(recentBase, base, Math.min(20, pool.first[g].length - 5));
      keep(recentName, name.toLowerCase(), 500);
      return name;
    }
    return `${pick(pool.first[g]).toLowerCase()}${numbers ? 1000 + Math.floor(rnd() * 9000) : pick(pool.mood[g])}`.slice(0, MAX);
  };
}
