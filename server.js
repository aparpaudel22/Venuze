import "dotenv/config";
import crypto from "crypto";
import express from "express";
import fs from "fs";
import http from "http";
import path from "path";
import nodemailer from "nodemailer";
import QRCode from "qrcode";
import { GoogleGenAI } from "@google/genai";
import { createServer as createViteServer } from "vite";
import { PROMO_OFFERS, SEED_HALLS, SEED_MOVIES } from "./server/seedData.js";
import { computeHallSeats, countSellableSeats } from "./src/utils/hallGeometry.js";


const PORT = Number(process.env.PORT) || 3000;
const STORE_DIR = path.resolve(process.cwd(), "data");
const STORE_FILE = path.join(STORE_DIR, "venuze_store.json");
const UPLOADS_DIR = path.join(STORE_DIR, "uploads");
const UPLOAD_FOLDERS = new Set(["posters", "hero", "halls", "trailers"]);
const MAX_UPLOAD_BYTES = 6 * 1024 * 1024; // 6 MB per image
const MAX_TRAILER_BYTES = 150 * 1024 * 1024; // 150 MB per trailer video
const KTM_TZ = "Asia/Kathmandu";
const KTM_OFFSET_MINUTES = 345; // UTC+05:45 (Nepal has no DST)
const SHOWTIME_CUTOFF_MINUTES = 5;

const ALLOWED_IMAGE_MIME = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const ALLOWED_VIDEO_MIME = {
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "video/x-m4v": "m4v",
};

const ALLOWED_VIDEO_EXTS = new Set(["mp4", "webm", "mov", "m4v"]);

const REWARD_POINTS_BY_CATEGORY = {
  movie: 10,
  bus: 15,
  airplane: 15,
  stadium: 20,
  event: 25,
};

const REWARD_TIERS = [
  {
    points: 500,
    key: "tier_500",
    title: "1 Free Movie Ticket",
    description: "Makes 1 movie ticket price NPR 0 at checkout (one-time code).",
    eligibleCategories: ["movie"],
    discountType: "free_ticket",
    freeTickets: 1,
    discountPct: 100,
  },
  {
    points: 1000,
    key: "tier_1000",
    title: "1 Free Bus, Stadium or Event Ticket",
    description: "Claim 1 free ticket on Bus, Stadium, or Events (one-time code).",
    eligibleCategories: ["bus", "stadium", "event"],
    discountType: "free_ticket",
    freeTickets: 1,
    discountPct: 100,
  },
  {
    points: 1500,
    key: "tier_1500",
    title: "50% Off Flight OR 2 Free Tickets",
    description: "50% off an Airplane ticket OR 2 free Movie/Bus/Stadium tickets.",
    eligibleCategories: ["airplane", "movie", "bus", "stadium"],
    discountType: "tier_1500",
    freeTickets: 2,
    discountPct: 50,
  },
];

const DEFAULT_HERO_SLIDES = [
  {
    id: "hero-default-1",
    kicker: "Tickets · Experiences · Nepal",
    titleLine1: "Your Next",
    titleLine2: "Experience",
    titleAccent: "Awaits",
    subtitle:
      "Book movie tickets across Nepal's premier multiplexes — and step inside your exact seat in 3D before you pay.",
    image: "/assets/hero_cinema_banner_1798540133979.jpg",
    cta: "Explore Movies",
    active: true,
    createdAt: "2026-12-20T00:00:00.000Z",
  },
  {
    id: "hero-default-2",
    kicker: "Dolby Atmos · Laser 3D",
    titleLine1: "See The Screen",
    titleLine2: "From Your",
    titleAccent: "Exact Seat",
    subtitle:
      "Inspect true distance, elevation rake, and 360° sightlines at QFX Chhaya Center, Labim Mall, and Midtown Pokhara.",
    image: "/assets/poster_cosmic_titan_1798540134635.jpg",
    cta: "Browse Showtimes",
    active: true,
    createdAt: "2026-12-20T00:00:00.000Z",
  },
  {
    id: "hero-default-3",
    kicker: "Instant QR · eSewa & Khalti",
    titleLine1: "Zero Queues,",
    titleLine2: "Built For",
    titleAccent: "Nepal",
    subtitle:
      "Pay securely via eSewa, Khalti, or mobile banking and receive a verifiable QR ticket in your inbox instantly.",
    image: "/assets/poster_mustang_echoes_1798540137495.jpg",
    cta: "Book Now",
    active: true,
    createdAt: "2026-12-20T00:00:00.000Z",
  },
];

// ---------------------------------------------------------------------------
// Security & Auth Utilities
// ---------------------------------------------------------------------------
const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const OTP_TTL_MS = 1000 * 60 * 10; // 10 minutes
const OTP_COOLDOWN_MS = 1000 * 30; // 30 seconds
const OTP_MAX_ATTEMPTS = 5;

const sessions = new Map(); // token -> { userId, role, email, name, expiresAt }
const otpRecords = new Map(); // identifier -> { hash, channel, expiresAt, attempts, lastSentAt }
const resetTokens = new Map(); // tokenHash -> { userId, expiresAt }

function setNoStore(res) {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
}

function safeHex(val, fallback) {
  const s = String(val || "").trim();
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toLowerCase() : fallback;
}

function clampNum(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function getDefaultVisualProfile() {
  return {
    wallPaletteHex: "#332b28",
    carpetPaletteHex: "#252834",
    seatPaletteHex: "#5e2c42",
    accentLightHex: "#f2c98a",
    bgHex: "#0b0b10",
    warmth: 0.65,
    contrast: 1.04,
    exposure: 1.24,
    bloomStrength: 0.2,
    grainIntensity: 0.014,
    fogDensity: 0.01,
    vignetteStrength: 0.26,
    clearcoatLevel: 0.45,
    roughnessBias: -0.04,
    screenCurvatureDeg: 10,
    hasBrassTrim: true,
    hasPlanarStage: true,
  };
}

function normalizeVisualProfile(raw) {
  const d = getDefaultVisualProfile();
  const src = raw && typeof raw === "object" ? raw : {};
  return {
    wallPaletteHex: safeHex(src.wallPaletteHex, d.wallPaletteHex),
    carpetPaletteHex: safeHex(src.carpetPaletteHex, d.carpetPaletteHex),
    seatPaletteHex: safeHex(src.seatPaletteHex, d.seatPaletteHex),
    accentLightHex: safeHex(src.accentLightHex, d.accentLightHex),
    bgHex: safeHex(src.bgHex, d.bgHex),
    warmth: clampNum(src.warmth, 0, 1, d.warmth),
    contrast: clampNum(src.contrast, 0.95, 1.2, d.contrast),
    // Keep seats & rows clearly readable across every hall
    exposure: clampNum(src.exposure, 1.12, 1.35, d.exposure),
    bloomStrength: clampNum(src.bloomStrength, 0.12, 0.32, d.bloomStrength),
    grainIntensity: clampNum(src.grainIntensity, 0, 0.03, d.grainIntensity),
    fogDensity: clampNum(src.fogDensity, 0.006, 0.016, d.fogDensity),
    vignetteStrength: clampNum(src.vignetteStrength, 0.12, 0.4, d.vignetteStrength),
    clearcoatLevel: clampNum(src.clearcoatLevel, 0, 1, d.clearcoatLevel),
    roughnessBias: clampNum(src.roughnessBias, -0.2, 0.2, d.roughnessBias),
    screenCurvatureDeg: clampNum(src.screenCurvatureDeg, 0, 28, d.screenCurvatureDeg),
    hasBrassTrim: typeof src.hasBrassTrim === "boolean" ? src.hasBrassTrim : d.hasBrassTrim,
    hasPlanarStage: typeof src.hasPlanarStage === "boolean" ? src.hasPlanarStage : d.hasPlanarStage,
  };
}

function readPhotoAsImageBlock(photo) {
  const raw = String(photo?.dataUrl || photo?.url || "").trim();
  if (!raw) return null;

  const dataMatch = raw.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (dataMatch) {
    return { type: "image", mime_type: dataMatch[1], data: dataMatch[2] };
  }

  if (raw.startsWith("/uploads/") && !raw.includes("..")) {
    try {
      const rel = raw.replace(/^\/uploads\//, "");
      const abs = path.resolve(UPLOADS_DIR, rel);
      const root = path.resolve(UPLOADS_DIR);
      if (!abs.startsWith(root + path.sep) || !fs.existsSync(abs)) return null;
      const ext = path.extname(abs).toLowerCase();
      const mime =
        ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
      const data = fs.readFileSync(abs).toString("base64");
      return { type: "image", mime_type: mime, data };
    } catch {
      return null;
    }
  }
  return null;
}

function safeEqualString(a, b) {
  const bufA = Buffer.from(String(a || ""), "utf8");
  const bufB = Buffer.from(String(b || ""), "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(":")) return false;
  const [salt, keyHex] = storedHash.split(":");
  const derived = crypto.scryptSync(String(password), salt, 64);
  const keyBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function hmacDigest(value) {
  return crypto.createHmac("sha256", SESSION_SECRET).update(String(value)).digest("hex");
}

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function normalizeNepalPhone(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  if (/^977(9[678]\d{8})$/.test(digits)) return `+${digits}`;
  if (/^9[678]\d{8}$/.test(digits)) return `+977${digits}`;
  return null;
}

function isValidEmail(val) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(val || "").trim());
}

function normalizeCategory(raw) {
  const val = String(raw || "movie").trim().toLowerCase();
  if (val === "movies" || val === "cinema") return "movie";
  if (val === "buses") return "bus";
  if (val === "airplanes" || val === "plane" || val === "flight" || val === "flights") {
    return "airplane";
  }
  if (val === "stadiums") return "stadium";
  if (val === "events") return "event";
  return val || "movie";
}

function sanitizeMediaUrl(raw, fallback = "") {
  const value = String(raw || "").trim();
  if (!value) return fallback;
  if (value.startsWith("/uploads/") && !value.includes("..")) return value;
  if (value.startsWith("/assets/") && !value.includes("..")) return value;
  if (value.startsWith("/src/assets/") && !value.includes("..")) return value;
  try {
    const parsed = new URL(value);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    return fallback;
  }
  return fallback;
}

function createSessionForUser(user) {
  const token = crypto.randomBytes(32).toString("hex");
  const session = {
    userId: user.id,
    role: user.role || "customer",
    email: user.email || "",
    phone: user.phone || "",
    name: user.name || "Customer",
    expiresAt: Date.now() + SESSION_TTL_MS,
  };
  sessions.set(token, session);
  return { token, session };
}

function extractBearerToken(req) {
  const header = String(req.headers.authorization || "");
  if (!header.startsWith("Bearer ")) return "";
  return header.slice(7).trim();
}

function getSessionFromReq(req) {
  const token = extractBearerToken(req);
  if (!token) return null;
  const session = sessions.get(token);
  if (!session) return null;
  if (Date.now() > session.expiresAt) {
    sessions.delete(token);
    return null;
  }
  return { token, ...session };
}

function requireAuth(req, res, next) {
  const session = getSessionFromReq(req);
  if (!session) {
    res.status(401).json({ error: "Please log in to continue." });
    return;
  }
  req.authUser = session;
  next();
}

function requireAdmin(req, res, next) {
  const session = getSessionFromReq(req);
  if (!session) {
    res.status(401).json({ error: "Admin login required." });
    return;
  }
  if (session.role !== "admin") {
    res.status(403).json({ error: "Admin access only." });
    return;
  }
  req.authUser = session;
  next();
}

function toPublicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email || "",
    phone: user.phone || "",
    role: user.role || "customer",
    points: Number(user.points || 0),
    createdAt: user.createdAt,
  };
}

// ---------------------------------------------------------------------------
// OTP Delivery (SMTP Email + Meta WhatsApp Cloud API with terminal fallback)
// ---------------------------------------------------------------------------
async function sendEmailOtp(toEmail, otp) {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT) || 587;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.SMTP_FROM || user || "no-reply@venuze.local";

  if (!host || !user || !pass) {
    console.log(`[VENUZE OTP - EMAIL FALLBACK] To: ${toEmail} | Code: ${otp} (expires in 10m)`);
    return { delivered: false, fallback: "terminal" };
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });

  await transporter.sendMail({
    from,
    to: toEmail,
    subject: "Venuze Password Reset Code",
    text: `Your Venuze verification code is ${otp}. It expires in 10 minutes.`,
    html: `<div style="font-family:sans-serif;padding:16px"><h2>Venuze Verification Code</h2><p>Your 6-digit password reset code is:</p><div style="font-size:28px;font-weight:bold;letter-spacing:6px;margin:16px 0">${otp}</div><p>This code expires in 10 minutes.</p></div>`,
  });

  return { delivered: true, channel: "email" };
}

async function sendWhatsAppOtp(toPhone, otp) {
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const toDigits = String(toPhone || "").replace(/\D/g, "");

  if (!accessToken || !phoneNumberId) {
    console.log(`[VENUZE OTP - WHATSAPP FALLBACK] To: ${toPhone} | Code: ${otp} (expires in 10m)`);
    return { delivered: false, fallback: "terminal" };
  }

  const resp = await fetch(
    `https://graph.facebook.com/v20.0/${encodeURIComponent(phoneNumberId)}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: toDigits,
        type: "text",
        text: {
          body: `Your Venuze password reset code is ${otp}. It expires in 10 minutes.`,
        },
      }),
    }
  );

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`WhatsApp API error: ${errText}`);
  }
  return { delivered: true, channel: "whatsapp" };
}

// ---------------------------------------------------------------------------
// Store Persistence
// ---------------------------------------------------------------------------
function ensureUploadDirs() {
  if (!fs.existsSync(STORE_DIR)) fs.mkdirSync(STORE_DIR, { recursive: true });
  if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  for (const folder of UPLOAD_FOLDERS) {
    const full = path.join(UPLOADS_DIR, folder);
    if (!fs.existsSync(full)) fs.mkdirSync(full, { recursive: true });
  }
}

function defaultSoldSeats() {
  return {
    DEFAULT_PATTERN: ["F5", "F6", "F8", "F9", "E6", "E7"],
  };
}

function normalizeHall(hall) {
  return {
    ...hall,
    schedules: Array.isArray(hall.schedules) ? hall.schedules : [],
    useCustomScheduleOnly: Boolean(hall.useCustomScheduleOnly),
    referencePhotos: Array.isArray(hall.referencePhotos) ? hall.referencePhotos : [],
    visualProfile: normalizeVisualProfile(hall.visualProfile),
    updatedAt: hall.updatedAt || new Date().toISOString(),
  };
}

function loadStore() {
  ensureUploadDirs();
  try {
    if (fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, "utf-8");
      const parsed = JSON.parse(raw);
      const loaded = {
        halls:
          Array.isArray(parsed.halls) && parsed.halls.length > 0
            ? parsed.halls.map(normalizeHall)
            : SEED_HALLS.map(normalizeHall),
        movies:
          Array.isArray(parsed.movies) && parsed.movies.length > 0
            ? parsed.movies
            : SEED_MOVIES.map((m) => ({ ...m })),
        heroSlides:
          Array.isArray(parsed.heroSlides) && parsed.heroSlides.length > 0
            ? parsed.heroSlides
            : DEFAULT_HERO_SLIDES.map((s) => ({ ...s })),
        soldSeats: parsed.soldSeats || defaultSoldSeats(),
        reservedSeats: parsed.reservedSeats || {},
        tickets: Array.isArray(parsed.tickets) ? parsed.tickets : [],
        users: Array.isArray(parsed.users) ? parsed.users : [],
        rewardCodes: Array.isArray(parsed.rewardCodes) ? parsed.rewardCodes : [],
      };
      saveStore(loaded);
      return loaded;
    }
  } catch (err) {
    console.warn("Could not load store file, initializing fresh store:", err);
  }

  const fresh = {
    halls: SEED_HALLS.map(normalizeHall),
    movies: SEED_MOVIES.map((m) => ({ ...m })),
    heroSlides: DEFAULT_HERO_SLIDES.map((s) => ({ ...s })),
    soldSeats: defaultSoldSeats(),
    reservedSeats: {},
    tickets: [],
    users: [],
    rewardCodes: [],
  };
  saveStore(fresh);
  return fresh;
}

function saveStore(state) {
  try {
    ensureUploadDirs();
    fs.writeFileSync(STORE_FILE, JSON.stringify(state, null, 2), "utf-8");
  } catch (err) {
    console.error("Failed to persist store:", err);
  }
}

const store = loadStore();

// ---------------------------------------------------------------------------
// Asia/Kathmandu Time, 5-Min Booking Cutoff & Live Occupancy Helpers
// ---------------------------------------------------------------------------
function getKathmanduDateKey(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: KTM_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const year = parts.find((p) => p.type === "year")?.value || "2026";
  const month = parts.find((p) => p.type === "month")?.value || "01";
  const day = parts.find((p) => p.type === "day")?.value || "01";
  return `${year}-${month}-${day}`;
}

function parseTimeLabelTo24Hour(timeLabel) {
  const match = String(timeLabel || "").trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return null;
  let hour = parseInt(match[1], 10);
  const minute = parseInt(match[2], 10);
  const period = match[3].toUpperCase();
  if (hour < 1 || hour > 12 || minute < 0 || minute > 59) return null;
  if (period === "PM" && hour !== 12) hour += 12;
  if (period === "AM" && hour === 12) hour = 0;
  return { hour, minute };
}

function getShowtimeCutoffInfo(dateKey, timeLabel, now = new Date()) {
  const fallback = {
    bookingClosed: false,
    showStarted: false,
    cutoffTimeLabel: "",
    secondsToCutoff: null,
  };

  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateKey || ""))) {
    return fallback;
  }
  const parsedTime = parseTimeLabelTo24Hour(timeLabel);
  if (!parsedTime) {
    return fallback;
  }

  const [y, m, d] = String(dateKey).split("-").map(Number);
  const showStartUtcMs =
    Date.UTC(y, m - 1, d, parsedTime.hour, parsedTime.minute, 0) -
    KTM_OFFSET_MINUTES * 60 * 1000;
  const cutoffUtcMs = showStartUtcMs + SHOWTIME_CUTOFF_MINUTES * 60 * 1000;
  const nowMs = now.getTime();

  const cutoffTimeLabel = new Intl.DateTimeFormat("en-US", {
    timeZone: KTM_TZ,
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(cutoffUtcMs));

  return {
    bookingClosed: nowMs >= cutoffUtcMs,
    showStarted: nowMs >= showStartUtcMs,
    cutoffTimeLabel,
    secondsToCutoff: Math.max(0, Math.floor((cutoffUtcMs - nowMs) / 1000)),
  };
}

function getSeatStateKey(hallId, dateKey, showtimeId) {
  return `${hallId}|${dateKey}|${showtimeId}`;
}

function getDeterministicSoldAndReserved(hall, key) {
  const existingSold = store.soldSeats[key];
  const existingReserved = store.reservedSeats[key] || [];
  if (existingSold) {
    return { sold: existingSold, reserved: existingReserved };
  }
  const seats = computeHallSeats(hall);
  const validIds = new Set(seats.map((s) => s.id));
  const baseline = ["F5", "F6", "F8", "F9", "E6", "E7"].filter((id) => validIds.has(id));
  const reservedBaseline = ["G7", "G8"].filter((id) => validIds.has(id));
  return { sold: baseline, reserved: reservedBaseline };
}

function computeShowtimeSalesStats(hall, key) {
  const sellableSeats = computeHallSeats(hall).filter(
    (s) => s.category !== "blocked" && s.category !== "aisle"
  );
  const totalSeats = sellableSeats.length;
  const { sold, reserved } = getDeterministicSoldAndReserved(hall, key);
  const validIds = new Set(sellableSeats.map((s) => s.id));
  const soldCount = sold.filter((id) => validIds.has(id)).length;
  const reservedCount = reserved.filter((id) => validIds.has(id) && !sold.includes(id)).length;
  const availableCount = Math.max(0, totalSeats - soldCount - reservedCount);
  const occupancyPct =
    totalSeats > 0 ? Math.min(100, Math.round(((soldCount + reservedCount) / totalSeats) * 100)) : 0;

  let salesCondition = "available"; // green
  if (totalSeats > 0 && soldCount >= totalSeats) {
    salesCondition = "housefull"; // red
  } else if (occupancyPct >= 60 || (totalSeats > 0 && availableCount <= Math.ceil(totalSeats * 0.25))) {
    salesCondition = "filling_fast"; // yellow
  }

  return {
    totalSeats,
    soldCount,
    reservedCount,
    availableCount,
    occupancyPct,
    salesCondition,
  };
}

function generateShowtimesForDate(movieId, dateKey) {
  const movie = store.movies.find((m) => m.id === movieId) || store.movies[0];
  if (!movie) return [];
  const dayHash = String(dateKey || "").split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const slotTemplates = ["10:15 AM", "01:30 PM", "05:15 PM", "06:30 PM", "09:15 PM", "10:00 PM"];
  const showtimes = [];
  const now = new Date();

  for (const hall of store.halls) {
    const hallSchedules = Array.isArray(hall.schedules) ? hall.schedules : [];
    const matchingCustom = hallSchedules.filter((sch) => {
      if (sch.active === false) return false;
      if (sch.movieId !== movie.id) return false;
      if (sch.dateKey && sch.dateKey !== dateKey) return false;
      return Boolean(sch.timeLabel);
    });

    if (matchingCustom.length > 0 || hall.useCustomScheduleOnly) {
      for (const sch of matchingCustom) {
        const format = sch.screenType || hall.supportedFormats?.[0] || "2D";
        const audiLabel = sch.audiLabel || hall.hallName;
        const timeSlug = String(sch.timeLabel).replace(/[^0-9A-Za-z]/g, "");
        const audiSlug = String(audiLabel).replace(/[^0-9A-Za-z]/g, "");
        const showtimeId = `${hall.id}_${movie.id}_${dateKey}_${audiSlug}_${timeSlug}`;
        const key = getSeatStateKey(hall.id, dateKey, showtimeId);
        const cutoff = getShowtimeCutoffInfo(dateKey, sch.timeLabel, now);
        const sales = computeShowtimeSalesStats(hall, key);

        showtimes.push({
          id: showtimeId,
          movieId: movie.id,
          hallId: hall.id,
          cinemaName: hall.cinemaName,
          hallName: audiLabel,
          city: hall.city,
          dateKey,
          timeLabel: sch.timeLabel,
          screenType: format,
          visualizationState: hall.visualizationState,
          basePriceNpr:
            Number(sch.basePriceNpr) > 0
              ? Number(sch.basePriceNpr)
              : format.includes("Atmos")
              ? 510
              : format.includes("Laser")
              ? 480
              : 420,
          isAdminScheduled: true,
          ...cutoff,
          ...sales,
        });
      }
      continue;
    }

    const hallFormats = Array.isArray(hall.supportedFormats) ? hall.supportedFormats : ["2D"];
    const movieFormats = Array.isArray(movie.formats) ? movie.formats : ["2D"];
    const overlappingFormats = hallFormats.filter((fmt) => movieFormats.includes(fmt));
    const formats = overlappingFormats.length > 0 ? overlappingFormats : [hallFormats[0] || "2D"];
    const hallSeed = hall.id.length + dayHash;
    const count =
      hall.city === "Kathmandu" || hall.city === "Bhaktapur" || hall.city === "Pokhara" ? 3 : 2;
    const usedSlots = new Set();

    for (let i = 0; i < count; i++) {
      const slot = slotTemplates[(hallSeed + i * 2) % slotTemplates.length];
      if (usedSlots.has(slot)) continue;
      usedSlots.add(slot);
      const format = formats[(i + dayHash) % formats.length];
      const timeSlug = slot.replace(/[^0-9A-Za-z]/g, "");
      const showtimeId = `${hall.id}_${movie.id}_${dateKey}_${timeSlug}`;
      const key = getSeatStateKey(hall.id, dateKey, showtimeId);
      const cutoff = getShowtimeCutoffInfo(dateKey, slot, now);
      const sales = computeShowtimeSalesStats(hall, key);

      showtimes.push({
        id: showtimeId,
        movieId: movie.id,
        hallId: hall.id,
        cinemaName: hall.cinemaName,
        hallName: hall.hallName,
        city: hall.city,
        dateKey,
        timeLabel: slot,
        screenType: format,
        visualizationState: hall.visualizationState,
        basePriceNpr: format.includes("Atmos") ? 510 : format.includes("Laser") ? 480 : 420,
        isAdminScheduled: false,
        ...cutoff,
        ...sales,
      });
    }
  }

  return showtimes;
}

function generateVerificationCode(city) {
  const cityTag = String(city || "KTM").slice(0, 3).toUpperCase().replace(/[^A-Z]/g, "X");
  const randomDigits = crypto.randomInt(100000, 999999);
  const suffix = crypto.randomBytes(2).toString("hex").toUpperCase();
  return `VNZ-${randomDigits}-${cityTag}${suffix}`;
}

function generateRewardCode(tierPoints) {
  const hex = crypto.randomBytes(4).toString("hex").toUpperCase();
  return `VNZ-RWD-${tierPoints}-${hex}`;
}

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

function normalizeHallSchedules(rawSchedules) {
  if (!Array.isArray(rawSchedules)) return [];
  return rawSchedules
    .map((sch) => {
      const timeLabel = String(sch?.timeLabel || "").trim();
      const movieId = String(sch?.movieId || "").trim();
      if (!timeLabel || !movieId) return null;
      return {
        id: String(sch?.id || `sch-${crypto.randomBytes(4).toString("hex")}`),
        movieId,
        audiLabel: String(sch?.audiLabel || "AUDI 1").trim(),
        timeLabel,
        screenType: String(sch?.screenType || "2D").trim(),
        basePriceNpr: Math.max(0, Number(sch?.basePriceNpr) || 450),
        dateKey: /^\d{4}-\d{2}-\d{2}$/.test(String(sch?.dateKey || "")) ? String(sch.dateKey) : "",
        active: sch?.active !== false,
      };
    })
    .filter(Boolean);
}

// ---------------------------------------------------------------------------
// Server Startup
// ---------------------------------------------------------------------------
async function startServer() {
  const app = express();
  app.use(express.json({ limit: "25mb" }));

  // Serve uploaded poster / hero / hall images
  app.use(
    "/uploads",
    express.static(UPLOADS_DIR, {
      dotfiles: "ignore",
      fallthrough: false,
    })
  );

  // Health
  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      service: "venuze-api",
      hallsCount: store.halls.length,
      moviesCount: store.movies.length,
      heroSlidesCount: store.heroSlides.length,
    });
  });

  // -------------------------------------------------------------------------
  // Auth Routes
  // -------------------------------------------------------------------------
  app.post("/api/auth/register", (req, res) => {
    const name = String(req.body?.name || "").trim();
    const rawEmail = req.body?.email ? normalizeEmail(req.body.email) : "";
    const rawPhone = req.body?.phone ? normalizeNepalPhone(req.body.phone) : null;
    const password = String(req.body?.password || "");

    if (!name || name.length < 2) {
      res.status(400).json({ error: "Please enter your full name." });
      return;
    }
    if (!rawEmail && !rawPhone) {
      res.status(400).json({ error: "Provide a valid email address or Nepal mobile number." });
      return;
    }
    if (rawEmail && !isValidEmail(rawEmail)) {
      res.status(400).json({ error: "Invalid email address." });
      return;
    }
    if (req.body?.phone && !rawPhone) {
      res.status(400).json({ error: "Enter a valid Nepal phone number (e.g. 98XXXXXXXX)." });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: "Password must be at least 6 characters." });
      return;
    }
    if (ADMIN_EMAIL && rawEmail && rawEmail === ADMIN_EMAIL) {
      res.status(409).json({ error: "This email is reserved." });
      return;
    }

    const exists = store.users.find(
      (u) => (rawEmail && u.email === rawEmail) || (rawPhone && u.phone === rawPhone)
    );
    if (exists) {
      res.status(409).json({ error: "An account with this email or phone already exists." });
      return;
    }

    const newUser = {
      id: `usr-${crypto.randomUUID()}`,
      name,
      email: rawEmail,
      phone: rawPhone || "",
      passwordHash: hashPassword(password),
      role: "customer",
      points: 0,
      pointsHistory: [],
      createdAt: new Date().toISOString(),
    };

    store.users.push(newUser);
    saveStore(store);

    const { token } = createSessionForUser(newUser);
    res.status(201).json({ token, user: toPublicUser(newUser) });
  });

  app.post("/api/auth/login", (req, res) => {
    const identifier = String(req.body?.identifier || req.body?.email || "").trim();
    const password = String(req.body?.password || "");

    if (!identifier || !password) {
      res.status(400).json({ error: "Enter your email/phone and password." });
      return;
    }

    if (
      ADMIN_EMAIL &&
      ADMIN_PASSWORD &&
      safeEqualString(identifier.toLowerCase(), ADMIN_EMAIL) &&
      safeEqualString(password, ADMIN_PASSWORD)
    ) {
      const adminUser = {
        id: "admin-venuze",
        name: "Venuze Admin",
        email: ADMIN_EMAIL,
        phone: "",
        role: "admin",
        points: 0,
        createdAt: new Date().toISOString(),
      };
      const { token } = createSessionForUser(adminUser);
      res.json({ token, user: toPublicUser(adminUser) });
      return;
    }

    const lowerId = identifier.toLowerCase();
    const normPhone = normalizeNepalPhone(identifier);
    const user = store.users.find(
      (u) =>
        (u.email && u.email.toLowerCase() === lowerId) ||
        (normPhone && u.phone === normPhone)
    );

    if (!user || !verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: "Invalid email/phone or password." });
      return;
    }

    const { token } = createSessionForUser(user);
    res.json({ token, user: toPublicUser(user) });
  });

  app.post("/api/auth/logout", (req, res) => {
    const token = extractBearerToken(req);
    if (token) sessions.delete(token);
    res.json({ ok: true });
  });

  app.get("/api/auth/me", (req, res) => {
    const session = getSessionFromReq(req);
    if (!session) {
      res.status(401).json({ error: "Not authenticated." });
      return;
    }
    if (session.role === "admin") {
      res.json({
        user: {
          id: session.userId,
          name: session.name,
          email: session.email,
          phone: "",
          role: "admin",
          points: 0,
        },
      });
      return;
    }
    const user = store.users.find((u) => u.id === session.userId);
    if (!user) {
      sessions.delete(session.token);
      res.status(401).json({ error: "Session expired." });
      return;
    }
    res.json({ user: toPublicUser(user) });
  });

  app.post("/api/auth/forgot/request", async (req, res) => {
    try {
      const rawIdentifier = String(req.body?.identifier || "").trim();
      const channel = req.body?.channel === "whatsapp" ? "whatsapp" : "email";
      const key = channel === "whatsapp" ? normalizeNepalPhone(rawIdentifier) : normalizeEmail(rawIdentifier);

      if (!key) {
        res.status(400).json({
          error:
            channel === "whatsapp"
              ? "Enter a valid Nepal phone number (e.g. 98XXXXXXXX)."
              : "Enter a valid email address.",
        });
        return;
      }

      const existingOtp = otpRecords.get(key);
      if (existingOtp && Date.now() - existingOtp.lastSentAt < OTP_COOLDOWN_MS) {
        const waitSec = Math.ceil((OTP_COOLDOWN_MS - (Date.now() - existingOtp.lastSentAt)) / 1000);
        res.status(429).json({ error: `Please wait ${waitSec}s before requesting another code.` });
        return;
      }

      const user = store.users.find((u) => (channel === "whatsapp" ? u.phone === key : u.email === key));
      if (!user) {
        res.json({ ok: true, message: "If an account matches, a 6-digit code has been sent." });
        return;
      }

      const otp = String(crypto.randomInt(100000, 999999));
      otpRecords.set(key, {
        hash: hmacDigest(`${key}:${otp}`),
        channel,
        userId: user.id,
        expiresAt: Date.now() + OTP_TTL_MS,
        attempts: 0,
        lastSentAt: Date.now(),
      });

      const result =
        channel === "whatsapp" ? await sendWhatsAppOtp(key, otp) : await sendEmailOtp(key, otp);

      res.json({
        ok: true,
        deliveryMode: result.delivered ? channel : "terminal_fallback",
        message: result.delivered
          ? `A 6-digit verification code has been sent via ${channel === "whatsapp" ? "WhatsApp" : "Email"}.`
          : "OTP generated (check server terminal — configure SMTP/WhatsApp in .env for live delivery).",
      });
    } catch (err) {
      res.status(500).json({ error: err?.message || "Failed to send verification code." });
    }
  });

  app.post("/api/auth/forgot/verify", (req, res) => {
    const rawIdentifier = String(req.body?.identifier || "").trim();
    const channel = req.body?.channel === "whatsapp" ? "whatsapp" : "email";
    const otp = String(req.body?.otp || "").trim();
    const key = channel === "whatsapp" ? normalizeNepalPhone(rawIdentifier) : normalizeEmail(rawIdentifier);

    const record = key ? otpRecords.get(key) : null;
    if (!record || Date.now() > record.expiresAt) {
      res.status(400).json({ error: "Verification code expired or invalid." });
      return;
    }
    if (record.attempts >= OTP_MAX_ATTEMPTS) {
      otpRecords.delete(key);
      res.status(429).json({ error: "Too many incorrect attempts. Please request a new code." });
      return;
    }

    const expected = hmacDigest(`${key}:${otp}`);
    if (!safeEqualString(record.hash, expected)) {
      record.attempts += 1;
      res.status(400).json({ error: "Incorrect verification code." });
      return;
    }

    otpRecords.delete(key);
    const resetToken = crypto.randomBytes(32).toString("hex");
    resetTokens.set(hmacDigest(resetToken), {
      userId: record.userId,
      expiresAt: Date.now() + 1000 * 60 * 10,
    });

    res.json({ ok: true, resetToken });
  });

  app.post("/api/auth/forgot/reset", (req, res) => {
    const resetToken = String(req.body?.resetToken || "").trim();
    const newPassword = String(req.body?.newPassword || "");

    if (newPassword.length < 6) {
      res.status(400).json({ error: "Password must be at least 6 characters." });
      return;
    }

    const tokenKey = hmacDigest(resetToken);
    const record = resetTokens.get(tokenKey);
    if (!record || Date.now() > record.expiresAt) {
      res.status(400).json({ error: "Reset session expired. Please request a new code." });
      return;
    }

    const user = store.users.find((u) => u.id === record.userId);
    if (!user) {
      res.status(404).json({ error: "Account not found." });
      return;
    }

    user.passwordHash = hashPassword(newPassword);
    resetTokens.delete(tokenKey);
    saveStore(store);

    res.json({ ok: true, message: "Password updated successfully. You can log in now." });
  });

  // -------------------------------------------------------------------------
  // Public Content Routes (Movies, Hero Carousel, Halls, Showtimes, Seats)
  // -------------------------------------------------------------------------
  app.get("/api/movies", (_req, res) => {
    setNoStore(res);
    res.json({
      movies: store.movies,
      offers: PROMO_OFFERS,
      heroSlides: store.heroSlides.filter((s) => s.active !== false),
    });
  });

  app.get("/api/hero-slides", (_req, res) => {
    setNoStore(res);
    res.json({
      slides: store.heroSlides.filter((s) => s.active !== false),
    });
  });

  app.get("/api/halls", (_req, res) => {
    setNoStore(res);
    res.json({ halls: store.halls.map(normalizeHall) });
  });

  app.get("/api/halls/:id", (req, res) => {
    setNoStore(res);
    const hall = store.halls.find((h) => h.id === req.params.id);
    if (!hall) {
      res.status(404).json({ error: "Cinema hall not found." });
      return;
    }
    const normalized = normalizeHall(hall);
    res.json({ hall: normalized, computedSeats: computeHallSeats(normalized) });
  });

  app.get("/api/showtimes", (req, res) => {
    setNoStore(res);
    const movieId = String(req.query.movieId || store.movies[0]?.id || "");
    const dateKey = String(req.query.date || getKathmanduDateKey(new Date()));
    const city = String(req.query.city || "All Cities");
    const screenType = String(req.query.screenType || "All");

    let showtimes = generateShowtimesForDate(movieId, dateKey);
    if (city && city !== "All Cities") {
      showtimes = showtimes.filter((s) => s.city.toLowerCase() === city.toLowerCase());
    }
    if (screenType && screenType !== "All") {
      showtimes = showtimes.filter((s) => s.screenType === screenType);
    }

    res.json({ showtimes, halls: store.halls.map(normalizeHall) });
  });

  app.get("/api/seats", (req, res) => {
    setNoStore(res);
    const hallId = String(req.query.hallId || "");
    const dateKey = String(req.query.date || "");
    const showtimeId = String(req.query.showtimeId || "");
    const timeLabel = String(req.query.timeLabel || "");

    const hall = store.halls.find((h) => h.id === hallId);
    if (!hall) {
      res.status(404).json({ error: "Hall not found." });
      return;
    }

    const normalized = normalizeHall(hall);
    const key = getSeatStateKey(hallId, dateKey, showtimeId);
    const { sold, reserved } = getDeterministicSoldAndReserved(normalized, key);
    const soldSet = new Set(sold);
    const reservedSet = new Set(reserved);

    const seats = computeHallSeats(normalized).map((seat) => {
      let status = "available";
      if (seat.category === "blocked" || seat.category === "aisle") status = "unavailable";
      else if (soldSet.has(seat.id)) status = "sold";
      else if (reservedSet.has(seat.id)) status = "reserved";
      return { ...seat, status };
    });

    const sales = computeShowtimeSalesStats(normalized, key);
    const cutoff = timeLabel
      ? getShowtimeCutoffInfo(dateKey, timeLabel, new Date())
      : { bookingClosed: false, cutoffTimeLabel: "", secondsToCutoff: null };

    res.json({ hall: normalized, seats, ...sales, ...cutoff });
  });

  // -------------------------------------------------------------------------
  // Promo & Reward Code Validation
  // -------------------------------------------------------------------------
  app.post("/api/offers/validate", (req, res) => {
    const code = String(req.body?.code || "").trim().toUpperCase();
    const category = normalizeCategory(req.body?.category || "movie");

    const offer = PROMO_OFFERS.find(
      (o) => o.code === code && (o.category === "cinema" ? category === "movie" : o.category === category)
    );
    if (offer) {
      res.json({ offer: { ...offer, kind: "promo" } });
      return;
    }

    const rewardCode = store.rewardCodes.find((r) => r.code === code);
    if (rewardCode) {
      if (rewardCode.used) {
        res.status(409).json({ error: "This one-time reward code has already been used." });
        return;
      }
      const eligible = Array.isArray(rewardCode.eligibleCategories)
        ? rewardCode.eligibleCategories
        : ["movie"];
      if (!eligible.includes(category)) {
        res.status(400).json({
          error: `This reward code is only valid for: ${eligible.join(", ")}.`,
        });
        return;
      }
      res.json({
        offer: {
          code: rewardCode.code,
          kind: "reward",
          title: rewardCode.title,
          discountText: rewardCode.title,
          tierPoints: rewardCode.tierPoints,
          discountType: rewardCode.discountType,
          freeTickets: rewardCode.freeTickets || 1,
          discountPct: rewardCode.discountPct || 100,
          eligibleCategories: eligible,
        },
      });
      return;
    }

    res.status(404).json({ error: "Promo or reward code not valid for this booking. Try VENUZE30." });
  });

  // -------------------------------------------------------------------------
  // Bookings (Enforces Auth + 5-Minute Showtime Cutoff + Rewards)
  // -------------------------------------------------------------------------
  app.post("/api/bookings", requireAuth, async (req, res) => {
    try {
      const {
        movieId,
        hallId,
        showtimeId,
        dateKey,
        dateDisplay,
        timeLabel,
        screenType,
        seatIds,
        paymentMethod,
        customerName,
        customerEmail,
        promoCode,
      } = req.body || {};

      if (!movieId || !hallId || !showtimeId || !Array.isArray(seatIds) || seatIds.length === 0) {
        res.status(400).json({ error: "Missing required booking details or seat selection." });
        return;
      }
      if (!customerName?.trim() || !String(customerEmail || "").includes("@")) {
        res.status(400).json({ error: "Please provide a valid name and email address." });
        return;
      }

      // Enforce exact 5-minute cutoff after showtime start in Asia/Kathmandu
      const cutoff = getShowtimeCutoffInfo(dateKey, timeLabel, new Date());
      if (cutoff.bookingClosed) {
        res.status(400).json({
          error: `Booking closed for this showtime. Ticket booking stopped at ${cutoff.cutoffTimeLabel} NPT (5 minutes after show start).`,
        });
        return;
      }

      const hall = store.halls.find((h) => h.id === hallId);
      const movie = store.movies.find((m) => m.id === movieId);
      if (!hall || !movie) {
        res.status(404).json({ error: "Selected movie or cinema hall was not found." });
        return;
      }

      const key = getSeatStateKey(hallId, dateKey, showtimeId);
      const { sold } = getDeterministicSoldAndReserved(hall, key);
      const soldSet = new Set(sold);
      const computedSeats = computeHallSeats(hall);

      const conflict = seatIds.find((id) => soldSet.has(id));
      if (conflict) {
        res.status(409).json({ error: `Seat ${conflict} is already booked. Please choose another seat.` });
        return;
      }

      const chosenSeats = seatIds
        .map((id) => computedSeats.find((s) => s.id === id))
        .filter((s) => Boolean(s) && s.category !== "blocked" && s.category !== "aisle");

      if (chosenSeats.length === 0) {
        res.status(400).json({ error: "No valid seats found in selection." });
        return;
      }

      const subtotalNpr = chosenSeats.reduce((sum, s) => sum + s.priceNpr, 0);
      let discountNpr = 0;
      let appliedPromo = undefined;
      let consumedReward = null;

      if (promoCode) {
        const clean = String(promoCode).trim().toUpperCase();
        const offer = PROMO_OFFERS.find((o) => o.code === clean && o.category === "cinema");
        if (offer) {
          discountNpr = Math.min(
            offer.maxDiscountNpr,
            Math.round((subtotalNpr * offer.discountPct) / 100)
          );
          appliedPromo = offer.code;
        } else {
          const rwd = store.rewardCodes.find((r) => r.code === clean && !r.used);
          if (rwd && Array.isArray(rwd.eligibleCategories) && rwd.eligibleCategories.includes("movie")) {
            const pricesAsc = chosenSeats.map((s) => s.priceNpr).sort((a, b) => a - b);
            const freeCount = Math.min(pricesAsc.length, Number(rwd.freeTickets || 1));
            discountNpr = pricesAsc.slice(0, freeCount).reduce((sum, p) => sum + p, 0);
            appliedPromo = rwd.code;
            consumedReward = rwd;
          }
        }
      }

      const totalNpr = Math.max(0, subtotalNpr - discountNpr);
      const verificationCode = generateVerificationCode(hall.city);
      const txPrefix = paymentMethod === "esewa" ? "ESW" : paymentMethod === "khalti" ? "KHL" : "BNK";
      const transactionRef = `${txPrefix}-${crypto.randomInt(10000000, 99999999)}`;

      const qrPayload = JSON.stringify({
        v: verificationCode,
        movie: movie.title,
        hall: `${hall.cinemaName} - ${hall.hallName}`,
        date: dateKey,
        time: timeLabel,
        seats: chosenSeats.map((s) => s.id),
      });

      const qrDataUrl = await QRCode.toDataURL(qrPayload, {
        width: 320,
        margin: 1,
        color: { dark: "#0a0714", light: "#ffffff" },
      });

      const pointsEarned = chosenSeats.length * (REWARD_POINTS_BY_CATEGORY.movie || 10);
      const nowIso = new Date().toISOString();

      const ticket = {
        id: crypto.randomUUID(),
        userId: req.authUser.userId,
        category: "movie",
        verificationCode,
        movieId: movie.id,
        movieTitle: movie.title,
        moviePosterUrl: movie.posterUrl,
        movieRating: movie.rating,
        movieLanguage: movie.language,
        cinemaName: hall.cinemaName,
        hallName: hall.hallName,
        city: hall.city,
        dateKey,
        dateDisplay,
        timeLabel,
        screenType,
        seats: chosenSeats.map((s) => ({
          id: s.id,
          category: s.category,
          priceNpr: s.priceNpr,
        })),
        subtotalNpr,
        discountNpr,
        promoCode: appliedPromo,
        totalNpr,
        pointsEarned,
        paymentMethod,
        transactionRef,
        customerName: customerName.trim(),
        customerEmail: customerEmail.trim(),
        emailSentAt: nowIso,
        qrDataUrl,
        status: "valid",
        bookedAt: nowIso,
        purchasedAt: nowIso,
      };

      // Atomically mark seats sold, consume one-time reward code, and award reward points
      store.soldSeats[key] = Array.from(new Set([...sold, ...chosenSeats.map((s) => s.id)]));
      store.tickets.unshift(ticket);

      if (consumedReward) {
        consumedReward.used = true;
        consumedReward.usedAt = nowIso;
        consumedReward.usedByUserId = req.authUser.userId;
        consumedReward.usedOnTicketId = ticket.id;
      }

      const userRecord = store.users.find((u) => u.id === req.authUser.userId);
      let updatedPoints = 0;
      if (userRecord) {
        userRecord.points = Number(userRecord.points || 0) + pointsEarned;
        updatedPoints = userRecord.points;
        userRecord.pointsHistory = Array.isArray(userRecord.pointsHistory)
          ? userRecord.pointsHistory
          : [];
        userRecord.pointsHistory.unshift({
          id: crypto.randomUUID(),
          type: "earn",
          category: "movie",
          points: pointsEarned,
          note: `${chosenSeats.length}× Movie ticket (${movie.title})`,
          at: nowIso,
        });
      }

      saveStore(store);

      const updatedSales = computeShowtimeSalesStats(hall, key);
      res.status(201).json({
        ticket,
        pointsEarned,
        userPoints: updatedPoints,
        sales: updatedSales,
      });
    } catch (err) {
      res.status(500).json({ error: err?.message || "Booking processing failed." });
    }
  });

  // -------------------------------------------------------------------------
  // Customer Ticket Isolation & Account Rewards Routes
  // -------------------------------------------------------------------------
  app.get("/api/tickets", requireAuth, (req, res) => {
    setNoStore(res);
    const userTickets = store.tickets.filter((t) => t.userId === req.authUser.userId);
    res.json({ tickets: userTickets });
  });

  app.get("/api/tickets/verify/:code", (req, res) => {
    setNoStore(res);
    const code = String(req.params.code || "").trim().toUpperCase();
    const ticket = store.tickets.find((t) => String(t.verificationCode || "").toUpperCase() === code);
    if (!ticket) {
      res.status(404).json({ valid: false, message: "No ticket found matching that verification code." });
      return;
    }
    res.json({
      valid: ticket.status === "valid",
      ticket: {
        id: ticket.id,
        verificationCode: ticket.verificationCode,
        movieTitle: ticket.movieTitle,
        cinemaName: ticket.cinemaName,
        hallName: ticket.hallName,
        dateDisplay: ticket.dateDisplay,
        timeLabel: ticket.timeLabel,
        seats: ticket.seats,
        status: ticket.status,
      },
      message:
        ticket.status === "valid"
          ? "Authentic Venuze ticket verified and ready for admission."
          : `Ticket status is ${ticket.status}.`,
    });
  });

  app.get("/api/account", requireAuth, (req, res) => {
    setNoStore(res);
    const user = store.users.find((u) => u.id === req.authUser.userId);
    const userTickets = store.tickets.filter((t) => t.userId === req.authUser.userId);
    const userCodes = store.rewardCodes.filter((c) => c.userId === req.authUser.userId);

    res.json({
      user: user ? toPublicUser(user) : { ...req.authUser, points: 0 },
      points: Number(user?.points || 0),
      meterMax: 1500,
      rewardTiers: REWARD_TIERS,
      pointsRules: REWARD_POINTS_BY_CATEGORY,
      rewardCodes: userCodes,
      pointsHistory: Array.isArray(user?.pointsHistory) ? user.pointsHistory : [],
      ticketCount: userTickets.length,
    });
  });

  app.post("/api/rewards/claim", requireAuth, (req, res) => {
    const user = store.users.find((u) => u.id === req.authUser.userId);
    if (!user) {
      res.status(404).json({ error: "Customer account not found." });
      return;
    }

    const tierPoints = Number(req.body?.tierPoints || 0);
    const tier = REWARD_TIERS.find((t) => t.points === tierPoints);
    if (!tier) {
      res.status(400).json({ error: "Invalid reward tier. Choose 500, 1000, or 1500 points." });
      return;
    }

    const currentPoints = Number(user.points || 0);
    if (currentPoints < tier.points) {
      res.status(400).json({
        error: `You need ${tier.points} points to claim this reward (current balance: ${currentPoints}).`,
      });
      return;
    }

    // Deduct ONLY the claimed tier (e.g. 600 - 500 = 100)
    user.points = currentPoints - tier.points;

    const code = generateRewardCode(tier.points);
    const nowIso = new Date().toISOString();
    const rewardEntry = {
      id: crypto.randomUUID(),
      code,
      userId: user.id,
      tierPoints: tier.points,
      title: tier.title,
      description: tier.description,
      eligibleCategories: tier.eligibleCategories,
      discountType: tier.discountType,
      freeTickets: tier.freeTickets,
      discountPct: tier.discountPct,
      used: false,
      createdAt: nowIso,
    };

    store.rewardCodes.unshift(rewardEntry);
    user.pointsHistory = Array.isArray(user.pointsHistory) ? user.pointsHistory : [];
    user.pointsHistory.unshift({
      id: crypto.randomUUID(),
      type: "claim",
      points: -tier.points,
      note: `Claimed ${tier.title} (${code})`,
      at: nowIso,
    });

    saveStore(store);

    res.status(201).json({
      reward: rewardEntry,
      remainingPoints: user.points,
    });
  });

  // -------------------------------------------------------------------------
  // Admin Direct Image Upload (Poster / Hero Carousel / Hall Reference)
  // -------------------------------------------------------------------------
  app.post("/api/admin/upload", requireAdmin, (req, res) => {
    try {
      const folder = String(req.body?.folder || "posters").trim().toLowerCase();
      const dataUrl = String(req.body?.dataUrl || "");

      if (!UPLOAD_FOLDERS.has(folder)) {
        res.status(400).json({ error: "Invalid upload folder." });
        return;
      }

      const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/);
      if (!match) {
        res.status(400).json({ error: "Invalid image data. Upload a JPG, PNG, or WebP file." });
        return;
      }

      const mime = match[1].toLowerCase();
      const ext = ALLOWED_IMAGE_MIME[mime];
      if (!ext) {
        res.status(400).json({ error: "Only JPG, PNG, and WebP images are allowed." });
        return;
      }

      const buffer = Buffer.from(match[2], "base64");
      if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
        res.status(400).json({ error: "Image must be under 6 MB." });
        return;
      }

      ensureUploadDirs();
      const filename = `${crypto.randomUUID()}.${ext}`;
      const targetPath = path.join(UPLOADS_DIR, folder, filename);
      fs.writeFileSync(targetPath, buffer);

      res.status(201).json({
        url: `/uploads/${folder}/${filename}`,
        filename,
        sizeBytes: buffer.length,
        mime,
      });
    } catch (err) {
      res.status(500).json({ error: err?.message || "Image upload failed." });
    }
  });

  // Direct streaming trailer video upload (MP4 / WebM / MOV / M4V, up to 150 MB)
  app.post("/api/admin/upload-trailer", requireAdmin, (req, res) => {
    try {
      const rawMime = String(req.headers["content-type"] || "")
        .split(";")[0]
        .trim()
        .toLowerCase();
      const rawExtHeader = String(req.headers["x-video-ext"] || "")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");

      const ext = ALLOWED_VIDEO_MIME[rawMime] || (ALLOWED_VIDEO_EXTS.has(rawExtHeader) ? rawExtHeader : "");
      if (!ext) {
        res.status(400).json({ error: "Only MP4, WebM, MOV, or M4V trailer videos are allowed." });
        return;
      }

      const contentLength = Number(req.headers["content-length"] || 0);
      if (contentLength > MAX_TRAILER_BYTES) {
        res.status(413).json({ error: "Trailer video must be under 150 MB." });
        return;
      }

      ensureUploadDirs();
      const filename = `${crypto.randomUUID()}.${ext}`;
      const targetPath = path.join(UPLOADS_DIR, "trailers", filename);
      const writeStream = fs.createWriteStream(targetPath);

      let totalBytes = 0;
      let finished = false;

      const cleanupAndFail = (status, message) => {
        if (finished) return;
        finished = true;
        writeStream.destroy();
        fs.unlink(targetPath, () => {});
        if (!res.headersSent) {
          res.status(status).json({ error: message });
        }
      };

      req.on("data", (chunk) => {
        totalBytes += chunk.length;
        if (totalBytes > MAX_TRAILER_BYTES) {
          cleanupAndFail(413, "Trailer video must be under 150 MB.");
          req.destroy();
        }
      });

      req.on("aborted", () => {
        cleanupAndFail(400, "Trailer upload was canceled.");
      });

      req.on("error", (err) => {
        cleanupAndFail(500, err?.message || "Trailer upload stream failed.");
      });

      writeStream.on("error", (err) => {
        cleanupAndFail(500, err?.message || "Could not save trailer video.");
      });

      writeStream.on("finish", () => {
        if (finished) return;
        finished = true;
        if (totalBytes === 0) {
          fs.unlink(targetPath, () => {});
          res.status(400).json({ error: "Uploaded trailer video file is empty." });
          return;
        }
        res.status(201).json({
          url: `/uploads/trailers/${filename}`,
          filename,
          sizeBytes: totalBytes,
          mime: rawMime || `video/${ext === "mov" ? "quicktime" : ext}`,
        });
      });

      req.pipe(writeStream);
    } catch (err) {
      res.status(500).json({ error: err?.message || "Trailer upload failed." });
    }
  });

  // -------------------------------------------------------------------------
  // Admin Hero Carousel Management (Multiple Pictures on Landing Page)
  // -------------------------------------------------------------------------
  app.get("/api/admin/hero-slides", requireAdmin, (_req, res) => {
    res.json({ slides: store.heroSlides });
  });

  app.post("/api/admin/hero-slides", requireAdmin, (req, res) => {
    const body = req.body || {};
    const image = sanitizeMediaUrl(body.image, "");
    if (!image) {
      res.status(400).json({ error: "Please upload a hero image first." });
      return;
    }

    const slide = {
      id: `hero-${crypto.randomBytes(4).toString("hex")}`,
      kicker: String(body.kicker || "Tickets · Experiences · Nepal").trim(),
      titleLine1: String(body.titleLine1 || "Your Next").trim(),
      titleLine2: String(body.titleLine2 || "Experience").trim(),
      titleAccent: String(body.titleAccent || "Awaits").trim(),
      subtitle: String(
        body.subtitle || "Book tickets across Nepal's premier venues on Venuze."
      ).trim(),
      image,
      cta: String(body.cta || "Explore Movies").trim(),
      active: body.active !== false,
      createdAt: new Date().toISOString(),
    };

    store.heroSlides.push(slide);
    saveStore(store);
    res.status(201).json({ slide, slides: store.heroSlides });
  });

  app.put("/api/admin/hero-slides", requireAdmin, (req, res) => {
    const incoming = req.body?.slides;
    if (!Array.isArray(incoming)) {
      res.status(400).json({ error: "Slides must be an array." });
      return;
    }

    const sanitized = incoming
      .map((s) => {
        const image = sanitizeMediaUrl(s?.image, "");
        if (!image) return null;
        return {
          id: String(s?.id || `hero-${crypto.randomBytes(4).toString("hex")}`),
          kicker: String(s?.kicker || "Tickets · Experiences · Nepal").trim(),
          titleLine1: String(s?.titleLine1 || "Your Next").trim(),
          titleLine2: String(s?.titleLine2 || "Experience").trim(),
          titleAccent: String(s?.titleAccent || "Awaits").trim(),
          subtitle: String(s?.subtitle || "").trim(),
          image,
          cta: String(s?.cta || "Explore Movies").trim(),
          active: s?.active !== false,
          createdAt: s?.createdAt || new Date().toISOString(),
        };
      })
      .filter(Boolean);

    store.heroSlides = sanitized;
    saveStore(store);
    res.json({ slides: store.heroSlides });
  });

  app.delete("/api/admin/hero-slides/:id", requireAdmin, (req, res) => {
    const idx = store.heroSlides.findIndex((s) => s.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: "Hero slide not found." });
      return;
    }
    store.heroSlides.splice(idx, 1);
    saveStore(store);
    res.json({ ok: true, slides: store.heroSlides });
  });

  // -------------------------------------------------------------------------
  // Admin Movies Catalog CRUD
  // -------------------------------------------------------------------------
  app.post("/api/admin/movies", requireAdmin, (req, res) => {
    const body = req.body || {};
    const title = String(body.title || "").trim();
    if (!title) {
      res.status(400).json({ error: "Movie title is required." });
      return;
    }

    const slug = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");
    const id = `${slug || "movie"}-${crypto.randomBytes(2).toString("hex")}`;
    const posterUrl = sanitizeMediaUrl(
      body.posterUrl,
      "/assets/poster_cosmic_titan_1798540134635.jpg"
    );
    const bannerUrl = sanitizeMediaUrl(body.bannerUrl, posterUrl);
    const durationMinutes = Math.max(30, Number(body.durationMinutes) || 120);
    const trailerUrl = sanitizeMediaUrl(body.trailerUrl, "");
    const h = Math.floor(durationMinutes / 60);
    const m = durationMinutes % 60;

    
    const movie = {
      id,
      title,
      rating: String(body.rating || "PG").trim(),
      language: String(body.language || "Nepali").trim(),
      durationMinutes,
      durationLabel: String(body.durationLabel || `${h}h ${m}m`),
      genre: String(body.genre || "Drama").trim(),
      releaseDate: String(body.releaseDate || getKathmanduDateKey(new Date())),
      synopsis: String(body.synopsis || "").trim(),
      director: String(body.director || "").trim(),
      cast: Array.isArray(body.cast)
        ? body.cast.map((c) => String(c).trim()).filter(Boolean)
        : String(body.cast || "")
            .split(",")
            .map((c) => c.trim())
            .filter(Boolean),
      posterUrl,
      bannerUrl,
      announcement: String(body.announcement || "").trim(),
      trailerUrl,
      trailerThemeColor: String(body.trailerThemeColor || "#7c3aed"),
      trailerTagline: String(body.trailerTagline || `${title} — Now on Venuze`).trim(),
      trailerScenes: Array.isArray(body.trailerScenes)
        ? body.trailerScenes
        : [
            { title: "ACT I", subtitle: title, accent: "#7c3aed" },
            { title: "NOW SHOWING", subtitle: "Book your exact 3D seat on Venuze", accent: "#22c55e" },
          ],
      formats:
        Array.isArray(body.formats) && body.formats.length > 0 ? body.formats : ["2D", "3D"],
      updatedAt: new Date().toISOString(),
    };

    store.movies.unshift(movie);
    saveStore(store);
    res.status(201).json({ movie, movies: store.movies });
  });

  app.put("/api/admin/movies/:id", requireAdmin, (req, res) => {
    const idx = store.movies.findIndex((m) => m.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: "Movie not found." });
      return;
    }

    const existing = store.movies[idx];
    const body = req.body || {};
    const durationMinutes =
      body.durationMinutes !== undefined
        ? Math.max(30, Number(body.durationMinutes) || existing.durationMinutes)
        : existing.durationMinutes;
    const h = Math.floor(durationMinutes / 60);
    const m = durationMinutes % 60;

    const updated = {
      ...existing,
      ...body,
      id: existing.id,
      durationMinutes,
      durationLabel: body.durationLabel || `${h}h ${m}m`,
      posterUrl: body.posterUrl ? sanitizeMediaUrl(body.posterUrl, existing.posterUrl) : existing.posterUrl,
      bannerUrl: body.bannerUrl ? sanitizeMediaUrl(body.bannerUrl, existing.bannerUrl) : existing.bannerUrl,
      cast: Array.isArray(body.cast)
        ? body.cast.map((c) => String(c).trim()).filter(Boolean)
        : typeof body.cast === "string"
        ? body.cast.split(",").map((c) => c.trim()).filter(Boolean)
        : existing.cast,
      updatedAt: new Date().toISOString(),
      trailerUrl:
        body.trailerUrl !== undefined
          ? sanitizeMediaUrl(body.trailerUrl, "")
          : existing.trailerUrl || "",
    };

    store.movies[idx] = updated;
    saveStore(store);
    res.json({ movie: updated, movies: store.movies });
  });

  app.delete("/api/admin/movies/:id", requireAdmin, (req, res) => {
    const idx = store.movies.findIndex((m) => m.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: "Movie not found." });
      return;
    }
    store.movies.splice(idx, 1);
    saveStore(store);
    res.json({ ok: true, movies: store.movies });
  });

  // -------------------------------------------------------------------------
  // Admin All Tickets Ledger (Category-Aware Venue/Operator Filtering)
  // -------------------------------------------------------------------------
  app.get("/api/admin/tickets", requireAdmin, (req, res) => {
    setNoStore(res);
    const category = String(req.query.category || "all").trim().toLowerCase();
    const cinema = String(req.query.cinema || "all").trim();
    const date = String(req.query.date || "").trim();
    const dateField = req.query.dateField === "purchase" ? "purchase" : "show";
    const q = String(req.query.q || "").trim().toLowerCase();

    const filtered = store.tickets.filter((t) => {
      const tCat = normalizeCategory(t.category || "movie");
      if (category && category !== "all" && tCat !== normalizeCategory(category)) {
        return false;
      }

      if (cinema && cinema !== "all") {
        const target = cinema.toLowerCase();
        const candidates = [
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
        ]
          .filter(Boolean)
          .map((v) => String(v).trim().toLowerCase());

        if (!candidates.includes(target)) return false;
      }

      if (date) {
        if (dateField === "purchase") {
          const purchasedKey = getKathmanduDateKey(t.purchasedAt || t.bookedAt || t.createdAt);
          if (purchasedKey !== date) return false;
        } else {
          if (String(t.dateKey || "") !== date) return false;
        }
      }

      if (q) {
        const haystack = [
          t.verificationCode,
          t.movieTitle,
          t.title,
          t.cinemaName,
          t.hallName,
          t.operatorName,
          t.airlineName,
          t.stadiumName,
          t.venueName,
          t.route,
          t.customerName,
          t.customerEmail,
          t.city,
          ...(Array.isArray(t.seats) ? t.seats.map((s) => (typeof s === "string" ? s : s.id)) : []),
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });

    const summary = {
      totalTickets: filtered.length,
      totalSeats: filtered.reduce(
        (sum, t) => sum + (Array.isArray(t.seats) ? t.seats.length : 1),
        0
      ),
      totalRevenueNpr: filtered.reduce((sum, t) => sum + Number(t.totalNpr || 0), 0),
    };

    res.json({ tickets: filtered, summary });
  });

  // -------------------------------------------------------------------------
  // Admin Cinema Halls, Schedules, 2D Seats & AI Reconstruction
  // -------------------------------------------------------------------------
  app.post("/api/halls", requireAdmin, (req, res) => {
    const body = req.body || {};
    if (!body.cinemaName || !body.hallName || !body.city || !body.dimensions || !body.rows) {
      res.status(400).json({ error: "Missing required cinema hall configuration fields." });
      return;
    }
    const id = `${String(body.cinemaName)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")}-${crypto.randomBytes(2).toString("hex")}`;
    const newHall = normalizeHall({
      id,
      cinemaName: body.cinemaName,
      hallName: body.hallName,
      city: body.city,
      address: body.address || `${body.city}, Nepal`,
      screenArchitecture: body.screenArchitecture || "Standard",
      declaredCapacity: Number(body.declaredCapacity) || countSellableSeats(body),
      visualizationState: body.visualizationState || "BASIC_2D_ONLY",
      enable3D: Boolean(body.enable3D),
      enable360: Boolean(body.enable360),
      supportedFormats: body.supportedFormats || ["2D", "3D"],
      dimensions: body.dimensions,
      rows: body.rows,
      schedules: normalizeHallSchedules(body.schedules),
      useCustomScheduleOnly: Boolean(body.useCustomScheduleOnly),
      referencePhotos: Array.isArray(body.referencePhotos) ? body.referencePhotos : [],
      visualProfile: body.visualProfile,
      updatedAt: new Date().toISOString(),
    });
    store.halls.push(newHall);
    saveStore(store);
    res.status(201).json({ hall: newHall });
  });

  app.put("/api/halls/:id", requireAdmin, (req, res) => {
    const idx = store.halls.findIndex((h) => h.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: "Cinema hall not found." });
      return;
    }
    const existing = store.halls[idx];
    const body = req.body || {};
    const updated = normalizeHall({
      ...existing,
      ...body,
      id: existing.id,
      schedules:
        body.schedules !== undefined
          ? normalizeHallSchedules(body.schedules)
          : existing.schedules,
      useCustomScheduleOnly:
        body.useCustomScheduleOnly !== undefined
          ? Boolean(body.useCustomScheduleOnly)
          : Boolean(existing.useCustomScheduleOnly),
      updatedAt: new Date().toISOString(),
    });
    store.halls[idx] = updated;
    saveStore(store);
    res.json({ hall: updated });
  });

  app.delete("/api/halls/:id", requireAdmin, (req, res) => {
    const idx = store.halls.findIndex((h) => h.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: "Cinema hall not found." });
      return;
    }
    store.halls.splice(idx, 1);
    saveStore(store);
    res.json({ ok: true, halls: store.halls });
  });

  app.post("/api/halls/:id/analyze", requireAdmin, async (req, res) => {
    const idx = store.halls.findIndex((h) => h.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: "Cinema hall not found." });
      return;
    }
    const hall = store.halls[idx];
    const computedSeats = computeHallSeats(hall);
    const sellableSeats = computedSeats.filter(
      (s) => s.category !== "blocked" && s.category !== "aisle"
    ).length;
    const seatMatch = sellableSeats === hall.declaredCapacity;
    const dims = hall.dimensions;

    const missingInfo = [];
    const inconsistencies = [];
    const verifiedDimensions = [];

    if (dims.widthMeters <= 0 || dims.lengthMeters <= 0 || dims.ceilingHeightMeters <= 0) {
      missingInfo.push("Core hall dimensions (width, length, or ceiling height) must be positive meters.");
    } else {
      verifiedDimensions.push(
        `Hall envelope: ${dims.widthMeters} m × ${dims.lengthMeters} m × ${dims.ceilingHeightMeters} m`
      );
    }

    if (dims.screenWidthMeters >= dims.widthMeters) {
      inconsistencies.push(
        `Screen width (${dims.screenWidthMeters} m) meets or exceeds hall width (${dims.widthMeters} m).`
      );
    } else {
      verifiedDimensions.push(
        `Screen: ${dims.screenWidthMeters} m × ${dims.screenHeightMeters} m at ${dims.screenElevationMeters} m elevation (${dims.screenCurvatureDeg}° curve)`
      );
    }

    if (dims.lastRowDistanceMeters >= dims.lengthMeters) {
      inconsistencies.push(
        `Last-row distance (${dims.lastRowDistanceMeters} m) exceeds hall length (${dims.lengthMeters} m).`
      );
    } else if (dims.lastRowDistanceMeters <= dims.firstRowDistanceMeters) {
      inconsistencies.push("Last-row distance must be greater than first-row distance from the screen.");
    } else {
      verifiedDimensions.push(
        `Seating throw: ${dims.firstRowDistanceMeters} m to ${dims.lastRowDistanceMeters} m (${dims.floorInclinationDeg}° rake)`
      );
    }

    if (!seatMatch) {
      inconsistencies.push(
        `Declared capacity (${hall.declaredCapacity}) differs from computed seating editor count (${sellableSeats}).`
      );
    }

    const expectedAngles = ["front", "rear", "left", "right", "ceiling", "screen", "seating_closeup"];
    const presentAngles = new Set((hall.referencePhotos || []).map((p) => p.angle));
    const missingAngles = expectedAngles.filter((a) => !presentAngles.has(a));
    if (!hall.referencePhotos || hall.referencePhotos.length === 0) {
      missingInfo.push("No architectural reference photographs uploaded yet.");
    } else if (missingAngles.length > 0) {
      missingInfo.push(`Optional photo angles not uploaded yet: ${missingAngles.join(", ")}.`);
    }

    const ai = getGeminiClient();
    let analysis;
    let visualProfile = normalizeVisualProfile(hall.visualProfile || getDefaultVisualProfile());

    if (ai) {
      try {
        const promptText = `You are a senior architectural 3D reconstruction analyst and look-dev technical artist for Venuze, a premium cinema ticketing platform in Nepal.
Analyze the provided cinema hall measurements, seating layout, and reference photographs.
Return a factual JSON confidence report AND a calibrated AAA photorealistic \`visualProfile\` so the Three.js / React Three Fiber auditorium closely matches THIS specific hall's real finishes, upholstery, walls, carpet, and dimmed house-lights mood.

AAA Photorealistic Cinema Calibration Rules:
- Match the exact seating upholstery, wall panels, carpet tone, and architectural accent lighting shown in the reference photographs.
- Keep seat rows clearly legible and sculpted under realistic dimmed house lights: set exposure between 1.18 and 1.32, fogDensity between 0.008 and 0.012, and bloomStrength restrained between 0.15 and 0.28.
- Avoid crushed black shadows, neon wash, cartoonish colors, excessive glow, low-poly geometry, or Minecraft/Roblox-style flatness.
- Respect the exact administrator-defined hall dimensions, row count, seat coordinates, and walkways — do NOT invent automatic middle aisles or alter seat positions.
- Do not fabricate missing architectural measurements.

Hall: ${hall.cinemaName} — ${hall.hallName} (${hall.city})
Declared Capacity: ${hall.declaredCapacity}, Computed Sellable Seats: ${sellableSeats}
Rows: ${hall.rows.length}
Dimensions (m): ${JSON.stringify(dims)}
Warnings: ${JSON.stringify({ missingInfo, inconsistencies })}`;

        const inputBlocks = [{ type: "text", text: promptText }];
        for (const photo of (hall.referencePhotos || []).slice(0, 6)) {
          const imgBlock = readPhotoAsImageBlock(photo);
          if (imgBlock) {
            inputBlocks.push(imgBlock);
          }
        }

        const interaction = await ai.interactions.create({
          model: "gemini-helium",
          input: inputBlocks,
          store: false,
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: {
              type: "object",
              properties: {
                summary: { type: "string" },
                confidencePercent: { type: "integer" },
                readinessStatus: {
                  type: "string",
                  enum: ["ready_for_approval", "needs_review", "incomplete"],
                },
                estimatedDimensions: { type: "array", items: { type: "string" } },
                missingInformation: { type: "array", items: { type: "string" } },
                inconsistencies: { type: "array", items: { type: "string" } },
                reconstructionPlan: { type: "array", items: { type: "string" } },
                visualProfile: {
                  type: "object",
                  properties: {
                    wallPaletteHex: { type: "string" },
                    carpetPaletteHex: { type: "string" },
                    seatPaletteHex: { type: "string" },
                    accentLightHex: { type: "string" },
                    bgHex: { type: "string" },
                    warmth: { type: "number" },
                    contrast: { type: "number" },
                    exposure: { type: "number" },
                    bloomStrength: { type: "number" },
                    grainIntensity: { type: "number" },
                    fogDensity: { type: "number" },
                    vignetteStrength: { type: "number" },
                    clearcoatLevel: { type: "number" },
                    roughnessBias: { type: "number" },
                    screenCurvatureDeg: { type: "number" },
                    hasBrassTrim: { type: "boolean" },
                    hasPlanarStage: { type: "boolean" },
                  },
                  required: [
                    "wallPaletteHex",
                    "carpetPaletteHex",
                    "seatPaletteHex",
                    "accentLightHex",
                    "bgHex",
                    "warmth",
                    "contrast",
                    "exposure",
                    "bloomStrength",
                    "grainIntensity",
                    "fogDensity",
                    "vignetteStrength",
                    "clearcoatLevel",
                    "roughnessBias",
                    "screenCurvatureDeg",
                    "hasBrassTrim",
                    "hasPlanarStage",
                  ],
                },
              },
              required: [
                "summary",
                "confidencePercent",
                "readinessStatus",
                "estimatedDimensions",
                "missingInformation",
                "inconsistencies",
                "reconstructionPlan",
                "visualProfile",
              ],
            },
          },
        });

        const parsed = JSON.parse(interaction.output_text?.trim() || "{}");
        visualProfile = normalizeVisualProfile(parsed.visualProfile);
        analysis = {
          analyzedAt: new Date().toISOString(),
          source: "gemini",
          readinessStatus:
            parsed.readinessStatus || (inconsistencies.length > 0 ? "needs_review" : "ready_for_approval"),
          confidencePercent: Math.max(25, Math.min(99, Number(parsed.confidencePercent) || 78)),
          summary: parsed.summary || "AI architectural analysis & PBR visual calibration completed.",
          verifiedDimensions,
          estimatedDimensions: parsed.estimatedDimensions || [],
          missingInformation: Array.from(new Set([...missingInfo, ...(parsed.missingInformation || [])])),
          inconsistencies: Array.from(new Set([...inconsistencies, ...(parsed.inconsistencies || [])])),
          imageCoverage: expectedAngles.map((angle) => ({
            angle,
            covered: presentAngles.has(angle),
            notes: presentAngles.has(angle) ? "Reference photo analyzed" : "Not provided yet",
          })),
          seatingValidation: {
            declaredSeats: hall.declaredCapacity,
            computedSeats: sellableSeats,
            matches: seatMatch,
            notes: seatMatch
              ? `Exact seat match (${sellableSeats} sellable seats across ${hall.rows.length} rows).`
              : `Mismatch: declared ${hall.declaredCapacity} vs computed ${sellableSeats}.`,
          },
          reconstructionPlan: parsed.reconstructionPlan || [],
        };
      } catch (err) {
        visualProfile = normalizeVisualProfile(hall.visualProfile || getDefaultVisualProfile());
        analysis = {
          analyzedAt: new Date().toISOString(),
          source: "calibrated_default",
          readinessStatus:
            inconsistencies.length > 0
              ? "needs_review"
              : missingInfo.length > 1
              ? "incomplete"
              : "ready_for_approval",
          confidencePercent: Math.max(40, Math.min(92, 88 - missingInfo.length * 6 - inconsistencies.length * 14)),
          summary: `Applied calibrated AAA dimmed-house-lights profile because Gemini photo analysis was unavailable (${err?.message || "request failed"}). Deterministic geometry & seat validation completed.`,
          verifiedDimensions,
          estimatedDimensions: [
            "Acoustic panel slat spacing (calibrated default; photo verification recommended)",
          ],
          missingInformation: missingInfo,
          inconsistencies,
          imageCoverage: expectedAngles.map((angle) => ({
            angle,
            covered: presentAngles.has(angle),
            notes: presentAngles.has(angle) ? "Reference uploaded (awaiting AI retry)" : "Missing angle",
          })),
          seatingValidation: {
            declaredSeats: hall.declaredCapacity,
            computedSeats: sellableSeats,
            matches: seatMatch,
            notes: seatMatch
              ? `Exact seat match: ${sellableSeats} sellable seats across ${hall.rows.length} rows.`
              : `Mismatch: declared ${hall.declaredCapacity} vs computed ${sellableSeats} seats.`,
          },
          reconstructionPlan: [
            `Build ${dims.widthMeters}m × ${dims.lengthMeters}m × ${dims.ceilingHeightMeters}m hall shell`,
            `Construct ${dims.screenWidthMeters}m × ${dims.screenHeightMeters}m curved screen`,
            `Generate ${hall.rows.length} rows sloping ${dims.floorInclinationDeg}°`,
            `Place ${sellableSeats} seats matching the exact 2D seating editor layout`,
          ],
        };
      }
    } else {
      visualProfile = normalizeVisualProfile(hall.visualProfile || getDefaultVisualProfile());
      analysis = {
        analyzedAt: new Date().toISOString(),
        source: "calibrated_default",
        readinessStatus:
          inconsistencies.length > 0
            ? "needs_review"
            : missingInfo.length > 1
            ? "incomplete"
            : "ready_for_approval",
        confidencePercent: Math.max(40, Math.min(95, 92 - missingInfo.length * 6 - inconsistencies.length * 14)),
        summary:
          "Deterministic spatial measurement, seat-count validation, and calibrated AAA visual profile applied. Add GEMINI_API_KEY in .env for multimodal reference photo extraction.",
        verifiedDimensions,
        estimatedDimensions: [
          "Acoustic panel slat spacing (requires approval or photo verification)",
        ],
        missingInformation: missingInfo,
        inconsistencies,
        imageCoverage: expectedAngles.map((angle) => ({
          angle,
          covered: presentAngles.has(angle),
          notes: presentAngles.has(angle) ? "Reference uploaded" : "Missing angle",
        })),
        seatingValidation: {
          declaredSeats: hall.declaredCapacity,
          computedSeats: sellableSeats,
          matches: seatMatch,
          notes: seatMatch
            ? `Exact seat match: ${sellableSeats} sellable seats across ${hall.rows.length} rows.`
            : `Mismatch: declared ${hall.declaredCapacity} vs computed ${sellableSeats} seats.`,
        },
        reconstructionPlan: [
          `Build ${dims.widthMeters}m × ${dims.lengthMeters}m × ${dims.ceilingHeightMeters}m hall shell`,
          `Construct ${dims.screenWidthMeters}m × ${dims.screenHeightMeters}m curved screen`,
          `Generate ${hall.rows.length} rows sloping ${dims.floorInclinationDeg}°`,
          `Place ${sellableSeats} seats matching the 2D seating editor`,
        ],
      };
    }

    store.halls[idx] = normalizeHall({
      ...hall,
      analysis,
      visualProfile,
      updatedAt: new Date().toISOString(),
    });
    saveStore(store);
    res.json({ analysis, visualProfile, hall: store.halls[idx] });
  });

  app.post("/api/halls/:id/approve", requireAdmin, (req, res) => {
    const idx = store.halls.findIndex((h) => h.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: "Cinema hall not found." });
      return;
    }
    const hall = store.halls[idx];
    const targetMode =
      req.body?.mode === "VIEW_360_AVAILABLE" ? "VIEW_360_AVAILABLE" : "FULL_3D_AVAILABLE";
    const updated = normalizeHall({
      ...hall,
      visualizationState: targetMode,
      enable3D: targetMode === "FULL_3D_AVAILABLE",
      enable360: true,
      analysis: hall.analysis
        ? {
            ...hall.analysis,
            readinessStatus: "ready_for_approval",
            approvedAt: new Date().toISOString(),
          }
        : undefined,
      updatedAt: new Date().toISOString(),
    });
    store.halls[idx] = updated;
    saveStore(store);
    res.json({ hall: updated });
  });

  // -------------------------------------------------------------------------
  // Vite Dev Middleware / Production SPA Static Server
  // -------------------------------------------------------------------------
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server: httpServer },
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Venuze server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Fatal server startup error:", err);
  process.exit(1);
});