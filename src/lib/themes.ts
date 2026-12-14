export type ThemeId =
  | "pink-luxury"
  | "dark-romance"
  | "neon-pink"
  | "purple-dream"
  | "black-diamond"
  | "soft-pink"
  | "rose-gold"
  | "heart-glow"
  | "midnight"
  | "glamour";

export interface ThemeColors {
  primary: string;
  secondary: string;
  accent: string;
  bg: string;
  card: string;
}

export const THEMES: Record<ThemeId, { name: string; colors: ThemeColors }> = {
  "pink-luxury": {
    name: "Pink Luxury",
    colors: {
      primary: "#ff2d95",
      secondary: "#c026d3",
      accent: "#f472b6",
      bg: "#0a0a0a",
      card: "rgba(255,45,149,0.08)",
    },
  },
  "dark-romance": {
    name: "Dark Romance",
    colors: {
      primary: "#e11d48",
      secondary: "#9f1239",
      accent: "#fb7185",
      bg: "#0c0a09",
      card: "rgba(225,29,72,0.08)",
    },
  },
  "neon-pink": {
    name: "Neon Pink",
    colors: {
      primary: "#ff00aa",
      secondary: "#ff00ff",
      accent: "#ff66cc",
      bg: "#000000",
      card: "rgba(255,0,170,0.1)",
    },
  },
  "purple-dream": {
    name: "Purple Dream",
    colors: {
      primary: "#a855f7",
      secondary: "#7c3aed",
      accent: "#c084fc",
      bg: "#0f0a1a",
      card: "rgba(168,85,247,0.08)",
    },
  },
  "black-diamond": {
    name: "Black Diamond",
    colors: {
      primary: "#e5e5e5",
      secondary: "#a3a3a3",
      accent: "#f5f5f5",
      bg: "#000000",
      card: "rgba(255,255,255,0.05)",
    },
  },
  "soft-pink": {
    name: "Soft Pink",
    colors: {
      primary: "#f9a8d4",
      secondary: "#f472b6",
      accent: "#fbcfe8",
      bg: "#1a0a12",
      card: "rgba(249,168,212,0.08)",
    },
  },
  "rose-gold": {
    name: "Rose Gold",
    colors: {
      primary: "#e11d48",
      secondary: "#be123c",
      accent: "#fda4af",
      bg: "#0c0a09",
      card: "rgba(225,29,72,0.07)",
    },
  },
  "heart-glow": {
    name: "Heart Glow",
    colors: {
      primary: "#ff2d95",
      secondary: "#ec4899",
      accent: "#f9a8d4",
      bg: "#0a0a0a",
      card: "rgba(255,45,149,0.1)",
    },
  },
  midnight: {
    name: "Midnight",
    colors: {
      primary: "#818cf8",
      secondary: "#6366f1",
      accent: "#a5b4fc",
      bg: "#020617",
      card: "rgba(129,140,248,0.08)",
    },
  },
  glamour: {
    name: "Glamour",
    colors: {
      primary: "#f43f5e",
      secondary: "#e11d48",
      accent: "#fb7185",
      bg: "#0a0a0a",
      card: "rgba(244,63,94,0.09)",
    },
  },
};

export const THEME_LIST = Object.entries(THEMES).map(([id, t]) => ({
  id: id as ThemeId,
  ...t,
}));
