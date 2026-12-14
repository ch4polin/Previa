export interface SiteSettings {
  id: string;
  profile_name: string;
  profile_bio: string;
  profile_photo_url: string | null;
  background_url: string | null;
  theme_id: string;
  custom_colors: Record<string, string>;
  effects: {
    floatingHearts: boolean;
    animatedSquares: boolean;
    animatedGradient: boolean;
    luminousParticles: boolean;
    sparkles: boolean;
    neonEffect: boolean;
    customBackground: boolean;
  };
  social_links: { platform: string; url: string }[];
  updated_at: string;
}

export interface LandingButton {
  id: string;
  title: string;
  url: string | null;
  icon: string;
  color: string;
  style: string;
  animation: string;
  position: number;
  is_special: boolean;
  is_active: boolean;
}

export interface AccessToken {
  id: string;
  token_hash: string;
  plain_token?: string;
  status: "available" | "used" | "expired" | "revoked";
  duration_seconds: number;
  created_at: string;
  used_at: string | null;
  expires_at: string | null;
  created_by: string;
}

export interface TemporarySession {
  id: string;
  token_id: string;
  session_id: string;
  visitor_fingerprint: string | null;
  photo_url: string | null;
  status: "active" | "completed" | "expired" | "blocked";
  tutorial_progress: Record<string, any>;
  current_step: number;
  started_at: string;
  expires_at: string;
  last_activity: string;
  actions_log: any[];
}

export interface TutorialStep {
  id: string;
  step_number: number;
  title: string;
  message: string;
  image_url: string | null;
  allow_photo_upload: boolean;
  is_required: boolean;
  is_active: boolean;
  completion_message: string | null;
  support_messages: any[];
}

export interface ContentCategory {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  cover_url: string | null;
  position: number;
  is_active: boolean;
}

export interface MediaContent {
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
  published_at: string;
}
