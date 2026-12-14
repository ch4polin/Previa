"use client";

export default function DashboardError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="app-tech min-h-dvh flex items-center justify-center p-6">
      <div className="max-w-sm w-full space-y-3 text-center">
        <h1 className="text-lg font-semibold">Algo deu errado</h1>
        <p className="text-xs text-zinc-500 break-words">{error?.message || "Erro inesperado"}</p>
        <div className="flex gap-2 justify-center">
          <button onClick={reset} className="btn-primary px-4 py-2 text-sm">Tentar de novo</button>
          <button onClick={() => (window.location.href = "/")} className="px-4 py-2 text-sm rounded-xl ring-1 ring-white/10">Início</button>
        </div>
      </div>
    </div>
  );
}
