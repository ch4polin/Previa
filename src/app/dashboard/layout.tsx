import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "VIPFlix — Área privada",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#07080b",
  viewportFit: "cover",
};

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return children;
}
