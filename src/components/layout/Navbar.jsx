import { useState } from "react";
import {
  Bus,
  Film,
  LogOut,
  Menu,
  Music,
  Plane,
  Settings2,
  Ticket,
  Trophy,
  User,
  X,
} from "lucide-react";

const CATEGORIES = [
  { id: "cinema", label: "Cinema", icon: Film },
  { id: "bus", label: "Bus", icon: Bus },
  { id: "airplane", label: "Airplane", icon: Plane },
  { id: "stadium", label: "Stadium", icon: Trophy },
  { id: "events", label: "Events", icon: Music },
];

export function Navbar({
  route,
  ticketCount = 0,
  user = null,
  currentUser = null,
  userEmail = null,
  isAdmin = false,
  onNavigate,
  onCategorySelect,
  onOpenAuth,
  onOpenLogin,
  onOpenSignup,
  onLogin,
  onSignup,
  onLogout,
  onSignOut,
}) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const activeUser = user || currentUser || null;
  const email = activeUser?.email || userEmail || null;
  const displayName =
    activeUser?.fullName ||
    activeUser?.name ||
    (email ? email.split("@")[0] : "");
  const adminAccess = Boolean(
    isAdmin || activeUser?.role === "admin" || activeUser?.isAdmin
  );

  const handleOpenLogin = () => {
    setMobileOpen(false);
    if (typeof onOpenLogin === "function") return onOpenLogin();
    if (typeof onLogin === "function") return onLogin();
    if (typeof onOpenAuth === "function") return onOpenAuth("login");
    if (typeof onNavigate === "function") return onNavigate("auth");
  };

  const handleOpenSignup = () => {
    setMobileOpen(false);
    if (typeof onOpenSignup === "function") return onOpenSignup();
    if (typeof onSignup === "function") return onSignup();
    if (typeof onOpenAuth === "function") return onOpenAuth("signup");
    if (typeof onNavigate === "function") return onNavigate("auth");
  };

  const handleOpenAccount = () => {
    setMobileOpen(false);
    if (typeof onNavigate === "function") return onNavigate("account");
    if (typeof onOpenAuth === "function") return onOpenAuth("login");
  };

  const handleLogout = () => {
    setMobileOpen(false);
    if (typeof onLogout === "function") return onLogout();
    if (typeof onSignOut === "function") return onSignOut();
  };

  return (
    <header className="sticky top-0 z-[60] w-full pointer-events-auto border-b border-white/[0.07] bg-[#07040F]/92 backdrop-blur-xl no-print">
      <div className="mx-auto flex h-16 max-w-[1380px] items-center justify-between gap-6 px-4 sm:px-6 lg:px-8">
        {/* Brand */}
        <button
          type="button"
          onClick={() => onNavigate?.("home")}
          className="flex shrink-0 items-center gap-2.5 text-left whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 rounded-lg cursor-pointer"
          aria-label="Venuze Home"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500 to-purple-700 shadow-lg shadow-violet-900/40">
            <svg
              viewBox="0 0 24 24"
              className="h-5 w-5 text-white"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M4 5l8 14 8-14" />
            </svg>
          </span>
          <span className="font-display text-xl font-bold tracking-tight text-white">
            Venuze
          </span>
        </button>

        {/* Categories & My Tickets */}
        <nav
          aria-label="Primary Navigation"
          className="hidden lg:flex items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.03] px-2 py-1.5"
        >
          {CATEGORIES.map(({ id, label, icon: Icon }) => {
            const active =
              id === "cinema" &&
              (route === "movies" || route === "movie-detail" || route === "seats");
            return (
              <button
                type="button"
                key={id}
                onClick={() => onCategorySelect?.(id)}
                className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? "bg-violet-600/25 text-violet-200 ring-1 ring-violet-500/40"
                    : "text-slate-300 hover:bg-white/[0.06] hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            );
          })}

          <span className="mx-1 h-4 w-px bg-white/10" aria-hidden="true" />

          <button
            type="button"
            onClick={() => onNavigate?.("tickets")}
            className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              route === "tickets"
                ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
                : "text-slate-200 hover:bg-white/[0.06] hover:text-white"
            }`}
          >
            <Ticket className="h-3.5 w-3.5" />
            <span>My Tickets</span>
            {ticketCount > 0 && (
              <span className="ml-0.5 rounded-full bg-emerald-500/25 px-1.5 py-0.2 font-mono-data text-[10px] font-semibold text-emerald-300">
                {ticketCount}
              </span>
            )}
          </button>
        </nav>

        {/* Auth & Admin Actions */}
        <div className="hidden sm:flex items-center gap-2 shrink-0 pointer-events-auto">
          {adminAccess && (
            <button
              type="button"
              onClick={() => onNavigate?.("admin")}
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                route === "admin"
                  ? "border-violet-500/60 bg-violet-600/20 text-violet-200"
                  : "border-white/10 bg-white/[0.04] text-slate-300 hover:border-white/20 hover:text-white"
              }`}
            >
              <Settings2 className="h-3.5 w-3.5" />
              <span>Admin</span>
            </button>
          )}

          {email ? (
            <>
              <button
                type="button"
                onClick={handleOpenAccount}
                className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  route === "account"
                    ? "bg-emerald-500 text-slate-950"
                    : "bg-violet-600 text-white hover:bg-violet-500"
                }`}
              >
                <User className="h-3.5 w-3.5" />
                <span>{displayName}</span>
              </button>
              {(onLogout || onSignOut) && (
                <button
                  type="button"
                  onClick={handleLogout}
                  title="Log Out"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-300 hover:border-rose-500/40 hover:text-rose-300 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleOpenLogin}
                className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.05] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/[0.12] whitespace-nowrap shrink-0 cursor-pointer pointer-events-auto"
              >
                <User className="h-3.5 w-3.5" />
                <span>Log In</span>
              </button>
              <button
                type="button"
                onClick={handleOpenSignup}
                className="flex items-center gap-1.5 rounded-lg bg-violet-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-violet-500 whitespace-nowrap shrink-0 cursor-pointer pointer-events-auto"
              >
                <span>Sign Up</span>
              </button>
            </>
          )}
        </div>

        {/* Mobile menu button */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          className="flex lg:hidden h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/10 cursor-pointer"
          aria-label="Toggle Menu"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="lg:hidden border-t border-white/[0.08] bg-[#0B0716] px-4 py-4 space-y-3 pointer-events-auto">
          <div className="grid grid-cols-2 gap-2">
            {CATEGORIES.map(({ id, label, icon: Icon }) => (
              <button
                type="button"
                key={id}
                onClick={() => {
                  onCategorySelect?.(id);
                  setMobileOpen(false);
                }}
                className="flex items-center gap-2 rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2.5 text-sm font-medium text-slate-200 hover:border-violet-500/40 cursor-pointer"
              >
                <Icon className="h-4 w-4 text-violet-400" />
                <span>{label}</span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                onNavigate?.("tickets");
                setMobileOpen(false);
              }}
              className="flex items-center gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 py-2.5 text-sm font-medium text-emerald-300 cursor-pointer"
            >
              <Ticket className="h-4 w-4" />
              <span>My Tickets {ticketCount > 0 ? `(${ticketCount})` : ""}</span>
            </button>
          </div>

          <div className="flex gap-2 pt-2 border-t border-white/[0.08]">
            {adminAccess && (
              <button
                type="button"
                onClick={() => {
                  onNavigate?.("admin");
                  setMobileOpen(false);
                }}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2.5 text-xs font-medium text-slate-200 cursor-pointer"
              >
                <Settings2 className="h-3.5 w-3.5" />
                <span>Admin</span>
              </button>
            )}
            {email ? (
              <>
                <button
                  type="button"
                  onClick={handleOpenAccount}
                  className="flex-1 rounded-lg bg-violet-600 py-2.5 text-xs font-semibold text-white cursor-pointer"
                >
                  {displayName}
                </button>
                {(onLogout || onSignOut) && (
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="rounded-lg border border-rose-500/35 bg-rose-950/30 px-3 py-2.5 text-xs font-semibold text-rose-200 cursor-pointer"
                  >
                    Log Out
                  </button>
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleOpenLogin}
                  className="flex-1 rounded-lg border border-white/15 bg-white/[0.05] py-2.5 text-xs font-semibold text-white cursor-pointer"
                >
                  Log In
                </button>
                <button
                  type="button"
                  onClick={handleOpenSignup}
                  className="flex-1 rounded-lg bg-violet-600 py-2.5 text-xs font-semibold text-white cursor-pointer"
                >
                  Sign Up
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}