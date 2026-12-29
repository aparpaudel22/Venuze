import React, { useEffect, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Clapperboard, Ticket } from 'lucide-react';
import { SafeImage } from '../common/SafeImage';

export function MoviesPage({ movies, onSelectMovie, onBackHome }) {
  const [activeTab, setActiveTab] = useState('movies');
  const [slideIdx, setSlideIdx] = useState(0);

  useEffect(() => {
    if (movies.length === 0) return;
    const t = window.setInterval(() => setSlideIdx((p) => (p + 1) % movies.length), 5500);
    return () => window.clearInterval(t);
  }, [movies.length]);

  const featured = movies[slideIdx] || movies[0];

  return (
    <div className="min-h-screen bg-[#0B0E14] pb-16">
      <div className="border-b border-white/[0.07] bg-[#0F131C]">
        <div className="mx-auto flex max-w-[1260px] items-center justify-center gap-12 sm:gap-24 px-4">
          <button
            onClick={() => setActiveTab('movies')}
            className={`relative flex flex-col items-center gap-1.5 py-4 text-xs font-semibold uppercase cursor-pointer ${
              activeTab === 'movies' ? 'text-violet-400' : 'text-slate-400'
            }`}
          >
            <Clapperboard className="h-5 w-5" />
            <span>Movies</span>
            {activeTab === 'movies' && (
              <span className="absolute bottom-0 left-0 right-0 h-[3px] rounded-t-full bg-violet-500" />
            )}
          </button>
          <button
            onClick={() => setActiveTab('events')}
            className={`relative flex flex-col items-center gap-1.5 py-4 text-xs font-semibold uppercase cursor-pointer ${
              activeTab === 'events' ? 'text-violet-400' : 'text-slate-400'
            }`}
          >
            <Calendar className="h-5 w-5" />
            <span>Events</span>
            {activeTab === 'events' && (
              <span className="absolute bottom-0 left-0 right-0 h-[3px] rounded-t-full bg-violet-500" />
            )}
          </button>
        </div>
      </div>

      {activeTab === 'movies' ? (
        <div className="mx-auto max-w-[1260px] px-4 sm:px-6 lg:px-8 pt-6 space-y-10">
          {featured && (
            <div className="relative h-[240px] sm:h-[320px] w-full overflow-hidden rounded-2xl border border-white/[0.08]">
              <SafeImage src={featured.bannerUrl} alt={featured.title} className="absolute inset-0 h-full w-full object-cover" />
              <div className="absolute inset-0 bg-gradient-to-r from-[#07040F]/92 via-[#07040F]/55 to-transparent" />
              <div className="relative z-10 flex h-full flex-col justify-end p-6 sm:p-10 max-w-xl">
                <p className="text-xs font-medium text-emerald-400 mb-1.5">Now Showing</p>
                <h1 className="font-display text-2xl sm:text-4xl font-bold text-white">{featured.title}</h1>
                <p className="mt-2 text-xs sm:text-sm text-slate-300">
                  {featured.rating} Rated · {featured.language} · {featured.durationLabel}
                </p>
                <div className="mt-5">
                  <button
                    onClick={() => onSelectMovie(featured)}
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-5 py-2.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 cursor-pointer"
                  >
                    <Ticket className="h-4 w-4" />
                    <span>Book Now</span>
                  </button>
                </div>
              </div>
              <button
                onClick={() => setSlideIdx((p) => (p - 1 + movies.length) % movies.length)}
                className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 h-9 w-9 items-center justify-center rounded-full bg-black/50 text-white cursor-pointer"
                aria-label="Previous"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                onClick={() => setSlideIdx((p) => (p + 1) % movies.length)}
                className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 h-9 w-9 items-center justify-center rounded-full bg-black/50 text-white cursor-pointer"
                aria-label="Next"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
          )}

          <section>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white mb-6">Now Showing</h2>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
              {movies.map((movie) => (
                <article
                  key={movie.id}
                  onClick={() => onSelectMovie(movie)}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#161B26] hover:border-violet-500/50 cursor-pointer"
                >
                  <div className="relative aspect-[3/4] w-full overflow-hidden">
                    <SafeImage src={movie.posterUrl} alt={movie.title} className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-500" />
                  </div>
                  <div className="flex flex-1 flex-col justify-between p-4 gap-3">
                    <div>
                      <h3 className="font-display text-base font-bold text-white line-clamp-1">{movie.title}</h3>
                      <p className="mt-1 text-xs text-slate-400">
                        {movie.rating} Rated | {movie.language}
                      </p>
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectMovie(movie);
                      }}
                      className="w-full rounded-lg bg-emerald-500 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 cursor-pointer"
                    >
                      Book Now
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        </div>
      ) : (
        <div className="mx-auto max-w-[760px] px-4 py-20 text-center space-y-4">
          <h2 className="font-display text-2xl font-bold text-white">Events & Concerts — Coming Soon</h2>
          <p className="text-sm text-slate-400">Interactive 360° stage-view ticketing launches right after Cinema.</p>
          <button onClick={() => setActiveTab('movies')} className="rounded-lg bg-violet-600 px-5 py-2.5 text-xs font-semibold text-white cursor-pointer">
            Back to Movies
          </button>
          <button onClick={onBackHome} className="ml-3 rounded-lg border border-white/10 px-5 py-2.5 text-xs text-slate-300 cursor-pointer">
            Home
          </button>
        </div>
      )}
    </div>
  );
}