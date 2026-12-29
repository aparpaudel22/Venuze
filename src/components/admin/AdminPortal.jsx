import { useState } from "react";
import { Box, Bus, Film, Images, Plane, Sparkles, Trophy } from "lucide-react";
import { AdminHallStudio } from "./AdminHallStudio";
import { AdminHeroManager } from "./AdminHeroManager";
import { AdminMoviesManager } from "./AdminMoviesManager";
import { AdminNavbar } from "./AdminNavbar";
import { AdminTicketsPage } from "./AdminTicketsPage";

const COMING_SOON_META = {
  bus: {
    title: "Bus Backend Studio",
    desc: "Manage tourist coach operators, routes, deck layouts, and schedules.",
    icon: Bus,
  },
  airplane: {
    title: "Airplane Backend Studio",
    desc: "Manage airlines, domestic Himalayan routes, cabin seat maps, and fares.",
    icon: Plane,
  },
  stadium: {
    title: "Stadium Backend Studio",
    desc: "Manage arenas, stands, tiers, match fixtures, and gate capacities.",
    icon: Trophy,
  },
  events: {
    title: "Events Backend Studio",
    desc: "Manage concerts, festivals, standing zones, and VIP pass tiers.",
    icon: Sparkles,
  },
};

export function AdminPortal({
  authUser,
  authToken,
  halls = [],
  movies = [],
  onHallsUpdated,
  onHallDeleted,
  onMoviesUpdated,
  onHeroSlidesUpdated,
  onLogout,
}) {
  const [section, setSection] = useState("movies");
  const [movieTab, setMovieTab] = useState("catalog");

  const comingSoon = COMING_SOON_META[section];

  return (
    <div className="min-h-screen bg-[#0B0E14] text-slate-100">
     <AdminNavbar
        activeTab={section}
        onSelectTab={setSection}
        user={authUser}
        onLogout={onLogout}
      />

      <main className="mx-auto max-w-[1380px] px-4 sm:px-6 lg:px-8 py-8">
        {section === "movies" && (
          <div className="space-y-6">
            <div className="flex flex-wrap gap-2 border-b border-white/[0.08] pb-3">
              {[
                { id: "catalog", label: "Movies Catalog (Poster Upload)", icon: Film },
                { id: "hero", label: "Landing Hero Carousel", icon: Images },
                { id: "halls", label: "Halls, Showtimes & 2D/3D Studio", icon: Box },
              ].map(({ id, label, icon: Icon }) => {
                const active = movieTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setMovieTab(id)}
                    className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold transition cursor-pointer ${
                      active
                        ? "border-violet-500 bg-violet-600/25 text-white"
                        : "border-white/10 bg-[#131823] text-slate-300 hover:text-white"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            {movieTab === "catalog" && (
              <AdminMoviesManager
                authToken={authToken}
                movies={movies}
                onMoviesUpdated={onMoviesUpdated}
              />
            )}

            {movieTab === "hero" && (
              <AdminHeroManager
                authToken={authToken}
                onSlidesUpdated={onHeroSlidesUpdated}
              />
            )}

            {movieTab === "halls" && (
              <AdminHallStudio
                authToken={authToken}
                halls={halls}
                movies={movies}
                previewMovie={movies[0]}
                onHallsUpdated={onHallsUpdated}
                onHallDeleted={onHallDeleted}
              />
            )}
          </div>
        )}

        {section === "tickets" && (
          <AdminTicketsPage authToken={authToken} halls={halls} />
        )}

        {comingSoon && (
          <div className="mx-auto max-w-xl rounded-2xl border border-dashed border-white/15 bg-[#131823] p-12 text-center space-y-3">
            <comingSoon.icon className="mx-auto h-10 w-10 text-violet-400" />
            <h2 className="font-display text-2xl font-bold text-white">{comingSoon.title}</h2>
            <p className="text-sm text-slate-400">{comingSoon.desc}</p>
            <p className="text-xs font-semibold text-amber-300 pt-2">Coming Soon</p>
          </div>
        )}
      </main>
    </div>
  );
}