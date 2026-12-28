import { dayLabel, localParts } from "../../services/date";
import { displayMoney, sumLedgerCents } from "../../services/money";
import type { LedgerRecord, LedgerResponse } from "../../services/types";

export type Filter = "all" | "expense" | "income";
export type Scope = "month" | "year";
export const filters = [
  { id: "all", label: "全部" }, { id: "expense", label: "支出" }, { id: "income", label: "收入" },
];

export function stepMonth(month: string, delta: number, current: string) {
  const d = new Date(month + "-01T00:00:00Z");
  d.setUTCMonth(d.getUTCMonth() + delta);
  if (d.getUTCFullYear() < 1) return "0001-01";
  const next = d.toISOString().slice(0, 7);
  return next > current ? current : next;
}

function compact(cents: number, annual = false): string {
  const n = cents / 100;
  if (n >= 99995000) return +(n / 1e8).toFixed(1) + "亿";
  if (n >= 1e6) return Math.round(n / 1e4) + "万";
  if (n >= 1e4) return +(n / 1e4).toFixed(1) + "万";
  return String(!annual && n >= 1000 ? +n.toFixed(1) : n);
}

function recordRow(r: LedgerRecord, zone: string) {
  const income = r.kind === "income";
  const food = r.category === "餐饮" || r.category === "咖啡";
  const icons: Record<string, string> = {
    餐饮: "food", 咖啡: "coffee", 交通: "car", 购物: "shop", 日用: "shop", 学习: "book", 教育: "book",
  };
  return {
    id: r.id, title: r.note || r.category, category: r.category,
    ...localParts(zone, r.occurredAt),
    tone: income ? "green" : food ? "orange" : "blue",
    icon: income ? (r.category === "奖金" ? "gift" : "wallet") : icons[r.category] || "wallet-blue",
    amount: (income ? "+" : "−") + displayMoney(r.amountCents), income,
  };
}

export function monthlyView(res: LedgerResponse | null, month: string, today: string, zone: string,
  filter: Filter, selected: string, category = "") {
  const grouped = new Map<string, LedgerRecord[]>();
  const categories = new Set<string>();
  for (const r of res?.records || []) {
    if (filter !== "all" && r.kind !== filter) continue;
    if (r.category) categories.add(r.category);
    if (category && r.category !== category) continue;
    const key = localParts(zone, r.occurredAt).date;
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key)!.push(r);
  }
  const yesterday = new Date(Date.parse(today + "T00:00:00Z") - 86400000).toISOString().slice(0, 10);
  const groups = [...grouped.keys()].sort().reverse().filter(key => !selected || key === selected)
    .map(date => {
      const rows = grouped.get(date)!;
      const { netCents } = sumLedgerCents(rows);
      return {
        date,
        name: !selected && date === today ? "今天" : !selected && date === yesterday ? "昨天" : dayLabel(date),
        total: (netCents >= 0 ? "+" : "") + displayMoney(netCents, "¥"),
        rows: rows.sort((a, b) => b.occurredAt - a.occurredAt).map(r => recordRow(r, zone)),
      };
    });
  const d = new Date(month + "-01T00:00:00Z");
  const offset = (d.getUTCDay() + 6) % 7;
  d.setUTCMonth(d.getUTCMonth() + 1, 0);
  const days = Array.from({ length: d.getUTCDate() }, (_, i) => {
    const date = month + "-" + String(i + 1).padStart(2, "0");
    const daily = !category && res?.daily?.[date] ? res.daily[date] : sumLedgerCents(grouped.get(date) || []);
    const expense = filter === "income" ? 0 : daily.expenseCents;
    const income = filter === "expense" ? 0 : daily.incomeCents;
    const value = expense ? compact(expense) : income ? "+" + compact(income) : "";
    return {
      date, day: i + 1, value, income: !expense, small: value.length > 5,
      current: date === today, future: date > today,
      label: dayLabel(date) + (expense ? " 支出 " + displayMoney(expense) : "")
        + (income ? " 收入 " + displayMoney(income) : ""),
    };
  });
  return { days, offset: offset + 1, groups, categories: [...categories].sort() };
}

export function annualView(res: LedgerResponse | null, year: string, today: string, filter: Filter) {
  const months = Array.from({ length: 12 }, (_, i) => {
    const key = year + "-" + String(i + 1).padStart(2, "0");
    const m = res?.months?.find(row => row.month === i + 1);
    const exp = filter === "income" ? 0 : m?.expenseCents || 0;
    const inc = filter === "expense" ? 0 : m?.incomeCents || 0;
    const count = (filter === "income" ? 0 : m?.expenseCount || 0)
      + (filter === "expense" ? 0 : m?.incomeCount || 0);
    return {
      key, name: (i + 1) + "月", count,
      current: today.startsWith(key), future: key > today.slice(0, 7),
      expense: exp ? "−" + compact(exp, true) : "", income: inc ? "+" + compact(inc, true) : "",
      values: filter === "all" ? [displayMoney(exp), displayMoney(inc), displayMoney(inc - exp)]
        : [String(count), displayMoney(exp + inc)],
    };
  });
  const columns = filter === "all" ? ["支出", "收入", "结余"] : ["笔数", filter === "expense" ? "支出" : "收入"];
  const summary = months.filter(m => m.count).reverse().map(m => ({
    key: m.key, name: m.name, values: m.values.map((amount, i) => ({ label: columns[i], amount })),
  }));
  return { months, summary, columns, stacked: summary.some(m => m.values.some(v => v.amount.length > 10)) };
}

export function totals(res: LedgerResponse | null) {
  const values = [res?.expenseCents, res?.incomeCents, res?.balanceCents];
  const sums = ["支出", "收入", "结余"].map((label, i) => ({
    label, amount: values[i] == null ? "—" : displayMoney(values[i]!, "¥"),
  }));
  return { sums, vertical: sums.some(s => s.amount.length > 11) };
}
