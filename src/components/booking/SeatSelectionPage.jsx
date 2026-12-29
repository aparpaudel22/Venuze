import { Fragment, useEffect, useMemo, useState } from "react";
import {
  Accessibility,
  ArrowLeft,
  Box,
  Compass,
  Eye,
  Info,
  RotateCcw,
} from "lucide-react";
import { formatNpr } from "../../utils/hallGeometry";
import { SafeImage } from "../common/SafeImage";
import { CinemaHall3DViewer } from "../three/CinemaHall3DViewer";

export function SeatSelectionPage({
  movie,
  showtime,
  dateOption,
  hall: initialHall,
  onBack,
  onProceedToCheckout,
}) {
  const [hall, setHall] = useState(initialHall);
  const [seats, setSeats] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [selectedIds, setSelectedIds] = useState([]);
  const [activeSeatId, setActiveSeatId] = useState(null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerMode, setViewerMode] = useState("seat-pov");

  const [secondsLeft, setSecondsLeft] = useState(600);
  useEffect(() => {
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const ss = String(secondsLeft % 60).padStart(2, "0");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({
      hallId: initialHall.id,
      date: dateOption.dateKey,
      showtimeId: showtime.id,
      timeLabel: showtime.timeLabel,
    });
    fetch(`/api/seats?${params.toString()}`, { cache: "no-store" })
      .then((res) => {
        if (!res.ok) throw new Error("Unable to fetch synchronized seat availability.");
        return res.json();
      })
      .then((data) => {
        if (!active) return;
        setHall(data.hall);
        setSeats(data.seats ?? []);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load seats.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [initialHall.id, dateOption.dateKey, showtime.id, showtime.timeLabel]);

  // Group seats by row and attach admin-defined side & horizontal row walkways
  const rowGroups = useMemo(() => {
    const map = new Map();
    const rowConfigs = Array.isArray(hall?.rows) ? hall.rows : [];
    for (const s of seats) {
      if (!map.has(s.rowLabel)) {
        const cfg = rowConfigs[s.rowIndex] || rowConfigs.find((r) => r.rowLabel === s.rowLabel);
        const aisles = Array.isArray(cfg?.aisleAfterCols) ? cfg.aisleAfterCols : [];
        map.set(s.rowLabel, {
          rowLabel: s.rowLabel,
          category: s.category,
          priceNpr: s.priceNpr,
          seats: [],
          hasLeftWalkway: aisles.includes(0),
          hasRightWalkway: cfg ? aisles.includes(cfg.seatCount) : false,
          walkwayBefore: Boolean(cfg?.walkwayBefore),
          walkwayAfter: Boolean(cfg?.walkwayAfter),
        });
      }
      map.get(s.rowLabel).seats.push(s);
    }
    return Array.from(map.values());
  }, [seats, hall]);

  const selectedSeats = useMemo(
    () => selectedIds.map((id) => seats.find((s) => s.id === id)).filter(Boolean),
    [selectedIds, seats]
  );

  const totalPrice = useMemo(
    () => selectedSeats.reduce((sum, s) => sum + s.priceNpr, 0),
    [selectedSeats]
  );

  const toggleSeat = (seatId) => {
    const target = seats.find((s) => s.id === seatId);
    if (!target || target.status === "sold" || target.status === "reserved" || target.status === "unavailable") {
      return;
    }
    setActiveSeatId(seatId);
    setSelectedIds((prev) => {
      if (prev.includes(seatId)) return prev.filter((id) => id !== seatId);
      if (prev.length >= 8) return prev;
      return [...prev, seatId];
    });
  };

  const can3D = hall.visualizationState === "FULL_3D_AVAILABLE" && hall.enable3D;
  const can360 =
    (hall.visualizationState === "VIEW_360_AVAILABLE" || hall.visualizationState === "FULL_3D_AVAILABLE") &&
    hall.enable360;

  const openViewer = (targetMode) => {
    setViewerMode(targetMode === "free" ? "seat-pov" : targetMode);
    setViewerOpen(true);
  };

  const lastSelectedId = selectedIds[selectedIds.length - 1] ?? activeSeatId;

  return (
    <div className="min-h-screen bg-[#0D1117] pb-36">
      <div className="border-b border-white/[0.08] bg-[#11161F]">
        <div className="mx-auto flex max-w-[1180px] items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <button
            onClick={onBack}
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-300 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back</span>
          </button>

          <div className="flex items-center gap-2 text-xs text-slate-300">
            <span>Booking expires in</span>
            <span className="rounded-md bg-rose-600/90 px-2.5 py-1 font-mono-data text-xs font-bold text-white">
              {mm}:{ss}
            </span>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-[1180px] px-4 sm:px-6 pt-5 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <SafeImage
              src={movie.posterUrl}
              alt={movie.title}
              className="h-20 w-14 rounded-lg object-cover border border-white/10 shrink-0"
            />
            <div>
              <h1 className="font-display text-xl sm:text-2xl font-bold text-white">{movie.title}</h1>
              <p className="text-sm text-slate-300 mt-0.5">
                {hall.cinemaName}, {hall.city}
              </p>
              <p className="text-xs text-slate-400 mt-1">
                {dateOption.fullDisplay}, {showtime.timeLabel} <span className="mx-1.5">|</span> {showtime.screenType}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-lg border border-sky-500/35 bg-sky-950/60 px-3 py-1.5 text-xs font-bold text-sky-300 tracking-wide">
              {showtime.hallName || hall.hallName}
            </span>

            {can3D && (
              <button
                onClick={() => {
                  if (viewerOpen) {
                    setViewerOpen(false);
                  } else {
                    openViewer(lastSelectedId ? "seat-pov" : "view-360");
                  }
                }}
                className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-violet-950/50 hover:bg-violet-500 transition-colors cursor-pointer"
              >
                <Box className="h-4 w-4" />
                <span>{viewerOpen ? "View 2D Map" : "View Seat in 3D"}</span>
              </button>
            )}
            {!can3D && can360 && (
              <button
                onClick={() => (viewerOpen ? setViewerOpen(false) : openViewer("view-360"))}
                className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500 transition-colors cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
                <span>{viewerOpen ? "View 2D Map" : "View 360° Seat"}</span>
              </button>
            )}
          </div>
        </div>

        {!can3D && !can360 && (
          <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-[#151A24] px-4 py-3 text-xs sm:text-sm text-slate-300">
            <Info className="h-4 w-4 shrink-0 text-sky-400 mt-0.5" />
            <p>
              {hall.visualizationState === "VISUALIZATION_UNDER_CONSTRUCTION"
                ? "The 3D visualization for this auditorium is currently under reconstruction by the venue team. You can still book your exact seats using the interactive seating map below."
                : "3D experience is not available for this cinema yet. You can still select your seats using our interactive seating map."}
            </p>
          </div>
        )}

        {/* Customer 3D / 360° Seat Viewer (Free Explore strictly disabled) */}
        {viewerOpen && (can3D || can360) && (
          <div className="space-y-2">
            <CinemaHall3DViewer
              hall={hall}
              seats={seats}
              movie={movie}
              selectedSeatIds={selectedIds}
              activeSeatId={lastSelectedId}
              initialMode={viewerMode}
              allowFreeExplore={false}
              onSelectSeat={toggleSeat}
              onSetActiveSeat={setActiveSeatId}
              onClose={() => setViewerOpen(false)}
            />
            <p className="text-center text-xs text-slate-400">
              Preview your exact seat view or switch to 360° / aisle walk — synchronized live with the seating map below.
            </p>
          </div>
        )}

        {/* 2D Interactive Seating Map */}
        <div className="rounded-2xl border border-white/[0.08] bg-[#131821] p-4 sm:p-6 overflow-hidden">
          <div className="mx-auto max-w-2xl mb-8 text-center">
            <svg viewBox="0 0 600 44" className="w-full h-11">
              <defs>
                <linearGradient id="screenGreen" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#4ade80" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#22c55e" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path d="M 40 16 Q 300 -4 560 16 L 540 42 Q 300 26 60 42 Z" fill="url(#screenGreen)" />
              <path d="M 40 16 Q 300 -4 560 16" fill="none" stroke="#4ade80" strokeWidth="5" strokeLinecap="round" />
            </svg>
            <p className="-mt-6 text-xs font-bold tracking-[0.45em] text-white uppercase">Screen</p>
          </div>

          {loading ? (
            <div className="h-72 flex items-center justify-center text-sm text-slate-400">
              Loading real-time seating map...
            </div>
          ) : error ? (
            <div className="p-8 text-center text-sm text-rose-300">{error}</div>
          ) : (
            <div className="overflow-x-auto thin-scrollbar pb-3">
              <div className="min-w-[680px] flex flex-col items-center gap-2">
                {rowGroups.map((group, gIdx) => {
                  const prevGroup = gIdx > 0 ? rowGroups[gIdx - 1] : null;
                  const showCategoryHeader =
                    !prevGroup || prevGroup.category !== group.category || prevGroup.priceNpr !== group.priceNpr;

                  return (
                    <Fragment key={group.rowLabel}>
                      {showCategoryHeader && (
                        <div className="mt-3 mb-1 flex items-center gap-3 text-xs font-semibold text-slate-300">
                          <span className="uppercase tracking-wider">
                            {group.category === "recliner" ? "Premium Recliner" : group.category}
                          </span>
                          <span className="rounded bg-white/[0.08] px-2 py-0.5 font-mono-data text-[11px] text-slate-200">
                            {formatNpr(group.priceNpr)}
                          </span>
                        </div>
                      )}

                      {group.walkwayBefore && <div className="h-5 w-full" aria-hidden="true" />}

                      <div className="flex items-center gap-2">
                        <span className="w-6 shrink-0 text-center font-mono-data text-xs font-bold text-slate-400">
                          {group.rowLabel}
                        </span>

                        {group.hasLeftWalkway && <span className="w-8 inline-block" aria-hidden="true" />}

                        <div className="flex items-center gap-1.5">
                          {group.seats.map((seat) => {
                            const isSelected = selectedIds.includes(seat.id);
                            const isSold = seat.status === "sold";
                            const isReserved = seat.status === "reserved";
                            const isBlocked = seat.status === "unavailable" || seat.category === "blocked";
                            const isRecliner = seat.category === "recliner";
                            const isAccessible = seat.category === "accessible";

                            if (isBlocked) {
                              return (
                                <Fragment key={seat.id}>
                                  <span className={`${isRecliner ? "w-11" : "w-9"} h-9 inline-block`} />
                                  {seat.hasAisleAfter && <span className="w-6 inline-block" />}
                                </Fragment>
                              );
                            }

                            return (
                              <Fragment key={seat.id}>
                                <button
                                  type="button"
                                  disabled={isSold || isReserved}
                                  onClick={() => toggleSeat(seat.id)}
                                  title={`Seat ${seat.id} · ${seat.category} · ${formatNpr(seat.priceNpr)} · ${seat.distanceToScreenM}m from screen`}
                                  className={`relative flex h-9 items-center justify-center rounded-md border font-mono-data text-[11px] font-semibold transition-all ${
                                    isRecliner ? "w-11" : "w-9"
                                  } ${
                                    isSelected
                                      ? "border-emerald-300 bg-emerald-500 text-slate-950 shadow-md shadow-emerald-950/60 scale-105 cursor-pointer"
                                      : isSold
                                      ? "border-white/[0.04] bg-[#0B0E14] text-slate-700 cursor-not-allowed"
                                      : isReserved
                                      ? "border-amber-500/60 bg-amber-500/85 text-slate-950 cursor-not-allowed"
                                      : isAccessible
                                      ? "border-sky-400/50 bg-sky-950/60 text-sky-200 hover:border-sky-300 cursor-pointer"
                                      : isRecliner
                                      ? "border-violet-400/35 bg-[#231932] text-violet-100 hover:border-emerald-400 cursor-pointer"
                                      : "border-white/15 bg-[#1B222F] text-slate-200 hover:border-emerald-400 hover:text-white cursor-pointer"
                                  }`}
                                >
                                  {isAccessible ? <Accessibility className="h-4 w-4" /> : seat.id}
                                </button>
                                {seat.hasAisleAfter && <span className="w-6 inline-block" aria-hidden="true" />}
                              </Fragment>
                            );
                          })}
                        </div>

                        {group.hasRightWalkway && <span className="w-8 inline-block" aria-hidden="true" />}

                        <span className="w-6 shrink-0 text-center font-mono-data text-xs font-bold text-slate-400">
                          {group.rowLabel}
                        </span>
                      </div>

                      {group.walkwayAfter && <div className="h-5 w-full" aria-hidden="true" />}
                    </Fragment>
                  );
                })}
              </div>
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 border-t border-white/[0.08] pt-4 text-xs text-slate-300">
            <div className="flex items-center gap-2">
              <span className="h-4 w-4 rounded border border-white/25 bg-[#1B222F]" />
              <span>Available</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-4 w-4 rounded bg-amber-500" />
              <span>Reserved</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-4 w-4 rounded border border-white/10 bg-[#0B0E14]" />
              <span>Sold</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-4 w-4 rounded bg-emerald-500" />
              <span>Selected</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-4 w-4 rounded border border-sky-400/50 bg-sky-950/60 flex items-center justify-center">
                <Accessibility className="h-2.5 w-2.5 text-sky-300" />
              </span>
              <span>Accessible</span>
            </div>
          </div>
        </div>
      </div>

      {selectedSeats.length > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-white/10 bg-[#121721]/96 backdrop-blur-xl shadow-2xl">
          <div className="mx-auto max-w-[1180px] px-4 py-3.5 sm:px-6 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs sm:text-sm font-medium text-slate-300">
                  Seat Selected: <strong className="text-white font-mono-data">{selectedSeats.length}</strong>
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {selectedSeats.map((seat) => (
                    <button
                      key={seat.id}
                      onClick={() => toggleSeat(seat.id)}
                      title="Click to remove"
                      className="rounded-md bg-white/10 px-2.5 py-0.5 font-mono-data text-xs font-bold text-white hover:bg-rose-500/40 cursor-pointer"
                    >
                      {seat.id}
                    </button>
                  ))}
                </div>
              </div>

              {(can3D || can360) && lastSelectedId && (
                <button
                  onClick={() => openViewer(can3D ? "seat-pov" : "view-360")}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/45 bg-violet-600/20 px-3 py-1.5 text-xs font-semibold text-violet-200 hover:bg-violet-600/35 cursor-pointer"
                >
                  {can3D ? <Eye className="h-3.5 w-3.5" /> : <Compass className="h-3.5 w-3.5" />}
                  <span>Experience Seat {lastSelectedId}</span>
                </button>
              )}
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="flex flex-1 items-center justify-between rounded-xl border border-white/[0.08] bg-[#1A2130] px-4 py-2.5">
                <span className="text-xs sm:text-sm text-slate-300">Total Price</span>
                <span className="font-mono-data text-base sm:text-lg font-bold text-white">
                  {formatNpr(totalPrice)}
                </span>
              </div>

              <button
                onClick={() => onProceedToCheckout(selectedSeats)}
                className="shrink-0 rounded-xl bg-emerald-500 px-6 sm:px-8 py-3 text-xs sm:text-sm font-bold tracking-wide text-slate-950 uppercase transition-colors hover:bg-emerald-400 cursor-pointer"
              >
                Book Now
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}