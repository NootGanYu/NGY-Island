import { invoke } from "@tauri-apps/api/core";
import type { GoldQuote } from "./quote";

/** Mirrors `GoldTrendPoint` in `src-tauri/src/gold_price.rs`. */
export interface GoldTrendPoint {
  at: number;
  price: number;
}

/** Mirrors `GoldTrend` in `src-tauri/src/gold_price.rs`. */
export interface GoldTrend {
  prevClose: number;
  points: GoldTrendPoint[];
}

export function getGoldQuote() {
  return invoke<GoldQuote>("get_gold_quote");
}

export function getGoldTrend() {
  return invoke<GoldTrend>("get_gold_trend");
}
