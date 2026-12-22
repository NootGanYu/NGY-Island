function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function formatIsoDate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function todayIso(now = new Date()): string {
  return formatIsoDate(now);
}

export function currentMonthIso(now = new Date()): string {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}`;
}

export function currentYearStr(now = new Date()): string {
  return String(now.getFullYear());
}

export function shiftMonth(monthIso: string, delta: number): string {
  const [yStr, mStr] = monthIso.split("-");
  const y = Number.parseInt(yStr, 10);
  const m = Number.parseInt(mStr, 10);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

export function shiftYear(yearStr: string, delta: number): string {
  return String(Number.parseInt(yearStr, 10) + delta);
}

export function formatTimeHm(timestampMs: number): string {
  const d = new Date(timestampMs);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function formatMonthDay(timestampMs: number): string {
  const d = new Date(timestampMs);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

export function generateClientId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

// Match the fixed offsets used for mobile query boundaries on the sync server.
const offsets: Record<string, number> = {
  "America/New_York": -300, "America/Los_Angeles": -480,
  "Europe/Berlin": 60, "Europe/Paris": 60, "Europe/London": 0,
  "Asia/Tokyo": 540, "Asia/Seoul": 540, "Etc/UTC": 0, UTC: 0, GMT: 0,
};

export function zoneMinutes(zone: string): number {
  const match = /^(?:UTC|GMT)([+-])(\d{1,2})(?::(\d{1,2}))?$/.exec(zone);
  if (match && +match[2] <= 14 && +(match[3] || 0) < 60) {
    return (match[1] === "-" ? -1 : 1) * (+match[2] * 60 + +(match[3] || 0));
  }
  return offsets[zone] ?? 480;
}

export function localParts(zone: string, ms = Date.now()) {
  const iso = new Date(ms + zoneMinutes(zone) * 60000).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}

export function timestamp(zone: string, date: string, time: string): number {
  return Date.parse(date + "T" + time + ":00Z") - zoneMinutes(zone) * 60000;
}

export function dayLabel(date: string): string {
  return Number(date.slice(5, 7)) + "月" + Number(date.slice(8)) + "日";
}

export function longDate(date: string): string {
  return dayLabel(date) + " 星期" + "日一二三四五六"[new Date(date + "T00:00:00Z").getUTCDay()];
}
