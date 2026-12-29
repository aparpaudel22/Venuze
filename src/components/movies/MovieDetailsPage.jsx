import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Box,
  ChevronLeft,
  ChevronRight,
  Info,
  Lock,
  MapPin,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { NEPAL_CITIES, SCREEN_TYPE_FILTERS } from "../../constants/cinema";
import {
  generateUpcomingKathmanduDates,
  getKathmanduClockLabel,
  getShowtimeCutoffInfo,
  isPastKathmanduDate,
} from "../../utils/kathmanduDate";
import { TrailerPlayer } from "./TrailerPlayer";

function getSalesConditionStyle(condition) {
  if (condition === "housefull") {
    return {
      borderClass: "border-rose-500 bg-rose-950/30",
      badgeClass: "text-rose-300",
      dotClass: "bg-rose-500",
      label: "Housefull",
    };
  }
  if (condition === "filling_fast") {
    return {
      borderClass: "border-amber-400 bg-amber-950/25 hover:bg-amber-900/35",
      badgeClass: "text-amber-300",
      dotClass: "bg-amber-400",
      label: "Filling Fast",
    };
  }
  return {
    borderClass: "border-emerald-500 bg-emerald-950/20 hover:bg-emerald-900/30",
    badgeClass: "text-emerald-300",
    dotClass: "bg-emerald-400",
    label: "Available",
  };
}

export function MovieDetailsPage({ movie, onBack, onSelectShowtime }) {
  // Real-time Asia/Kathmandu clock (updates every 15s for exact 5-minute cutoff)
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 15000);
    return () => window.clearInterval(id);
  }, []);

  const dates = useMemo(() => generateUpcomingKathmanduDates(14, now), [now]);
  const [selectedDateKey, setSelectedDateKey] = useState(() => dates[0]?.dateKey ?? "");

  useEffect(() => {
    if (isPastKathmanduDate(selectedDateKey, now) && dates[0]) {
      setSelectedDateKey(dates[0].dateKey);
    }
  }, [now, selectedDateKey, dates]);

  const selectedDate = dates.find((d) => d.dateKey === selectedDateKey) ?? dates[0];

  const [city, setCity] = useState("All Cities");
  const [screenType, setScreenType] = useState("All");
  const [showDetailsModal, setShowDetailsModal] = useState(false);

  const [showtimes, setShowtimes] = useState([]);
  const [halls, setHalls] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const dateScrollRef = useRef(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({
      movieId: movie.id,
      date: selectedDate.dateKey,
      city,
      screenType,
    });
    fetch(`/api/showtimes?${params.toString()}`)
      .then((res) => {
        if (!res.ok) throw new Error("Unable to load showtimes");
        return res.json();
      })
      .then((data) => {
        if (!active) return;
        setShowtimes(data.showtimes ?? []);
        setHalls(data.halls ?? []);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to fetch showtimes.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [movie.id, selectedDate.dateKey, city, screenType]);

  const groupedByHall = useMemo(() => {
    const map = new Map();
    const hallById = new Map(halls.map((h) => [h.id, h]));
    for (const s of showtimes) {
      const hall = hallById.get(s.hallId);
      if (!hall) continue;
      if (!map.has(hall.id)) {
        map.set(hall.id, { hall, slots: [] });
      }
      map.get(hall.id).slots.push(s);
    }
    return Array.from(map.values());
  }, [showtimes, halls]);

  const visLabel = (hall) => {
    if (hall.visualizationState === "FULL_3D_AVAILABLE") {
      return { text: "3D Seat POV", color: "text-violet-300" };
    }
    if (hall.visualizationState === "VIEW_360_AVAILABLE") {
      return { text: "360° View", color: "text-sky-300" };
    }
    return { text: "2D Map", color: "text-slate-400" };
  };

  return (
    <div className="min-h-screen bg-[#0B0E14] pb-20">
      <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8 pt-6 space-y-6">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Movies</span>
        </button>

        <TrailerPlayer movie={movie} />

        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.08] pb-5">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">{movie.title}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2.5 text-sm text-slate-300">
              <span>{movie.rating}</span>
              <span aria-hidden="true" className="text-slate-600">|</span>
              <span>{movie.durationLabel}</span>
              <span aria-hidden="true" className="text-slate-600">|</span>
              <span>{movie.language}</span>
              <span aria-hidden="true" className="text-slate-600">|</span>
              <span className="text-slate-400">{movie.genre}</span>
            </div>
          </div>

          <button
            onClick={() => setShowDetailsModal(true)}
            className="text-sm font-semibold text-emerald-400 hover:text-emerald-300 transition-colors cursor-pointer"
          >
            View Details
          </button>
        </div>

        {movie.announcement && (
          <div className="flex items-start gap-3 rounded-xl border border-sky-500/25 bg-sky-950/55 px-4 py-3.5 text-sm text-sky-200">
            <Info className="h-5 w-5 shrink-0 text-sky-400 mt-0.5" />
            <p className="leading-relaxed">{movie.announcement}</p>
          </div>
        )}

        {/* Dynamic Asia/Kathmandu Date Picker */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>
              Select Date ·{" "}
              <strong className="text-slate-200">
                {selectedDate.monthLong} {selectedDate.year}
              </strong>
            </span>
            <span className="font-mono-data">Nepal Time: {getKathmanduClockLabel(now)}</span>
          </div>

          <div className="relative flex items-center gap-2">
            <button
              onClick={() => dateScrollRef.current?.scrollBy({ left: -240, behavior: "smooth" })}
              aria-label="Scroll dates left"
              className="hidden sm:flex h-10 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#151A26] text-slate-300 hover:text-white cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <div
              ref={dateScrollRef}
              className="flex flex-1 items-stretch gap-2.5 overflow-x-auto no-scrollbar py-1"
            >
              <div className="flex shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-[#161B26] px-2.5 text-[11px] font-bold tracking-widest text-slate-300 [writing-mode:vertical-rl] rotate-180">
                {selectedDate.monthShort}
              </div>

              {dates.map((d) => {
                const isSelected = d.dateKey === selectedDate.dateKey;
                const past = isPastKathmanduDate(d.dateKey, now);
                return (
                  <button
                    key={d.dateKey}
                    disabled={past}
                    onClick={() => setSelectedDateKey(d.dateKey)}
                    className={`flex min-w-[66px] shrink-0 flex-col items-center justify-center rounded-xl px-3.5 py-3 transition-all cursor-pointer ${
                      isSelected
                        ? "bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-950/50 scale-[1.02]"
                        : past
                        ? "bg-[#121620] text-slate-600 cursor-not-allowed"
                        : "border border-white/[0.07] bg-[#161B26] text-slate-200 hover:border-emerald-500/45 hover:bg-[#1C2332]"
                    }`}
                  >
                    <span
                      className={`text-[11px] font-semibold ${
                        isSelected ? "text-slate-900" : "text-slate-400"
                      }`}
                    >
                      {d.isToday ? "TODAY" : d.weekdayShort}
                    </span>
                    <span className="font-mono-data text-xl font-bold leading-tight mt-0.5">
                      {d.dayNumber}
                    </span>
                    {d.monthShort !== selectedDate.monthShort && (
                      <span
                        className={`text-[10px] font-semibold mt-0.5 ${
                          isSelected ? "text-slate-900" : "text-violet-300"
                        }`}
                      >
                        {d.monthShort}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <button
              onClick={() => dateScrollRef.current?.scrollBy({ left: 240, behavior: "smooth" })}
              aria-label="Scroll dates right"
              className="hidden sm:flex h-10 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#151A26] text-slate-300 hover:text-white cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Filters + Live Sales Status Legend */}
        <div className="space-y-3 border-t border-white/[0.08] pt-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-slate-200 uppercase">
              <SlidersHorizontal className="h-4 w-4 text-violet-400" />
              <span>Filters</span>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                Available
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                Filling Fast
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
                Housefull
              </span>
            </div>

            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-emerald-400" />
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                aria-label="Filter cinemas by city in Nepal"
                className="rounded-lg border border-white/10 bg-[#161B26] px-3 py-2 text-xs font-medium text-white outline-none focus:border-violet-500 cursor-pointer"
              >
                {NEPAL_CITIES.map((c) => (
                  <option key={c} value={c} className="bg-[#161B26]">
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            {SCREEN_TYPE_FILTERS.map((fmt) => {
              const active = screenType === fmt;
              return (
                <button
                  key={fmt}
                  onClick={() => setScreenType(fmt)}
                  className={`shrink-0 rounded-lg border px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? "border-white bg-white text-slate-950 font-semibold"
                      : "border-white/10 bg-[#161B26] text-slate-200 hover:border-white/25"
                  }`}
                >
                  {fmt}
                </button>
              );
            })}
          </div>
        </div>

        {/* Cinema Halls & Showtimes */}
        <section className="space-y-4">
          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((k) => (
                <div
                  key={k}
                  className="h-32 animate-pulse rounded-2xl border border-white/[0.06] bg-[#161B26]"
                />
              ))}
            </div>
          ) : error ? (
            <div className="rounded-2xl border border-rose-500/30 bg-rose-950/30 p-6 text-sm text-rose-200">
              {error}
            </div>
          ) : groupedByHall.length === 0 ? (
            <div className="rounded-2xl border border-white/[0.08] bg-[#161B26] p-10 text-center">
              <p className="text-sm font-medium text-white">No showtimes match your current filter.</p>
              <button
                onClick={() => {
                  setCity("All Cities");
                  setScreenType("All");
                }}
                className="mt-4 rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500 cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            groupedByHall.map(({ hall, slots }) => {
              const vis = visLabel(hall);
              return (
                <div
                  key={hall.id}
                  className="rounded-2xl border border-white/[0.08] bg-[#131822] p-5 transition-colors hover:border-white/[0.15]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                    <div>
                      <h2 className="font-display text-base sm:text-lg font-bold text-white">
                        {hall.cinemaName} , {hall.city}
                      </h2>
                      <p className="text-xs text-slate-400 mt-0.5">{hall.address}</p>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <Box className={`h-3.5 w-3.5 ${vis.color}`} />
                      <span className={`font-medium ${vis.color}`}>{vis.text}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-3">
                    {slots.map((slot) => {
                      const cutoff = getShowtimeCutoffInfo(
                        selectedDate.dateKey,
                        slot.timeLabel,
                        now
                      );
                      const isBlocked = Boolean(slot.bookingClosed || cutoff.bookingClosed);
                      const isHousefull = slot.salesCondition === "housefull";
                      const disabled = isBlocked || isHousefull;
                      const style = getSalesConditionStyle(slot.salesCondition);

                      return (
                        <button
                          key={slot.id}
                          type="button"
                          disabled={disabled}
                          onClick={() => onSelectShowtime(slot, selectedDate, hall)}
                          title={
                            isBlocked
                              ? `Booking closed at ${cutoff.cutoffTimeLabel || slot.cutoffTimeLabel} NPT`
                              : isHousefull
                              ? "Housefull — no seats left"
                              : `${style.label} · ${slot.availableCount ?? ""} seats left`
                          }
                          className={`group flex min-w-[158px] flex-col overflow-hidden rounded-xl border-2 text-center transition-all ${
                            isBlocked
                              ? "border-white/10 bg-[#141822]/70 opacity-55 cursor-not-allowed"
                              : isHousefull
                              ? `${style.borderClass} opacity-80 cursor-not-allowed`
                              : `${style.borderClass} cursor-pointer`
                          }`}
                        >
                          <div className="px-4 py-2.5 flex flex-col items-center">
                            <span className="font-mono-data text-sm font-bold text-white flex items-center gap-1.5">
                              {isBlocked && <Lock className="h-3 w-3 text-slate-400" />}
                              {slot.timeLabel}
                            </span>
                            <span
                              className={`mt-1 inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide ${
                                isBlocked ? "text-slate-400" : style.badgeClass
                              }`}
                            >
                              {!isBlocked && (
                                <span className={`h-1.5 w-1.5 rounded-full ${style.dotClass}`} />
                              )}
                              {isBlocked
                                ? `Closed ${cutoff.cutoffTimeLabel || slot.cutoffTimeLabel}`
                                : style.label}
                            </span>
                          </div>

                          <span className="bg-black/35 px-3 py-1.5 text-[11px] font-medium text-slate-300 border-t border-white/[0.06]">
                            {slot.hallName} · {slot.screenType}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </section>
      </div>

      {/* Movie Details Modal */}
      {showDetailsModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setShowDetailsModal(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#121622] p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-display text-2xl font-bold text-white">{movie.title}</h3>
                <p className="text-xs text-slate-400 mt-1">
                  {movie.genre} · {movie.rating} · {movie.durationLabel} · {movie.language}
                </p>
              </div>
              <button
                onClick={() => setShowDetailsModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
                aria-label="Close movie details"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-sm leading-relaxed text-slate-300">{movie.synopsis}</p>
            <div className="border-t border-white/[0.08] pt-3 space-y-1.5 text-xs text-slate-300">
              <p>
                <strong className="text-slate-400">Director:</strong> {movie.director}
              </p>
              <p>
                <strong className="text-slate-400">Cast:</strong> {(movie.cast || []).join(", ")}
              </p>
              <p>
                <strong className="text-slate-400">Formats:</strong> {(movie.formats || []).join(", ")}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}