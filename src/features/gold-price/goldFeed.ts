import { getGoldQuote } from "./api";
import { createGoldFeed } from "./feed";

export const goldFeed = createGoldFeed(getGoldQuote);
