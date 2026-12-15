import { invoke } from "@tauri-apps/api/core";
import type { GoldQuote } from "./quote";

export function getGoldQuote() {
  return invoke<GoldQuote>("get_gold_quote");
}
