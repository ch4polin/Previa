import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Painel — VIPFlix",
  robots: { index: false, follow: false },
};

// Painel em tema minimalista (grafite + índigo): só a landing permanece rosa.
export default function ConfigLayout({ children }: { children: React.ReactNode }) {
  return <div className="app-tech min-h-dvh">{children}</div>;
}
