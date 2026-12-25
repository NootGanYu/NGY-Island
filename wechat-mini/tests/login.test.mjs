import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, describe, it } from "node:test";
import { createMemoryStorage } from "./runtime.mjs";

const { DEFAULT_SERVER_URL } = await import("../services/config.ts");
const cache = await import("../services/cache.ts");

// Capture the real login page definition so handlers run against their own data.
let definition;
globalThis.Page = page => { definition = page; };
await import("../pages/login/index.ts");
delete globalThis.Page;

function page() {
  return {
    ...definition,
    data: structuredClone(definition.data),
    setData(patch) { Object.assign(this.data, patch); },
  };
}

let requests;
beforeEach(() => {
  cache.setStorageAdapter(createMemoryStorage().adapter);
  requests = [];
  globalThis.wx = {
    request(options) {
      requests.push({ url: options.url, data: options.data });
      options.success({ statusCode: 201, data: {
        account: { id: "acct_login_41", email: "fixture@example.com" },
        token: "session-login-41", expiresAt: 1900000000000, timezone: "Asia/Shanghai",
      } });
    },
    switchTab() {},
  };
});

const fillCredentials = p => {
  p.onEmailInput({ detail: { value: "fixture@example.com" } });
  p.onPasswordInput({ detail: { value: "fixture-password" } });
};

describe("登录页同步服务器展示", () => {
  it("默认收起并直接按内置地址登录", async () => {
    const p = page();
    assert.equal(p.data.showServer, false);
    assert.equal(p.data.serverUrl, DEFAULT_SERVER_URL);
    assert.equal(p.data.usingDefaultServer, true);
    fillCredentials(p);
    await p.onSubmit();
    assert.equal(requests.length, 1);
    assert.ok(requests[0].url.startsWith(DEFAULT_SERVER_URL), requests[0].url);
  });

  it("展开自定义后收起会重置为内置地址，不残留输入", async () => {
    const p = page();
    p.onToggleServer();
    assert.equal(p.data.showServer, true);
    assert.equal(p.data.serverUrl, "", "展开时清空输入，避免默认域名常驻");
    p.onServerInput({ detail: { value: "https://sync.example.com" } });
    assert.equal(p.data.usingDefaultServer, false);
    p.onToggleServer();
    assert.equal(p.data.showServer, false);
    assert.equal(p.data.serverUrl, DEFAULT_SERVER_URL);
    assert.equal(p.data.usingDefaultServer, true);
    fillCredentials(p);
    await p.onSubmit();
    assert.ok(requests[0].url.startsWith(DEFAULT_SERVER_URL), "收起后按默认地址登录");
  });

  it("展开输入自定义地址后按该地址登录", async () => {
    const p = page();
    p.onToggleServer();
    p.onServerInput({ detail: { value: "https://sync.example.com/" } });
    fillCredentials(p);
    await p.onSubmit();
    assert.equal(requests.length, 1);
    assert.ok(requests[0].url.startsWith("https://sync.example.com/"), requests[0].url);
  });

  it("展开但未填写地址时仍按内置地址登录", async () => {
    const p = page();
    p.onToggleServer();
    fillCredentials(p);
    await p.onSubmit();
    assert.equal(requests.length, 1);
    assert.ok(requests[0].url.startsWith(DEFAULT_SERVER_URL), requests[0].url);
  });

  it("过期会话恢复时保留原自定义服务器，展开收起不重置", () => {
    const user = { id: "acct_login_41", email: "fixture@example.com" };
    const serverUrl = "https://custom.example.invalid/ngy-sync";
    cache.saveSession({ token: "", user, serverUrl, expiresAt: 1, timezone: "Asia/Shanghai" });
    const p = page();
    p.onLoad({});
    assert.equal(p.data.serverUrl, serverUrl);
    assert.equal(p.data.showServer, false);
    assert.equal(p.data.usingDefaultServer, false);
    p.onToggleServer();
    p.onToggleServer();
    assert.equal(p.data.serverUrl, serverUrl, "锁定会话收起后仍用原服务器");
  });

  it("登录模板不渲染内置域名，也不在收起状态拼接地址", () => {
    const wxml = readFileSync(new URL("../pages/login/index.wxml", import.meta.url), "utf8");
    assert.ok(!wxml.includes("fbkjsj.cn"), "模板不应硬编码内置域名");
    assert.ok(!wxml.includes("{{serverUrl ||"), "收起状态不应回显服务器地址");
  });
});
