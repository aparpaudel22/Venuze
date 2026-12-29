import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Download,
  Eye,
  Filter,
  QrCode,
  RefreshCw,
  Search,
  ShieldAlert,
  Ticket as TicketIcon,
  X,
} from "lucide-react";
import { formatNpr } from "../../utils/hallGeometry";
import { BarcodeSvg } from "../common/BarcodeSvg";

const CATEGORY_META = {
  all: {
    label: "All Categories",
    filterLabel: "Venue / Operator / Airline",
    columnLabel: "Venue / Operator",
    searchPlaceholder: "Search code, customer, movie, cinema, bus, airline...",
  },
  movie: {
    label: "Cinema / Movies",
    filterLabel: "Cinema / Hall",
    columnLabel: "Cinema / Hall",
    searchPlaceholder: "Search code, customer, movie, cinema, audi, seat...",
  },
  bus: {
    label: "Bus",
    filterLabel: "Bus Operator / Route",
    columnLabel: "Bus Operator / Route",
    searchPlaceholder: "Search code, passenger, bus operator, route, seat...",
  },
  airplane: {
    label: "Airplane",
    filterLabel: "Airline / Route",
    columnLabel: "Airline / Route",
    searchPlaceholder: "Search code, passenger, airline, flight, route...",
  },
  stadium: {
    label: "Stadium",
    filterLabel: "Stadium / Arena",
    columnLabel: "Stadium / Arena",
    searchPlaceholder: "Search code, guest, match, stadium, stand, seat...",
  },
  event: {
    label: "Events",
    filterLabel: "Event Venue / Organizer",
    columnLabel: "Venue / Organizer",
    searchPlaceholder: "Search code, attendee, event, venue, organizer...",
  },
};

function normalizeCategory(raw) {
  const v = String(raw || "").trim().toLowerCase();
  if (!v || v === "movie" || v === "movies" || v === "cinema" || v === "film") return "movie";
  if (v === "bus" || v === "coach") return "bus";
  if (v === "airplane" || v === "airline" || v === "flight" || v === "plane") return "airplane";
  if (v === "stadium" || v === "arena" || v === "sports") return "stadium";
  if (v === "event" || v === "events" || v === "concert" || v === "show") return "event";
  return "movie";
}

function getTicketPrimaryTitle(t) {
  return (
    t.movieTitle ||
    t.eventTitle ||
    t.title ||
    t.matchTitle ||
    t.flightNumber ||
    t.route ||
    "Untitled Booking"
  );
}

function getTicketVenueLabel(t, cat) {
  if (cat === "bus") {
    return t.operatorName || t.busOperator || t.route || t.venueName || t.cinemaName || "Bus Service";
  }
  if (cat === "airplane") {
    return t.airlineName || t.airline || t.route || t.venueName || "Airline";
  }
  if (cat === "stadium") {
    return t.stadiumName || t.arenaName || t.venueName || t.cinemaName || "Stadium";
  }
  if (cat === "event") {
    return t.venueName || t.organizerName || t.cinemaName || "Event Venue";
  }
  return t.cinemaName || t.venueName || t.hallName || "Cinema Hall";
}

function getTicketFilterValues(t, cat) {
  const candidates =
    cat === "bus"
      ? [t.operatorName, t.busOperator, t.route]
      : cat === "airplane"
      ? [t.airlineName, t.airline, t.route]
      : cat === "stadium"
      ? [t.stadiumName, t.arenaName, t.venueName]
      : cat === "event"
      ? [t.venueName, t.organizerName]
      : cat === "movie"
      ? [t.cinemaName, t.hallName]
      : [
          t.cinemaName,
          t.operatorName,
          t.busOperator,
          t.airlineName,
          t.airline,
          t.stadiumName,
          t.arenaName,
          t.venueName,
          t.organizerName,
          t.route,
        ];
  return Array.from(new Set(candidates.map((x) => String(x || "").trim()).filter(Boolean)));
}

function getSeatLabels(t) {
  if (!Array.isArray(t.seats)) {
    if (typeof t.seats === "string") return t.seats;
    return "—";
  }
  if (t.seats.length === 0) return "—";
  return t.seats
    .map((s) => (typeof s === "string" ? s : s?.id || s?.seatId || s?.label || ""))
    .filter(Boolean)
    .join(", ");
}

function formatDateTime(t) {
  const datePart = t.dateDisplay || t.dateKey || t.travelDate || "";
  const timePart = t.timeLabel || t.departureTime || "";
  if (datePart && timePart) return `${datePart} · ${timePart}`;
  return datePart || timePart || "—";
}

async function parseJsonSafe(res) {
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { error: `Server returned HTTP ${res.status} (non-JSON response).` };
  }
}

export function AdminTicketsPage({ authToken, token: tokenProp }) {
  const activeToken = useMemo(() => {
    if (authToken) return authToken;
    if (tokenProp) return tokenProp;
    try {
      return sessionStorage.getItem("venuze_tab_token") || "";
    } catch {
      return "";
    }
  }, [authToken, tokenProp]);

  const [allTickets, setAllTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [categoryFilter, setCategoryFilter] = useState("all");
  const [venueFilter, setVenueFilter] = useState("all");
  const [paymentFilter, setPaymentFilter] = useState("all");
  const [dateFilter, setDateFilter] = useState("");
  const [search, setSearch] = useState("");

  const [selectedTicket, setSelectedTicket] = useState(null);

  const [verifyCode, setVerifyCode] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState(null);

  const fetchTickets = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (!activeToken) {
        setError("Missing admin session token. Please log out and sign back in as Admin.");
        setAllTickets([]);
        return;
      }
      const res = await fetch("/api/admin/tickets", {
        headers: { Authorization: `Bearer ${activeToken}` },
        cache: "no-store",
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        setError(data.error || `Could not load admin tickets (HTTP ${res.status}).`);
        setAllTickets([]);
        return;
      }
      const list = Array.isArray(data)
        ? data
        : Array.isArray(data.tickets)
        ? data.tickets
        : Array.isArray(data.data)
        ? data.data
        : [];
      setAllTickets(list);
    } catch (err) {
      setError(
        err?.message || "Cannot reach /api/admin/tickets. Ensure `node server.js` is running."
      );
      setAllTickets([]);
    } finally {
      setLoading(false);
    }
  }, [activeToken]);

  useEffect(() => {
    fetchTickets();
  }, [fetchTickets]);

  // Reset secondary venue/operator filter whenever category switches
  const handleCategoryChange = (nextCategory) => {
    setCategoryFilter(nextCategory);
    setVenueFilter("all");
  };

  // Tickets strictly inside selected category (prevents cinema options leaking into Bus/etc.)
  const categoryScopedTickets = useMemo(() => {
    if (categoryFilter === "all") return allTickets;
    return allTickets.filter((t) => normalizeCategory(t.category) === categoryFilter);
  }, [allTickets, categoryFilter]);

  const venueOptions = useMemo(() => {
    const set = new Set();
    categoryScopedTickets.forEach((t) => {
      getTicketFilterValues(t, categoryFilter).forEach((val) => set.add(val));
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [categoryScopedTickets, categoryFilter]);

  const filteredTickets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return categoryScopedTickets.filter((t) => {
      if (venueFilter !== "all") {
        const values = getTicketFilterValues(t, categoryFilter);
        if (!values.includes(venueFilter)) return false;
      }
      if (paymentFilter !== "all") {
        if (String(t.paymentMethod || "").toLowerCase() !== paymentFilter) return false;
      }
      if (dateFilter) {
        const dk = String(t.dateKey || t.travelDate || "");
        const dd = String(t.dateDisplay || "");
        const cr = String(t.createdAt || "").slice(0, 10);
        if (dk !== dateFilter && !dd.includes(dateFilter) && cr !== dateFilter) return false;
      }
      if (q) {
        const cat = normalizeCategory(t.category);
        const hay = [
          t.verificationCode,
          t.transactionRef,
          t.id,
          getTicketPrimaryTitle(t),
          getTicketVenueLabel(t, cat),
          t.hallName,
          t.customerName,
          t.customerEmail,
          t.customerPhone,
          getSeatLabels(t),
          t.screenType,
          t.paymentMethod,
          t.city,
        ]
          .map((x) => String(x || "").toLowerCase())
          .join(" ");
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [categoryScopedTickets, categoryFilter, venueFilter, paymentFilter, dateFilter, search]);

  const stats = useMemo(() => {
    const revenue = filteredTickets.reduce((sum, t) => sum + (Number(t.totalNpr) || 0), 0);
    const verifiedCount = filteredTickets.filter(
      (t) => Boolean(t.verified) || String(t.status || "").toLowerCase() === "verified"
    ).length;
    const totalSeats = filteredTickets.reduce((sum, t) => {
      if (Array.isArray(t.seats)) return sum + t.seats.length;
      return sum + 1;
    }, 0);
    return {
      count: filteredTickets.length,
      revenue,
      verifiedCount,
      totalSeats,
    };
  }, [filteredTickets]);

  const meta = CATEGORY_META[categoryFilter] || CATEGORY_META.all;
  const hasActiveFilters =
    categoryFilter !== "all" ||
    venueFilter !== "all" ||
    paymentFilter !== "all" ||
    Boolean(dateFilter) ||
    Boolean(search.trim());

  const clearFilters = () => {
    setCategoryFilter("all");
    setVenueFilter("all");
    setPaymentFilter("all");
    setDateFilter("");
    setSearch("");
  };

  const handleVerify = async (e) => {
    e.preventDefault();
    const code = verifyCode.trim();
    if (!code) return;
    setVerifying(true);
    setVerifyResult(null);
    try {
      const res = await fetch(`/api/tickets/verify/${encodeURIComponent(code)}`, {
        headers: activeToken ? { Authorization: `Bearer ${activeToken}` } : {},
        cache: "no-store",
      });
      const data = await parseJsonSafe(res);
      setVerifyResult({
        valid: Boolean(data.valid),
        message: data.message || data.error || "Verification check completed.",
        ticket: data.ticket || null,
      });
    } catch {
      setVerifyResult({ valid: false, message: "Could not reach verification server." });
    } finally {
      setVerifying(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      "Code",
      "Category",
      "Title",
      meta.columnLabel,
      "Customer Name",
      "Customer Email",
      "Date & Time",
      "Seats",
      "Payment",
      "Total NPR",
      "Ref",
    ];
    const escape = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = filteredTickets.map((t) => {
      const cat = normalizeCategory(t.category);
      return [
        t.verificationCode || t.id,
        cat,
        getTicketPrimaryTitle(t),
        getTicketVenueLabel(t, cat),
        t.customerName || "",
        t.customerEmail || "",
        formatDateTime(t),
        getSeatLabels(t),
        String(t.paymentMethod || "").toUpperCase(),
        Number(t.totalNpr) || 0,
        t.transactionRef || "",
      ]
        .map(escape)
        .join(",");
    });
    const csv = [headers.map(escape).join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `venuze-tickets-${categoryFilter}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[#131823] p-5">
        <div>
          <h2 className="font-display text-xl font-bold text-white">Tickets & Sales Ledger</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Track bookings, filter dynamically by category & venue/operator, and verify gate codes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={fetchTickets}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0C1018] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10 disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredTickets.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Stats Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl border border-white/[0.08] bg-[#131823] p-4">
          <span className="text-[11px] text-slate-400">Filtered Tickets</span>
          <p className="font-mono-data text-2xl font-bold text-white mt-1">{stats.count}</p>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#131823] p-4">
          <span className="text-[11px] text-slate-400">Total Revenue</span>
          <p className="font-mono-data text-2xl font-bold text-emerald-400 mt-1">
            {formatNpr(stats.revenue)}
          </p>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#131823] p-4">
          <span className="text-[11px] text-slate-400">Seats / Units Sold</span>
          <p className="font-mono-data text-2xl font-bold text-violet-300 mt-1">{stats.totalSeats}</p>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#131823] p-4">
          <span className="text-[11px] text-slate-400">Verified Entries</span>
          <p className="font-mono-data text-2xl font-bold text-sky-300 mt-1">{stats.verifiedCount}</p>
        </div>
      </div>

      {/* Gate Verification Tool */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#131823] p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-white">
          <QrCode className="h-4 w-4 text-emerald-400" />
          <span>Verify Ticket Code at Gate</span>
        </div>
        <form onSubmit={handleVerify} className="flex flex-wrap gap-2">
          <input
            type="text"
            value={verifyCode}
            onChange={(e) => setVerifyCode(e.target.value)}
            placeholder="Enter verification code (e.g. VNZ-...)"
            className="flex-1 min-w-[220px] rounded-xl border border-white/10 bg-[#0C1018] px-3.5 py-2 font-mono-data text-xs text-white uppercase outline-none focus:border-emerald-500"
          />
          <button
            type="submit"
            disabled={verifying}
            className="rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-60 cursor-pointer"
          >
            {verifying ? "Checking..." : "Verify"}
          </button>
        </form>
        {verifyResult && (
          <div
            className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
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
                <p className="opacity-85 mt-0.5">
                  {getTicketPrimaryTitle(verifyResult.ticket)} ·{" "}
                  {getTicketVenueLabel(
                    verifyResult.ticket,
                    normalizeCategory(verifyResult.ticket.category)
                  )}{" "}
                  · Seats: {getSeatLabels(verifyResult.ticket)}
                </p>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Category-Aware Filters */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#131823] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-200">
            <Filter className="h-3.5 w-3.5 text-violet-400" />
            <span>Filter Tickets</span>
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="text-[11px] font-semibold text-amber-300 hover:text-amber-200 cursor-pointer"
            >
              Clear All Filters
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <label className="space-y-1">
            <span className="text-[11px] text-slate-400">Category</span>
            <select
              value={categoryFilter}
              onChange={(e) => handleCategoryChange(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#0C1018] px-3 py-2 text-xs text-white outline-none focus:border-violet-500 cursor-pointer"
            >
              {Object.entries(CATEGORY_META).map(([key, item]) => (
                <option key={key} value={key}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[11px] text-slate-400">{meta.filterLabel}</span>
            <select
              value={venueFilter}
              onChange={(e) => setVenueFilter(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#0C1018] px-3 py-2 text-xs text-white outline-none focus:border-violet-500 cursor-pointer"
            >
              <option value="all">All {meta.filterLabel}</option>
              {venueOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[11px] text-slate-400">Payment Method</span>
            <select
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#0C1018] px-3 py-2 text-xs text-white outline-none focus:border-violet-500 cursor-pointer"
            >
              <option value="all">All Gateways</option>
              <option value="esewa">eSewa</option>
              <option value="khalti">Khalti</option>
              <option value="bank">Bank / ConnectIPS</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[11px] text-slate-400">Date</span>
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#0C1018] px-3 py-2 text-xs text-white [color-scheme:dark] outline-none focus:border-violet-500"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[11px] text-slate-400">Search</span>
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={meta.searchPlaceholder}
                className="w-full rounded-xl border border-white/10 bg-[#0C1018] pl-8 pr-3 py-2 text-xs text-white outline-none focus:border-violet-500"
              />
            </div>
          </label>
        </div>
      </section>

      {/* Tickets Table */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#131823] overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-xs text-slate-400">Loading tickets...</div>
        ) : filteredTickets.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <TicketIcon className="mx-auto h-9 w-9 text-slate-600" />
            <p className="text-sm font-semibold text-white">No tickets match your filter</p>
            <p className="text-xs text-slate-400">
              {allTickets.length === 0
                ? "No customer bookings have been recorded yet."
                : `Showing 0 of ${allTickets.length} total tickets.`}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] bg-[#0F141E] text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Title</th>
                  <th className="px-4 py-3">{meta.columnLabel}</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Date & Time</th>
                  <th className="px-4 py-3">Seats</th>
                  <th className="px-4 py-3">Paid</th>
                  <th className="px-4 py-3 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {filteredTickets.map((t, idx) => {
                  const cat = normalizeCategory(t.category);
                  return (
                    <tr key={t.id || t.verificationCode || idx} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-3 font-mono-data font-semibold text-emerald-300 whitespace-nowrap">
                        {t.verificationCode || t.id || "—"}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-white">{getTicketPrimaryTitle(t)}</p>
                        <p className="text-[10px] text-slate-400 capitalize mt-0.5">
                          {cat} {t.screenType ? `· ${t.screenType}` : ""}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-slate-200">
                        <p>{getTicketVenueLabel(t, cat)}</p>
                        {t.hallName && cat === "movie" && (
                          <p className="text-[10px] text-slate-400">{t.hallName}</p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-white">{t.customerName || "—"}</p>
                        <p className="text-[10px] text-slate-400">{t.customerEmail || ""}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-300 whitespace-nowrap">
                        {formatDateTime(t)}
                      </td>
                      <td className="px-4 py-3 font-mono-data text-violet-300">
                        {getSeatLabels(t)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-mono-data font-bold text-white">
                          {formatNpr(Number(t.totalNpr) || 0)}
                        </p>
                        <p className="text-[10px] text-slate-400 uppercase">
                          {t.paymentMethod || "—"}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedTicket(t)}
                          className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#0C1018] px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-white/10 cursor-pointer"
                        >
                          <Eye className="h-3 w-3" />
                          <span>View</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Ticket Detail Modal */}
      {selectedTicket && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 overflow-y-auto"
          onClick={() => setSelectedTicket(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#10141F] p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-violet-300 font-semibold">
                  {normalizeCategory(selectedTicket.category)} Ticket Details
                </p>
                <h3 className="font-display text-xl font-bold text-white mt-0.5">
                  {getTicketPrimaryTitle(selectedTicket)}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTicket(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs rounded-xl border border-white/[0.08] bg-[#161B29] p-4">
              <div>
                <span className="text-slate-400">Venue / Operator</span>
                <p className="font-semibold text-white mt-0.5">
                  {getTicketVenueLabel(selectedTicket, normalizeCategory(selectedTicket.category))}
                </p>
              </div>
              <div>
                <span className="text-slate-400">Date & Time</span>
                <p className="font-semibold text-white mt-0.5">{formatDateTime(selectedTicket)}</p>
              </div>
              <div>
                <span className="text-slate-400">Customer</span>
                <p className="font-semibold text-white mt-0.5">
                  {selectedTicket.customerName || "—"}
                </p>
                <p className="text-[10px] text-slate-400">{selectedTicket.customerEmail || ""}</p>
              </div>
              <div>
                <span className="text-slate-400">Seats</span>
                <p className="font-mono-data font-bold text-emerald-400 mt-0.5">
                  {getSeatLabels(selectedTicket)}
                </p>
              </div>
              <div>
                <span className="text-slate-400">Payment</span>
                <p className="font-mono-data font-bold text-white mt-0.5">
                  {formatNpr(Number(selectedTicket.totalNpr) || 0)} (
                  {String(selectedTicket.paymentMethod || "—").toUpperCase()})
                </p>
              </div>
              <div>
                <span className="text-slate-400">Transaction Ref</span>
                <p className="font-mono-data text-slate-200 mt-0.5 break-all">
                  {selectedTicket.transactionRef || "—"}
                </p>
              </div>
            </div>

            {selectedTicket.qrDataUrl && (
              <div className="flex justify-center">
                <div className="rounded-xl bg-white p-3">
                  <img
                    src={selectedTicket.qrDataUrl}
                    alt={`QR for ${selectedTicket.verificationCode}`}
                    className="h-32 w-32"
                  />
                </div>
              </div>
            )}

            {selectedTicket.verificationCode && (
              <div className="rounded-xl bg-[#0C1018] p-3">
                <BarcodeSvg value={selectedTicket.verificationCode} />
                <p className="text-center font-mono-data text-[11px] text-slate-300 mt-1">
                  {selectedTicket.verificationCode}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}