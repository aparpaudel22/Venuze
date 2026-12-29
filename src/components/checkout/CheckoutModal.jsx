import { useEffect, useState } from "react";
import {
  Building2,
  CheckCircle2,
  Mail,
  Printer,
  ShieldCheck,
  Sparkles,
  Tag,
  Ticket as TicketIcon,
  Wallet,
  X,
} from "lucide-react";
import { formatNpr } from "../../utils/hallGeometry";
import { BarcodeSvg } from "../common/BarcodeSvg";

const GATEWAYS = [
  {
    id: "esewa",
    name: "eSewa",
    subtitle: "Instant digital wallet checkout",
    accent: "border-emerald-500/60 bg-emerald-500/12 text-emerald-300",
    icon: Wallet,
  },
  {
    id: "khalti",
    name: "Khalti",
    subtitle: "Pay via Khalti wallet or linked bank",
    accent: "border-violet-500/60 bg-violet-500/12 text-violet-300",
    icon: Wallet,
  },
  {
    id: "bank",
    name: "Mobile Banking / ConnectIPS",
    subtitle: "Direct Nepal commercial bank transfer",
    accent: "border-sky-500/60 bg-sky-500/12 text-sky-300",
    icon: Building2,
  },
];

function computeDiscount(subtotal, appliedPromo, selectedSeats) {
  if (!appliedPromo || subtotal <= 0) return 0;

  if (typeof appliedPromo.fixedDiscountNpr === "number" && appliedPromo.fixedDiscountNpr > 0) {
    return Math.min(subtotal, Math.round(appliedPromo.fixedDiscountNpr));
  }
  if (typeof appliedPromo.discountAmountNpr === "number" && appliedPromo.discountAmountNpr > 0) {
    return Math.min(subtotal, Math.round(appliedPromo.discountAmountNpr));
  }
  if (appliedPromo.freeTicket || appliedPromo.isFreeTicket) {
    const prices = selectedSeats
      .map((s) => Number(s.priceNpr) || 0)
      .sort((a, b) => b - a);
    const freeCount = Math.max(1, Number(appliedPromo.freeCount || 1));
    const freeTotal = prices.slice(0, freeCount).reduce((sum, p) => sum + p, 0);
    return Math.min(subtotal, freeTotal);
  }

  const pct = Number(appliedPromo.discountPct) || 0;
  if (pct <= 0) return 0;
  const maxCap =
    typeof appliedPromo.maxDiscountNpr === "number" && appliedPromo.maxDiscountNpr > 0
      ? appliedPromo.maxDiscountNpr
      : subtotal;
  return Math.min(subtotal, Math.min(maxCap, Math.round((subtotal * pct) / 100)));
}

export function CheckoutModal({
  movie,
  hall,
  showtime,
  dateOption,
  selectedSeats = [],
  defaultEmail = "",
  defaultName = "",
  authToken = "",
  onClose,
  onSuccess,
  onViewMyTickets,
}) {
  const [customerName, setCustomerName] = useState(defaultName || "");
  const [customerEmail, setCustomerEmail] = useState(defaultEmail || "");
  const [paymentMethod, setPaymentMethod] = useState("esewa");
  const [promoInput, setPromoInput] = useState("");
  const [appliedPromo, setAppliedPromo] = useState(null);
  const [promoMessage, setPromoMessage] = useState(null);
  const [validatingPromo, setValidatingPromo] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [confirmedTicket, setConfirmedTicket] = useState(null);
  const [earnedMeta, setEarnedMeta] = useState(null);

  useEffect(() => {
    if (defaultName && !customerName) setCustomerName(defaultName);
  }, [defaultName, customerName]);

  useEffect(() => {
    if (defaultEmail && !customerEmail) setCustomerEmail(defaultEmail);
  }, [defaultEmail, customerEmail]);

  const subtotal = selectedSeats.reduce((sum, s) => sum + (Number(s.priceNpr) || 0), 0);
  const discount = computeDiscount(subtotal, appliedPromo, selectedSeats);
  const total = Math.max(0, subtotal - discount);
  const estimatedPoints = selectedSeats.length * 10;

  const authHeaders = authToken
    ? {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
      }
    : {
        "Content-Type": "application/json",
      };

  const applyPromo = async () => {
    setPromoMessage(null);
    const code = promoInput.trim().toUpperCase();
    if (!code) return;
    setValidatingPromo(true);
    try {
      const res = await fetch("/api/offers/validate", {
        method: "POST",
        headers: authHeaders,
        cache: "no-store",
        body: JSON.stringify({ code, category: "movie" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAppliedPromo(null);
        setPromoMessage(data.error ?? "Invalid or already used promo/reward code.");
        return;
      }
      const offer = data.offer || data.reward || data;
      setAppliedPromo(offer);
      setPromoMessage(
        data.message ||
          offer.description ||
          (offer.discountPct
            ? `${offer.discountPct}% discount applied (${offer.code}).`
            : `Reward code applied (${offer.code}).`)
      );
    } catch {
      setPromoMessage("Could not verify promo or reward code.");
    } finally {
      setValidatingPromo(false);
    }
  };

  const clearPromo = () => {
    setAppliedPromo(null);
    setPromoInput("");
    setPromoMessage(null);
  };

  const handlePay = async (e) => {
    e.preventDefault();
    setError(null);
    if (!authToken) {
      setError("Please sign in to complete your booking and save tickets to your account.");
      return;
    }
    if (!customerName.trim() || !customerEmail.includes("@")) {
      setError("Please enter your full name and a valid email address for ticket delivery.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: authHeaders,
        cache: "no-store",
        body: JSON.stringify({
          movieId: movie.id,
          hallId: hall.id,
          showtimeId: showtime.id,
          dateKey: dateOption.dateKey,
          dateDisplay: dateOption.fullDisplay,
          timeLabel: showtime.timeLabel,
          screenType: showtime.screenType,
          seatIds: selectedSeats.map((s) => s.id),
          paymentMethod,
          customerName: customerName.trim(),
          customerEmail: customerEmail.trim(),
          promoCode: appliedPromo?.code || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Payment could not be completed.");
        return;
      }
      const pointsEarned = Number(data.pointsEarned ?? data.ticket?.pointsEarned ?? estimatedPoints);
      const userPoints =
        typeof data.userPoints === "number" ? data.userPoints : null;

      setConfirmedTicket(data.ticket);
      setEarnedMeta({ pointsEarned, userPoints });
      onSuccess?.(data.ticket, { pointsEarned, userPoints });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error during checkout.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 overflow-y-auto">
      <div
        className="relative my-6 w-full max-w-2xl rounded-2xl border border-white/10 bg-[#10141F] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-6 py-4 no-print">
          <h2 className="font-display text-xl font-bold text-white">
            {confirmedTicket ? "Payment Receipt & Official Ticket" : "Complete Checkout"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
            aria-label="Close checkout"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {confirmedTicket ? (
          /* CONFIRMED RECEIPT + QR/BARCODE TICKET */
          <div className="p-6 space-y-5">
            <div className="flex items-start gap-3 rounded-xl border border-emerald-500/30 bg-emerald-950/35 p-4 text-sm text-emerald-200">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold text-white">Booking Confirmed & Ticket Issued</p>
                <p className="text-xs text-emerald-200/85 flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    Digital ticket sent to {confirmedTicket.customerEmail} and synced to My Tickets & Account.
                  </span>
                </p>
                {earnedMeta && (
                  <p className="text-xs font-semibold text-amber-300 flex items-center gap-1.5 pt-0.5">
                    <Sparkles className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      +{earnedMeta.pointsEarned} reward pts earned
                      {earnedMeta.userPoints !== null ? ` · Balance: ${earnedMeta.userPoints} pts` : ""}
                    </span>
                  </p>
                )}
              </div>
            </div>

            {/* Ticket Card */}
            <div className="overflow-hidden rounded-2xl border border-white/15 bg-[#161B29]">
              <div className="flex flex-col sm:flex-row">
                <div className="flex-1 p-5 space-y-3 border-b sm:border-b-0 sm:border-r border-dashed border-white/20">
                  <div>
                    <p className="text-xs text-violet-300 font-semibold uppercase tracking-wider">
                      Venuze Official Pass
                    </p>
                    <h3 className="font-display text-2xl font-bold text-white mt-0.5">
                      {confirmedTicket.movieTitle}
                    </h3>
                    <p className="text-xs text-slate-300 mt-1">
                      {confirmedTicket.cinemaName} · {confirmedTicket.hallName} · {confirmedTicket.city}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs pt-2 border-t border-white/[0.08]">
                    <div>
                      <span className="text-slate-400">Date & Time</span>
                      <p className="font-medium text-white mt-0.5">
                        {confirmedTicket.dateDisplay} · {confirmedTicket.timeLabel}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400">Format</span>
                      <p className="font-medium text-white mt-0.5">{confirmedTicket.screenType}</p>
                    </div>
                    <div>
                      <span className="text-slate-400">Seats ({confirmedTicket.seats.length})</span>
                      <p className="font-mono-data font-bold text-emerald-400 mt-0.5">
                        {confirmedTicket.seats.map((s) => s.id).join(", ")}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400">
                        Total Paid ({String(confirmedTicket.paymentMethod || paymentMethod).toUpperCase()})
                      </span>
                      <p className="font-mono-data font-bold text-white mt-0.5">
                        {formatNpr(confirmedTicket.totalNpr)}
                      </p>
                    </div>
                  </div>

                  <div className="pt-2">
                    <BarcodeSvg value={confirmedTicket.verificationCode} />
                    <p className="mt-1.5 flex items-center justify-between font-mono-data text-[11px] text-slate-300">
                      <span>Code: {confirmedTicket.verificationCode}</span>
                      <span>Ref: {confirmedTicket.transactionRef}</span>
                    </p>
                  </div>
                </div>

                {/* QR Side */}
                <div className="flex flex-col items-center justify-center bg-white p-5 sm:w-48 shrink-0">
                  <img
                    src={confirmedTicket.qrDataUrl}
                    alt={`QR code for ${confirmedTicket.verificationCode}`}
                    className="h-36 w-36"
                  />
                  <span className="mt-2 text-[11px] font-bold tracking-wider text-slate-900">
                    SCAN TO VERIFY
                  </span>
                  <span className="font-mono-data text-[10px] text-slate-600 mt-0.5">
                    {confirmedTicket.verificationCode}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 no-print">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.05] px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/10 cursor-pointer"
              >
                <Printer className="h-4 w-4" />
                <span>Print Receipt & Pass</span>
              </button>

              <button
                type="button"
                onClick={onViewMyTickets}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 cursor-pointer"
              >
                <TicketIcon className="h-4 w-4" />
                <span>Go to My Tickets</span>
              </button>
            </div>
          </div>
        ) : (
          /* PAYMENT FORM */
          <form onSubmit={handlePay} className="p-6 space-y-5">
            {/* Summary strip */}
            <div className="rounded-xl border border-white/[0.08] bg-[#161B29] p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-display text-base font-bold text-white">{movie.title}</p>
                <p className="text-xs text-slate-300 mt-0.5">
                  {hall.cinemaName} · {dateOption.fullDisplay}, {showtime.timeLabel} · {showtime.screenType}
                </p>
              </div>
              <div className="text-right">
                <span className="text-[11px] text-slate-400">Seats</span>
                <p className="font-mono-data text-sm font-bold text-emerald-400">
                  {selectedSeats.map((s) => s.id).join(", ")}
                </p>
              </div>
            </div>

            {/* Customer Info */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Full Name</label>
                <input
                  type="text"
                  required
                  placeholder="Your full name"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#161B29] px-3.5 py-2.5 text-sm text-white outline-none focus:border-violet-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Email for QR Ticket
                </label>
                <input
                  type="email"
                  required
                  placeholder="you@example.com"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#161B29] px-3.5 py-2.5 text-sm text-white outline-none focus:border-violet-500"
                />
              </div>
            </div>

            {/* Promo or One-Time Reward Code */}
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Promo or Reward Code (e.g. VENUZE30 or VNZ-RWD-500-...)
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Tag className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="VENUZE30 or VNZ-RWD-..."
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#161B29] pl-9 pr-3 py-2.5 text-sm text-white uppercase outline-none focus:border-violet-500"
                  />
                </div>
                {appliedPromo ? (
                  <button
                    type="button"
                    onClick={clearPromo}
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-500/35 bg-rose-950/30 px-3.5 py-2.5 text-xs font-semibold text-rose-200 hover:bg-rose-900/40 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Remove</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={validatingPromo}
                    onClick={applyPromo}
                    className="rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/[0.12] disabled:opacity-60 cursor-pointer"
                  >
                    {validatingPromo ? "Checking..." : "Apply"}
                  </button>
                )}
              </div>
              {promoMessage && (
                <p
                  className={`mt-1.5 text-xs ${
                    appliedPromo ? "text-emerald-400" : "text-amber-300"
                  }`}
                >
                  {promoMessage}
                </p>
              )}
            </div>

            {/* Nepal Payment Gateways */}
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-2">
                Select Payment Method
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {GATEWAYS.map(({ id, name, subtitle, accent, icon: Icon }) => {
                  const active = paymentMethod === id;
                  return (
                    <button
                      type="button"
                      key={id}
                      onClick={() => setPaymentMethod(id)}
                      className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                        active
                          ? accent
                          : "border-white/10 bg-[#161B29] text-slate-300 hover:border-white/25"
                      }`}
                    >
                      <Icon className="h-5 w-5 mb-2" />
                      <span className="text-sm font-bold text-white">{name}</span>
                      <span className="text-[11px] opacity-80 mt-0.5 leading-snug">{subtitle}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Totals Breakdown */}
            <div className="rounded-xl border border-white/[0.08] bg-[#0B0E16] p-4 space-y-2 text-xs">
              <div className="flex justify-between text-slate-300">
                <span>
                  Subtotal ({selectedSeats.length} seat{selectedSeats.length > 1 ? "s" : ""})
                </span>
                <span className="font-mono-data">{formatNpr(subtotal)}</span>
              </div>
              {discount > 0 && appliedPromo && (
                <div className="flex justify-between text-emerald-400">
                  <span>Discount ({appliedPromo.code})</span>
                  <span className="font-mono-data">− {formatNpr(discount)}</span>
                </div>
              )}
              <div className="flex justify-between text-amber-300/90">
                <span className="inline-flex items-center gap-1">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Rewards Points Earned</span>
                </span>
                <span className="font-mono-data font-semibold">+{estimatedPoints} pts</span>
              </div>
              <div className="flex justify-between border-t border-white/[0.08] pt-2 text-base font-bold text-white">
                <span>Total Payable</span>
                <span className="font-mono-data text-emerald-400">{formatNpr(total)}</span>
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-500/35 bg-rose-950/35 px-4 py-2.5 text-xs text-rose-200">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3.5 text-sm font-bold text-slate-950 transition-colors hover:bg-emerald-400 disabled:opacity-60 cursor-pointer"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>
                {submitting
                  ? "Processing & Generating QR Ticket..."
                  : total === 0
                  ? "Confirm Free Reward Booking"
                  : `Pay ${formatNpr(total)} with ${paymentMethod.toUpperCase()}`}
              </span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}