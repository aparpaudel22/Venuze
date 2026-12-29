import { useCallback, useEffect, useState } from "react";
import { AccountPage } from "./components/account/AccountPage";
import { AdminPortal } from "./components/admin/AdminPortal";
import { AuthPage } from "./components/auth/AuthPage";
import { SeatSelectionPage } from "./components/booking/SeatSelectionPage";
import { CheckoutModal } from "./components/checkout/CheckoutModal";
import { ComingSoonModal } from "./components/common/InfoModals";
import { VenuzeLanding } from "./components/landing/VenuzeLanding";
import { Navbar } from "./components/layout/Navbar";
import { MovieDetailsPage } from "./components/movies/MovieDetailsPage";
import { MoviesPage } from "./components/movies/MoviesPage";
import { MyTicketsPage } from "./components/tickets/MyTicketsPage";

// sessionStorage survives page refresh (F5 / Cmd+R) and auto-clears ONLY when the tab is closed
const SESSION_KEY = "venuze_tab_token";

function readStoredToken() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY) || "";
    if (!raw || raw === "undefined" || raw === "null") return "";
    return raw;
  } catch {
    return "";
  }
}

function getHallsSignature(list) {
  if (!Array.isArray(list)) return "";
  return list
    .map((h) =>
      [
        h.id,
        h.updatedAt || "",
        h.visualizationState || "",
        h.enable3D ? 1 : 0,
        h.enable360 ? 1 : 0,
        JSON.stringify(h.visualProfile || {}),
        Array.isArray(h.rows) ? h.rows.length : 0,
        h.declaredCapacity ?? "",
      ].join("|")
    )
    .join(";;");
}

export default function App() {
  const [route, setRoute] = useState("home");
  const [movies, setMovies] = useState([]);
  const [halls, setHalls] = useState([]);
  const [heroSlides, setHeroSlides] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [accountData, setAccountData] = useState(null);
  const [bootError, setBootError] = useState(null);

  const [authToken, setAuthToken] = useState(() => readStoredToken());
  const [authUser, setAuthUser] = useState(null);
  const [authMode, setAuthMode] = useState("login");
  const [authChecking, setAuthChecking] = useState(() => Boolean(readStoredToken()));

  const [selectedMovie, setSelectedMovie] = useState(null);
  const [selectedShowtime, setSelectedShowtime] = useState(null);
  const [selectedDateOption, setSelectedDateOption] = useState(null);
  const [selectedHall, setSelectedHall] = useState(null);
  const [checkoutSeats, setCheckoutSeats] = useState(null);
  const [comingSoonCategory, setComingSoonCategory] = useState(null);
  const [toast, setToast] = useState(null);

  const showToast = useCallback((msg) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3000);
  }, []);

  const persistToken = useCallback((token) => {
    const clean =
      typeof token === "string" && token && token !== "undefined" && token !== "null"
        ? token
        : "";
    setAuthToken(clean);
    try {
      if (clean) {
        sessionStorage.setItem(SESSION_KEY, clean);
      } else {
        sessionStorage.removeItem(SESSION_KEY);
      }
    } catch {
      // ignore storage quota errors
    }
    return clean;
  }, []);

  const loadCatalog = useCallback(async () => {
    try {
      const [moviesRes, hallsRes] = await Promise.all([
        fetch("/api/movies", { cache: "no-store" }),
        fetch("/api/halls", { cache: "no-store" }),
      ]);
      if (!moviesRes.ok || !hallsRes.ok) {
        throw new Error("Unable to reach Venuze backend API.");
      }
      const [moviesData, hallsData] = await Promise.all([moviesRes.json(), hallsRes.json()]);
      setMovies(Array.isArray(moviesData.movies) ? moviesData.movies : []);
      if (Array.isArray(moviesData.heroSlides)) {
        setHeroSlides(moviesData.heroSlides);
      }
      const freshHalls = Array.isArray(hallsData.halls) ? hallsData.halls : [];
      setHalls(freshHalls);
      setBootError(null);
    } catch (err) {
      setBootError(err?.message || "Unable to reach Venuze backend API.");
    }
  }, []);

  const refreshTickets = useCallback(
    async (tokenOverride) => {
      const token = tokenOverride !== undefined ? tokenOverride : authToken;
      if (!token) {
        setTickets([]);
        return [];
      }
      try {
        const res = await fetch("/api/tickets", {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        if (res.status === 401) {
          setTickets([]);
          return [];
        }
        if (!res.ok) return [];
        const data = await res.json();
        const list = Array.isArray(data.tickets) ? data.tickets : [];
        setTickets(list);
        return list;
      } catch {
        return [];
      }
    },
    [authToken]
  );

  const refreshAccount = useCallback(
    async (tokenOverride) => {
      const token = tokenOverride !== undefined ? tokenOverride : authToken;
      if (!token) {
        setAccountData(null);
        return null;
      }
      try {
        const res = await fetch("/api/account", {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        if (res.status === 401) {
          setAccountData(null);
          return null;
        }
        if (!res.ok) return null;
        const data = await res.json();
        setAccountData(data);
        if (data?.user) setAuthUser(data.user);
        return data;
      } catch {
        return null;
      }
    },
    [authToken]
  );

  // Initial catalog boot
  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  // Live Admin -> User auto-sync for halls, 3D/360 approvals & AI visualProfile updates
  useEffect(() => {
    let active = true;
    let lastSig = "";

    const syncHallsLive = async () => {
      try {
        const res = await fetch("/api/halls", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (!active || !Array.isArray(data.halls)) return;

        const nextSig = getHallsSignature(data.halls);
        if (nextSig === lastSig) return;
        lastSig = nextSig;

        setHalls(data.halls);
        setSelectedHall((prev) => {
          if (!prev) return prev;
          return data.halls.find((h) => h.id === prev.id) || null;
        });
      } catch {
        // retry on next interval / focus
      }
    };

    const intervalId = window.setInterval(syncHallsLive, 12000);
    const onFocus = () => {
      syncHallsLive();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") syncHallsLive();
    };

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  // Restore session on page refresh (F5 / Cmd+R) within the same tab
  useEffect(() => {
    const token = readStoredToken();
    if (!token) {
      setAuthChecking(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/auth/me", {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        if (!res.ok) {
          if (!cancelled) {
            persistToken("");
            setAuthUser(null);
            setTickets([]);
            setAccountData(null);
          }
          return;
        }
        const data = await res.json();
        const user = data?.user || data;
        if (!cancelled && user && (user.email || user.id || user.role)) {
          setAuthUser(user);
          await Promise.all([refreshTickets(token), refreshAccount(token)]);
        }
      } catch {
        // keep token for transient network blip
      } finally {
        if (!cancelled) setAuthChecking(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [persistToken, refreshAccount, refreshTickets]);

  const openAuth = useCallback((mode = "login") => {
    setAuthMode(mode === "signup" ? "signup" : "login");
    setRoute("auth");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  // Accepts BOTH handleAuthSuccess({ token, user }) AND handleAuthSuccess(token, user)
  const handleAuthSuccess = useCallback(
    async (arg1, arg2) => {
      const payload =
        arg1 && typeof arg1 === "object"
          ? arg1
          : { token: arg1, user: arg2 };

      const cleanToken = persistToken(payload?.token);
      const userObj = payload?.user || null;

      if (userObj) {
        setAuthUser(userObj);
      }
      setAuthChecking(false);

      if (cleanToken) {
        await Promise.all([refreshTickets(cleanToken), refreshAccount(cleanToken)]);
      }

      const isAdminUser =
        userObj?.role === "admin" || userObj?.isAdmin === true;

      if (isAdminUser) {
        setRoute("admin");
        showToast("Signed in to Venuze Admin Console.");
      } else {
        setRoute("home");
        showToast(
          userObj?.name
            ? `Welcome back, ${userObj.name}!`
            : userObj?.email
              ? `Signed in as ${userObj.email}`
              : "Signed in successfully!"
        );
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [persistToken, refreshAccount, refreshTickets, showToast]
  );

  const handleLogout = useCallback(async () => {
    const token = authToken || readStoredToken();
    if (token) {
      fetch("/api/auth/logout", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
    persistToken("");
    setAuthUser(null);
    setTickets([]);
    setAccountData(null);
    setCheckoutSeats(null);
    setRoute("home");
    showToast("Signed out.");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [authToken, persistToken, showToast]);

  const handleNavigate = useCallback(
    (next) => {
      if (next === "login") {
        openAuth("login");
        return;
      }
      if (next === "signup") {
        openAuth("signup");
        return;
      }
      setRoute(next);
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [openAuth]
  );

  const handleCategorySelect = useCallback((category) => {
    if (category === "cinema") {
      setRoute("movies");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      setComingSoonCategory(category);
    }
  }, []);

  const handleSelectMovie = useCallback((movie) => {
    setSelectedMovie(movie);
    setRoute("movie-detail");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const handleSelectShowtime = useCallback((showtime, dateOption, hall) => {
    const latestHall = halls.find((h) => h.id === hall.id) || hall;
    setSelectedShowtime(showtime);
    setSelectedDateOption(dateOption);
    setSelectedHall(latestHall);
    setRoute("seats");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [halls]);

  const handleHallsUpdated = useCallback(
    (updatedHall, isNew) => {
      if (!updatedHall) return;
      setHalls((prev) => {
        if (isNew) return [...prev, updatedHall];
        const exists = prev.some((h) => h.id === updatedHall.id);
        return exists
          ? prev.map((h) => (h.id === updatedHall.id ? updatedHall : h))
          : [...prev, updatedHall];
      });
      setSelectedHall((prev) => (prev?.id === updatedHall.id ? updatedHall : prev));
    },
    []
  );

  const handleHallDeleted = useCallback((hallId) => {
    setHalls((prev) => prev.filter((h) => h.id !== hallId));
    setSelectedHall((prev) => (prev?.id === hallId ? null : prev));
  }, []);

  const handleBookingSuccess = useCallback(
    async (ticket, meta) => {
      if (ticket) {
        setTickets((prev) => [ticket, ...prev]);
      }
      if (meta?.pointsEarned) {
        showToast(`Booking confirmed! +${meta.pointsEarned} reward pts earned.`);
      } else {
        showToast("Booking confirmed!");
      }
      if (authToken) {
        await Promise.all([refreshTickets(authToken), refreshAccount(authToken)]);
      }
    },
    [authToken, refreshAccount, refreshTickets, showToast]
  );

  const isAdmin =
    authUser?.role === "admin" || authUser?.isAdmin === true;

  // Render full Admin Console when signed in as admin
  if (!authChecking && isAdmin && route === "admin") {
    return (
      <div className="min-h-screen bg-[#07040F] text-[#F4F2FA] flex flex-col">
        <AdminPortal
          halls={halls}
          movies={movies}
          heroSlides={heroSlides}
          authToken={authToken}
          user={authUser}
          adminUser={authUser}
          onHallsUpdated={handleHallsUpdated}
          onHallDeleted={handleHallDeleted}
          onMoviesUpdated={(nextMovies) => {
            if (Array.isArray(nextMovies)) setMovies(nextMovies);
            else loadCatalog();
          }}
          onHeroSlidesUpdated={(nextSlides) => {
            if (Array.isArray(nextSlides)) setHeroSlides(nextSlides);
            else loadCatalog();
          }}
          onRefreshCatalog={loadCatalog}
          onLogout={handleLogout}
          onBackToSite={() => {
            setRoute("home");
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
        {toast && (
          <div className="fixed bottom-6 right-6 z-50 rounded-xl border border-violet-500/40 bg-[#150F2B] px-4 py-2.5 text-xs font-medium text-white shadow-2xl">
            {toast}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#07040F] text-[#F4F2FA] flex flex-col">
      <Navbar
        route={route}
        ticketCount={tickets.length}
        user={authUser}
        currentUser={authUser}
        userEmail={authUser?.email || null}
        isAdmin={isAdmin}
        authChecking={authChecking}
        onNavigate={handleNavigate}
        onCategorySelect={handleCategorySelect}
        onOpenAuth={(mode) => openAuth(mode || "login")}
        onOpenLogin={() => openAuth("login")}
        onOpenSignup={() => openAuth("signup")}
        onOpenAccount={() => {
          setRoute("account");
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
        onOpenAdmin={() => {
          if (isAdmin) setRoute("admin");
          else openAuth("login");
        }}
        onLogout={handleLogout}
        onSignOut={handleLogout}
      />

      {bootError && (
        <div className="mx-auto mt-4 max-w-2xl rounded-xl border border-rose-500/40 bg-rose-950/50 px-4 py-3 text-sm text-rose-200">
          {bootError}
        </div>
      )}

      <main className="flex-1">
        {route === "home" && (
          <VenuzeLanding
            movies={movies}
            heroSlides={heroSlides}
            onExploreMovies={() => handleNavigate("movies")}
            onSelectMovie={handleSelectMovie}
            onCategorySelect={handleCategorySelect}
            onCopyPromo={(code) =>
              showToast(`Promo code ${code} copied — apply at checkout!`)
            }
          />
        )}

        {route === "movies" && (
          <MoviesPage
            movies={movies}
            onSelectMovie={handleSelectMovie}
            onBackHome={() => handleNavigate("home")}
          />
        )}

        {route === "movie-detail" && selectedMovie && (
          <MovieDetailsPage
            movie={selectedMovie}
            halls={halls}
            onBack={() => handleNavigate("movies")}
            onSelectShowtime={handleSelectShowtime}
          />
        )}

        {route === "seats" &&
          selectedMovie &&
          selectedShowtime &&
          selectedDateOption &&
          selectedHall && (
            <SeatSelectionPage
              movie={selectedMovie}
              showtime={selectedShowtime}
              dateOption={selectedDateOption}
              hall={selectedHall}
              allowFreeExplore={false}
              onBack={() => handleNavigate("movie-detail")}
              onProceedToCheckout={(seats) => {
                if (!authUser) {
                  showToast("Please sign in to complete your booking.");
                  openAuth("login");
                  return;
                }
                setCheckoutSeats(seats);
              }}
            />
          )}

        {route === "tickets" && (
          <MyTicketsPage
            tickets={tickets}
            user={authUser}
            authToken={authToken}
            onOpenAuth={() => openAuth("login")}
            onBrowseMovies={() => handleNavigate("movies")}
          />
        )}

        {route === "account" && (
          <AccountPage
            user={authUser}
            accountData={accountData}
            tickets={tickets}
            authToken={authToken}
            onRefreshAccount={() => refreshAccount(authToken)}
            onRefreshTickets={() => refreshTickets(authToken)}
            onOpenAuth={() => openAuth("login")}
            onViewTickets={() => handleNavigate("tickets")}
            onBrowseMovies={() => handleNavigate("movies")}
            onLogout={handleLogout}
            onCopyCode={(code) => showToast(`Reward code ${code} copied!`)}
          />
        )}

        {route === "auth" && (
          <AuthPage
            initialMode={authMode}
            onAuthSuccess={handleAuthSuccess}
            onSuccess={handleAuthSuccess}
            onAuthenticated={handleAuthSuccess}
            onCancel={() => handleNavigate("home")}
          />
        )}
      </main>

      {checkoutSeats &&
        selectedMovie &&
        selectedShowtime &&
        selectedDateOption &&
        selectedHall && (
          <CheckoutModal
            movie={selectedMovie}
            hall={selectedHall}
            showtime={selectedShowtime}
            dateOption={selectedDateOption}
            selectedSeats={checkoutSeats}
            authToken={authToken}
            defaultName={authUser?.name || ""}
            defaultEmail={authUser?.email || ""}
            onClose={() => setCheckoutSeats(null)}
            onSuccess={handleBookingSuccess}
            onViewMyTickets={() => {
              setCheckoutSeats(null);
              handleNavigate("tickets");
            }}
          />
        )}

      {comingSoonCategory && (
        <ComingSoonModal
          category={comingSoonCategory}
          onClose={() => setComingSoonCategory(null)}
          onOpenCinema={() => handleNavigate("movies")}
        />
      )}

      {toast && (
        <div className="fixed bottom-6 right-6 z-50 rounded-xl border border-violet-500/40 bg-[#150F2B] px-4 py-2.5 text-xs font-medium text-white shadow-2xl">
          {toast}
        </div>
      )}
    </div>
  );
}