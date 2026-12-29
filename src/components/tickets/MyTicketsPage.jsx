import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Film,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  ShieldAlert,
  Ticket as TicketIcon,
} from "lucide-react";
import { formatNpr } from "../../utils/hallGeometry";
import { BarcodeSvg } from "../common/BarcodeSvg";

export function MyTicketsPage({ tickets = [], onRefreshTickets, onBrowseMovies }) {
  const [refreshing, setRefreshing] = useState(false);
  const [verifyInput, setVerifyInput] = useState("");
  const [verifyResult, setVerifyResult] = useState(null);
  const [verifying, setVerifying] = useState(false);

  // Always fetch fresh user tickets whenever My Tickets mounts
  useEffect(() => {
    let active = true;
    setRefreshing(true);
    Promise.resolve(onRefreshTickets?.()).finally(() => {
      if (active) setRefreshing(false);
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleManualRefresh = async () => {
    setRefreshing(true);
    await onRefreshTickets?.();
    setRefreshing(false);
  };

  const handleVerify = async (e) => {
    e.preventDefault();
    const code = verifyInput.trim();
    if (!code) return;
    setVerifying(true);
    try {
      const res = await fetch(`/api/tickets/verify/${encodeURIComponent(code)}`, {
        cache: "no-store",
      });
      const data = await res.json();
      setVerifyResult({
        valid: Boolean(data.valid),
        message: data.message ?? "Verification check completed.",
        ticket: data.ticket,
      });
    } catch {
      setVerifyResult({ valid: false, message: "Could not reach verification server." });
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0E14] pb-20">
      <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8 pt-8 space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
          <div>
            <h1 className="font-display text-3xl font-bold text-white">
              My Tickets ({tickets.length})
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Your confirmed passes with verifiable QR codes, barcodes, and earned reward points.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleManualRefresh}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#131823] px-3.5 py-2.5 text-xs font-medium text-slate-200 hover:bg-white/10 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
              <span>Sync</span>
            </button>
            <button
              onClick={onBrowseMovies}
              className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-violet-500 cursor-pointer"
            >
              <Film className="h-4 w-4" />
              <span>Book Another Movie</span>
            </button>
          </div>
        </div>

        {/* Gate Verification Tool */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#131823] p-5 space-y-3 no-print">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <QrCode className="h-4 w-4 text-emerald-400" />
            <span>Verify Ticket Authenticity</span>
          </div>
          <form onSubmit={handleVerify} className="flex flex-wrap gap-2.5">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={verifyInput}
                onChange={(e) => setVerifyInput(e.target.value)}
                placeholder="Enter unique code (e.g. VNZ-123456-KTM...)"
                className="w-full rounded-xl border border-white/10 bg-[#0C1018] pl-9 pr-3 py-2.5 font-mono-data text-xs sm:text-sm text-white uppercase outline-none focus:border-emerald-500"
              />
            </div>
            <button
              type="submit"
              disabled={verifying}
              className="rounded-xl bg-emerald-500 px-5 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 cursor-pointer"
            >
              {verifying ? "Checking..." : "Verify Code"}
            </button>
          </form>

          {verifyResult && (
            <div
              className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs ${
                verifyResult.valid
                  ? "border-emerald-500/35 bg-emerald-950/35 text-emerald-200"
                  : "border-rose-500/35 bg-rose-950/35 text-rose-200"
              }`}
            >
              {verifyResult.valid ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
              ) : (
                <ShieldAlert className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
              )}
              <div>
                <p className="font-semibold">{verifyResult.message}</p>
                {verifyResult.ticket && (
                  <p className="mt-0.5 opacity-85">
                    {verifyResult.ticket.movieTitle} · {verifyResult.ticket.cinemaName} · Seats:{" "}
                    {(verifyResult.ticket.seats || []).map((s) => s.id).join(", ")}
                  </p>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Tickets Grid */}
        {tickets.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#131823] p-14 text-center">
            <TicketIcon className="mx-auto h-10 w-10 text-violet-400/70 mb-3" />
            <h2 className="font-display text-xl font-bold text-white">No tickets booked yet</h2>
            <p className="mt-1.5 text-sm text-slate-400 max-w-sm mx-auto">
              Once you select your seats and complete checkout, your QR ticket and reward points will appear here automatically.
            </p>
            <button
              onClick={onBrowseMovies}
              className="mt-5 rounded-xl bg-emerald-500 px-6 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 cursor-pointer"
            >
              Explore Now Showing Movies
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {tickets.map((t) => (
              <article
                key={t.id}
                className="overflow-hidden rounded-2xl border border-white/10 bg-[#141A26] shadow-xl flex flex-col sm:flex-row"
              >
                <div className="flex-1 p-5 space-y-3 border-b sm:border-b-0 sm:border-r border-dashed border-white/15">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-semibold text-emerald-400 uppercase tracking-wider">
                        {t.status === "valid" ? "Valid Admission" : t.status}
                        {t.pointsEarned ? ` · +${t.pointsEarned} pts` : ""}
                      </p>
                      <h3 className="font-display text-xl font-bold text-white mt-0.5">
                        {t.movieTitle}
                      </h3>
                      <p className="text-xs text-slate-300 mt-0.5">
                        {t.cinemaName} · {t.hallName} · {t.city}
                      </p>
                    </div>
                    <button
                      onClick={() => window.print()}
                      className="rounded-lg p-2 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer no-print"
                      aria-label="Print ticket"
                    >
                      <Printer className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 text-xs pt-2 border-t border-white/[0.08]">
                    <div>
                      <span className="text-slate-400">Showtime</span>
                      <p className="text-white font-medium mt-0.5">
                        {t.dateDisplay}, {t.timeLabel}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400">Screen</span>
                      <p className="text-white font-medium mt-0.5">{t.screenType}</p>
                    </div>
                    <div>
                      <span className="text-slate-400">Seats</span>
                      <p className="font-mono-data font-bold text-emerald-400 mt-0.5">
                        {(t.seats || []).map((s) => s.id).join(", ")}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400">
                        Paid ({String(t.paymentMethod || "").toUpperCase()})
                      </span>
                      <p className="font-mono-data font-bold text-white mt-0.5">
                        {formatNpr(t.totalNpr)}
                      </p>
                    </div>
                  </div>

                  <div className="pt-1">
                    <BarcodeSvg value={t.verificationCode} />
                    <p className="mt-1 flex justify-between font-mono-data text-[10px] text-slate-400">
                      <span>{t.verificationCode}</span>
                      <span>{t.customerEmail}</span>
                    </p>
                  </div>
                </div>

                <div className="flex flex-col items-center justify-center bg-white p-4 sm:w-40 shrink-0">
                  <img
                    src={t.qrDataUrl}
                    alt={`Ticket QR ${t.verificationCode}`}
                    className="h-32 w-32"
                  />
                  <span className="mt-1.5 text-[10px] font-bold tracking-wider text-slate-800">
                    SCAN AT GATE
                  </span>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}