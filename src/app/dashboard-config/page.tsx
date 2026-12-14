"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function DashboardConfigRedirect() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/config");
  }, [router]);
  return (
    <div className="min-h-screen bg-black text-zinc-400 flex items-center justify-center text-sm">
      Redirecionando para /config…
    </div>
  );
}
