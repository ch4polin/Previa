"use client";

/** Foto de perfil; sem foto (ou se falhar) mostra um ícone SVG de usuário. */
export default function Avatar({ src, className = "w-10 h-10" }: { src?: string | null; className?: string }) {
  return (
    <span className={`relative block shrink-0 overflow-hidden rounded-full bg-zinc-700 ${className}`}>
      <svg viewBox="0 0 40 40" className="absolute inset-0 w-full h-full" aria-hidden="true">
        <rect width="40" height="40" fill="#3f3f46" />
        <circle cx="20" cy="15" r="7" fill="#d4d4d8" />
        <path d="M6 40c0-8.5 6.3-14 14-14s14 5.5 14 14z" fill="#d4d4d8" />
      </svg>
      {src && (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={src} src={src} alt="" loading="lazy" decoding="async" className="relative w-full h-full object-cover" onError={(e) => (e.currentTarget.style.display = "none")} />
      )}
    </span>
  );
}
