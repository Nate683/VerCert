// America/Chicago calendar arithmetic for certificate chronology (Phase 1, owner decision 8). Pure; client-safe.
// Uses Intl only (no extra dependency); daylight-saving changes are handled by asking Intl for the offset in force.

export const CENTRAL = "America/Chicago";

// The Central-Time calendar date (YYYY-MM-DD) of an instant.
export function centralDate(at: Date): string {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: CENTRAL, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(at);
  const get = (t: string) => p.find((x) => x.type === t)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

// Minutes Central Time is behind UTC at an instant (300 in CDT, 360 in CST).
function centralOffsetMinutes(at: Date): number {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: CENTRAL, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(at);
  const get = (t: string) => Number(p.find((x) => x.type === t)!.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second"));
  return Math.round((at.getTime() - asUtc) / 60000);
}

// The UTC instant of 00:00 Central Time on a calendar date (YYYY-MM-DD), as an ISO string.
export function centralMidnightIso(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d, 6)); // 00:00 CST; corrected below for CDT
  const offset = centralOffsetMinutes(guess);
  return new Date(Date.UTC(y, m - 1, d) + offset * 60000).toISOString();
}

// The start of the 12-calendar-month historical browsing window: 00:00 Central Time on the same calendar day twelve
// months before today's Central date (clamped to the month's last day, so 29 Feb → 28 Feb). A lot is within the window
// when its ordering date is at or after this instant.
export function windowStartIso(now: Date): string {
  const [y, m, d] = centralDate(now).split("-").map(Number);
  const lastDay = new Date(Date.UTC(y - 1, m, 0)).getUTCDate();
  const day = Math.min(d, lastDay);
  return centralMidnightIso(`${y - 1}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`);
}

export const isIsoDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
