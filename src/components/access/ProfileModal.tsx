"use client";

import { useEffect, useState } from "react";
import { AtSign, Camera, Check, Copy, Eye, Heart, MessageCircle, Pencil, PlayCircle, X } from "lucide-react";
import AvatarPicker from "@/components/social/AvatarPicker";
import ImageAdjust from "@/components/social/ImageAdjust";
import { FrameOverlay, FramePicker, frameUrl } from "@/components/social/FrameAvatar";
import { VerifiedMark } from "@/components/social/UserBadge";
import ProfileView, { Section, useProfileData } from "@/components/social/ProfileView";
import PasswordFields, { passwordError } from "@/components/auth/PasswordFields";
import { cleanUsername, userId, validateUsername } from "@/lib/username";
import { setStoredUser } from "@/lib/session-client";

type Prof = {
  token: string;
  name: string;
  has_username: boolean;
  has_password: boolean;
  avatar_url: string | null;
  role: string;
  plan: string;
  permanent: boolean;
  remaining: number;
  expires_at: string;
  since?: string;
  stats: { likes: number; comments: number; views: number; completed: number };
};


export default function ProfileModal({ onClose, onAvatar, onFrame }: { onClose: () => void; onAvatar?: (url: string) => void; onFrame?: (id: string) => void }) {
  const [p, setP] = useState<Prof | null>(null);
  const [copied, setCopied] = useState(false);
  const [pw, setPw] = useState({ a: "", b: "" });
  const [pwMsg, setPwMsg] = useState("");
  const [edit, setEdit] = useState<string | null>(null);
  const [editMsg, setEditMsg] = useState<{ ok: boolean; t: string }>({ ok: false, t: "" });
  const view = useProfileData(p?.name || "");
  const [cover, setCover] = useState<File | null>(null);
  const [coverMsg, setCoverMsg] = useState("");
  const [frameBusy, setFrameBusy] = useState(false);

  async function saveFrame(id: string) {
    setFrameBusy(true);
    await fetch("/api/profile/achievements", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "frame", frame_id: id }) }).then((r) => { if (r.ok) onFrame?.(id); }).catch(() => null);
    await view.reload();
    setFrameBusy(false);
  }

  async function saveCover(body: Blob | null) {
    setCover(null);
    if (!body) return;
    setCoverMsg("Enviando...");
    const r = await fetch("/api/profile/avatar?kind=banner", { method: "POST", body }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    if (!r?.ok) return setCoverMsg(d?.error || "Falha ao enviar a capa");
    await view.reload();
    setCoverMsg("");
  }

  useEffect(() => {
    fetch("/api/profile", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setP(d))
      .catch(() => {});
  }, []);

  const until = p ? (p.permanent ? "Permanente" : new Date(p.expires_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })) : "";
  const stats = p
    ? [
        { icon: Heart, label: "Curtidas", v: p.stats.likes },
        { icon: MessageCircle, label: "Comentários", v: p.stats.comments },
        { icon: Eye, label: "Vistos", v: p.stats.views },
        { icon: PlayCircle, label: "Completos", v: p.stats.completed },
      ]
    : [];

  async function savePass() {
    if (!p) return;
    const e = passwordError(pw.a, pw.b);
    if (e) return setPwMsg(e);
    const r = await fetch("/api/profile", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: p.name, password: pw.a, confirm: pw.b }) }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    if (r?.ok) {
      setP({ ...p, has_password: true });
      setPwMsg("");
    } else setPwMsg(d?.error || "Erro ao salvar a senha");
  }

  // Checagem em tempo real do novo nome (disponível / em uso / inválido)
  useEffect(() => {
    if (edit === null || !p) return;
    const name = cleanUsername(edit);
    if (!name || name === p.name) return setEditMsg({ ok: false, t: "" });
    const bad = validateUsername(name);
    if (bad) return setEditMsg({ ok: false, t: bad });
    let live = true;
    const t = setTimeout(async () => {
      const r = await fetch(`/api/profile/username?u=${encodeURIComponent(name)}`, { cache: "no-store" }).catch(() => null);
      const d = await r?.json().catch(() => ({}));
      if (live) setEditMsg(d?.available ? { ok: true, t: "Nome disponível" } : { ok: false, t: d?.reason || "Indisponível" });
    }, 380);
    return () => { live = false; clearTimeout(t); };
  }, [edit, p]);

  async function saveName() {
    if (!p || edit === null || !editMsg.ok) return;
    const r = await fetch("/api/profile", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: cleanUsername(edit) }) }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    if (r?.ok) {
      setStoredUser(d.name);
      setP({ ...p, name: d.name });
      setEdit(null);
    } else setEditMsg({ ok: false, t: d?.error || "Erro ao salvar o nome" });
  }

  async function copyToken() {
    if (!p) return;
    try {
      await navigator.clipboard.writeText(p.token);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* sem permissão de área de transferência */
    }
  }

  return (
    <div className="fixed inset-0 z-[70] bg-black/70 backdrop-blur-md flex items-center justify-center p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="feed-in w-full max-w-md max-h-[92dvh] overflow-y-auto bg-[color:var(--tech-surface)] rounded-[28px] ring-1 ring-white/10 shadow-2xl shadow-black/70 p-5 space-y-5"
      >
        <div className="flex items-center justify-between">
          <h3 className="font-semibold tracking-tight">Meu perfil</h3>
          <button onClick={onClose} aria-label="Fechar" className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/10">
            <X className="w-4 h-4 text-zinc-400" />
          </button>
        </div>
        {!p ? (
          <div className="space-y-3">
            <div className="h-16 rounded-2xl bg-white/5 animate-pulse" />
            <div className="h-24 rounded-2xl bg-white/5 animate-pulse" />
          </div>
        ) : !view.p ? (
          <div className="space-y-3">
            <div className="h-28 rounded-2xl bg-white/5 animate-pulse" />
            <div className="h-24 rounded-2xl bg-white/5 animate-pulse" />
          </div>
        ) : (
          <ProfileView
            p={view.p}
            vids={view.vids}
            ach={view.ach}
            avatarSlot={
              <div className={`relative rounded-full p-0.5 bg-[color:var(--tech-surface)] ${frameUrl(view.p.frame_id) ? "" : view.p.frame_css || "ring-1 ring-white/15"}`}>
                <AvatarPicker src={p.avatar_url} className="w-20 h-20" onChange={(url) => { setP({ ...p, avatar_url: url }); onAvatar?.(url); }} />
                <FrameOverlay id={view.p.frame_id} />
              </div>
            }
            bannerSlot={
              <>
                <label className="absolute top-2 right-2 h-8 px-3 rounded-full bg-black/60 backdrop-blur flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer">
                  <Camera className="w-3.5 h-3.5" /> {coverMsg || "Editar capa"}
                  <input type="file" accept="image/*" className="sr-only" onChange={(e) => { setCover(e.target.files?.[0] || null); e.target.value = ""; }} />
                </label>
                {cover && <ImageAdjust file={cover} width={1200} height={400} onDone={saveCover} />}
              </>
            }
            nameSlot={
              edit === null ? (
                <p className="font-semibold text-xl flex items-center justify-center gap-1 min-w-0">
                  <AtSign className="w-4 h-4 text-zinc-500 shrink-0" /><span className="truncate">{p.name}</span>
                  {view.p.verified && <VerifiedMark className="w-5 h-5 ml-1" />}
                  <button onClick={() => { setEdit(p.name); setEditMsg({ ok: false, t: "" }); }} aria-label="Alterar nome" className="shrink-0 ml-1 w-7 h-7 rounded-full flex items-center justify-center hover:bg-white/10">
                    <Pencil className="w-3.5 h-3.5 text-zinc-400" />
                  </button>
                </p>
              ) : (
                <div className="space-y-1.5">
                  <input value={edit} onChange={(e) => setEdit(e.target.value.replace(/\s/g, ""))} maxLength={21} autoFocus autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-label="Novo nome" className="w-full h-10 px-4 rounded-full bg-white/[0.04] ring-1 ring-white/10 focus:ring-pink-500/50 outline-none text-sm" />
                  <p className={`text-[11px] min-h-3.5 px-2 ${editMsg.ok ? "text-emerald-400" : "text-rose-400"}`}>{editMsg.t}</p>
                  <div className="flex gap-2">
                    <button onClick={() => setEdit(null)} className="flex-1 h-9 rounded-full bg-white/5 ring-1 ring-white/10 text-xs">Cancelar</button>
                    <button onClick={saveName} disabled={!editMsg.ok} className="flex-1 h-9 rounded-full bg-pink-600 text-xs disabled:opacity-40">Salvar</button>
                  </div>
                </div>
              )
            }
            extra={
              <>
                <Section title="Moldura">
                  <FramePicker value={view.p.frame_id} role={view.p.role} level={view.p.level} busy={frameBusy} onPick={saveFrame} />
                </Section>
                <Section title="Atividade nas mídias">
                  <div className="grid grid-cols-4 gap-2">
                    {stats.map(({ icon: Icon, label, v }) => (
                      <div key={label} className="rounded-2xl bg-white/[0.04] ring-1 ring-white/[0.06] py-3 flex flex-col items-center gap-1">
                        <Icon className="w-4 h-4 text-pink-300" />
                        <span className="text-base font-semibold tabular-nums leading-none">{v}</span>
                        <span className="text-[10px] text-zinc-500">{label}</span>
                      </div>
                    ))}
                  </div>
                </Section>
                <Section title="Conta (só você vê)">
                  <div className="rounded-2xl bg-white/[0.04] ring-1 ring-white/[0.06] px-4 py-3 flex items-center justify-between text-sm">
                    <span className="text-zinc-400">Acesso até</span>
                    <span className="font-medium">{until}</span>
                  </div>
                  <button onClick={copyToken} className="w-full flex items-center gap-2 text-left rounded-2xl bg-white/[0.04] ring-1 ring-white/[0.06] px-4 py-3 hover:bg-white/[0.06]">
                    <span className="min-w-0 flex-1">
                      <span className="block text-[10px] uppercase tracking-wider text-zinc-500">Token da sessão</span>
                      <span className="block text-[11px] text-zinc-400 truncate font-mono">{p.token}</span>
                    </span>
                    {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-zinc-500" />}
                  </button>
                  {!p.has_password && p.has_username && (
                    <div className="space-y-2.5 rounded-2xl bg-white/[0.04] ring-1 ring-white/[0.06] p-4">
                      <p className="text-sm font-medium">Proteja sua conta com uma senha</p>
                      <PasswordFields pass={pw.a} confirm={pw.b} onPass={(a) => setPw((v) => ({ ...v, a }))} onConfirm={(b) => setPw((v) => ({ ...v, b }))} />
                      {pwMsg && <p className="text-xs text-rose-400 text-center">{pwMsg}</p>}
                      <button onClick={savePass} disabled={!!passwordError(pw.a, pw.b)} className="btn-primary w-full h-11 text-sm disabled:opacity-40">Salvar senha</button>
                    </div>
                  )}
                </Section>
              </>
            }
          />
        )}
      </div>
    </div>
  );
}
