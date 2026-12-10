/* eslint-disable @next/next/no-img-element */

import { assetUrl } from "@/lib/api";

const palettes = [
  ["#1f4d3f", "#e3a447"],
  ["#5b2333", "#f2c14e"],
  ["#22343c", "#e9d8a6"],
  ["#3d2c5e", "#f4a259"],
  ["#161512", "#d38b22"],
  ["#6b3e26", "#ffe5b4"],
];

type Props = {
  title: string;
  author: string;
  coverUrl: string;
  id: number;
  className?: string;
  /** Small thumbnails: placeholder shows no text. */
  compact?: boolean;
  priority?: boolean;
};

// Shows the uploaded cover, or a typeset placeholder cover when there isn't one.
export default function BookCover({ title, author, coverUrl, id, className = "", compact = false, priority = false }: Props) {
  const frame = `relative aspect-[2/3] w-full overflow-hidden rounded-md shadow-book ${className}`;
  if (coverUrl) {
    return (
      <div className={`${frame} bg-ink-100`}>
        <img
          src={assetUrl(coverUrl)}
          alt={`Cover of ${title}`}
          className="h-full w-full object-cover"
          loading={priority ? "eager" : "lazy"}
          decoding="async"
        />
        {/* subtle spine highlight so flat covers read as books */}
        <div className="pointer-events-none absolute inset-y-0 left-0 w-3 bg-gradient-to-r from-black/20 via-white/10 to-transparent" />
      </div>
    );
  }
  const [bg, accent] = palettes[id % palettes.length];
  return (
    <div
      className={`${frame} flex flex-col justify-between ${compact ? "p-2" : "p-[9%]"}`}
      style={{ background: `linear-gradient(155deg, ${bg} 0%, ${bg} 55%, #000 140%)` }}
      role="img"
      aria-label={`Cover of ${title}`}
    >
      <div className="pointer-events-none absolute inset-y-0 left-0 w-3 bg-gradient-to-r from-black/30 to-transparent" />
      <div className="h-1 w-1/4 rounded-full" style={{ background: accent }} />
      {!compact && (
        <div className="relative">
          <p className="font-serif text-[clamp(0.95rem,2.2vw,1.35rem)] font-bold leading-tight text-white line-clamp-4">{title}</p>
          <p className="mt-2 text-[10px] font-semibold uppercase tracking-[0.15em] line-clamp-2" style={{ color: accent }}>
            {author}
          </p>
        </div>
      )}
    </div>
  );
}
