import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { it } from "node:test";
import "./runtime.mjs";

const { headerAt, headerNav, watchHeader } = await import("../services/header.ts");

function at(hour, minute = 0, second = 0) {
  return new Date(2026, 11, 22, hour, minute, second);
}

it("selects the scene and greeting from the device's local clock", () => {
  const times = [
    [4, 59, "harbor", "晚上好"],
    [5, 0, "coast", "早上好"],
    [10, 59, "coast", "早上好"],
    [11, 0, "sails", "中午好"],
    [13, 59, "sails", "中午好"],
    [14, 0, "sails", "下午好"],
    [17, 59, "sails", "下午好"],
    [18, 0, "harbor", "晚上好"],
    [23, 59, "harbor", "晚上好"],
    [0, 0, "harbor", "晚上好"],
  ];
  for (const [hour, minute, first, greeting] of times) {
    const header = headerAt(at(hour, minute));
    assert.equal(header.greeting, greeting);
    assert.equal(header.pictures[0], first);
    assert.equal(header.night, first === "harbor");
  }
});

it("cycles through three separate local illustrations per time period", () => {
  const sources = new Set();
  for (const hour of [8, 12, 20]) {
    const frames = [0, 8, 16, 24].map(second => {
      const { pictures, slide } = headerAt(at(hour, 0, second));
      assert.equal(pictures.length, 3);
      return pictures[slide];
    });
    assert.equal(frames[3], frames[0]);
    assert.equal(new Set(frames).size, 3);
    for (const name of frames) {
      const svg = readFileSync(new URL("../assets/" + name + ".svg", import.meta.url), "utf8");
      assert.match(svg, /viewBox="0 0 390 164"/);
      sources.add(svg);
    }
  }
  assert.equal(sources.size, 9);
});

it("switches themes on a visible page, stops when hidden and resumes on the same frame", t => {
  const colors = [];
  globalThis.wx = { setNavigationBarColor: options => colors.push(options.frontColor) };
  t.after(() => { delete globalThis.wx; });
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: at(17, 59, 59).getTime() });
  const updates = [];
  const stop = watchHeader(header => updates.push(header));
  assert.equal(updates[0].greeting, "下午好");
  t.mock.timers.tick(1000);
  assert.equal(updates[1].greeting, "晚上好");
  t.mock.timers.tick(8000);
  assert.notEqual(updates[1].slide, updates[2].slide);
  assert.deepEqual(colors, ["#000000", "#ffffff"]);
  stop();
  t.mock.timers.tick(16000);
  assert.equal(updates.length, 3);
  const resume = watchHeader(header => updates.push(header));
  assert.deepEqual(updates[3], headerAt(at(18, 0, 24)));
  resume();
});

it("renders no nickname or avatar and keeps the account email only on the profile tab", t => {
  globalThis.wx = { getMenuButtonBoundingClientRect: () => ({ top: 50, height: 32 }) };
  t.after(() => { delete globalThis.wx; });
  assert.deepEqual(headerNav(), { top: 50, height: 32 });
  const read = name => readFileSync(new URL("../pages/" + name + "/index.wxml", import.meta.url), "utf8");
  const home = read("home");
  const mine = read("mine");
  for (const page of [home, mine]) {
    assert.match(page, /components\/scenery\.wxml/);
    assert.doesNotMatch(page, /{{\s*(name|nickname|avatar)\s*}}/);
  }
  assert.match(home, /{{header\.greeting}}/);
  assert.doesNotMatch(home, /{{email}}/);
  assert.match(mine, /{{email}}/);
  assert.match(mine, /已登录/);
});
