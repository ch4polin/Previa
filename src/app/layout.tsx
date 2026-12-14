import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { preload } from "react-dom";
import ScreenGuard from "@/components/effects/ScreenGuard";
import ClientLogger from "@/components/effects/ClientLogger";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "VIPFlix — Seu espaço privado de entretenimento",
  description: "VIPFlix é uma plataforma privada com prévias, conteúdo selecionado, perfis e experiências exclusivas.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0a0a0a",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Recursos críticos pedidos já no HTML (antes do JS): logos e conexão com a API
  preload("/logo.png", { as: "image", fetchPriority: "high" });
  preload("/logo-vp.png", { as: "image", fetchPriority: "high" });
  return (
    <html
      lang="pt-BR"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-[#0a0a0a] text-white">
        {children}
        <ScreenGuard />
        <ClientLogger />
      </body>
    </html>
  );
}
