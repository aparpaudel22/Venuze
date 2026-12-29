import React, { useState } from 'react';
import { Bus, Music, Plane, Trophy, User, X } from 'lucide-react';

const META = {
  bus: {
    title: 'Bus Tickets — Coming Soon',
    subtitle: 'Virtual 3D coach seating inspection for Kathmandu, Pokhara, Chitwan, and Lumbini luxury tourist buses is coming next.',
    icon: Bus,
  },
  airplane: {
    title: 'Flight Tickets — Coming Soon',
    subtitle: 'Inspect cabin window angles and legroom in 3D before booking domestic flights across Nepal.',
    icon: Plane,
  },
  stadium: {
    title: 'Stadium Passes — Coming Soon',
    subtitle: 'Preview real pitch sightlines from every stand at TU Cricket Ground and Dasarath Rangasala.',
    icon: Trophy,
  },
  events: {
    title: 'Concerts & Events — Coming Soon',
    subtitle: 'Explore interactive 360° stage views for upcoming concerts and festivals across Kathmandu & Pokhara.',
    icon: Music,
  },
};

export function ComingSoonModal({ category, onClose, onOpenCinema }) {
  if (!category || category === 'cinema') return null;
  const info = META[category];
  const Icon = info.icon;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4" onClick={onClose}>
      <div
        className="w-full max-w-md rounded-2xl border border-white/10 bg-[#120E22] p-6 text-center shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-end -mt-2 -mr-2">
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-white cursor-pointer" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-600/20 text-violet-300">
          <Icon className="h-7 w-7" />
        </div>
        <h3 className="font-display text-2xl font-bold text-white">{info.title}</h3>
        <p className="text-sm text-slate-300 leading-relaxed">{info.subtitle}</p>
        <div className="pt-2 flex flex-col gap-2">
          <button
            onClick={() => {
              onClose();
              onOpenCinema();
            }}
            className="w-full rounded-xl bg-violet-600 py-3 text-xs font-semibold text-white hover:bg-violet-500 cursor-pointer"
          >
            Explore Cinema Tickets Now
          </button>
          <button
            onClick={onClose}
            className="w-full rounded-xl border border-white/10 py-2.5 text-xs font-medium text-slate-300 hover:bg-white/[0.05] cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

export function AuthModal({ currentEmail, onClose, onSignIn, onSignOut }) {
  const [email, setEmail] = useState(currentEmail || '');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4" onClick={onClose}>
      <div
        className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#120E22] p-6 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <User className="h-5 w-5 text-violet-400" />
            <h3 className="font-display text-xl font-bold text-white">
              {currentEmail ? 'Account' : 'Sign In to Venuze'}
            </h3>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>

        {currentEmail ? (
          <div className="space-y-4">
            <p className="text-sm text-slate-300">
              Signed in as <strong className="text-white">{currentEmail}</strong>. Tickets and QR receipts are emailed to this address automatically.
            </p>
            <button
              onClick={() => {
                onSignOut();
                onClose();
              }}
              className="w-full rounded-xl border border-rose-500/35 bg-rose-950/35 py-2.5 text-xs font-semibold text-rose-200 hover:bg-rose-900/40 cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!email.includes('@')) return;
              onSignIn(email.trim());
              onClose();
            }}
            className="space-y-4"
          >
            <p className="text-xs text-slate-400">
              Enter your email to pre-fill ticket delivery and keep your bookings handy.
            </p>
            <input
              type="email"
              required
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#0A0814] px-3.5 py-2.5 text-sm text-white outline-none focus:border-violet-500"
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-violet-600 py-3 text-xs font-semibold text-white hover:bg-violet-500 cursor-pointer"
            >
              Continue
            </button>
          </form>
        )}
      </div>
    </div>
  );
}