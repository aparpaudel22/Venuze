import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  User,
} from "lucide-react";

const TAB_TOKEN_KEY = "venuze_tab_token";

async function parseJsonSafe(res) {
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { error: `Server returned HTTP ${res.status} (non-JSON response).` };
  }
}

export function AuthPage({
  initialMode = "login",
  mode: modeProp,
  onBack,
  onClose,
  onAuthSuccess,
  onSuccess,
  onLoginSuccess,
  onSignedIn,
}) {
  const startingMode = (modeProp || initialMode) === "signup" ? "signup" : "login";
  const [mode, setMode] = useState(startingMode);
  const [step, setStep] = useState("form"); // "form" | "otp"

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [pendingTarget, setPendingTarget] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [info, setInfo] = useState(null);

  useEffect(() => {
    const next = (modeProp || initialMode) === "signup" ? "signup" : "login";
    setMode(next);
    setStep("form");
    setError(null);
    setInfo(null);
  }, [initialMode, modeProp]);

  const finishAuth = (data) => {
    const token = data?.token || data?.accessToken || data?.sessionToken;
    const user = data?.user || data?.account || null;

    if (!token) {
      setError(
        data?.error ||
          "Server did not return a login token. Check /api/auth/login response in server.js."
      );
      return;
    }

    try {
      sessionStorage.setItem(TAB_TOKEN_KEY, token);
      localStorage.removeItem("venuze_token");
      localStorage.removeItem("venuze_user_email");
    } catch {
      // ignore storage errors
    }

    const cb = onAuthSuccess || onSuccess || onLoginSuccess || onSignedIn;
    if (typeof cb === "function") {
      cb({token, user});
    } else {
      setError("Missing onAuthSuccess callback in App.jsx.");
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setError(null);
    setInfo(null);

    const loginValue = identifier.trim();
    if (!loginValue || !password) {
      setError("Enter your email or phone number and password.");
      return;
    }

    setSubmitting(true);
    try {
      const payload = loginValue.includes("@")
        ? { email: loginValue, identifier: loginValue, password }
        : { phone: loginValue, identifier: loginValue, password };

      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify(payload),
      });
      const data = await parseJsonSafe(res);

      if (!res.ok) {
        if (data.requiresVerification || data.requiresOtp) {
          setPendingTarget(loginValue);
          setStep("otp");
          setInfo(data.message || "Enter the verification code sent to you.");
          return;
        }
        setError(data.error || `Login failed (HTTP ${res.status}).`);
        return;
      }

      finishAuth(data);
    } catch (err) {
      setError(
        err?.message || "Cannot reach backend server. Make sure `node server.js` is running."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignup = async (e) => {
    e.preventDefault();
    setError(null);
    setInfo(null);

    const cleanName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = phone.trim();

    if (!cleanName) {
      setError("Please enter your full name.");
      return;
    }
    if (!cleanEmail || !cleanEmail.includes("@")) {
      setError("Please enter a valid email address.");
      return;
    }
    if (!password || password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        fullName: cleanName,
        name: cleanName,
        email: cleanEmail,
        phone: cleanPhone || undefined,
        password,
      };

      let res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify(payload),
      });

      // Fallback if your server uses /api/auth/register instead of /api/auth/signup
      if (res.status === 404) {
        res = await fetch("/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify(payload),
        });
      }

      const data = await parseJsonSafe(res);
      if (!res.ok) {
        setError(data.error || `Sign up failed (HTTP ${res.status}).`);
        return;
      }

      if (data.token) {
        finishAuth(data);
        return;
      }

      if (data.requiresOtp || data.requiresVerification || data.step === "otp") {
        setPendingTarget(cleanEmail || cleanPhone);
        setStep("otp");
        setInfo(
          data.message ||
            "Verification code sent. Enter the code below (check server terminal if in dev mode)."
        );
        return;
      }

      // If signup succeeded without returning a token, automatically log in
      const loginRes = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          email: cleanEmail,
          identifier: cleanEmail,
          password,
        }),
      });
      const loginData = await parseJsonSafe(loginRes);
      if (!loginRes.ok) {
        setMode("login");
        setIdentifier(cleanEmail);
        setInfo(data.message || "Account created! Please sign in.");
        return;
      }
      finishAuth(loginData);
    } catch (err) {
      setError(
        err?.message || "Cannot reach backend server. Make sure `node server.js` is running."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError(null);
    setInfo(null);

    const code = otpCode.trim();
    if (!code) {
      setError("Enter the verification code.");
      return;
    }

    setSubmitting(true);
    try {
      const target = pendingTarget || email.trim() || identifier.trim();
      const res = await fetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          email: target.includes("@") ? target : undefined,
          phone: !target.includes("@") ? target : undefined,
          identifier: target,
          code,
          otp: code,
        }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        setError(data.error || `Verification failed (HTTP ${res.status}).`);
        return;
      }
      if (data.token) {
        finishAuth(data);
        return;
      }
      setStep("form");
      setMode("login");
      setIdentifier(target);
      setInfo(data.message || "Verified! You can now log in.");
    } catch (err) {
      setError(err?.message || "Verification request failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleBack = () => {
    if (typeof onBack === "function") return onBack();
    if (typeof onClose === "function") return onClose();
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center bg-[#07040F] px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#10141F] p-6 sm:p-8 shadow-2xl space-y-6">
        <div className="flex items-center justify-between">
          {(onBack || onClose) ? (
            <button
              type="button"
              onClick={handleBack}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back</span>
            </button>
          ) : (
            <span />
          )}
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Secure Account</span>
          </span>
        </div>

        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold text-white">
            {step === "otp"
              ? "Verify Your Account"
              : mode === "login"
              ? "Welcome Back to Venuze"
              : "Create Your Venuze Account"}
          </h1>
          <p className="text-xs text-slate-400">
            {step === "otp"
              ? `Enter the verification code sent to ${pendingTarget}.`
              : mode === "login"
              ? "Sign in to access My Tickets, Rewards, and faster checkout."
              : "Sign up to save tickets, earn reward points, and redeem free passes."}
          </p>
        </div>

        {step === "form" && (
          <div className="grid grid-cols-2 rounded-xl border border-white/[0.08] bg-[#0B0E16] p-1">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
                setInfo(null);
              }}
              className={`rounded-lg py-2 text-xs font-semibold transition cursor-pointer ${
                mode === "login"
                  ? "bg-violet-600 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Log In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("signup");
                setError(null);
                setInfo(null);
              }}
              className={`rounded-lg py-2 text-xs font-semibold transition cursor-pointer ${
                mode === "signup"
                  ? "bg-violet-600 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Sign Up
            </button>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        {info && (
          <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/35 px-4 py-3 text-xs text-emerald-200">
            {info}
          </div>
        )}

        {step === "otp" ? (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">Verification Code</span>
              <div className="relative">
                <KeyRound className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  placeholder="Enter 6-digit code"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#161B29] pl-9 pr-3.5 py-2.5 text-sm font-mono-data tracking-widest text-white outline-none focus:border-violet-500"
                />
              </div>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-emerald-500 py-3 text-sm font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-60 cursor-pointer"
            >
              {submitting ? "Verifying..." : "Verify & Continue"}
            </button>

            <button
              type="button"
              onClick={() => {
                setStep("form");
                setError(null);
              }}
              className="w-full text-center text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              Back to {mode === "login" ? "Log In" : "Sign Up"}
            </button>
          </form>
        ) : mode === "login" ? (
          <form onSubmit={handleLogin} className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">Email or Phone</span>
              <div className="relative">
                <Mail className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  autoComplete="username"
                  placeholder="you@example.com or 98XXXXXXXX"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#161B29] pl-9 pr-3.5 py-2.5 text-sm text-white outline-none focus:border-violet-500"
                />
              </div>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">Password</span>
              <div className="relative">
                <Lock className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  placeholder="Enter password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#161B29] pl-9 pr-10 py-2.5 text-sm text-white outline-none focus:border-violet-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-violet-600 py-3 text-sm font-bold text-white hover:bg-violet-500 disabled:opacity-60 cursor-pointer"
            >
              {submitting ? "Signing In..." : "Log In"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleSignup} className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">Full Name</span>
              <div className="relative">
                <User className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  autoComplete="name"
                  placeholder="Your full name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#161B29] pl-9 pr-3.5 py-2.5 text-sm text-white outline-none focus:border-violet-500"
                />
              </div>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">Email Address</span>
              <div className="relative">
                <Mail className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#161B29] pl-9 pr-3.5 py-2.5 text-sm text-white outline-none focus:border-violet-500"
                />
              </div>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">
                Phone Number <span className="text-slate-500">(optional)</span>
              </span>
              <div className="relative">
                <Phone className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="tel"
                  autoComplete="tel"
                  placeholder="98XXXXXXXX"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#161B29] pl-9 pr-3.5 py-2.5 text-sm text-white outline-none focus:border-violet-500"
                />
              </div>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">Password</span>
              <div className="relative">
                <Lock className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  placeholder="At least 6 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#161B29] pl-9 pr-10 py-2.5 text-sm text-white outline-none focus:border-violet-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-emerald-500 py-3 text-sm font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-60 cursor-pointer"
            >
              {submitting ? "Creating Account..." : "Create Account"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}