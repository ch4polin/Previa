"use client";

import { useEffect, useMemo, useState } from "react";
import { extractHashtags } from "@/lib/tags";
import Image from "next/image";
import {
  LayoutDashboard,
  Palette,
  LogOut,
  Film,
  FolderOpen,
  Plus,
  Trash2,
  Save,
  Menu,
  X,
  Eye,
  EyeOff,
  Cloud,
  Folder,
  CreditCard,
  ListChecks,
  MessageSquare,
  Users,
  Bot,
  ChevronDown,
  ShoppingCart,
  HardDrive,
  Megaphone,
  ScrollText,
  Database,
  Plug,
} from "lucide-react";
import CropModal from "@/components/admin/CropModal";
import { OverviewDashboard } from "./overview";
import { PlayerPanel } from "./adpanel";
import { AnunciosPanel } from "./anuncios";
import { GatewayPanel, ChecklistPanel, ChatPanel, ForumPanel, SocialPanel, UsersPanel } from "./panels";
import { AgentsPanel } from "./agents-panel";
import { NotificationBell } from "./notifications";
import { isNativeBucket } from "@/lib/native-buckets";
import LandingEditor from "./landing-editor";
import ReportsPanel from "./reports";
import { LogsPanel } from "./logs";
import { DatabasePanel } from "./database-panel";

type MenuLeaf = { id: string; label: string; icon: typeof Film };
type MenuItem = MenuLeaf | { group: string; label: string; icon: typeof Film; badge?: string; children: MenuLeaf[] };

const MENUS: MenuItem[] = [
  { id: "overview", label: "Visão geral", icon: LayoutDashboard },
  {
    group: "connections",
    label: "Conexões e API",
    icon: Plug,
    children: [
      { id: "connection-cloudflare", label: "Cloudflare", icon: Database },
      { id: "connection-supabase", label: "Supabase", icon: Cloud },
    ],
  },
  {
    group: "buckets",
    label: "Buckets",
    icon: HardDrive,
    children: [
      { id: "media", label: "Biblioteca de mídias", icon: Film },
      { id: "categories", label: "Categorias", icon: FolderOpen },
      { id: "sb-media", label: "Gerenciar buckets", icon: HardDrive },
    ],
  },
  { id: "database", label: "Banco de dados", icon: Database },
  { id: "landing", label: "Landing", icon: Palette },
  { id: "player", label: "AD e Player", icon: Megaphone },
  { id: "ads", label: "Anúncios", icon: Megaphone },
  {
    group: "sales",
    label: "Vendas",
    icon: ShoppingCart,
    children: [
      { id: "gateway", label: "Gateway e planos", icon: CreditCard },
      { id: "checklist", label: "Check list", icon: ListChecks },
    ],
  },
  { id: "users", label: "Usuários", icon: Users },
  {
    group: "ia",
    label: "IA",
    icon: Bot,
    children: [
      { id: "ia-agents", label: "Agentes", icon: Bot },
    ],
  },
  { id: "chat", label: "Chat", icon: MessageSquare },
  { id: "forum", label: "ForumVF", icon: MessageSquare },
  { id: "social", label: "Mídias do site", icon: MessageSquare },
  { id: "reports", label: "Denúncias", icon: MessageSquare },
  { id: "logs", label: "Logs e auditoria", icon: ScrollText },
];

const ALL_LEAVES: MenuLeaf[] = MENUS.flatMap((m) => ("children" in m ? m.children : [m]));
const GROUP_OF = (id: string) => MENUS.find((m) => "children" in m && m.children.some((c) => c.id === id)) as
  | { group: string }
  | undefined;

type LandingButton = {
  id: string;
  title: string;
  url: string | null;
  icon: string;
  position: number;
  is_active: boolean;
  is_special: boolean;
};

type Settings = {
  profile_name: string;
  profile_photo_url: string;
};

const ICON_OPTIONS = [
  { v: "link", l: "Link" },
  { v: "instagram", l: "Instagram" },
  { v: "twitter", l: "Twitter / X" },
  { v: "heart", l: "Coração" },
  { v: "external", l: "Externo" },
];

type Category = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  cover_url: string | null;
  position: number;
  is_active: boolean;
};

type MediaItem = {
  id: string;
  title: string;
  description: string | null;
  type: "video" | "photo";
  file_url: string;
  cover_url: string | null;
  thumbnail_url: string | null;
  category_id: string | null;
  position: number;
  is_active: boolean;
  is_featured: boolean;
  tags?: string | null;
};

const JSON_HEADERS = { "Content-Type": "application/json" };

async function uploadFile(file: File, target?: string): Promise<{ url: string; type: "video" | "photo" }> {
  const fd = new FormData();
  fd.append("file", file);
  if (target) fd.append("target", target);
  const r = await fetch("/api/admin/upload", { method: "POST", body: fd });
  const text = await r.text();
  let j: { url?: string; type?: "video" | "photo"; error?: string } = {};
  try {
    j = JSON.parse(text);
  } catch {
    /* resposta não era JSON */
  }
  if (!r.ok) throw new Error(`HTTP ${r.status} — ${j.error || text.slice(0, 200) || "sem resposta"}`);
  return { url: j.url as string, type: (j.type || "video") as "video" | "photo" };
}

type SbBucket = { id: string; name: string; public: boolean };
type SbState = {
  configured: boolean;
  url?: string;
  token_hint?: string;
  bucket?: string | null;
  buckets?: SbBucket[];
  connection_error?: string;
};
type SbEntry = { name: string; path: string; isFolder: boolean; size: number; mimetype: string; url: string | null };

async function sbApi(body: Record<string, unknown>) {
  const r = await fetch("/api/admin/supabase/storage", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.ok === false) {
    const extra = Array.isArray(j.errors) && j.errors.length ? ": " + j.errors.join("; ") : "";
    throw new Error((j.error || j.message || `HTTP ${r.status}`) + extra);
  }
  return j;
}

function sbSafeName(name: string) {
  const dot = name.lastIndexOf(".");
  const base = (dot > 0 ? name.slice(0, dot) : name)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 6) : "";
  return `${Date.now()}-${base || "arquivo"}${ext ? "." + ext : ""}`;
}

/** Envia direto do navegador para o Supabase (URL assinada pelo servidor). */
async function sbUploadOne(bucket: string, folder: string, file: File): Promise<string> {
  const path = (folder ? folder + "/" : "") + sbSafeName(file.name);
  const { uploadUrl } = await sbApi({ action: "sign", bucket, path });
  const fd = new FormData();
  fd.append("cacheControl", "31536000");
  fd.append("", file);
  const r = await fetch(uploadUrl, { method: "PUT", body: fd });
  if (!r.ok) {
    const t = await r.text().catch(() => "");
    throw new Error(`HTTP ${r.status} — ${t.slice(0, 160) || "falha no envio"}`);
  }
  return path;
}

function fmtSize(n: number) {
  return n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

function errText(e: unknown) {
  return e instanceof Error ? e.message : "falha inesperada";
}

function LogBox({ logs, onClear, onTest }: { logs: string[]; onClear: () => void; onTest: () => void }) {
  return (
    <div className="rounded-xl border border-white/10 bg-[#0f0f0f] p-3">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-semibold text-zinc-300">Log</span>
        <div className="flex gap-2">
          <button onClick={onTest} className="text-[11px] px-2 py-1 rounded bg-white/5 hover:bg-white/10">
            Testar conexão
          </button>
          <button onClick={onClear} className="text-[11px] px-2 py-1 rounded bg-white/5 hover:bg-white/10">
            Limpar
          </button>
        </div>
      </div>
      <pre className="text-[11px] leading-relaxed text-zinc-400 whitespace-pre-wrap break-words max-h-48 overflow-y-auto font-mono">
        {logs.length ? logs.join("\n") : "Nenhum registro ainda. Clique em \"Testar conexão\" ou envie um arquivo."}
      </pre>
    </div>
  );
}

export default function ConfigPage() {
  const [activeMenu, setActiveMenu] = useState("overview");
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({ supabase: true });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [auth, setAuth] = useState<"checking" | "out" | "in">("checking");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [settings, setSettings] = useState<Settings>({ profile_name: "", profile_photo_url: "" });
  const [buttons, setButtons] = useState<LandingButton[]>([]);
  const [uploading, setUploading] = useState("");
  const [cropReq, setCropReq] = useState<{ file: File; aspect?: string; resolve: (f: File | null) => void } | null>(null);

  // Abre o recorte para imagens/vídeos; outros formatos seguem direto
  function askCrop(file: File, aspect?: string): Promise<File | null> {
    const ok = /^image\/(jpeg|png|webp|avif|bmp)$/.test(file.type) || file.type.startsWith("video/");
    if (!ok) return Promise.resolve(file);
    return new Promise((resolve) => setCropReq({ file, aspect, resolve }));
  }

  /** Em lote: escolhe uma vez Original (todos) ou Cortar um a um com o mesmo fluxo. */
  async function askBatchMode(files: File[]): Promise<"original" | "crop" | "cancel"> {
    const need = files.filter((f) => /^image\/(jpeg|png|webp|avif|bmp)$/.test(f.type) || f.type.startsWith("video/"));
    if (!need.length) return "original";
    return new Promise((resolve) => {
      const ok = window.confirm(
        `${files.length} arquivo(s).\n\nOK = Original (enviar todos sem cortar)\nCancelar = Cortar (abre o recorte em cada um)`
      );
      resolve(ok ? "original" : "crop");
    });
  }
  const [logs, setLogs] = useState<string[]>([]);

  function log(line: string) {
    const t = new Date().toLocaleTimeString("pt-BR");
    setLogs((l) => [`${t}  ${line}`, ...l].slice(0, 60));
  }

  async function runDiagnostic() {
    log("Testando banco D1...");
    try {
      const r = await fetch("/api/admin/status");
      const j = await r.json();
      if (!r.ok) throw new Error(`HTTP ${r.status}: ${j.error || "erro"}`);
      for (const [k, v] of Object.entries(j as Record<string, { ok: boolean; detail: string }>)) {
        log(`${v.ok ? "OK  " : "ERRO"} ${k.toUpperCase()}: ${v.detail}`);
      }
    } catch (err) {
      log("ERRO diagnóstico: " + errText(err));
    }
  }
  const [btnForm, setBtnForm] = useState({ title: "", url: "", icon: "link" });
  const [categories, setCategories] = useState<Category[]>([]);
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState("");
  const [catForm, setCatForm] = useState({ name: "", description: "", cover_url: "" });
  const [mediaForm, setMediaForm] = useState({
    title: "",
    description: "",
    type: "video" as "video" | "photo",
    file_url: "",
    cover_url: "",
    category_id: "",
    is_featured: false,
    tags: "",
  });

  useEffect(() => {
    fetch("/api/admin/login")
      .then((r) => r.json())
      .then((d) => setAuth(d.authenticated ? "in" : "out"))
      .catch(() => setAuth("out"));
  }, []);

  // Mensagens dos painéis (componente Msg) viram aviso flutuante aqui.
  useEffect(() => {
    const on = (e: Event) => setMsg(String((e as CustomEvent).detail || ""));
    window.addEventListener("vf-toast", on);
    return () => window.removeEventListener("vf-toast", on);
  }, []);

  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(""), 4000);
    return () => clearTimeout(t);
  }, [msg]);

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setLoginError("");
    setLoading(true);
    try {
      const r = await fetch("/api/admin/login", {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({ password }),
      });
      if (!r.ok) throw new Error("Senha incorreta");
      setPassword("");
      setAuth("in");
    } catch (err) {
      setLoginError(errText(err));
    } finally {
      setLoading(false);
    }
  }

  function go(id: string) {
    setActiveMenu(id);
    setSidebarOpen(false);
    setMsg("");
  }

  async function logout() {
    await fetch("/api/admin/login", { method: "DELETE" });
    setAuth("out");
  }

  async function loadAll() {
    setLoading(true);
    setMsg("");
    try {
      const [c, m, l] = await Promise.all([
        fetch("/api/admin/categories"),
        fetch("/api/admin/media"),
        fetch("/api/admin/landing", { cache: "no-store" }),
      ]);
      if (c.status === 401 || m.status === 401 || l.status === 401) {
        setAuth("out");
        return;
      }
      const cj = await c.json();
      const mj = await m.json();
      const lj = await l.json();
      if (!c.ok) throw new Error(cj.error || "categorias");
      if (!m.ok) throw new Error(mj.error || "mídia");
      if (!l.ok) throw new Error(lj.error || "landing");
      setCategories(cj.categories || []);
      setMedia(mj.media || []);
      setButtons(lj.buttons || []);
      if (lj.settings) {
        setSettings({
          profile_name: lj.settings.profile_name || "",
          profile_photo_url: lj.settings.profile_photo_url || "",
        });
      }
    } catch (err) {
      setMsg("Erro ao carregar: " + errText(err) + ". Confira se o D1 está vinculado ao Worker.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (auth === "in") loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth]);

  async function handleUpload(
    e: React.ChangeEvent<HTMLInputElement>,
    onDone: (url: string, type: "video" | "photo", name: string) => void,
    label: string,
    aspect?: string
  ) {
    const picked = e.target.files?.[0];
    e.target.value = "";
    if (!picked) return;
    const file = await askCrop(picked, aspect);
    if (!file) return;
    setUploading(label);
    setMsg("");
    log(`Enviando "${file.name}" (${(file.size / 1048576).toFixed(1)} MB, ${file.type || "tipo desconhecido"})...`);
    const t0 = Date.now();
    try {
      const target = label === "photo" ? "landing" : "media";
      const { url, type } = await uploadFile(file, target);
      onDone(url, type, file.name);
      log(`OK upload concluído em ${((Date.now() - t0) / 1000).toFixed(1)}s -> ${url}`);
      setMsg("Upload concluído");
    } catch (err) {
      log("ERRO no upload: " + errText(err));
      setMsg("Erro no upload: " + errText(err));
    } finally {
      setUploading("");
    }
  }

  async function addButton() {
    if (!btnForm.title.trim() || !btnForm.url.trim()) {
      setMsg("Título e link do botão são obrigatórios");
      return;
    }
    setLoading(true);
    try {
      const r = await fetch("/api/admin/landing", {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({ ...btnForm, position: buttons.length + 1 }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setBtnForm({ title: "", url: "", icon: "link" });
      await loadAll();
      setMsg("Botão adicionado");
    } catch (err) {
      setMsg("Erro no botão: " + errText(err));
    } finally {
      setLoading(false);
    }
  }

  async function toggleButton(b: LandingButton) {
    await fetch("/api/admin/landing", {
      method: "PATCH",
      headers: JSON_HEADERS,
      body: JSON.stringify({ id: b.id, is_active: !b.is_active }),
    });
    await loadAll();
  }

  async function deleteButton(id: string) {
    if (!confirm("Excluir botão?")) return;
    const r = await fetch(`/api/admin/landing?id=${id}`, { method: "DELETE" });
    if (!r.ok) setMsg("Erro: " + ((await r.json()).error || "não foi possível excluir"));
    await loadAll();
  }

  async function addCategory() {
    if (!catForm.name.trim()) return;
    setLoading(true);
    try {
      const r = await fetch("/api/admin/categories", {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify(catForm),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setCatForm({ name: "", description: "", cover_url: "" });
      await loadAll();
      setMsg("Categoria criada");
    } catch (e) {
      setMsg("Erro categoria: " + errText(e));
    } finally {
      setLoading(false);
    }
  }

  async function toggleCategory(cat: Category) {
    await fetch("/api/admin/categories", {
      method: "PATCH",
      headers: JSON_HEADERS,
      body: JSON.stringify({ id: cat.id, is_active: !cat.is_active }),
    });
    await loadAll();
  }

  async function deleteCategory(id: string) {
    if (!confirm("Excluir categoria?")) return;
    await fetch(`/api/admin/categories?id=${id}`, { method: "DELETE" });
    await loadAll();
  }

  async function addMedia() {
    if (!mediaForm.file_url.trim()) {
      setMsg("Envie o arquivo ou informe a URL");
      return;
    }
    setLoading(true);
    try {
      const r = await fetch("/api/admin/media", {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({
          ...mediaForm,
          category_id: mediaForm.category_id || null,
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setMediaForm({
        title: "",
        description: "",
        type: "video",
        file_url: "",
        cover_url: "",
        category_id: "",
        is_featured: false,
        tags: "",
      });
      await loadAll();
      log("OK mídia publicada no dashboard");
      setMsg("Mídia adicionada ao dashboard");
    } catch (e) {
      log("ERRO ao publicar mídia: " + errText(e));
      setMsg("Erro mídia: " + errText(e));
    } finally {
      setLoading(false);
    }
  }

  async function toggleMedia(item: MediaItem) {
    await fetch("/api/admin/media", {
      method: "PATCH",
      headers: JSON_HEADERS,
      body: JSON.stringify({ id: item.id, is_active: !item.is_active }),
    });
    await loadAll();
  }

  async function editTags(item: MediaItem) {
    const cur = (item.tags || "").split(" ").filter(Boolean).map((t) => "#" + t).join(" ");
    const v = prompt("#tags separadas por espaço (máx. 8)", cur);
    if (v === null) return;
    await fetch("/api/admin/media", {
      method: "PATCH",
      headers: JSON_HEADERS,
      body: JSON.stringify({ id: item.id, tags: v }),
    });
    await loadAll();
  }

  async function deleteMedia(id: string) {
    if (!confirm("Excluir mídia?")) return;
    await fetch(`/api/admin/media?id=${id}`, { method: "DELETE" });
    await loadAll();
  }

  // ---------- Supabase (CDN) ----------
  const [sb, setSb] = useState<SbState | null>(null);
  const [sbForm, setSbForm] = useState({ url: "", token: "" });
  const [sbView, setSbView] = useState("");
  const [sbPath, setSbPath] = useState("");
  const [sbEntries, setSbEntries] = useState<SbEntry[]>([]);
  const [sbBusy, setSbBusy] = useState("");
  const [sbUsers, setSbUsers] = useState("");
  const [sbAds, setSbAds] = useState("");
  const [sbLanding, setSbLanding] = useState("");
  const [sbChat, setSbChat] = useState("");
  const [sbNewBucket, setSbNewBucket] = useState({ name: "", public: true });
  const [sbNewFolder, setSbNewFolder] = useState("");
  const [sbJsonEdit, setSbJsonEdit] = useState<{ path: string; text: string; dirty: boolean; saving: boolean } | null>(null);

  async function loadSb() {
    try {
      const r = await fetch("/api/admin/supabase");
      if (r.status === 401) {
        setAuth("out");
        return;
      }
      const j: SbState = await r.json();
      setSb(j);
      fetch("/api/admin/avatar-bucket", { cache: "no-store" }).then((x) => x.json()).then((x) => setSbUsers(x.bucket || "")).catch(() => {});
      fetch("/api/admin/ads-bucket", { cache: "no-store" }).then((x) => x.json()).then((x) => setSbAds(x.bucket || "")).catch(() => {});
      fetch("/api/admin/landing-bucket", { cache: "no-store" }).then((x) => x.json()).then((x) => setSbLanding(x.bucket || "")).catch(() => {});
      fetch("/api/admin/chat-bucket", { cache: "no-store" }).then((x) => x.json()).then((x) => setSbChat(x.bucket || "")).catch(() => {});
      if (j.configured) {
        const u = (j as { url?: string }).url;
        if (u) setSbForm((f) => ({ ...f, url: f.url || u }));
        setSbView((v) => (v && j.buckets?.some((b) => b.name === v) ? v : j.bucket || j.buckets?.[0]?.name || ""));
      }
    } catch (err) {
      setMsg("Erro Supabase: " + errText(err));
    }
  }

  async function saveSbConnection() {
    if (!sbForm.url.trim() && !sb?.configured) {
      setMsg("Informe a URL do projeto e o token");
      return;
    }
    setSbBusy("conn");
    try {
      const r = await fetch("/api/admin/supabase", {
        method: "PUT",
        headers: JSON_HEADERS,
        body: JSON.stringify({ url: sbForm.url, token: sbForm.token }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setSbForm({ url: "", token: "" });
      await loadSb();
      setMsg("Supabase conectado");
      log("OK Supabase conectado");
    } catch (err) {
      setMsg("Erro Supabase: " + errText(err));
      log("ERRO Supabase: " + errText(err));
    } finally {
      setSbBusy("");
    }
  }

  async function disconnectSb() {
    if (!confirm("Desconectar o Supabase? Os arquivos no bucket continuam lá, mas saem do dashboard.")) return;
    await fetch("/api/admin/supabase", { method: "DELETE" });
    setSb({ configured: false });
    setSbEntries([]);
    setSbView("");
    setMsg("Supabase desconectado");
  }

async function sbRun(label: string, body: Record<string, unknown>, okMsg: string) {
    setSbBusy(label);
    try {
      await sbApi(body);
      await loadSb();
      await loadSbEntries();
      setMsg(okMsg);
    } catch (err) {
      setMsg("Erro Supabase: " + errText(err));
      log("ERRO Supabase: " + errText(err));
    } finally {
      setSbBusy("");
    }
  }

  async function loadSbEntries() {
    if (!sbView) {
      setSbEntries([]);
      return;
    }
    try {
      const r = await fetch(
        `/api/admin/supabase/storage?bucket=${encodeURIComponent(sbView)}&prefix=${encodeURIComponent(sbPath)}`
      );
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setSbEntries(j.entries || []);
    } catch (err) {
      setSbEntries([]);
      setMsg("Erro ao listar: " + errText(err));
    }
  }

  async function openSbJson(en: SbEntry) {
    if (en.isFolder || !sbView) return;
    if (!/\.json$/i.test(en.name)) return;
    setSbBusy("json");
    try {
      const r = await fetch(`/api/admin/supabase/storage?bucket=${encodeURIComponent(sbView)}&path=${encodeURIComponent(en.path)}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "falha ao ler");
      let text = String(j.text || "");
      try { text = JSON.stringify(JSON.parse(text), null, 2); } catch { /* keep raw */ }
      setSbJsonEdit({ path: en.path, text, dirty: false, saving: false });
    } catch (err) {
      setMsg("Erro ao abrir: " + errText(err));
    } finally {
      setSbBusy("");
    }
  }

  async function saveSbJson(applyD1: boolean) {
    if (!sbJsonEdit || !sbView) return;
    setSbJsonEdit((s) => (s ? { ...s, saving: true } : s));
    try {
      if (applyD1) {
        const r = await fetch("/api/admin/supabase/storage", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "apply-user-json", bucket: sbView, path: sbJsonEdit.path, text: sbJsonEdit.text }),
        });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "falha ao aplicar");
        setMsg(`Aplicado no D1 (${j.applied}) e salvo no Storage`);
      } else {
        const r = await fetch("/api/admin/supabase/storage", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "put-text", bucket: sbView, path: sbJsonEdit.path, text: sbJsonEdit.text }),
        });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "falha ao salvar");
        setMsg("JSON salvo no Storage");
      }
      setSbJsonEdit((s) => (s ? { ...s, dirty: false, saving: false } : s));
      await loadSbEntries();
    } catch (err) {
      setMsg("Erro: " + errText(err));
      setSbJsonEdit((s) => (s ? { ...s, saving: false } : s));
    }
  }

  async function sbUploadMany(files: File[], bucket: string, folder: string): Promise<number> {
    const mode = await askBatchMode(files);
    if (mode === "cancel") return 0;
    let ok = 0;
    for (let i = 0; i < files.length; i++) {
      let f: File | null = files[i];
      if (mode === "crop") {
        f = await askCrop(files[i]);
        if (!f) {
          log(`Pulado: ${files[i].name}`);
          continue;
        }
      }
      setUploading(`Enviando ${i + 1}/${files.length}`);
      log(`Supabase: enviando "${f.name}" (${(f.size / 1048576).toFixed(1)} MB) -> ${bucket}/${folder || ""}`);
      try {
        await sbUploadOne(bucket, folder, f);
        ok++;
        log(`OK ${f.name}`);
      } catch (err) {
        log(`ERRO ${f.name}: ${errText(err)}`);
        setMsg(`Erro no upload de "${f.name}": ${errText(err)}`);
      }
    }
    setUploading("");
    return ok;
  }

  async function sbUploadHere(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length || !sbView) return;
    const ok = await sbUploadMany(files, sbView, sbPath);
    if (ok) setMsg(`${ok} arquivo(s) enviado(s) para ${sbView}${sbPath ? "/" + sbPath : ""}`);
    await loadSbEntries();
  }

  useEffect(() => {
    if (auth === "in") loadSb();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth]);

  useEffect(() => {
    if (auth === "in" && activeMenu === "sb-media") loadSbEntries();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth, activeMenu, sbView, sbPath, sb?.configured]);

  const catName = useMemo(() => {
    const m: Record<string, string> = {};
    categories.forEach((c) => (m[c.id] = c.name));
    return m;
  }, [categories]);

  if (auth === "checking") return <div className="min-h-screen bg-[#0b0b0b]" />;

  if (auth === "out") {
    return (
      <div className="min-h-screen bg-[#0b0b0b] text-white flex items-center justify-center p-5">
        <form
          onSubmit={login}
          className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#141414] p-6 space-y-4"
        >
          <div className="flex justify-center">
            <Image src="/logo-vp.png" alt="VIPFlix" width={110} height={48} />
          </div>
          <div className="text-center">
            <h1 className="text-base font-semibold">Painel administrativo</h1>
            <p className="text-xs text-zinc-500 mt-1">Digite a senha para continuar</p>
          </div>
          <div className="relative">
            <input
              type={showPass ? "text" : "password"}
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2.5 pr-10 rounded-lg bg-black/40 border border-white/10 text-sm outline-none focus:border-pink-500/50"
              placeholder="Senha"
            />
            <button
              type="button"
              onClick={() => setShowPass((v) => !v)}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-zinc-500 hover:text-zinc-300"
              aria-label="Mostrar senha"
            >
              {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          {loginError && <p className="text-xs text-red-400">{loginError}</p>}
          <button
            type="submit"
            disabled={loading || !password}
            className="btn-primary w-full py-2.5 text-sm rounded-lg disabled:opacity-40"
          >
            {loading ? "Entrando..." : "Entrar"}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="h-dvh overflow-hidden bg-[#0b0b0b] text-white flex">
      {cropReq && (
        <CropModal
          file={cropReq.file}
          defaultAspect={cropReq.aspect}
          onResult={(f) => {
            cropReq.resolve(f);
            setCropReq(null);
          }}
        />
      )}
      {/* Mobile top bar */}
      <div className="md:hidden fixed top-0 inset-x-0 z-40 h-14 bg-zinc-950/95 backdrop-blur-xl border-b border-white/5 flex items-center px-3 gap-2">
        <button onClick={() => setSidebarOpen(true)} className="p-2 rounded-lg hover:bg-white/5">
          <Menu className="w-5 h-5" />
        </button>
        <Image src="/logo-vp.png" alt="VIPFlix" width={56} height={24} />
        <div className="flex-1" />
        <NotificationBell onGo={go} />
        <a href="/" target="_blank" rel="noopener noreferrer" className="text-[11px] px-2.5 py-1.5 rounded-lg bg-white/5 ring-1 ring-white/10">Landing</a>
        <button onClick={loadAll} disabled={loading} className="text-[11px] px-2.5 py-1.5 rounded-lg bg-white/5 ring-1 ring-white/10 disabled:opacity-40">Atualizar</button>
      </div>

      {/* Overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed md:sticky top-0 left-0 z-50 h-dvh w-64 bg-zinc-950/95 backdrop-blur-xl border-r border-white/5 flex flex-col transition-transform md:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="h-14 px-4 border-b border-white/10 flex items-center justify-between shrink-0">
          <Image src="/logo-vp.png" alt="VIPFlix" width={72} height={32} />
          <button className="md:hidden p-2" onClick={() => setSidebarOpen(false)}>
            <X className="w-5 h-5" />
          </button>
        </div>
        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {MENUS.map((m) => {
            const Icon = m.icon;
            if (!("children" in m)) {
              return (
                <button
                  key={m.id}
                  onClick={() => go(m.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition ${
                    activeMenu === m.id ? "bg-pink-500/15 text-pink-200 ring-1 ring-pink-500/30" : "text-zinc-400 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {m.label}
                </button>
              );
            }
            const open = !!openGroups[m.group] || GROUP_OF(activeMenu)?.group === m.group;
            const hasActive = m.children.some((c) => c.id === activeMenu);
            return (
              <div key={m.group}>
                <button
                  onClick={() => setOpenGroups((g) => ({ ...g, [m.group]: !open }))}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition ${
                    hasActive ? "text-pink-200" : "text-zinc-400 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="flex-1 text-left">{m.label}</span>
                  {m.badge && <span className="text-[9px] uppercase tracking-wide px-1.5 py-0.5 rounded bg-pink-600/25 text-pink-300">{m.badge}</span>}
                  <ChevronDown className={`w-3.5 h-3.5 transition ${open ? "rotate-180" : ""}`} />
                </button>
                {open && (
                  <div className="ml-5 pl-3 border-l border-white/10 mt-1 mb-1 space-y-1">
                    {m.children.map((c) => {
                      const CI = c.icon;
                      return (
                        <button
                          key={c.id}
                          onClick={() => go(c.id)}
                          className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] transition ${
                            activeMenu === c.id ? "bg-pink-500/15 text-pink-200 ring-1 ring-pink-500/30" : "text-zinc-400 hover:bg-white/5 hover:text-white"
                          }`}
                        >
                          <CI className="w-3.5 h-3.5 shrink-0" />
                          {c.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
        <div className="p-3 border-t border-white/10 text-[11px] text-zinc-500">
          <button onClick={logout} className="flex items-center gap-2 hover:text-zinc-300">
            <LogOut className="w-3.5 h-3.5" /> Sair
          </button>
        </div>
      </aside>

      {/* Main */}
      <main className="flex-1 min-w-0 pt-14 md:pt-0 flex flex-col h-dvh overflow-hidden">
        <header className="hidden md:flex shrink-0 z-30 h-14 border-b border-white/5 bg-zinc-950/95 backdrop-blur-xl items-center gap-2 px-5">
          <div className="flex-1" />
          <NotificationBell onGo={go} />
          <a href="/" target="_blank" rel="noopener noreferrer" className="text-xs px-3 py-2 rounded-xl bg-white/5 ring-1 ring-white/10 hover:bg-white/10 active:scale-95 transition">
            Landing
          </a>
          <button
            onClick={loadAll}
            disabled={loading}
            className="text-xs px-3.5 py-2 rounded-xl bg-white/5 ring-1 ring-white/10 hover:bg-white/10 active:scale-95 transition disabled:opacity-40"
          >
            Atualizar
          </button>
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain p-3 md:p-5 max-w-6xl w-full mx-auto space-y-4">
          {msg && (
            <div
              role="status"
              className={`fixed bottom-20 left-1/2 -translate-x-1/2 z-[90] max-w-[90vw] px-4 py-2.5 rounded-2xl text-sm shadow-xl ring-1 backdrop-blur-md transition-all animate-in fade-in slide-in-from-bottom-2 ${
                /erro|falha|indispon/i.test(msg) ? "bg-red-950/90 text-red-200 ring-red-500/30" : "bg-emerald-950/90 text-emerald-100 ring-emerald-500/30"
              }`}
            >
              {msg}
            </div>
          )}

          {activeMenu === "logs" && <LogsPanel />}
          {activeMenu === "connection-supabase" && <DatabasePanel section="supabase-connection" />}
          {activeMenu === "connection-cloudflare" && <DatabasePanel section="cloudflare-connection" />}
          {activeMenu === "database" && <DatabasePanel section="cloudflare-database" />}
          {activeMenu === "player" && <PlayerPanel />}
          {activeMenu === "ads" && <AnunciosPanel />}
          {activeMenu === "gateway" && <GatewayPanel />}
          {activeMenu === "checklist" && <ChecklistPanel />}
          {activeMenu === "chat" && <ChatPanel />}
          {activeMenu === "forum" && <ForumPanel />}
          {activeMenu === "social" && <SocialPanel />}
          {activeMenu === "users" && <UsersPanel />}

          {activeMenu === "ia-keys" && <AgentsPanel start="keys" />}
          {activeMenu === "ia-agents" && <AgentsPanel />}
          {activeMenu === "ia" && <AgentsPanel />}

          {activeMenu === "overview" && <OverviewDashboard onGo={go} />}

          {activeMenu === "categories" && (
            <section className="space-y-4">
              <div className="rounded-xl border border-white/10 bg-[#141414] p-4 space-y-3">
                <h2 className="text-sm font-semibold flex items-center gap-2">
                  <Plus className="w-4 h-4 text-pink-400" /> Nova categoria
                </h2>
                <input
                  className="w-full px-3 py-2 rounded-lg bg-black/40 border border-white/10 text-sm"
                  placeholder="Nome"
                  value={catForm.name}
                  onChange={(e) => setCatForm({ ...catForm, name: e.target.value })}

                />
                <input
                  className="w-full px-3 py-2 rounded-lg bg-black/40 border border-white/10 text-sm"
                  placeholder="Descrição (opcional)"
                  value={catForm.description}
                  onChange={(e) => setCatForm({ ...catForm, description: e.target.value })}
                />
                <input
                  className="w-full px-3 py-2 rounded-lg bg-black/40 border border-white/10 text-sm"
                  placeholder="URL da capa (CDN)"
                  value={catForm.cover_url}
                  onChange={(e) => setCatForm({ ...catForm, cover_url: e.target.value })}
                />
                <button onClick={addCategory} className="btn-primary px-4 py-2 text-sm rounded-lg flex items-center gap-2">
                  <Save className="w-4 h-4" /> Salvar categoria
                </button>
              </div>
              <div className="space-y-2">
                {categories.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#141414] p-3"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate">{c.name}</div>
                      <div className="text-[11px] text-zinc-500">{c.slug}</div>
                    </div>
                    <button
                      onClick={() => toggleCategory(c)}
                      className="p-2 rounded-lg hover:bg-white/5 text-zinc-400"
                      title="Ativar/desativar"
                    >
                      {c.is_active ? <Eye className="w-4 h-4 text-green-400" /> : <EyeOff className="w-4 h-4" />}
                    </button>
                    <button
                      onClick={() => deleteCategory(c.id)}
                      className="p-2 rounded-lg hover:bg-white/5 text-zinc-400 hover:text-red-400"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                {!categories.length && (
                  <p className="text-sm text-zinc-500">Nenhuma categoria. Crie a primeira acima.</p>
                )}
              </div>
            </section>
          )}

          {activeMenu === "media" && (
            <section className="space-y-4">
              <p className="text-[11px] text-zinc-500">Mídia convencional: links externos ou envio para o bucket ativo do Supabase Storage.</p>
              {(
              <div className="rounded-xl border border-white/10 bg-[#141414] p-4 space-y-3">
                <h2 className="text-sm font-semibold flex items-center gap-2">
                  <Plus className="w-4 h-4 text-pink-400" /> Adicionar mídia ao dashboard
                </h2>
                <p className="text-[11px] text-zinc-500">
                  Cole o link do arquivo ou envie pelo Supabase Storage (até 45 MB).
                </p>
                <p className="text-[11px] text-zinc-500">O título vem do nome do arquivo. Dica: escreva #tags no nome (ex.: cena boa #loira #novidade.mp4) e elas são preenchidas sozinhas.</p>
                <div className="grid sm:grid-cols-2 gap-2">
                  <input
                    className="px-3 py-2 rounded-lg bg-black/40 border border-white/10 text-sm"
                    placeholder="#tags (ex.: #loira #novidade)"
                    value={mediaForm.tags}
                    onChange={(e) => setMediaForm({ ...mediaForm, tags: e.target.value })}
                  />
                  <select
                    className="px-3 py-2 rounded-lg bg-black/40 border border-white/10 text-sm"
                    value={mediaForm.type}
                    onChange={(e) =>
                      setMediaForm({ ...mediaForm, type: e.target.value as "video" | "photo" })
                    }
                  >
                    <option value="video">Vídeo</option>
                    <option value="photo">Foto</option>
                  </select>
                </div>
                <div className="flex gap-2">
                  <input
                    className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-black/40 border border-white/10 text-sm"
                    placeholder="URL do arquivo ou envie ao lado"
                    value={mediaForm.file_url}
                    onChange={(e) => setMediaForm({ ...mediaForm, file_url: e.target.value })}
                  />
                  <label className="shrink-0 px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-sm cursor-pointer">
                    {uploading === "file" ? "Enviando..." : "Enviar arquivo"}
                    <input
                      type="file"
                      accept="video/*,image/*"
                      className="hidden"
                      disabled={!!uploading}
                      onChange={(e) =>
                        handleUpload(
                          e,
                          (url, type, name) => {
                            const { title, tags } = extractHashtags(name.replace(/\.[^.]+$/, ""));
                            setMediaForm((f) => ({
                              ...f,
                              file_url: url,
                              type,
                              title: title.replace(/[-_]+/g, " ").trim(),
                              tags: f.tags.trim() ? f.tags : tags.map((t) => "#" + t).join(" "),
                            }));
                          },
                          "file"
                        )
                      }
                    />
                  </label>
                </div>
                <div className="flex gap-2">
                  <input
                    className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-black/40 border border-white/10 text-sm"
                    placeholder="URL da capa (opcional) ou envie ao lado"
                    value={mediaForm.cover_url}
                    onChange={(e) => setMediaForm({ ...mediaForm, cover_url: e.target.value })}
                  />
                  <label className="shrink-0 px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-sm cursor-pointer">
                    {uploading === "cover" ? "Enviando..." : "Enviar capa"}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={!!uploading}
                      onChange={(e) => handleUpload(e, (url) => setMediaForm((f) => ({ ...f, cover_url: url })), "cover", "16:9")}
                    />
                  </label>
                </div>
                <select
                  className="w-full px-3 py-2 rounded-lg bg-black/40 border border-white/10 text-sm"
                  value={mediaForm.category_id}
                  onChange={(e) => setMediaForm({ ...mediaForm, category_id: e.target.value })}
                >
                  <option value="">Sem categoria</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <label className="flex items-center gap-2 text-sm text-zinc-300">
                  <input
                    type="checkbox"
                    checked={mediaForm.is_featured}
                    onChange={(e) => setMediaForm({ ...mediaForm, is_featured: e.target.checked })}
                  />
                  Destaque
                </label>
                <button onClick={addMedia} className="btn-primary px-4 py-2 text-sm rounded-lg flex items-center gap-2">
                  <Save className="w-4 h-4" /> Publicar no dashboard
                </button>
              </div>
              )}

              <LogBox logs={logs} onClear={() => setLogs([])} onTest={runDiagnostic} />

              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                {media.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl overflow-hidden border border-white/10 bg-[#141414] group"
                  >
                    <div
                      className="aspect-video bg-zinc-900 relative bg-cover bg-center"
                      style={{
                        backgroundImage: item.cover_url || item.thumbnail_url
                          ? `url(${item.cover_url || item.thumbnail_url})`
                          : undefined,
                      }}
                    >
                      <span className="absolute bottom-1 right-1 text-[10px] bg-black/80 px-1.5 py-0.5 rounded">
                        {item.type === "video" ? "VIDEO" : "FOTO"}
                      </span>
                      {!item.is_active && (
                        <span className="absolute top-1 left-1 text-[10px] bg-red-600/90 px-1.5 py-0.5 rounded">
                          OFF
                        </span>
                      )}
                    </div>
                    <div className="p-2.5">
                      <div className="text-xs font-medium truncate">{item.title}</div>
                      <div className="text-[10px] text-zinc-500 truncate">
                        {item.category_id ? catName[item.category_id] || "—" : "Sem categoria"}
                      </div>
                      <button onClick={() => editTags(item)} className="mt-1 block w-full text-left text-[10px] text-pink-300/90 truncate hover:text-pink-200" title="Editar #tags">
                        {item.tags?.trim() ? item.tags.split(" ").map((t) => "#" + t).join(" ") : "+ #tags"}
                      </button>
                      <div className="flex gap-1 mt-2">
                        <button
                          onClick={() => toggleMedia(item)}
                          className="flex-1 text-[11px] py-1 rounded bg-white/5 hover:bg-white/10"
                        >
                          {item.is_active ? "Ocultar" : "Ativar"}
                        </button>
                        <button
                          onClick={() => deleteMedia(item.id)}
                          className="px-2 py-1 rounded bg-white/5 hover:bg-red-500/20 text-zinc-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              {!media.length && (
                <p className="text-sm text-zinc-500">Nenhuma mídia. Adicione links de CDN acima.</p>
              )}
            </section>
          )}

          {activeMenu === "reports" && <ReportsPanel />}

          {activeMenu === "sb-media" && (
            <section className="space-y-4">
              {!sb?.configured || sb.connection_error ? (
                <div className="rounded-xl border border-white/10 bg-[#141414] p-4 space-y-3">
                  <p className="text-sm text-zinc-300">{sb?.connection_error ? `Falha na conexão: ${sb.connection_error}` : "Supabase ainda não conectado."}</p>
                  <button onClick={() => go("connection-supabase")} className="btn-primary px-4 py-2 text-sm rounded-lg">Configurar conexão Supabase</button>
                </div>
              ) : (
                <>
                  <div className="rounded-xl border border-white/10 bg-[#141414] p-4 space-y-3">
                    <h2 className="text-sm font-semibold">Buckets</h2>
                    <div className="flex flex-wrap gap-2">
                      {sb.buckets?.map((b) => (
                        <button
                          key={b.id}
                          onClick={() => { setSbView(b.name); setSbPath(""); }}
                          className={`px-3 py-1.5 rounded-full text-xs border flex items-center gap-1.5 ${sbView === b.name ? "bg-pink-600/20 border-pink-500/30 text-pink-300" : "border-white/10 text-zinc-400"}`}
                        >
                          {b.name}
                          {sb.bucket === b.name && <span className="text-[9px] px-1 rounded bg-pink-600/40">sistema</span>}
                          {sbUsers === b.name && <span className="text-[9px] px-1 rounded bg-emerald-600/40">users</span>}
                          {sbAds === b.name && <span className="text-[9px] px-1 rounded bg-sky-600/40">ads</span>}
                          {sbLanding === b.name && <span className="text-[9px] px-1 rounded bg-violet-600/40">landing</span>}
                          {sbChat === b.name && <span className="text-[9px] px-1 rounded bg-amber-600/40">chat</span>}
                          {b.name === "checklist" && <span className="text-[9px] px-1 rounded bg-rose-600/40">checklist</span>}
                          {!b.public && <EyeOff className="w-3 h-3" />}
                        </button>
                      ))}
                      {!sb.buckets?.length && <p className="text-sm text-zinc-500">Nenhum bucket. Crie o primeiro abaixo.</p>}
                    </div>
                    {sbView && sb.buckets?.find((b) => b.name === sbView) && (() => {
                      const cur = sb.buckets!.find((b) => b.name === sbView)!;
                      if (isNativeBucket(cur.name)) return <p className="text-[11px] text-zinc-500">Bucket nativo do app: carimbo fixo, não editável.</p>;
                      return (
                        <div className="flex flex-wrap gap-2 items-center text-xs">
                          <button
                            onClick={() => sbRun("pub", { action: "set-public", bucket: cur.name, public: !cur.public }, "Visibilidade alterada")}
                            disabled={!!sbBusy}
                            className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 active:scale-95 transition flex items-center gap-1.5"
                          >
                            {cur.public ? <Eye className="w-3.5 h-3.5 text-green-400" /> : <EyeOff className="w-3.5 h-3.5" />}
                            {cur.public ? "Público" : "Privado (mídias não aparecem)"}
                          </button>
                          <button
                            onClick={() => {
                              if (!confirm(`Apagar o bucket "${cur.name}" e TODOS os arquivos dele?`)) return;
                              setSbView("");
                              sbRun("delb", { action: "delete-bucket", bucket: cur.name }, "Bucket apagado");
                            }}
                            disabled={!!sbBusy}
                            className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-red-500/20 text-zinc-300 flex items-center gap-1.5"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Apagar bucket
                          </button>
                        </div>
                      );
                    })()}
                    <div className="flex flex-wrap gap-2 items-center">
                      <input
                        className="flex-1 min-w-[140px] px-3 py-2 rounded-lg bg-black/40 border border-white/10 text-sm"
                        placeholder="Novo bucket (ex.: vipflix)"
                        value={sbNewBucket.name}
                        onChange={(e) => setSbNewBucket({ ...sbNewBucket, name: e.target.value })}
                      />
                      <label className="flex items-center gap-1.5 text-xs text-zinc-300">
                        <input type="checkbox" checked={sbNewBucket.public} onChange={(e) => setSbNewBucket({ ...sbNewBucket, public: e.target.checked })} />
                        Público
                      </label>
                      <button
                        onClick={async () => {
                          if (!sbNewBucket.name.trim()) return;
                          await sbRun("newb", { action: "create-bucket", name: sbNewBucket.name, public: sbNewBucket.public }, "Bucket criado");
                          setSbNewBucket({ name: "", public: true });
                        }}
                        disabled={!!sbBusy}
                        className="btn-primary px-4 py-2 text-sm rounded-lg flex items-center gap-2 disabled:opacity-40"
                      >
                        <Plus className="w-4 h-4" /> Criar bucket
                      </button>
                      <button
                        onClick={() => {
                          if (!confirm("Limpar TODOS os buckets? Apaga somente os arquivos e pastas de dentro; os buckets continuam.")) return;
                          sbRun("clear", { action: "clear-all" }, "Buckets limpos");
                        }}
                        disabled={!!sbBusy}
                        className="px-4 py-2 text-sm rounded-lg bg-white/5 hover:bg-red-500/20 text-zinc-200 flex items-center gap-2 disabled:opacity-40"
                      >
                        <Trash2 className="w-4 h-4" /> {sbBusy === "clear" ? "Limpando..." : "Limpar buckets"}
                      </button>
                    </div>
                  </div>

                  {sbView && (
                    <div className="rounded-xl border border-white/10 bg-[#141414] p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="text-sm font-semibold truncate">
                          <button onClick={() => setSbPath("")} className="hover:text-pink-300">{sbView}</button>
                          {sbPath.split("/").filter(Boolean).map((seg, i, arr) => (
                            <span key={i}>
                              {" / "}
                              <button onClick={() => setSbPath(arr.slice(0, i + 1).join("/"))} className="hover:text-pink-300">{seg}</button>
                            </span>
                          ))}
                        </h2>
                        <label className="shrink-0 px-3 py-1.5 rounded-lg bg-pink-600 hover:bg-pink-500 text-xs cursor-pointer">
                          {uploading || (sbPath ? "Enviar para esta categoria" : "Enviar arquivos")}
                          <input type="file" multiple accept="video/*,image/*" className="hidden" disabled={!!uploading} onChange={sbUploadHere} />
                        </label>
                      </div>
                      <p className="text-[11px] text-zinc-500">
                        {sbPath ? "Arquivos enviados aqui entram na categoria selecionada." : "Pastas na raiz são as categorias do dashboard. Arquivos soltos entram em Mais conteúdos."}
                      </p>
                      <div className="flex gap-2">
                        <input
                          className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-black/40 border border-white/10 text-sm"
                          placeholder={sbPath ? "Nova subpasta" : "Nova categoria"}
                          value={sbNewFolder}
                          onChange={(e) => setSbNewFolder(e.target.value)}
                        />
                        <button
                          onClick={async () => {
                            const name = sbNewFolder.trim().replace(/[\\/]+/g, "-");
                            if (!name) return;
                            await sbRun("fold", { action: "create-folder", bucket: sbView, folder: sbPath ? `${sbPath}/${name}` : name }, "Categoria criada");
                            setSbNewFolder("");
                          }}
                          disabled={!!sbBusy}
                          className="px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-sm flex items-center gap-1.5"
                        >
                          <Folder className="w-4 h-4" /> Criar
                        </button>
                      </div>
                      {sbPath && (
                        <button onClick={() => setSbPath(sbPath.split("/").slice(0, -1).join("/"))} className="text-xs text-zinc-400 hover:text-white">← voltar</button>
                      )}
                      {sbEntries.some((x) => x.isFolder) && (
                        <div className="flex flex-wrap gap-2">
                          {sbEntries.filter((x) => x.isFolder).map((en) => (
                            <div key={en.path} className="flex items-center rounded-full border border-white/10 bg-black/30 pl-3 pr-1 py-1 gap-1">
                              <button onClick={() => setSbPath(en.path)} className="flex items-center gap-1.5 text-xs">
                                <Folder className="w-3.5 h-3.5 text-pink-400" /> {en.name}
                              </button>
                              <button
                                onClick={() => {
                                  if (!confirm(`Apagar a categoria "${en.name}" e tudo dentro dela?`)) return;
                                  sbRun("del", { action: "delete", bucket: sbView, paths: [en.path] }, "Categoria apagada");
                                }}
                                disabled={!!sbBusy}
                                className="p-1.5 rounded-full hover:bg-red-500/20 text-zinc-500 hover:text-red-400"
                                aria-label="Apagar categoria"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                        {sbEntries.filter((x) => !x.isFolder).map((en) => (
                          <div key={en.path} className="rounded-lg border border-white/10 bg-black/30 overflow-hidden">
                            <button
                              type="button"
                              onClick={() => { if (/\.json$/i.test(en.name)) void openSbJson(en); }}
                              className="w-full aspect-video bg-zinc-900 bg-cover bg-center flex items-center justify-center text-[10px] text-zinc-500"
                              style={{ backgroundImage: en.mimetype.startsWith("image/") && en.url ? `url(${en.url})` : undefined }}
                            >
                              {/\.json$/i.test(en.name) ? "JSON" : !en.mimetype.startsWith("image/") ? "VÍDEO" : null}
                            </button>
                            <div className="p-2 flex items-center gap-1">
                              <button type="button" onClick={() => { if (/\.json$/i.test(en.name)) void openSbJson(en); }} className="flex-1 min-w-0 text-left">
                                <div className="text-[11px] truncate">{en.name}</div>
                                <div className="text-[10px] text-zinc-500">{fmtSize(en.size)}{/\.json$/i.test(en.name) ? " · clicar para editar" : ""}</div>
                              </button>
                              <button
                                onClick={() => {
                                  if (!confirm(`Apagar "${en.name}"? Sai do dashboard também.`)) return;
                                  sbRun("del", { action: "delete", bucket: sbView, paths: [en.path] }, "Apagado do Supabase");
                                }}
                                disabled={!!sbBusy}
                                className="p-1.5 rounded hover:bg-white/5 text-zinc-400 hover:text-red-400"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                      {!sbEntries.length && <p className="text-sm text-zinc-500">Vazio. Crie uma categoria ou envie arquivos.</p>}
                    </div>
                  )}
                </>
              )}
              <LogBox logs={logs} onClear={() => setLogs([])} onTest={runDiagnostic} />
              {sbJsonEdit && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
                  <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-xl border border-white/10 bg-[#141414] shadow-xl">
                    <div className="flex items-center justify-between gap-2 p-3 border-b border-white/10">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate">{sbJsonEdit.path}</div>
                        <div className="text-[10px] text-zinc-500">Edite e salve no Storage; use Aplicar no D1 para progresso/dados do usuário.</div>
                      </div>
                      <button type="button" onClick={() => setSbJsonEdit(null)} className="px-2 py-1 rounded bg-white/5 text-xs">Fechar</button>
                    </div>
                    <textarea
                      className="flex-1 min-h-[280px] w-full p-3 bg-black/40 text-xs font-mono text-zinc-200 outline-none resize-y"
                      value={sbJsonEdit.text}
                      onChange={(e) => setSbJsonEdit((s) => (s ? { ...s, text: e.target.value, dirty: true } : s))}
                      spellCheck={false}
                    />
                    <div className="flex flex-wrap gap-2 p-3 border-t border-white/10">
                      <button type="button" disabled={sbJsonEdit.saving} onClick={() => void saveSbJson(false)} className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs">
                        {sbJsonEdit.saving ? "Salvando..." : "Salvar no Storage"}
                      </button>
                      <button type="button" disabled={sbJsonEdit.saving || !/(^|\/)(progresso|dados)\.json$/i.test(sbJsonEdit.path)} onClick={() => void saveSbJson(true)} className="px-3 py-1.5 rounded-lg bg-pink-600 hover:bg-pink-500 text-xs disabled:opacity-40">
                        Aplicar no D1
                      </button>
                      {sbJsonEdit.dirty && <span className="text-[10px] text-amber-400 self-center">alterações não salvas</span>}
                    </div>
                  </div>
                </div>
              )}
            </section>
          )}

          {activeMenu === "landing" && (
            <LandingEditor
              settings={settings}
              setSettings={setSettings as never}
              uploading={uploading}
              handleUpload={handleUpload as never}
              buttons={buttons}
              btnForm={btnForm}
              setBtnForm={setBtnForm}
              iconOptions={ICON_OPTIONS}
              addButton={addButton}
              toggleButton={toggleButton}
              deleteButton={deleteButton}
              reload={loadAll}
            />
          )}
        </div>
      </main>
    </div>
  );
}
