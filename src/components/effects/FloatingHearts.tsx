"use client";

import { useEffect, useState } from "react";

export default function FloatingHearts({ count = 12, contained = false }: { count?: number; contained?: boolean }) {
  const [hearts, setHearts] = useState<
    { id: number; left: number; top: number; delay: number; size: number; duration: number }[]
  >([]);

  useEffect(() => {
    const items = Array.from({ length: count }).map((_, i) => ({
      id: i,
      left: Math.random() * 100,
      top: Math.random() * 100,
      delay: Math.random() * 5,
      size: 10 + Math.random() * 18,
      duration: 4 + Math.random() * 4,
    }));
    setHearts(items);
  }, [count]);

  return (
    <div
      className={
        contained
          ? "pointer-events-none absolute -inset-x-6 -inset-y-8 z-0"
          : "pointer-events-none fixed inset-0 overflow-hidden z-0"
      }
    >
      {hearts.map((h) => (
        <div
          key={h.id}
          className="absolute text-pink-500/40 animate-float-heart"
          style={{
            left: `${h.left}%`,
            ...(contained ? { top: `${h.top}%` } : { bottom: "-40px" }),
            fontSize: `${h.size}px`,
            animationDelay: `${h.delay}s`,
            animationDuration: `${h.duration}s`,
          }}
        >
          ♥
        </div>
      ))}
    </div>
  );
}
