/**
 * Integer-cents arithmetic helpers matching desktop bookkeeping precision.
 */
export function yuanInputToCents(input: string | number): number | null {
  const raw = typeof input === "number" ? String(input) : input.trim();
  if (!raw || !/^\d+(\.\d{0,2})?$/.test(raw)) return null;
  const [wholePart, fracPart = ""] = raw.split(".");
  const whole = Number.parseInt(wholePart, 10);
  if (!Number.isSafeInteger(whole)) return null;
  const frac = Number.parseInt((fracPart + "00").slice(0, 2), 10);
  const cents = whole * 100 + frac;
  if (cents <= 0 || cents > 9_999_999_999) return null;
  return cents;
}

export function formatCents(cents: number): string {
  const safe = Number.isFinite(cents) ? Math.round(cents) : 0;
  const sign = safe < 0 ? "-" : "";
  const abs = Math.abs(safe);
  const yuan = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, "0");
  return `${sign}${yuan}.${frac}`;
}

export function formatSignedCents(kind: "expense" | "income", cents: number): string {
  const prefix = kind === "expense" ? "-¥" : "+¥";
  return `${prefix}${formatCents(Math.abs(cents))}`;
}

export function sumLedgerCents(
  records: ReadonlyArray<{ kind: "expense" | "income"; amountCents: number }>,
): { expenseCents: number; incomeCents: number; netCents: number } {
  let expenseCents = 0;
  let incomeCents = 0;
  for (const r of records) {
    const cents = Number.isFinite(r.amountCents) ? Math.round(r.amountCents) : 0;
    if (r.kind === "income") incomeCents += cents;
    else expenseCents += cents;
  }
  return { expenseCents, incomeCents, netCents: incomeCents - expenseCents };
}

export function displayMoney(cents: number, currency = ""): string {
  const [whole, fraction] = formatCents(Math.abs(cents)).split(".");
  return (cents < 0 ? "−" : "") + currency + whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + "." + fraction;
}
