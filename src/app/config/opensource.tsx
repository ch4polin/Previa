"use client";

import { Code2, Download } from "lucide-react";

const box = "rounded-xl border border-white/10 bg-[#141414] p-4 space-y-3";

/** Repositório: baixa o VIPFLIX.zip, cópia fiel do repositório (gerada a cada build junto com o sistema). */
export function OpensourcePanel() {
  return (
    <section className="space-y-4">
      <div className={box}>
        <h2 className="text-sm font-semibold flex items-center gap-2">
          <Code2 className="w-4 h-4 text-pink-400" /> Repositório (VIPFLIX.zip)
        </h2>
        <p className="text-xs text-zinc-400">
          Cópia fiel do repositório inteiro, como no GitHub. Use para entregar o projeto a uma IA sem conectar o GitHub a cada remix. Gerado automaticamente a cada build e disponível só aqui, para quem está logado no painel.
        </p>
        <a href="/api/admin/repo" download="VIPFLIX.zip" className="btn-primary px-4 py-2.5 text-sm rounded-lg inline-flex items-center gap-2">
          <Download className="w-4 h-4" /> Baixar VIPFLIX.zip
        </a>
      </div>
      <div className={box}>
        <h3 className="text-sm font-semibold">Regra do README</h3>
        <p className="text-xs text-zinc-300">
          Tudo que mudar no repositório original é copiado e colado idêntico no clone (Ctrl+C / Ctrl+V, mesmo caminho). Sem resumir nem adaptar. Em caso de dúvida, o original vale.
        </p>
        <p className="text-[11px] text-zinc-500">Fora do zip, como no GitHub: node_modules, builds e arquivos .env com segredos.</p>
      </div>
    </section>
  );
}
