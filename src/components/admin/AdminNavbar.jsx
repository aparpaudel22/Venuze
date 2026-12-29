import React, { useState } from 'react';
import {
  Bus,
  Film,
  LogOut,
  Menu,
  Music,
  Plane,
  ShieldCheck,
  Ticket,
  Trophy,
  X,
} from 'lucide-react';

const ADMIN_CATEGORIES = [
  { id: 'movies', label: 'Movies', icon: Film, soon: false },
  { id: 'bus', label: 'Bus', icon: Bus, soon: true },
  { id: 'airplane', label: 'Airplane', icon: Plane, soon: true },
  { id: 'stadium', label: 'Stadium', icon: Trophy, soon: true },
  { id: 'events', label: 'Events', icon: Music, soon: true },
];

export function AdminNavbar({ activeTab, totalTickets, user, onSelectTab, onLogout }) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 w-full border-b border-violet-500/20 bg-[#080512]/95 backdrop-blur-xl no-print">
      <div className="mx-auto flex h-16 max-w-[1400px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        {/* Brand */}
        <button
          onClick={() => onSelectTab('movies')}
          className="flex shrink-0 items-center gap-2.5 text-left whitespace-nowrap cursor-pointer"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500 to-purple-700 shadow-lg shadow-violet-900/50">
            <ShieldCheck className="h-5 w-5 text-white" />
          </span>
          <div className="leading-tight">
            <span className="font-display text-lg font-bold text-white block">Venuze Admin</span>
            <span className="text-[10px] font-medium text-violet-300 uppercase tracking-wider block">
              Backend Console
            </span>
          </div>
        </button>

        {/* Admin Category Navigation + Tickets */}
        <nav
          aria-label="Admin Navigation"
          className="hidden lg:flex items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.03] px-2 py-1.5"
        >
          {ADMIN_CATEGORIES.map(({ id, label, icon: Icon, soon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                onClick={() => onSelectTab(id)}
                className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-violet-600 text-white shadow-md shadow-violet-950/60'
                    : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
                {soon && (
                  <span className="rounded bg-white/10 px-1 py-0.2 text-[9px] text-slate-400">
                    Soon
                  </span>
                )}
              </button>
            );
          })}

          <span className="mx-1 h-4 w-px bg-white/10" aria-hidden="true" />

          <button
            onClick={() => onSelectTab('tickets')}
            className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'tickets'
                ? 'bg-emerald-500 text-slate-950'
                : 'text-emerald-300 hover:bg-emerald-500/15'
            }`}
          >
            <Ticket className="h-3.5 w-3.5" />
            <span>Tickets</span>
            {typeof totalTickets === 'number' && (
              <span
                className={`rounded-full px-1.5 font-mono-data text-[10px] font-bold ${
                  activeTab === 'tickets'
                    ? 'bg-slate-950/20 text-slate-950'
                    : 'bg-emerald-500/25 text-emerald-200'
                }`}
              >
                {totalTickets}
              </span>
            )}
          </button>
        </nav>

        {/* Admin Identity & Logout */}
        <div className="hidden sm:flex items-center gap-2.5 shrink-0">
          <span className="rounded-lg border border-violet-500/30 bg-violet-950/40 px-3 py-1.5 text-xs font-medium text-violet-200 whitespace-nowrap">
            {user?.email || 'Admin'}
          </span>
          <button
            onClick={onLogout}
            className="flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-950/35 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-900/40 whitespace-nowrap cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Logout</span>
          </button>
        </div>

        {/* Mobile Menu Button */}
        <button
          onClick={() => setMobileOpen((prev) => !prev)}
          className="flex lg:hidden h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-200 cursor-pointer"
          aria-label="Toggle Admin Menu"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="lg:hidden border-t border-white/[0.08] bg-[#0B0716] px-4 py-4 space-y-3">
          <div className="grid grid-cols-2 gap-2">
            {ADMIN_CATEGORIES.map(({ id, label, icon: Icon, soon }) => (
              <button
                key={id}
                onClick={() => {
                  onSelectTab(id);
                  setMobileOpen(false);
                }}
                className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium ${
                  activeTab === id
                    ? 'border-violet-500 bg-violet-600/25 text-white'
                    : 'border-white/[0.08] bg-white/[0.03] text-slate-200'
                }`}
              >
                <Icon className="h-4 w-4 text-violet-400" />
                <span>{label}</span>
                {soon && <span className="text-[9px] text-slate-500 ml-auto">Soon</span>}
              </button>
            ))}
            <button
              onClick={() => {
                onSelectTab('tickets');
                setMobileOpen(false);
              }}
              className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-semibold ${
                activeTab === 'tickets'
                  ? 'border-emerald-400 bg-emerald-500 text-slate-950'
                  : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              }`}
            >
              <Ticket className="h-4 w-4" />
              <span>Tickets ({totalTickets ?? 0})</span>
            </button>
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-white/[0.08] pt-3">
            <span className="text-xs text-slate-400 truncate">{user?.email}</span>
            <button
              onClick={() => {
                onLogout();
                setMobileOpen(false);
              }}
              className="rounded-lg border border-rose-500/35 bg-rose-950/35 px-4 py-2 text-xs font-semibold text-rose-200"
            >
              Logout
            </button>
          </div>
        </div>
      )}
    </header>
  );
}