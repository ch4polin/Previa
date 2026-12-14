import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "VIPFlix — Vídeo",
  robots: { index: false, follow: false },
};

export default function ShareLayout({ children }: { children: React.ReactNode }) {
  return <div className="app-tech min-h-dvh">{children}</div>;
}
