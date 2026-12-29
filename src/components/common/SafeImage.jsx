import { useEffect, useState } from "react";
import { Film } from "lucide-react";

export function SafeImage({ src, alt, className = "", fallbackTitle }) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  // Reset error & loading state whenever src changes (fixes stuck placeholders after upload/edit)
  useEffect(() => {
    setFailed(false);
    setLoaded(false);
  }, [src]);

  if (failed || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#1b1236] via-[#0f0b1d] to-[#080512] p-4 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <Film className="h-8 w-8 text-violet-400/70 mb-2" />
        <span className="text-xs font-medium text-slate-300 line-clamp-2">
          {fallbackTitle ?? alt}
        </span>
      </div>
    );
  }

  return (
    <img
      key={src}
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onLoad={() => setLoaded(true)}
      onError={() => setFailed(true)}
      className={`${className} transition-opacity duration-300 ${loaded ? "opacity-100" : "opacity-0"}`}
    />
  );
}