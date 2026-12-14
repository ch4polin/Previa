"use client";

import { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Image from "next/image";
import { Check, ChevronRight, HelpCircle } from "lucide-react";

const STEPS = [
  {
    number: 1,
    title: "Adicione sua foto",
    message: "Escolha uma foto para personalizar seu perfil temporário.",
    allowUpload: true,
  },
  {
    number: 2,
    title: "Confirme as informações",
    message: "Confira as informações apresentadas e confirme para continuar.",
    allowUpload: false,
  },
  {
    number: 3,
    title: "Acesse o conteúdo",
    message: "Você está pronto! Clique em avançar para liberar as prévias.",
    allowUpload: false,
  },
];

function TutorialContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const sessionId = searchParams.get("sid");

  const [current, setCurrent] = useState(0);
  const [checked, setChecked] = useState(false);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [showSupport, setShowSupport] = useState(false);

  useEffect(() => {
    if (!sessionId) {
      router.replace("/");
    }
  }, [sessionId, router]);

  const step = STEPS[current];
  const progress = ((current + 1) / STEPS.length) * 100;

  function handleNext() {
    if (!checked) return;
    if (current < STEPS.length - 1) {
      setCurrent((c) => c + 1);
      setChecked(false);
    } else {
      router.push("/dashboard");
    }
  }

  function handlePhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) {
      const url = URL.createObjectURL(file);
      setPhotoPreview(url);
    }
  }

  if (!sessionId) return null;

  return (
    <div className="min-h-screen bg-[#0a0a0a] flex flex-col">
      <header className="flex items-center justify-between px-5 py-4 border-b border-pink-500/20">
        <Image src="/logo.png" alt="VIPFlix" width={120} height={40} className="object-contain" />
        <button
          onClick={() => setShowSupport(!showSupport)}
          className="p-2 rounded-full glass text-pink-400"
        >
          <HelpCircle className="w-5 h-5" />
        </button>
      </header>

      <div className="px-5 pt-6">
        <div className="flex justify-between text-xs text-zinc-500 mb-2">
          <span>
            Etapa {current + 1} de {STEPS.length}
          </span>
          <span>{Math.round(progress)}%</span>
        </div>
        <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-pink-500 to-purple-500 transition-all duration-500"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      <main className="flex-1 flex flex-col items-center px-5 py-10 max-w-md mx-auto w-full">
        <div className="w-full glass rounded-3xl p-6 space-y-6">
          <div className="text-center">
            <span className="inline-block px-3 py-1 rounded-full text-xs font-medium bg-pink-500/20 text-pink-300 mb-3">
              ETAPA {String(step.number).padStart(2, "0")}
            </span>
            <h2 className="text-xl font-bold">{step.title}</h2>
            <p className="text-sm text-zinc-400 mt-2">{step.message}</p>
          </div>

          {step.allowUpload && (
            <div className="flex flex-col items-center gap-3">
              <label className="w-28 h-28 rounded-full border-2 border-dashed border-pink-500/50 flex items-center justify-center cursor-pointer overflow-hidden hover:border-pink-400 transition">
                {photoPreview ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photoPreview} alt="Preview" className="w-full h-full object-cover" />
                ) : (
                  <span className="text-3xl text-pink-500/60">+</span>
                )}
                <input type="file" accept="image/*" className="hidden" onChange={handlePhoto} />
              </label>
              <span className="text-xs text-zinc-500">Toque para enviar foto</span>
            </div>
          )}

          <label className="flex items-center gap-3 cursor-pointer select-none">
            <div
              className={`w-5 h-5 rounded border flex items-center justify-center transition ${
                checked ? "bg-pink-500 border-pink-500" : "border-zinc-600"
              }`}
              onClick={() => setChecked(!checked)}
            >
              {checked && <Check className="w-3.5 h-3.5 text-white" />}
            </div>
            <span className="text-sm text-zinc-300">
              {current === STEPS.length - 1 ? "Concluí todas as etapas" : "Já realizei esta etapa"}
            </span>
          </label>

          <button
            onClick={handleNext}
            disabled={!checked}
            className="w-full btn-primary py-3.5 flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {current === STEPS.length - 1 ? "Liberar conteúdo" : "Avançar"}
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        {showSupport && (
          <div className="mt-6 w-full glass-strong rounded-2xl p-4 text-sm text-zinc-300 border border-pink-500/20">
            <p className="font-medium text-pink-300 mb-1">Suporte</p>
            <p>
              Siga as instruções de cada etapa com atenção. O acesso é válido por apenas 5 minutos
              após a conclusão do tutorial.
            </p>
          </div>
        )}
      </main>
    </div>
  );
}

export default function TutorialPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center text-pink-400">
          Carregando...
        </div>
      }
    >
      <TutorialContent />
    </Suspense>
  );
}
