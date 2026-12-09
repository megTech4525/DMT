/* eslint-disable @next/next/no-img-element */
import { unsplashSrcSet, unsplashUrl } from "@/lib/images";

type Props = {
  id: string;
  alt: string;
  /** width / height, used to crop on Unsplash's side */
  aspect?: number;
  sizes?: string;
  className?: string;
  priority?: boolean;
};

// Responsive Unsplash image: the browser downloads only the size it needs.
export default function Photo({ id, alt, aspect, sizes = "100vw", className = "", priority = false }: Props) {
  return (
    <img
      src={unsplashUrl(id, 1080, aspect ? Math.round(1080 / aspect) : undefined)}
      srcSet={unsplashSrcSet(id, aspect)}
      sizes={sizes}
      alt={alt}
      className={className}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : "auto"}
      decoding="async"
    />
  );
}
