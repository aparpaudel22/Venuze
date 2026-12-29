import { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  Box,
  Bus,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Film,
  Music,
  Plane,
  ShieldCheck,
  Star,
  Trophy,
  Zap,
} from "lucide-react";
import { SafeImage } from "../common/SafeImage";

const FALLBACK_HERO_SLIDES = [
  {
    id: "fallback-1",
    kicker: "Tickets · Experiences · Nepal",
    titleLine1: "Your Next",
    titleLine2: "Experience",
    titleAccent: "Awaits",
    subtitle:
      "Book movie tickets across Nepal’s premier multiplexes — and step inside your exact seat in 3D before you pay.",
    image: "/assets/hero_cinema_banner_1798540133979.jpg",
    cta: "Explore Movies",
  },
  {
    id: "fallback-2",
    kicker: "Dolby Atmos · Laser 3D",
    titleLine1: "See The Screen",
    titleLine2: "From Your",
    titleAccent: "Exact Seat",
    subtitle:
      "Inspect true distance, elevation rake, and 360° sightlines at QFX Chhaya Center, Labim Mall, and Midtown Pokhara.",
    image: "/assets/poster_cosmic_titan_1798540134635.jpg",
    cta: "Browse Showtimes",
  },
  {
    id: "fallback-3",
    kicker: "Instant QR · eSewa & Khalti",
    titleLine1: "Zero Queues,",
    titleLine2: "Built For",
    titleAccent: "Nepal",
    subtitle:
      "Pay securely via eSewa, Khalti, or mobile banking and receive a verifiable QR ticket in your inbox instantly.",
    image: "/assets/poster_mustang_echoes_1798540137495.jpg",
    cta: "Book Now",
  },
];

const CATEGORY_CARDS = [
  { id: "cinema", label: "Cinema", meta: "Now live", icon: Film, live: true },
  { id: "bus", label: "Bus", meta: "Coming soon", icon: Bus, live: false },
  { id: "airplane", label: "Airplane", meta: "Coming soon", icon: Plane, live: false },
  { id: "stadium", label: "Stadium", meta: "Coming soon", icon: Trophy, live: false },
  { id: "events", label: "Events", meta: "Coming soon", icon: Music, live: false },
];

export function VenuzeLanding({
  heroSlides: propSlides,
  onExploreMovies,
  onCategorySelect,
  onCopyPromo,
}) {
  const [slides, setSlides] = useState(() =>
    Array.isArray(propSlides) && propSlides.length > 0 ? propSlides : FALLBACK_HERO_SLIDES
  );
  const [slideIdx, setSlideIdx] = useState(0);
  const [copiedCode, setCopiedCode] = useState(null);

  const loadLiveSlides = useCallback(async () => {
    try {
      const res = await fetch("/api/hero-slides", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data?.slides) && data.slides.length > 0) {
        setSlides((prev) => {
          const prevSig = prev.map((s) => `${s.id}|${s.image}|${s.titleAccent}`).join(",");
          const nextSig = data.slides.map((s) => `${s.id}|${s.image}|${s.titleAccent}`).join(",");
          return prevSig === nextSig ? prev : data.slides;
        });
      }
    } catch {
      // keep currently displayed slides smoothly
    }
  }, []);

  // Sync immediately when parent passes updated slides
  useEffect(() => {
    if (Array.isArray(propSlides) && propSlides.length > 0) {
      setSlides(propSlides);
    }
  }, [propSlides]);

  // Smooth live refresh on mount, focus, visibilitychange, and every 10s (no page reload needed)
  useEffect(() => {
    loadLiveSlides();
    const interval = window.setInterval(loadLiveSlides, 10000);
    const onFocus = () => loadLiveSlides();
    const onVisibility = () => {
      if (document.visibilityState === "visible") loadLiveSlides();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [loadLiveSlides]);

  // Preload all slide images in background so transitions are instant & smooth
  useEffect(() => {
    slides.forEach((slide) => {
      if (slide?.image) {
        const img = new Image();
        img.src = slide.image;
      }
    });
  }, [slides]);

  useEffect(() => {
    if (slides.length <= 1) return undefined;
    const timer = window.setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % slides.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [slides.length]);

  const safeIdx = slides.length > 0 ? slideIdx % slides.length : 0;
  const currentSlide = slides[safeIdx] || FALLBACK_HERO_SLIDES[0];

  const handleCopy = (code) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(code);
    onCopyPromo?.(code);
    window.setTimeout(() => setCopiedCode(null), 2000);
  };

  return (
    <div className="min-h-screen bg-[#07040F]">
      {/* 1. Full-Width Cinematic Hero Carousel (Smooth Crossfade, No Quick Book) */}
      <section className="relative overflow-hidden border-b border-white/[0.06]">
        <div className="relative min-h-[500px] lg:min-h-[580px] w-full flex items-center bg-[#07040F]">
          {slides.map((slide, idx) => (
            <div
              key={slide.id || slide.image || idx}
              aria-hidden={idx !== safeIdx}
              className={`absolute inset-0 transition-opacity duration-700 ease-in-out ${
                idx === safeIdx ? "opacity-100" : "opacity-0 pointer-events-none"
              }`}
            >
              <SafeImage
                src={slide.image}
                alt={slide.titleAccent || `Slide ${idx + 1}`}
                className="h-full w-full object-cover object-center"
              />
            </div>
          ))}

          <div className="absolute inset-0 bg-gradient-to-r from-[#07040F] via-[#07040F]/82 to-[#07040F]/25" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#07040F] via-transparent to-[#07040F]/45" />

          <div className="relative z-10 mx-auto w-full max-w-[1380px] px-4 sm:px-6 lg:px-8 py-16">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold tracking-widest text-violet-300/90 uppercase mb-4">
                {currentSlide.kicker}
              </p>
              <h1 className="font-display text-4xl sm:text-5xl lg:text-[62px] font-bold leading-[1.06] tracking-tight text-white [text-wrap:balance]">
                {currentSlide.titleLine1}
                <br />
                {currentSlide.titleLine2}{" "}
                <span className="bg-gradient-to-r from-violet-400 to-purple-300 bg-clip-text text-transparent">
                  {currentSlide.titleAccent}
                </span>
              </h1>
              <p className="mt-5 max-w-lg text-base sm:text-lg leading-relaxed text-slate-300">
                {currentSlide.subtitle}
              </p>

              <div className="mt-8">
                <button
                  onClick={onExploreMovies}
                  className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-violet-900/50 transition-all hover:bg-violet-500 active:scale-[0.98] cursor-pointer"
                >
                  <span>{currentSlide.cta || "Explore Movies"}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          {slides.length > 1 && (
            <>
              <button
                onClick={() => setSlideIdx((prev) => (prev - 1 + slides.length) % slides.length)}
                aria-label="Previous Slide"
                className="hidden sm:flex absolute left-4 top-1/2 -translate-y-1/2 z-20 h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/45 text-white hover:bg-violet-600/80 transition-colors cursor-pointer"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                onClick={() => setSlideIdx((prev) => (prev + 1) % slides.length)}
                aria-label="Next Slide"
                className="hidden sm:flex absolute right-4 top-1/2 -translate-y-1/2 z-20 h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/45 text-white hover:bg-violet-600/80 transition-colors cursor-pointer"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
              <div className="absolute bottom-20 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2">
                {slides.map((s, i) => (
                  <button
                    key={s.id || i}
                    onClick={() => setSlideIdx(i)}
                    aria-label={`Go to slide ${i + 1}`}
                    className={`h-2 rounded-full transition-all cursor-pointer ${
                      i === safeIdx ? "w-7 bg-violet-400" : "w-2 bg-white/30 hover:bg-white/60"
                    }`}
                  />
                ))}
              </div>
            </>
          )}
        </div>

        {/* 2. Category Strip Bar */}
        <div className="relative z-20 mx-auto max-w-[1160px] px-4 sm:px-6 -mt-12 pb-12">
          <div className="glass-panel grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.08] rounded-2xl overflow-hidden shadow-2xl shadow-black/60">
            {CATEGORY_CARDS.map(({ id, label, meta, icon: Icon, live }) => (
              <button
                key={id}
                onClick={() => onCategorySelect(id)}
                className={`group flex flex-col items-center justify-center gap-2 px-4 py-6 transition-colors cursor-pointer ${
                  live ? "bg-violet-600/[0.12] hover:bg-violet-600/25" : "hover:bg-white/[0.04]"
                }`}
              >
                <div
                  className={`flex h-12 w-12 items-center justify-center rounded-xl transition-transform group-hover:scale-105 ${
                    live
                      ? "bg-gradient-to-br from-violet-500 to-purple-700 text-white shadow-lg shadow-violet-900/50"
                      : "bg-white/[0.06] text-slate-300"
                  }`}
                >
                  <Icon className="h-6 w-6" />
                </div>
                <span className="text-sm font-semibold text-white">{label}</span>
                <span className={`text-[11px] ${live ? "text-emerald-400 font-medium" : "text-slate-400"}`}>
                  {meta}
                </span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Special Offers Row */}
      <section id="offers" className="mx-auto max-w-[1260px] px-4 sm:px-6 lg:px-8 py-14">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-7">
          <div>
            <p className="text-xs font-medium text-violet-400 mb-1">Special Offers</p>
            <h2 className="font-display text-3xl font-bold text-white">
              Offers on <span className="text-violet-400">Tickets</span>
            </h2>
          </div>
          <button
            onClick={onExploreMovies}
            className="text-xs font-medium text-slate-300 hover:text-white flex items-center gap-1 cursor-pointer"
          >
            <span>Explore Cinema Deals</span>
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div
            onClick={() => handleCopy("VENUZE30")}
            className="group relative h-48 overflow-hidden rounded-2xl border border-white/[0.08] cursor-pointer"
          >
            <SafeImage
              src="/assets/offer_cinema_scene_1798540134740.jpg"
              alt="Cinema Popcorn Offer"
              className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/20" />
            <div className="relative z-10 flex h-full flex-col justify-end p-5">
              <span className="text-xs text-slate-300">Movie Tickets</span>
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="font-display text-2xl font-bold text-white">Flat 30% OFF</p>
                  <p className="text-xs text-violet-300 mt-0.5 flex items-center gap-1.5">
                    {copiedCode === "VENUZE30" ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        <span className="text-emerald-400">Copied VENUZE30</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        <span>Code: VENUZE30</span>
                      </>
                    )}
                  </p>
                </div>
                <span className="flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-black/40 text-white group-hover:bg-violet-600 group-hover:border-violet-500 transition-colors">
                  <ArrowRight className="h-4 w-4" />
                </span>
              </div>
            </div>
          </div>

          <button
            onClick={() => onCategorySelect("bus")}
            className="group relative h-48 overflow-hidden rounded-2xl border border-white/[0.08] bg-gradient-to-br from-[#12243f] via-[#0c1629] to-[#080d18] p-5 text-left cursor-pointer"
          >
            <div className="relative z-10 flex h-full flex-col justify-between">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/20 text-sky-300">
                <Bus className="h-5 w-5" />
              </div>
              <div className="flex items-end justify-between gap-3">
                <div>
                  <span className="text-xs text-sky-200/80">Bus Tickets · Coming Soon</span>
                  <p className="font-display text-2xl font-bold text-white">Flat 25% OFF</p>
                  <p className="text-xs text-slate-300 mt-0.5">Kathmandu · Pokhara · Chitwan</p>
                </div>
                <span className="flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-white/[0.05] text-white group-hover:bg-sky-600 transition-colors">
                  <ArrowRight className="h-4 w-4" />
                </span>
              </div>
            </div>
          </button>

          <button
            onClick={() => onCategorySelect("airplane")}
            className="group relative h-48 overflow-hidden rounded-2xl border border-white/[0.08] bg-gradient-to-br from-[#2a1940] via-[#171129] to-[#0a0814] p-5 text-left cursor-pointer"
          >
            <div className="relative z-10 flex h-full flex-col justify-between">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/20 text-violet-300">
                <Plane className="h-5 w-5" />
              </div>
              <div className="flex items-end justify-between gap-3">
                <div>
                  <span className="text-xs text-violet-200/80">Flight Tickets · Coming Soon</span>
                  <p className="font-display text-2xl font-bold text-white">Up to 15% OFF</p>
                  <p className="text-xs text-slate-300 mt-0.5">Domestic Himalayan routes</p>
                </div>
                <span className="flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-white/[0.05] text-white group-hover:bg-violet-600 transition-colors">
                  <ArrowRight className="h-4 w-4" />
                </span>
              </div>
            </div>
          </button>
        </div>
      </section>

      {/* 4. Why Choose Venuze */}
      <section className="mx-auto max-w-[1260px] px-4 sm:px-6 lg:px-8 py-14 border-t border-white/[0.06]">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
          {[
            { icon: Box, title: "3D Seat View", desc: "Experience your exact POV before you pay", color: "text-violet-300 bg-violet-500/15" },
            { icon: Zap, title: "Instant Booking", desc: "Real-time seat locks across Nepal halls", color: "text-amber-300 bg-amber-500/15" },
            { icon: ShieldCheck, title: "Secure Payments", desc: "eSewa, Khalti & mobile banking checkout", color: "text-sky-300 bg-sky-500/15" },
            { icon: Star, title: "QR Verification", desc: "Unique verifiable pass emailed instantly", color: "text-emerald-300 bg-emerald-500/15" },
          ].map(({ icon: Icon, title, desc, color }) => (
            <div
              key={title}
              className="rounded-2xl border border-white/[0.07] bg-[#100C1F] p-4 transition-colors hover:border-violet-500/30"
            >
              <div className={`mb-3 flex h-10 w-10 items-center justify-center rounded-xl ${color}`}>
                <Icon className="h-5 w-5" />
              </div>
              <h3 className="text-sm font-semibold text-white">{title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">{desc}</p>
            </div>
          ))}
        </div>
      </section>

      <footer className="border-t border-white/[0.06] bg-[#05030B] py-10">
        <div className="mx-auto flex max-w-[1260px] flex-col sm:flex-row items-center justify-between gap-4 px-4 sm:px-6 lg:px-8 text-xs text-slate-400">
          <div className="flex items-center gap-2.5">
            <span className="font-display text-base font-bold text-white">Venuze</span>
            <span aria-hidden="true">·</span>
            <span>See it. Book it. Live it.</span>
          </div>
          <span>© 2026 Venuze Nepal. All rights reserved.</span>
        </div>
      </footer>
    </div>
  );
}