-- VIPFlix Database Schema
-- Execute no SQL Editor do Supabase

-- Enable extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Site settings (landing page configuration)
CREATE TABLE IF NOT EXISTS site_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_name TEXT NOT NULL DEFAULT 'VIPFlix',
  profile_bio TEXT DEFAULT '',
  profile_photo_url TEXT,
  background_url TEXT,
  theme_id TEXT DEFAULT 'pink-luxury',
  custom_colors JSONB DEFAULT '{}',
  effects JSONB DEFAULT '{
    "floatingHearts": true,
    "animatedSquares": false,
    "animatedGradient": true,
    "luminousParticles": true,
    "sparkles": true,
    "neonEffect": true,
    "customBackground": false
  }',
  social_links JSONB DEFAULT '[]',
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Theme presets
CREATE TABLE IF NOT EXISTS theme_presets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  colors JSONB NOT NULL,
  is_default BOOLEAN DEFAULT false
);

-- Landing buttons
CREATE TABLE IF NOT EXISTS landing_buttons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  url TEXT,
  icon TEXT DEFAULT 'link',
  color TEXT DEFAULT '#ff2d95',
  style TEXT DEFAULT 'solid',
  animation TEXT DEFAULT 'none',
  position INTEGER DEFAULT 0,
  is_special BOOLEAN DEFAULT false, -- for PRÉVIAS button
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Access tokens (temporary credentials)
CREATE TABLE IF NOT EXISTS access_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash TEXT NOT NULL UNIQUE,
  plain_token TEXT, -- only for admin view, optional
  status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'used', 'expired', 'revoked')),
  duration_seconds INTEGER NOT NULL DEFAULT 300, -- 5 minutes
  created_at TIMESTAMPTZ DEFAULT NOW(),
  used_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  created_by TEXT DEFAULT 'system',
  metadata JSONB DEFAULT '{}'
);

CREATE INDEX idx_access_tokens_hash ON access_tokens(token_hash);
CREATE INDEX idx_access_tokens_status ON access_tokens(status);

-- Temporary users / sessions
CREATE TABLE IF NOT EXISTS temporary_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token_id UUID REFERENCES access_tokens(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL UNIQUE,
  visitor_fingerprint TEXT,
  photo_url TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'expired', 'blocked')),
  tutorial_progress JSONB DEFAULT '{}',
  current_step INTEGER DEFAULT 0,
  started_at TIMESTAMPTZ DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  last_activity TIMESTAMPTZ DEFAULT NOW(),
  actions_log JSONB DEFAULT '[]'
);

CREATE INDEX idx_temp_sessions_session_id ON temporary_sessions(session_id);
CREATE INDEX idx_temp_sessions_expires ON temporary_sessions(expires_at);

-- Tutorial steps (configurable)
CREATE TABLE IF NOT EXISTS tutorial_steps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  step_number INTEGER NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  image_url TEXT,
  allow_photo_upload BOOLEAN DEFAULT false,
  is_required BOOLEAN DEFAULT true,
  is_active BOOLEAN DEFAULT true,
  completion_message TEXT,
  support_messages JSONB DEFAULT '[]',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Tutorial progress per session
CREATE TABLE IF NOT EXISTS tutorial_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID REFERENCES temporary_sessions(id) ON DELETE CASCADE,
  step_id UUID REFERENCES tutorial_steps(id) ON DELETE CASCADE,
  completed BOOLEAN DEFAULT false,
  photo_uploaded TEXT,
  completed_at TIMESTAMPTZ,
  UNIQUE(session_id, step_id)
);

-- Support messages
CREATE TABLE IF NOT EXISTS support_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  step_id UUID REFERENCES tutorial_steps(id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  image_url TEXT,
  order_index INTEGER DEFAULT 0
);

-- Content categories
CREATE TABLE IF NOT EXISTS content_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  description TEXT,
  cover_url TEXT,
  position INTEGER DEFAULT 0,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Media contents (videos + photos)
CREATE TABLE IF NOT EXISTS media_contents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT,
  type TEXT NOT NULL CHECK (type IN ('video', 'photo')),
  file_url TEXT NOT NULL,
  cover_url TEXT,
  thumbnail_url TEXT,
  category_id UUID REFERENCES content_categories(id) ON DELETE SET NULL,
  position INTEGER DEFAULT 0,
  is_active BOOLEAN DEFAULT true,
  is_featured BOOLEAN DEFAULT false,
  published_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_media_category ON media_contents(category_id);
CREATE INDEX idx_media_type ON media_contents(type);

-- Seed default themes
INSERT INTO theme_presets (id, name, colors, is_default) VALUES
('pink-luxury', 'Pink Luxury', '{"primary":"#ff2d95","secondary":"#c026d3","accent":"#f472b6","bg":"#0a0a0a","card":"rgba(255,45,149,0.08)"}', true),
('dark-romance', 'Dark Romance', '{"primary":"#e11d48","secondary":"#9f1239","accent":"#fb7185","bg":"#0c0a09","card":"rgba(225,29,72,0.08)"}', false),
('neon-pink', 'Neon Pink', '{"primary":"#ff00aa","secondary":"#ff00ff","accent":"#ff66cc","bg":"#000000","card":"rgba(255,0,170,0.1)"}', false),
('purple-dream', 'Purple Dream', '{"primary":"#a855f7","secondary":"#7c3aed","accent":"#c084fc","bg":"#0f0a1a","card":"rgba(168,85,247,0.08)"}', false),
('black-diamond', 'Black Diamond', '{"primary":"#e5e5e5","secondary":"#a3a3a3","accent":"#f5f5f5","bg":"#000000","card":"rgba(255,255,255,0.05)"}', false),
('soft-pink', 'Soft Pink', '{"primary":"#f9a8d4","secondary":"#f472b6","accent":"#fbcfe8","bg":"#1a0a12","card":"rgba(249,168,212,0.08)"}', false),
('rose-gold', 'Rose Gold', '{"primary":"#e11d48","secondary":"#be123c","accent":"#fda4af","bg":"#0c0a09","card":"rgba(225,29,72,0.07)"}', false),
('heart-glow', 'Heart Glow', '{"primary":"#ff2d95","secondary":"#ec4899","accent":"#f9a8d4","bg":"#0a0a0a","card":"rgba(255,45,149,0.1)"}', false),
('midnight', 'Midnight', '{"primary":"#818cf8","secondary":"#6366f1","accent":"#a5b4fc","bg":"#020617","card":"rgba(129,140,248,0.08)"}', false),
('glamour', 'Glamour', '{"primary":"#f43f5e","secondary":"#e11d48","accent":"#fb7185","bg":"#0a0a0a","card":"rgba(244,63,94,0.09)"}', false)
ON CONFLICT (id) DO NOTHING;

-- Default site settings
INSERT INTO site_settings (profile_name, profile_bio) 
SELECT 'VIPFlix', 'Conteúdo exclusivo e prévias especiais ✨'
WHERE NOT EXISTS (SELECT 1 FROM site_settings);

-- Default PRÉVIAS button
INSERT INTO landing_buttons (title, url, icon, color, is_special, position, is_active)
SELECT 'PRÉVIAS', '/api/tokens/create', 'play', '#ff2d95', true, 0, true
WHERE NOT EXISTS (SELECT 1 FROM landing_buttons WHERE is_special = true);

-- Default tutorial steps
INSERT INTO tutorial_steps (step_number, title, message, allow_photo_upload, is_required, is_active) VALUES
(1, 'Adicione sua foto', 'Escolha uma foto para personalizar seu perfil temporário.', true, true, true),
(2, 'Confirme as informações', 'Confira as informações apresentadas e confirme para continuar.', false, true, true),
(3, 'Acesse os botões disponíveis', 'Escolha o botão desejado para continuar e liberar o conteúdo.', false, true, true)
ON CONFLICT DO NOTHING;

-- RLS Policies (basic - adjust as needed)
ALTER TABLE site_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE landing_buttons ENABLE ROW LEVEL SECURITY;
ALTER TABLE access_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE temporary_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE tutorial_steps ENABLE ROW LEVEL SECURITY;
ALTER TABLE content_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE media_contents ENABLE ROW LEVEL SECURITY;

-- Public read for landing
CREATE POLICY "Public can read site_settings" ON site_settings FOR SELECT USING (true);
CREATE POLICY "Public can read landing_buttons" ON landing_buttons FOR SELECT USING (is_active = true);
CREATE POLICY "Public can read tutorial_steps" ON tutorial_steps FOR SELECT USING (is_active = true);
CREATE POLICY "Public can read active categories" ON content_categories FOR SELECT USING (is_active = true);
CREATE POLICY "Public can read active media" ON media_contents FOR SELECT USING (is_active = true);

-- Service role will bypass RLS for admin operations
