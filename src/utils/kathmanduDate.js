const KTM_TZ = "Asia/Kathmandu";
const KTM_OFFSET_MINUTES = 345; // UTC+05:45 (Nepal has no DST)
export const SHOWTIME_CUTOFF_MINUTES = 5;

export function getKathmanduDateKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: KTM_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

export function generateUpcomingKathmanduDates(daysAhead = 14, referenceNow = new Date()) {
  const todayKey = getKathmanduDateKey(referenceNow);
  const [y, m, d] = todayKey.split("-").map(Number);
  const anchor = new Date(Date.UTC(y, m - 1, d, 6, 0, 0));

  const weekdayFmt = new Intl.DateTimeFormat("en-US", { timeZone: KTM_TZ, weekday: "short" });
  const dayFmt = new Intl.DateTimeFormat("en-US", { timeZone: KTM_TZ, day: "2-digit" });
  const monthShortFmt = new Intl.DateTimeFormat("en-US", { timeZone: KTM_TZ, month: "short" });
  const monthLongFmt = new Intl.DateTimeFormat("en-US", { timeZone: KTM_TZ, month: "long" });
  const yearFmt = new Intl.DateTimeFormat("en-US", { timeZone: KTM_TZ, year: "numeric" });

  const results = [];
  for (let i = 0; i < daysAhead; i++) {
    const dt = new Date(anchor.getTime() + i * 86400000);
    const dateKey = getKathmanduDateKey(dt);
    const weekdayShort = weekdayFmt.format(dt).toUpperCase();
    const dayNumber = dayFmt.format(dt);
    const monthShort = monthShortFmt.format(dt).toUpperCase();
    const monthLong = monthLongFmt.format(dt);
    const year = Number(yearFmt.format(dt));
    results.push({
      dateKey,
      weekdayShort,
      dayNumber,
      monthShort,
      monthLong,
      year,
      isToday: i === 0,
      fullDisplay: `${dayNumber} ${monthShort.charAt(0) + monthShort.slice(1).toLowerCase()} ${year}`,
    });
  }
  return results;
}

export function getKathmanduClockLabel(now = new Date()) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: KTM_TZ,
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(now);
}

export function isPastKathmanduDate(dateKey, now = new Date()) {
  return dateKey < getKathmanduDateKey(now);
}

function parseTimeLabel(timeLabel) {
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

/**
 * Computes exact showtime start and +5 min booking cutoff in Asia/Kathmandu.
 * Example: 10:00 PM show stays bookable until 10:04:59 PM and blocks at 10:05:00 PM NPT.
 */
export function getShowtimeCutoffInfo(dateKey, timeLabel, now = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateKey || ""))) {
    return { showStarted: false, bookingClosed: false, cutoffTimeLabel: "" };
  }
  const parsed = parseTimeLabel(timeLabel);
  if (!parsed) {
    return { showStarted: false, bookingClosed: false, cutoffTimeLabel: "" };
  }

  const [y, m, d] = String(dateKey).split("-").map(Number);
  const showStartUtcMs =
    Date.UTC(y, m - 1, d, parsed.hour, parsed.minute, 0) - KTM_OFFSET_MINUTES * 60 * 1000;
  const cutoffUtcMs = showStartUtcMs + SHOWTIME_CUTOFF_MINUTES * 60 * 1000;
  const nowMs = now.getTime();

  const cutoffTimeLabel = new Intl.DateTimeFormat("en-US", {
    timeZone: KTM_TZ,
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(cutoffUtcMs));

  return {
    showStarted: nowMs >= showStartUtcMs,
    bookingClosed: nowMs >= cutoffUtcMs,
    cutoffTimeLabel,
  };
}

export function isShowtimePassed(dateKey, timeLabel, now = new Date()) {
  return getShowtimeCutoffInfo(dateKey, timeLabel, now).showStarted;
}

export function isBookingCutoffPassed(dateKey, timeLabel, now = new Date()) {
  return getShowtimeCutoffInfo(dateKey, timeLabel, now).bookingClosed;
}