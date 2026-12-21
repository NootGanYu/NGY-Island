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
