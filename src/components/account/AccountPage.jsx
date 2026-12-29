import { useEffect, useState } from "react";
import {
  Award,
  Check,
  Copy,
  Film,
  Gift,
  History,
  LogOut,
  Mail,
  Phone,
  RefreshCw,
  Ticket as TicketIcon,
  User,
  X,
} from "lucide-react";

const METER_MAX = 1500;

const POINTS_RULES = [
  { label: "Movie Ticket", pts: 10 },
  { label: "Bus Ticket", pts: 15 },
  { label: "Airplane Ticket", pts: 15 },
  { label: "Stadium Ticket", pts: 20 },
  { label: "Events Ticket", pts: 25 },
];

export function AccountPage({
  user,
  authToken,
  tickets = [],
  accountData,
  onSyncAccount,
  onNavigateTickets,
  onNavigateMovies,
  onLogout,
  onToast,
}) {
  const [syncing, setSyncing] = useState(false);
  const [claimingTier, setClaimingTier] = useState(null);
  const [claimPopup, setClaimPopup] = useState(null);
  const [copiedCode, setCopiedCode] = useState("");
  const [error, setError] = useState("");

  // Always refresh both tickets & rewards straight from server on open
  useEffect(() => {
    let active = true;
    setSyncing(true);
    Promise.resolve(onSyncAccount?.()).finally(() => {
      if (active) setSyncing(false);
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authToken, user?.id]);

  const points = Number(accountData?.points ?? user?.points ?? 0);
  const meterPct = Math.min(100, Math.round((points / METER_MAX) * 100));
  const rewardCodes = Array.isArray(accountData?.rewardCodes) ? accountData.rewardCodes : [];
  const pointsHistory = Array.isArray(accountData?.pointsHistory) ? accountData.pointsHistory : [];
  const rewardTiers = Array.isArray(accountData?.rewardTiers)
    ? accountData.rewardTiers
    : [
        {
          points: 500,
          title: "1 Free Movie Ticket",
          description: "Makes 1 movie ticket price NPR 0 at checkout (one-time code).",
        },
        {
          points: 1000,
          title: "1 Free Bus, Stadium or Event Ticket",
          description: "Claim 1 free ticket on Bus, Stadium, or Events (one-time code).",
        },
        {
          points: 1500,
          title: "50% Off Flight OR 2 Free Tickets",
          description: "50% off an Airplane ticket OR 2 free Movie/Bus/Stadium tickets.",
        },
      ];

  // Always match the real live tickets array length
  const totalTicketsCount = tickets.length;
  const totalSeatsCount = tickets.reduce(
    (sum, t) => sum + (Array.isArray(t.seats) ? t.seats.length : 1),
    0
  );

  const handleManualRefresh = async () => {
    setSyncing(true);
    setError("");
    await onSyncAccount?.();
    setSyncing(false);
  };

  const handleClaim = async (tierPoints) => {
    setClaimingTier(tierPoints);
    setError("");
    try {
      const res = await fetch("/api/rewards/claim", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ tierPoints }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Could not claim reward.");
      }

      // Immediately refresh BOTH tickets & account so points, history, and codes stay 100% synced
      await onSyncAccount?.();

      setClaimPopup({
        code: data.reward.code,
        title: data.reward.title,
        remainingPoints: data.remainingPoints,
      });
      onToast?.(`Reward claimed! Code: ${data.reward.code}`);
    } catch (err) {
      setError(err?.message || "Claim failed.");
    } finally {
      setClaimingTier(null);
    }
  };

  const handleCopy = (code) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(code);
    onToast?.(`Copied ${code}`);
    window.setTimeout(() => setCopiedCode(""), 2000);
  };

  return (
    <div className="min-h-screen bg-[#0B0E14] pb-20">
      <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8 pt-8 space-y-8">
        {/* Account Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[#131823] p-6">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 to-purple-700 text-white shadow-lg">
              <User className="h-7 w-7" />
            </div>
            <div>
              <h1 className="font-display text-2xl font-bold text-white">{user?.name || "Customer"}</h1>
              <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-400">
                {user?.email && (
                  <span className="inline-flex items-center gap-1">
                    <Mail className="h-3.5 w-3.5" /> {user.email}
                  </span>
                )}
                {user?.phone && (
                  <span className="inline-flex items-center gap-1">
                    <Phone className="h-3.5 w-3.5" /> {user.phone}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleManualRefresh}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0C1018] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/10 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
              <span>Sync</span>
            </button>
            <button
              type="button"
              onClick={onNavigateTickets}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/20 border border-emerald-500/35 px-4 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30 cursor-pointer"
            >
              <TicketIcon className="h-3.5 w-3.5" />
              <span>My Tickets ({totalTicketsCount})</span>
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-950/35 px-4 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-900/50 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Log Out</span>
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-2xl border border-white/[0.08] bg-[#131823] p-5">
            <p className="text-xs text-slate-400">Reward Points</p>
            <p className="font-mono-data text-3xl font-bold text-violet-300 mt-1">{points}</p>
            <p className="text-[11px] text-slate-500 mt-0.5">Out of {METER_MAX} pt meter</p>
          </div>
          <div className="rounded-2xl border border-white/[0.08] bg-[#131823] p-5">
            <p className="text-xs text-slate-400">Bookings in My Tickets</p>
            <p className="font-mono-data text-3xl font-bold text-emerald-400 mt-1">{totalTicketsCount}</p>
            <p className="text-[11px] text-slate-500 mt-0.5">{totalSeatsCount} total seat(s)</p>
          </div>
          <div className="rounded-2xl border border-white/[0.08] bg-[#131823] p-5">
            <p className="text-xs text-slate-400">Active Reward Codes</p>
            <p className="font-mono-data text-3xl font-bold text-amber-300 mt-1">
              {rewardCodes.filter((c) => !c.used).length}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {rewardCodes.filter((c) => c.used).length} already redeemed
            </p>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/35 bg-rose-950/35 px-4 py-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        {/* 0 - 1500 Reward Meter */}
        <section className="rounded-2xl border border-violet-500/25 bg-[#131823] p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Award className="h-5 w-5 text-violet-400" />
              <h2 className="font-display text-xl font-bold text-white">Venuze Rewards Meter</h2>
            </div>
            <span className="font-mono-data text-sm font-bold text-violet-300">
              {points} / {METER_MAX} pts
            </span>
          </div>

          <div className="space-y-2">
            <div className="relative h-4 w-full overflow-hidden rounded-full bg-[#0B0E14] border border-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-violet-600 via-purple-500 to-emerald-400 transition-all duration-500"
                style={{ width: `${meterPct}%` }}
              />
            </div>
            <div className="flex justify-between font-mono-data text-[11px] text-slate-400">
              <span>0</span>
              <span className={points >= 500 ? "text-emerald-400 font-bold" : ""}>500</span>
              <span className={points >= 1000 ? "text-emerald-400 font-bold" : ""}>1000</span>
              <span className={points >= 1500 ? "text-emerald-400 font-bold" : ""}>1500</span>
            </div>
          </div>

          {/* Points Earning Guide */}
          <div className="flex flex-wrap gap-2 pt-2 border-t border-white/[0.08]">
            {POINTS_RULES.map((r) => (
              <span
                key={r.label}
                className="rounded-lg border border-white/10 bg-[#0C1018] px-3 py-1.5 text-[11px] text-slate-300"
              >
                {r.label}: <strong className="font-mono-data text-emerald-400">+{r.pts} pts</strong>
              </span>
            ))}
          </div>

          {/* Claim Tiers */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
            {rewardTiers.map((tier) => {
              const unlocked = points >= tier.points;
              return (
                <div
                  key={tier.points}
                  className={`rounded-2xl border p-4 flex flex-col justify-between gap-4 ${
                    unlocked
                      ? "border-emerald-500/45 bg-emerald-950/20"
                      : "border-white/[0.08] bg-[#0C1018]"
                  }`}
                >
                  <div>
                    <p className="font-mono-data text-xs font-bold text-violet-300">
                      {tier.points} Points
                    </p>
                    <h3 className="font-display text-base font-bold text-white mt-1">{tier.title}</h3>
                    <p className="text-xs text-slate-400 mt-1">{tier.description}</p>
                  </div>
                  <button
                    type="button"
                    disabled={!unlocked || claimingTier === tier.points}
                    onClick={() => handleClaim(tier.points)}
                    className={`w-full inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition ${
                      unlocked
                        ? "bg-emerald-500 text-slate-950 hover:bg-emerald-400 cursor-pointer"
                        : "bg-white/[0.06] text-slate-500 cursor-not-allowed"
                    }`}
                  >
                    <Gift className="h-3.5 w-3.5" />
                    <span>
                      {claimingTier === tier.points
                        ? "Claiming..."
                        : unlocked
                        ? `Claim for ${tier.points} pts`
                        : `Need ${tier.points - points} more pts`}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* Synced One-Time Promo Codes & Points History */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="rounded-2xl border border-white/[0.08] bg-[#131823] p-5 space-y-4">
            <h2 className="font-display text-lg font-bold text-white">Your One-Time Reward Codes</h2>
            {rewardCodes.length === 0 ? (
              <p className="text-xs text-slate-400">
                Claim a tier above to generate a one-time promo code.
              </p>
            ) : (
              <div className="space-y-2.5">
                {rewardCodes.map((item) => (
                  <div
                    key={item.id || item.code}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0C1018] p-3"
                  >
                    <div>
                      <p className="font-mono-data text-sm font-bold text-emerald-300">{item.code}</p>
                      <p className="text-[11px] text-slate-400">
                        {item.title} ·{" "}
                        <span className={item.used ? "text-rose-400" : "text-emerald-400"}>
                          {item.used ? "Used" : "Active (1 use)"}
                        </span>
                      </p>
                    </div>
                    {!item.used && (
                      <button
                        type="button"
                        onClick={() => handleCopy(item.code)}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1.5 text-[11px] text-white hover:bg-white/10 cursor-pointer"
                      >
                        {copiedCode === item.code ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>{copiedCode === item.code ? "Copied" : "Copy"}</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-white/[0.08] bg-[#131823] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <History className="h-4 w-4 text-violet-400" />
                Points History
              </h2>
              <button
                type="button"
                onClick={onNavigateMovies}
                className="inline-flex items-center gap-1 text-xs font-semibold text-violet-300 hover:text-white cursor-pointer"
              >
                <Film className="h-3.5 w-3.5" />
                Book More
              </button>
            </div>
            {pointsHistory.length === 0 ? (
              <p className="text-xs text-slate-400">Book tickets to start earning points.</p>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {pointsHistory.map((h) => (
                  <div
                    key={h.id}
                    className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-[#0C1018] px-3 py-2.5 text-xs"
                  >
                    <span className="text-slate-200">{h.note}</span>
                    <span
                      className={`font-mono-data font-bold shrink-0 ml-2 ${
                        h.points >= 0 ? "text-emerald-400" : "text-amber-300"
                      }`}
                    >
                      {h.points >= 0 ? `+${h.points}` : h.points} pts
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Centered Popup Modal showing One-Time Promo Code */}
      {claimPopup && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setClaimPopup(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-emerald-500/45 bg-[#121722] p-6 text-center space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setClaimPopup(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <Gift className="mx-auto h-10 w-10 text-emerald-400" />
            <h3 className="font-display text-2xl font-bold text-white">Reward Claimed!</h3>
            <p className="text-xs text-slate-300">
              {claimPopup.title} — take a screenshot or copy this one-time code now:
            </p>
            <div className="rounded-xl border border-dashed border-emerald-400/60 bg-[#090D14] px-4 py-4 font-mono-data text-xl font-bold tracking-widest text-emerald-300 select-all">
              {claimPopup.code}
            </div>
            <p className="text-[11px] text-slate-400">
              Remaining balance:{" "}
              <strong className="text-white font-mono-data">{claimPopup.remainingPoints} pts</strong>
            </p>
            <button
              type="button"
              onClick={() => handleCopy(claimPopup.code)}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3 text-xs font-bold text-slate-950 hover:bg-emerald-400 cursor-pointer"
            >
              {copiedCode === claimPopup.code ? (
                <>
                  <Check className="h-4 w-4" />
                  <span>Copied to Clipboard!</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  <span>Copy One-Time Code</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}