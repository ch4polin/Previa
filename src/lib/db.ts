import { getCloudflareContext } from "@opennextjs/cloudflare";

// Tipos mínimos do D1 (evita depender de tipos gerados)
export interface D1Stmt {
  bind(...values: unknown[]): D1Stmt;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<unknown>;
}
export interface D1Db {
  prepare(query: string): D1Stmt;
  batch(statements: D1Stmt[]): Promise<unknown>;
}
type Env = { DB?: D1Db };

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS site_settings (
    id TEXT PRIMARY KEY,
    profile_name TEXT NOT NULL DEFAULT 'VIPFlix',
    profile_bio TEXT DEFAULT '',
    profile_photo_url TEXT,
    background_url TEXT,
    theme_id TEXT DEFAULT 'pink-luxury',
    custom_colors TEXT DEFAULT '{}',
    effects TEXT DEFAULT '{}',
    social_links TEXT DEFAULT '[]',
    updated_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS landing_pages (
    id TEXT PRIMARY KEY,
    slug TEXT NOT NULL,
    profile_name TEXT NOT NULL DEFAULT 'VIPFlix',
    profile_photo_url TEXT,
    badge_text TEXT DEFAULT 'CONTEÚDO EXCLUSIVO',
    preview_text TEXT DEFAULT 'Prévia grátis de 5 minutos · sem cadastro',
    footer_text TEXT DEFAULT 'OnlyFans - Privacy - FatalFans - Fansly - XVideos RED',
    terms_text TEXT DEFAULT 'Termos · Remoção de conteúdo',
    cta_title TEXT DEFAULT 'PRÉVIAS',
    buttons TEXT DEFAULT '[]',
    is_active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_landing_pages_slug ON landing_pages(slug)`,
  `CREATE TABLE IF NOT EXISTS landing_buttons (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    url TEXT,
    icon TEXT DEFAULT 'link',
    color TEXT DEFAULT '#ff2d95',
    style TEXT DEFAULT 'solid',
    animation TEXT DEFAULT 'none',
    position INTEGER DEFAULT 0,
    is_special INTEGER DEFAULT 0,
    is_active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS access_tokens (
    id TEXT PRIMARY KEY,
    token_hash TEXT NOT NULL UNIQUE,
    plain_token TEXT,
    status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available','used','expired','revoked')),
    duration_seconds INTEGER NOT NULL DEFAULT 300,
    created_at TEXT DEFAULT (datetime('now')),
    used_at TEXT,
    expires_at TEXT,
    created_by TEXT DEFAULT 'system',
    metadata TEXT DEFAULT '{}'
  )`,
  `CREATE TABLE IF NOT EXISTS temporary_sessions (
    id TEXT PRIMARY KEY,
    token_id TEXT REFERENCES access_tokens(id) ON DELETE CASCADE,
    session_id TEXT NOT NULL UNIQUE,
    visitor_fingerprint TEXT,
    photo_url TEXT,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','expired','blocked')),
    tutorial_progress TEXT DEFAULT '{}',
    current_step INTEGER DEFAULT 0,
    started_at TEXT DEFAULT (datetime('now')),
    expires_at TEXT NOT NULL,
    last_activity TEXT DEFAULT (datetime('now')),
    actions_log TEXT DEFAULT '[]'
  )`,
  `CREATE TABLE IF NOT EXISTS content_categories (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    slug TEXT UNIQUE NOT NULL,
    description TEXT,
    cover_url TEXT,
    position INTEGER DEFAULT 0,
    is_active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS media_contents (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT,
    type TEXT NOT NULL CHECK (type IN ('video','photo')),
    file_url TEXT NOT NULL,
    cover_url TEXT,
    thumbnail_url TEXT,
    category_id TEXT REFERENCES content_categories(id) ON DELETE SET NULL,
    position INTEGER DEFAULT 0,
    is_active INTEGER DEFAULT 1,
    is_featured INTEGER DEFAULT 0,
    published_at TEXT DEFAULT (datetime('now')),
    created_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS supabase_config (
    id TEXT PRIMARY KEY,
    url TEXT NOT NULL,
    token TEXT NOT NULL,
    bucket TEXT,
    updated_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS access_ips (
    ip_hash TEXT PRIMARY KEY,
    ip TEXT,
    device_id TEXT,
    session_id TEXT NOT NULL UNIQUE,
    plan TEXT NOT NULL DEFAULT 'trial',
    started_at TEXT DEFAULT (datetime('now')),
    expires_at TEXT NOT NULL,
    permanent INTEGER DEFAULT 0,
    last_activity TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY,
    ip_hash TEXT NOT NULL,
    session_id TEXT,
    plan_id TEXT NOT NULL,
    amount REAL NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    identifier TEXT UNIQUE,
    pix_code TEXT,
    payer_name TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    paid_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS gateway_config (
    id TEXT PRIMARY KEY,
    client_id TEXT,
    client_secret TEXT,
    base_url TEXT,
    updated_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS checklist_cards (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    text TEXT,
    media_url TEXT,
    media_type TEXT DEFAULT 'none',
    position INTEGER DEFAULT 0,
    is_active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS free_requests (
    id TEXT PRIMARY KEY,
    ip_hash TEXT NOT NULL,
    session_id TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    days INTEGER,
    created_at TEXT DEFAULT (datetime('now')),
    decided_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS chat_messages (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    sender TEXT NOT NULL,
    text TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS user_videos (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    path TEXT NOT NULL,
    url TEXT NOT NULL,
    title TEXT,
    size INTEGER DEFAULT 0,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_uvid_user ON user_videos(session_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS dm_messages (
    id TEXT PRIMARY KEY,
    from_session TEXT NOT NULL,
    to_session TEXT NOT NULL,
    text TEXT NOT NULL,
    created_at TEXT NOT NULL,
    is_read INTEGER DEFAULT 0
  )`,
  `CREATE INDEX IF NOT EXISTS idx_dm_to ON dm_messages(to_session, is_read)`,
  `CREATE INDEX IF NOT EXISTS idx_dm_pair ON dm_messages(from_session, to_session, created_at)`,
  `CREATE TABLE IF NOT EXISTS dm_ai_pending (
    id TEXT PRIMARY KEY,
    from_session TEXT NOT NULL,
    to_session TEXT NOT NULL,
    text TEXT NOT NULL,
    typing_at TEXT NOT NULL,
    deliver_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_dm_ai_pending_pair ON dm_ai_pending(from_session, to_session, deliver_at)`,
  `CREATE TABLE IF NOT EXISTS plans (
    id TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    days INTEGER,
    price REAL NOT NULL,
    discount_percent REAL DEFAULT 0,
    is_active INTEGER DEFAULT 1,
    position INTEGER DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS app_kv (k TEXT PRIMARY KEY, v TEXT)`,
  `CREATE TABLE IF NOT EXISTS media_qualities (
    media_id TEXT NOT NULL,
    quality INTEGER NOT NULL,
    url TEXT NOT NULL,
    PRIMARY KEY (media_id, quality)
  )`,
  `CREATE TABLE IF NOT EXISTS user_profiles (
    gender TEXT,
    session_id TEXT PRIMARY KEY,
    name TEXT,
    role TEXT NOT NULL DEFAULT 'visitor',
    source TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    promoted_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS media_likes (
    media_id TEXT NOT NULL,
    session_id TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now')),
    PRIMARY KEY (media_id, session_id)
  )`,
  `CREATE TABLE IF NOT EXISTS media_saves (
    media_id TEXT NOT NULL,
    session_id TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now')),
    PRIMARY KEY (media_id, session_id)
  )`,
  `CREATE TABLE IF NOT EXISTS media_comments (
    id TEXT PRIMARY KEY,
    media_id TEXT NOT NULL,
    session_id TEXT NOT NULL,
    name TEXT,
    text TEXT NOT NULL,
    is_hidden INTEGER DEFAULT 0,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS media_views (
    media_id TEXT NOT NULL,
    session_id TEXT NOT NULL,
    views INTEGER DEFAULT 0,
    completed INTEGER DEFAULT 0,
    max_percent REAL DEFAULT 0,
    watch_seconds REAL DEFAULT 0,
    last_at TEXT,
    PRIMARY KEY (media_id, session_id)
  )`,
  `CREATE TABLE IF NOT EXISTS media_reports (
    media_id TEXT NOT NULL,
    session_id TEXT NOT NULL,
    reason TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now')),
    PRIMARY KEY (media_id, session_id)
  )`,
  `CREATE TABLE IF NOT EXISTS hidden_media (media_id TEXT PRIMARY KEY, created_at TEXT DEFAULT (datetime('now')))`,
  `CREATE TABLE IF NOT EXISTS forum_posts (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    parent_id TEXT,
    text TEXT NOT NULL,
    is_hidden INTEGER DEFAULT 0,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS login_throttle (
    ip_hash TEXT PRIMARY KEY,
    n INTEGER NOT NULL DEFAULT 0,
    since INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS profile_likes (
    target_key TEXT NOT NULL,
    from_session TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (target_key, from_session)
  )`,
  `CREATE TABLE IF NOT EXISTS friendships (
    requester TEXT NOT NULL,
    addressee TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL,
    PRIMARY KEY (requester, addressee)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_friendships_addressee ON friendships(addressee)`,
  `CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    to_session TEXT NOT NULL,
    from_name TEXT NOT NULL,
    kind TEXT NOT NULL,
    created_at TEXT NOT NULL,
    is_read INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE INDEX IF NOT EXISTS idx_notif_to ON notifications(to_session, is_read)`,
  `CREATE INDEX IF NOT EXISTS idx_forum_created ON forum_posts(created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_comments_media ON media_comments(media_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_chat_session ON chat_messages(session_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_access_device ON access_ips(device_id)`,
  `CREATE INDEX IF NOT EXISTS idx_access_tokens_status ON access_tokens(status)`,
  `CREATE INDEX IF NOT EXISTS idx_temp_sessions_expires ON temporary_sessions(expires_at)`,
  `CREATE INDEX IF NOT EXISTS idx_media_category ON media_contents(category_id)`,
  `CREATE INDEX IF NOT EXISTS idx_media_type ON media_contents(type)`,
  // --- Rede social (posts estilo feed) ---
  `CREATE TABLE IF NOT EXISTS social_posts (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    text TEXT NOT NULL,
    media_url TEXT,
    media_type TEXT DEFAULT 'none',
    hashtags TEXT DEFAULT '[]',
    likes INTEGER DEFAULT 0,
    comments INTEGER DEFAULT 0,
    is_owner INTEGER DEFAULT 0,
    is_hidden INTEGER DEFAULT 0,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS social_stories (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    media_url TEXT NOT NULL,
    media_type TEXT DEFAULT 'image',
    caption TEXT,
    is_hidden INTEGER DEFAULT 0,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_social_stories_created ON social_stories(created_at)`,
  `CREATE TABLE IF NOT EXISTS social_likes (
    post_id TEXT NOT NULL,
    session_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (post_id, session_id)
  )`,
  `CREATE TABLE IF NOT EXISTS social_comments (
    id TEXT PRIMARY KEY,
    post_id TEXT NOT NULL,
    session_id TEXT NOT NULL,
    text TEXT NOT NULL,
    is_hidden INTEGER DEFAULT 0,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS achievements (
    id TEXT PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    icon TEXT DEFAULT '★',
    min_level INTEGER DEFAULT 1
  )`,
  `CREATE TABLE IF NOT EXISTS user_achievements (
    session_id TEXT NOT NULL,
    achievement_id TEXT NOT NULL,
    highlighted INTEGER DEFAULT 0,
    unlocked_at TEXT NOT NULL,
    PRIMARY KEY (session_id, achievement_id)
  )`,
  `CREATE TABLE IF NOT EXISTS profile_frames (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    css_class TEXT NOT NULL,
    min_level INTEGER DEFAULT 1,
    min_days INTEGER DEFAULT 0
  )`,
  `CREATE INDEX IF NOT EXISTS idx_social_posts_created ON social_posts(created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_social_comments_post ON social_comments(post_id)`,
  // --- Anúncios (feed + AD dos vídeos): campanhas, métricas, reações e comentários ---
  `CREATE TABLE IF NOT EXISTS ad_campaigns (
    id TEXT PRIMARY KEY,
    placement TEXT NOT NULL DEFAULT 'feed',
    name TEXT NOT NULL,
    advertiser TEXT DEFAULT '',
    avatar_url TEXT,
    kind TEXT DEFAULT 'image',
    media_url TEXT,
    text TEXT DEFAULT '',
    cta_label TEXT DEFAULT 'Saiba mais',
    click_url TEXT,
    chance INTEGER DEFAULT 50,
    enabled INTEGER DEFAULT 1,
    starts_at TEXT,
    ends_at TEXT,
    impressions INTEGER DEFAULT 0,
    clicks INTEGER DEFAULT 0,
    likes INTEGER DEFAULT 0,
    comments INTEGER DEFAULT 0,
    shares INTEGER DEFAULT 0,
    saves INTEGER DEFAULT 0,
    completes INTEGER DEFAULT 0,
    skips INTEGER DEFAULT 0,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS ad_reactions (
    ad_id TEXT NOT NULL,
    session_id TEXT NOT NULL,
    type TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (ad_id, session_id, type)
  )`,
  `CREATE TABLE IF NOT EXISTS ad_comments (
    id TEXT PRIMARY KEY,
    ad_id TEXT NOT NULL,
    session_id TEXT NOT NULL,
    text TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_ad_comments_ad ON ad_comments(ad_id)`,
  // --- Agentes IA (VIPFlix) ---

  `CREATE TABLE IF NOT EXISTS agents (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    slug TEXT UNIQUE,
    is_ai INTEGER NOT NULL DEFAULT 1,
    personality TEXT DEFAULT '',
    personality_id TEXT,
    language TEXT DEFAULT '',
    persona TEXT DEFAULT '',
    rules TEXT DEFAULT '',
    system_instructions TEXT DEFAULT '',
    objective TEXT DEFAULT '',
    model TEXT DEFAULT 'gemini-3.5-flash-lite',
    behavior_config TEXT DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','inactive')),
    level INTEGER NOT NULL DEFAULT 1,
    xp INTEGER NOT NULL DEFAULT 0,
    stats TEXT DEFAULT '{}',
    permissions TEXT DEFAULT '[]',
    max_sessions INTEGER DEFAULT 5,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now')),
    last_activity TEXT,
    api_key_id TEXT
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_agents_api_key ON agents(api_key_id) WHERE api_key_id IS NOT NULL`,
  `CREATE TABLE IF NOT EXISTS agent_sessions (
    id TEXT PRIMARY KEY,
    agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    label TEXT,
    status TEXT NOT NULL DEFAULT 'idle' CHECK (status IN ('idle','active','paused','error','rotating')),
    context TEXT DEFAULT '{}',
    last_message_at TEXT,
    error_count INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS agent_activity (
    id TEXT PRIMARY KEY,
    agent_id TEXT NOT NULL,
    session_id TEXT,
    kind TEXT NOT NULL,
    detail TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS agent_jobs (
    id TEXT PRIMARY KEY,
    agent_id TEXT,
    type TEXT NOT NULL,
    payload TEXT DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','running','done','failed','cancelled')),
    attempts INTEGER DEFAULT 0,
    max_attempts INTEGER DEFAULT 3,
    run_after TEXT,
    locked_at TEXT,
    locked_by TEXT,
    last_error TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS gemini_slots (
    id TEXT PRIMARY KEY,
    key_hash TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'ok' CHECK (status IN ('ok','waiting','stabilizing','invalid')),
    model_idx INTEGER DEFAULT 0,
    fails INTEGER DEFAULT 0,
    ok_streak INTEGER DEFAULT 0,
    next_probe_at INTEGER DEFAULT 0,
    last_error TEXT,
    last_kind TEXT,
    last_ok_at INTEGER,
    last_check_at INTEGER,
    last_ms INTEGER,
    uses INTEGER DEFAULT 0,
    updated_at INTEGER DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS agent_memory (
    id TEXT PRIMARY KEY,
    agent_id TEXT NOT NULL,
    session_id TEXT,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE INDEX IF NOT EXISTS idx_agents_status ON agents(status)`,
  `CREATE INDEX IF NOT EXISTS idx_agent_sessions_agent ON agent_sessions(agent_id, status)`,
  `CREATE INDEX IF NOT EXISTS idx_agent_jobs_status ON agent_jobs(status, run_after)`,
  `CREATE INDEX IF NOT EXISTS idx_agent_activity_agent ON agent_activity(agent_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_gemini_slots_status ON gemini_slots(status)`,
  `CREATE TABLE IF NOT EXISTS personalities (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    tone TEXT DEFAULT '',
    language_style TEXT DEFAULT '',
    rules TEXT DEFAULT '',
    system_snippet TEXT DEFAULT '',
    is_active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE INDEX IF NOT EXISTS idx_personalities_active ON personalities(is_active)`,
  `CREATE TABLE IF NOT EXISTS agent_accounts (
    id TEXT PRIMARY KEY,
    agent_id TEXT NOT NULL,
    session_id TEXT NOT NULL UNIQUE,
    persona TEXT DEFAULT '',
    auto_reply INTEGER NOT NULL DEFAULT 1,
    replies INTEGER NOT NULL DEFAULT 0,
    last_reply_at TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    rotating INTEGER NOT NULL DEFAULT 0,
    rot_online INTEGER NOT NULL DEFAULT 0,
    rot_next_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_agent_accounts_agent ON agent_accounts(agent_id)`,
  `CREATE TABLE IF NOT EXISTS app_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts TEXT NOT NULL,
    level TEXT NOT NULL DEFAULT 'info',
    source TEXT NOT NULL DEFAULT 'client',
    kind TEXT NOT NULL DEFAULT 'event',
    path TEXT,
    message TEXT,
    detail TEXT,
    session TEXT,
    ms INTEGER
  )`,
  `CREATE INDEX IF NOT EXISTS idx_app_logs_ts ON app_logs(ts)`,
  `CREATE INDEX IF NOT EXISTS idx_app_logs_kind ON app_logs(kind, level)`,
  `CREATE TABLE IF NOT EXISTS app_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL,
    ref TEXT NOT NULL,
    at TEXT NOT NULL,
    title TEXT,
    data TEXT NOT NULL,
    UNIQUE(kind, ref)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_app_reports_kind ON app_reports(kind, id)`,
];

/** Divide por vírgulas fora de parênteses/aspas. */
function splitTop(body: string): string[] {
  const out: string[] = [];
  let depth = 0, q = "", cur = "";
  for (const ch of body) {
    if (q) { cur += ch; if (ch === q) q = ""; continue; }
    if (ch === "'" || ch === '"') { q = ch; cur += ch; continue; }
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) { out.push(cur.trim()); cur = ""; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** Definição de coluna segura para ALTER TABLE ADD COLUMN (sem PK/UNIQUE/FK/CHECK, sem default dinâmico). */
function addableDef(def: string): string {
  let d = def
    .replace(/\bPRIMARY KEY\b/gi, "")
    .replace(/\bUNIQUE\b/gi, "")
    .replace(/\bREFERENCES\s+\w+\s*\([^)]*\)(\s+ON\s+(DELETE|UPDATE)\s+(CASCADE|SET NULL|RESTRICT|NO ACTION))*/gi, "")
    .replace(/\bCHECK\s*\((?:[^()]|\([^()]*\))*\)/gi, "");
  d = d.replace(/\bDEFAULT\s*\((?:[^()]|\([^()]*\))*\)/gi, ""); // DEFAULT (datetime('now')) não é aceito em ADD COLUMN
  if (!/\bDEFAULT\b/i.test(d)) d = d.replace(/\bNOT NULL\b/gi, "");
  return d.replace(/\s+/g, " ").trim();
}

/**
 * Migração automática: compara cada CREATE TABLE do código com o banco real e adiciona as colunas que faltam.
 * Assim, um D1 criado por versão antiga (ex.: agents sem personality_id) é atualizado sozinho no deploy.
 */
async function migrateColumns(db: D1Db): Promise<boolean> {
  let ok = true;
  const tables = SCHEMA.map((sql) => {
    const m = sql.match(/CREATE TABLE IF NOT EXISTS\s+(\w+)\s*\(([\s\S]*)\)\s*$/i);
    if (!m) return null;
    const cols = splitTop(m[2])
      .filter((p) => !/^(PRIMARY|UNIQUE|FOREIGN|CHECK|CONSTRAINT)\b/i.test(p))
      .map((p) => ({ name: p.split(/\s+/)[0].replace(/["`\[\]]/g, ""), def: p }));
    return { name: m[1], cols };
  }).filter((t): t is { name: string; cols: { name: string; def: string }[] } => !!t);
  let infos: { results?: { name: string }[] }[] = [];
  try {
    infos = (await db.batch(tables.map((t) => db.prepare(`PRAGMA table_info(${t.name})`)))) as { results?: { name: string }[] }[];
  } catch {
    // Se o lote falhar, consulta tabela por tabela (senão nenhuma coluna seria migrada).
    for (const t of tables) {
      try {
        infos.push((await db.prepare(`PRAGMA table_info(${t.name})`).all()) as { results?: { name: string }[] });
      } catch {
        infos.push({});
        ok = false;
      }
    }
  }
  for (let i = 0; i < tables.length; i++) {
    const have = new Set((infos[i]?.results || []).map((r) => r.name.toLowerCase()));
    if (!have.size) continue; // tabela inexistente (será criada)
    for (const c of tables[i].cols) {
      if (have.has(c.name.toLowerCase())) continue;
      try {
        await db.prepare(`ALTER TABLE ${tables[i].name} ADD COLUMN ${addableDef(c.def)}`).run();
      } catch {
        ok = false; // segue: colunas restantes ainda são tentadas
      }
    }
  }
  // Índices dependem das colunas novas: recria os que falharam antes.
  for (const s of SCHEMA) {
    if (/^CREATE (UNIQUE )?INDEX/i.test(s)) {
      try { await db.prepare(s).run(); } catch { /* já existe */ }
    }
  }
  return ok;
}

let ready: Promise<void> | null = null;

/** Impressão digital do esquema: muda sozinha quando SCHEMA muda. Suba o prefixo ao alterar as migrações abaixo. */
const SCHEMA_ID = "1:" + [...SCHEMA.join(";")].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 0);

async function migrateSchema(db: D1Db) {
  // Já migrado: evita dezenas de consultas (~200 ms cada) a cada partida a frio do Worker.
  try {
    const row = (await db.prepare("SELECT v FROM app_kv WHERE k = 'schema_id'").first()) as { v: string } | null;
    if (row?.v === SCHEMA_ID) return;
  } catch {
    /* banco novo */
  }
  let complete = true;
  // "Já existe" é normal; qualquer outra falha impede gravar a marca, para tentar de novo depois.
  const check = (e: unknown) => { if (!/duplicate column|already exists/i.test(String(e))) complete = false; };
  // Cria todas as tabelas; se o lote falhar, tenta uma a uma para uma falha não derrubar o resto.
  try {
    await db.batch(SCHEMA.map((s) => db.prepare(s)));
  } catch {
    for (const s of SCHEMA) {
      try {
        await db.prepare(s).run();
      } catch (e) {
        check(e); /* segue com as demais */
      }
    }
  }
  const ok = await migrateColumns(db);
  // Remove o marcador de histórico artificial criado pela geração antiga de contas System.
  // O progresso dessas contas será reconstruído a partir das interações reais na próxima leitura.
  try {
    await db.prepare("UPDATE user_profiles SET xp = 0, level = 1 WHERE session_id IN (SELECT session_id FROM media_views WHERE media_id = 'sb:historico')").run();
    await db.prepare("DELETE FROM media_views WHERE media_id = 'sb:historico'").run();
  } catch (e) {
    check(e);
  }
  // Migração: nome de usuário único (chave em minúsculas). Ignora se a coluna já existir.
  try {
    await db.prepare("ALTER TABLE user_profiles ADD COLUMN name_key TEXT").run();
  } catch (e) {
    check(e); /* coluna já existe */
  }
  // Migração: foto de perfil do usuário.
  try {
    await db.prepare("ALTER TABLE user_profiles ADD COLUMN avatar_url TEXT").run();
  } catch (e) {
    check(e); /* coluna já existe */
  }
  // Migração: senha (hash PBKDF2) e presença online do usuário.
  for (const col of ["pass_hash TEXT", "pass_salt TEXT", "last_seen TEXT", "away INTEGER DEFAULT 0", "chat_at TEXT", "verified INTEGER DEFAULT 0"]) {
    try {
      await db.prepare(`ALTER TABLE user_profiles ADD COLUMN ${col}`).run();
    } catch (e) {
      check(e); /* coluna já existe */
    }
  }
  // Migração: #tags da mídia (texto separado por espaço). Ignora se a coluna já existir.
  try {
    await db.prepare("ALTER TABLE media_contents ADD COLUMN tags TEXT").run();
  } catch (e) {
    check(e); /* coluna já existe */
  }
  try {
    await db.prepare("ALTER TABLE checklist_cards ADD COLUMN link_url TEXT").run();
  } catch (e) {
    check(e); /* coluna já existe */
  }
  for (const col of ["bio TEXT", "banner_url TEXT", "frame_id TEXT", "level INTEGER DEFAULT 1", "xp INTEGER DEFAULT 0"]) {
    try {
      await db.prepare(`ALTER TABLE user_profiles ADD COLUMN ${col}`).run();
    } catch (e) {
      check(e); /* já existe */
    }
  }
  for (const idx of [
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_name_key ON user_profiles(name_key) WHERE name_key IS NOT NULL",
    "CREATE INDEX IF NOT EXISTS idx_likes_media ON media_likes(media_id)",
    "CREATE INDEX IF NOT EXISTS idx_views_media ON media_views(media_id)",
  ]) {
    try {
      await db.prepare(idx).run();
    } catch (e) {
      check(e); /* índice já existe ou será criado no próximo acesso */
    }
  }
  if (ok && complete) {
    try {
      await db.prepare("INSERT OR REPLACE INTO app_kv (k, v) VALUES ('schema_id', ?)").bind(SCHEMA_ID).run();
    } catch (e) {
      check(e); /* tenta de novo no próximo acesso */
    }
  }
}

async function init(db: D1Db) {
  await migrateSchema(db);
  // Se o administrador executou o reset total, não recria conteúdo inicial automaticamente.
  const resetState = await db.prepare("SELECT v FROM app_kv WHERE k = 'system_reset_complete'").first<{ v: string }>();
  if (resetState?.v === "1") return;
  // Contas System criadas antes sem name_key ficavam invisíveis (DM/comunidade): preenche a chave.
  try {
    await db.prepare("UPDATE OR IGNORE user_profiles SET name_key = lower(name) WHERE name_key IS NULL AND source = 'system' AND name IS NOT NULL AND trim(name) <> ''").run();
  } catch {
    /* tenta de novo no próximo acesso */
  }
  // Agente padrão vazio e vínculo com o chat de suporte; dados existentes não são redefinidos.
  try {
    const { DEFAULT_AGENT: d } = await import("./default-training");
    await db
      .prepare(
        `INSERT OR IGNORE INTO agents (id, name, slug, is_ai, personality, system_instructions, objective, model, behavior_config, status, level, xp, stats, permissions, max_sessions, created_at, updated_at)
         VALUES (?, ?, ?, 1, ?, ?, ?, ?, '{}', 'active', 1, 0, '{}', '[]', 5, ?, ?)`
      )
      .bind(d.id, d.name, d.slug, d.personality, d.system_instructions, d.objective, d.model, new Date().toISOString(), new Date().toISOString())
      .run();
    await db.prepare("INSERT OR IGNORE INTO app_kv (k, v) VALUES ('support_agent_id', ?)").bind(d.id).run();
    // Não executa limpeza automática: agentes, contas vinculadas e treinamentos existentes são preservados.
  } catch {
    /* tenta de novo no próximo acesso */
  }
  // Dados iniciais (só se ainda não existirem)
  await db
    .prepare(
      `INSERT INTO site_settings (id, profile_name, profile_bio)
       SELECT ?, 'VIPFlix', 'Conteúdo exclusivo • Prévia especial de 5 minutos ✨'
       WHERE NOT EXISTS (SELECT 1 FROM site_settings)`
    )
    .bind(crypto.randomUUID())
    .run();
  await db
    .prepare(
      `INSERT INTO landing_buttons (id, title, url, icon, is_special, position, is_active)
       SELECT ?, 'PRÉVIAS', NULL, 'play', 1, 0, 1
       WHERE NOT EXISTS (SELECT 1 FROM landing_buttons WHERE is_special = 1)`
    )
    .bind(crypto.randomUUID())
    .run();
  for (const [id, label, days, price, pos] of [
    ["p30", "30 Dias", 30, 5, 1],
    ["p90", "90 Dias", 90, 15, 2],
    ["perm", "Permanente", null, 30, 3],
  ] as [string, string, number | null, number, number][]) {
    await db
      .prepare("INSERT OR IGNORE INTO plans (id, label, days, price, discount_percent, is_active, position) VALUES (?, ?, ?, ?, 0, 1, ?)")
      .bind(id, label, days, price, pos)
      .run();
  }
}

async function getEnv(): Promise<Env> {
  const { env } = await getCloudflareContext({ async: true });
  return env as unknown as Env;
}

/** Banco D1 pronto para uso (cria as tabelas automaticamente na primeira chamada). */
export async function getDB(): Promise<D1Db> {
  const { DB } = await getEnv();
  if (!DB) throw new Error("Banco D1 não configurado (binding DB)");
  if (!ready) {
    ready = init(DB).catch((e) => {
      ready = null;
      throw e;
    });
  }
  await ready;
  return DB;
}

/** Telemetria do banco: registra consultas lentas (>400 ms) e falhas em app_logs (nunca derruba a consulta). */
let lastDbLog = 0;
async function dbTrace(db: D1Db, sql: string, ms: number, err?: unknown) {
  if (/app_logs/i.test(sql)) return;
  const now = Date.now();
  if (!err && ms < 400) return;
  if (now - lastDbLog < 300) return; // freio: no máx. ~3 registros/s
  lastDbLog = now;
  try {
    await db
      .prepare("INSERT INTO app_logs (ts, level, source, kind, path, message, detail, ms) VALUES (?, ?, 'server', 'db', NULL, ?, ?, ?)")
      .bind(
        new Date().toISOString(),
        err ? "error" : "warn",
        err ? "consulta falhou" : "consulta lenta",
        (sql.replace(/\s+/g, " ").slice(0, 300) + (err ? " :: " + (err instanceof Error ? err.message : String(err)).slice(0, 300) : "")).slice(0, 1500),
        Math.round(ms)
      )
      .run();
  } catch {
    /* telemetria é best-effort */
  }
}

export async function queryAll<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T[]> {
  const db = await getDB();
  const t0 = Date.now();
  try {
    const r = await db.prepare(sql).bind(...params).all<T>();
    void dbTrace(db, sql, Date.now() - t0);
    return r.results || [];
  } catch (e) {
    void dbTrace(db, sql, Date.now() - t0, e);
    throw e;
  }
}

export async function queryFirst<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T | null> {
  const db = await getDB();
  const t0 = Date.now();
  try {
    const r = await db.prepare(sql).bind(...params).first<T>();
    void dbTrace(db, sql, Date.now() - t0);
    return r;
  } catch (e) {
    void dbTrace(db, sql, Date.now() - t0, e);
    throw e;
  }
}

export async function exec(sql: string, ...params: unknown[]): Promise<void> {
  const db = await getDB();
  const t0 = Date.now();
  try {
    await db.prepare(sql).bind(...params).run();
    void dbTrace(db, sql, Date.now() - t0);
  } catch (e) {
    void dbTrace(db, sql, Date.now() - t0, e);
    throw e;
  }
}

/** Executa uma escrita e retorna quantas linhas foram realmente alteradas. */
export async function execChanges(sql: string, ...params: unknown[]): Promise<number> {
  const db = await getDB();
  const t0 = Date.now();
  try {
    const result = await db.prepare(sql).bind(...params).run() as { meta?: { changes?: number } };
    void dbTrace(db, sql, Date.now() - t0);
    return Number(result.meta?.changes ?? 0);
  } catch (e) {
    void dbTrace(db, sql, Date.now() - t0, e);
    throw e;
  }
}

const BOOL_KEYS = ["is_active", "is_featured", "is_special", "is_hidden"];

/** Converte 0/1 do SQLite em booleanos para a API. */
export function withBools<T extends Record<string, unknown>>(row: T): T {
  const out: Record<string, unknown> = { ...row };
  for (const k of BOOL_KEYS) if (k in out) out[k] = !!out[k];
  return out as T;
}

/** UPDATE dinâmico apenas nos campos permitidos. Retorna false se não havia o que alterar. */
export async function updateById(
  table: string,
  id: string,
  body: Record<string, unknown>,
  allowed: string[]
): Promise<boolean> {
  const sets: string[] = [];
  const vals: unknown[] = [];
  for (const k of allowed) {
    if (body[k] === undefined) continue;
    sets.push(`${k} = ?`);
    vals.push(BOOL_KEYS.includes(k) ? (body[k] ? 1 : 0) : body[k]);
  }
  if (!sets.length) return false;
  await exec(`UPDATE ${table} SET ${sets.join(", ")} WHERE id = ?`, ...vals, id);
  return true;
}

export function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "") || "cat"
  );
}
