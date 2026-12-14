"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

interface ProfileCardProps {
  name: string;
  photoUrl?: string | null;
  className?: string;
}

export default function ProfileCard({ name, photoUrl, className }: ProfileCardProps) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [photoUrl]);
  const initial = (name || "V").charAt(0).toUpperCase();
  return (
    <div className={cn("flex flex-col items-center text-center gap-4", className)}>
      <div className="relative">
        <div className="relative p-[3px] rounded-full bg-gradient-to-br from-pink-400 via-pink-500 to-fuchsia-600">
          <div className="w-20 h-20 rounded-full overflow-hidden border-[3px] border-[#0a0a0a] bg-[#0a0a0a]">
            {photoUrl && !failed ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={photoUrl}
                src={photoUrl}
                alt=""
                width={80}
                height={80}
                referrerPolicy="no-referrer"
                onError={() => setFailed(true)}
                className="object-cover w-full h-full"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-pink-500 to-purple-600 flex items-center justify-center text-3xl font-bold">
                {initial}
              </div>
            )}
          </div>
        </div>
      </div>
      <div>
        {name && <h1 className="text-lg font-semibold tracking-tight">{name}</h1>}
      </div>
    </div>
  );
}
