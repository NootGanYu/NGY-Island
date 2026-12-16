import { getGoldTrend } from "./api";
import { createGoldTrendFeed } from "./trend";

export const goldTrendFeed = createGoldTrendFeed(getGoldTrend);
