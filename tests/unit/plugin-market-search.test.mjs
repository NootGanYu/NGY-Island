import assert from "node:assert/strict";
import { test } from "node:test";
import { filterPluginCards, matchesPluginCardQuery } from "../../src/windows/settings/pluginMarketSearch.ts";

const dingtalk = {
  id: "dingtalk",
  name: "DingTalk",
  description: "Get a heads-up on the island for new DingTalk messages.",
  zhName: "钉钉",
  enName: "DingTalk",
  authors: [{ name: "flyliu", url: "https://github.com/flyl1u" }],
};

const goldPrice = {
  id: "goldPrice",
  name: "实时金价",
  description: "在岛上查看沪金 Au99.99 每克价格、涨跌幅和日内高低价。",
  zhName: "实时金价",
  enName: "Gold price",
  authors: [{ name: "NootGanYu", url: "https://github.com/NootGanYu" }],
};

const cursor = {
  id: "cursor",
  name: "Cursor",
  description: "在 Agent 页显示 Cursor Agent 的运行、等待与完成状态。",
  zhName: "Cursor",
  enName: "Cursor",
  authors: [{ name: "flyliu", url: "https://github.com/flyl1u" }],
};

test("blank or whitespace query matches every plugin card", () => {
  assert.equal(matchesPluginCardQuery(dingtalk, ""), true);
  assert.equal(matchesPluginCardQuery(goldPrice, "   "), true);
});

test("matches current locale name and description", () => {
  assert.equal(matchesPluginCardQuery(dingtalk, "ding"), true);
  assert.equal(matchesPluginCardQuery(dingtalk, "heads-up"), true);
  assert.equal(matchesPluginCardQuery(goldPrice, "Au99.99"), true);
  assert.equal(matchesPluginCardQuery(goldPrice, "涨跌幅"), true);
});

test("matches both Chinese and English names regardless of display locale", () => {
  assert.equal(matchesPluginCardQuery(dingtalk, "钉钉"), true);
  assert.equal(matchesPluginCardQuery(goldPrice, "gold price"), true);
  assert.equal(matchesPluginCardQuery(goldPrice, "ＧＯＬＤ"), true);
});

test("matches authors with or without leading @, case-insensitively", () => {
  assert.equal(matchesPluginCardQuery(goldPrice, "nootganyu"), true);
  assert.equal(matchesPluginCardQuery(goldPrice, "@NootGanYu"), true);
  assert.equal(matchesPluginCardQuery(dingtalk, "@flyliu"), true);
});

test("supports multi-word AND matching across fields and rejects misses", () => {
  assert.equal(matchesPluginCardQuery(cursor, "cursor flyliu"), true);
  assert.equal(matchesPluginCardQuery(dingtalk, "钉钉 messages"), true);
  assert.equal(matchesPluginCardQuery(dingtalk, "钉钉 gold"), false);
  assert.equal(matchesPluginCardQuery(goldPrice, "不存在的插件"), false);
});

test("filterPluginCards keeps order and restores all cards when cleared", () => {
  const cards = [dingtalk, goldPrice, cursor];
  assert.deepEqual(filterPluginCards(cards, (c) => c, "").map((c) => c.id), ["dingtalk", "goldPrice", "cursor"]);
  assert.deepEqual(filterPluginCards(cards, (c) => c, "flyliu").map((c) => c.id), ["dingtalk", "cursor"]);
  assert.deepEqual(filterPluginCards(cards, (c) => c, "no-match"), []);
});
