import test from "node:test";
import assert from "node:assert/strict";
import { createMemoryStorage } from "./runtime.mjs";
const api = await import("../services/api.ts");
const cache = await import("../services/cache.ts");

test("expiry locks the session, same-account login restores the queue, revocation clears it", async () => {
  const { adapter } = createMemoryStorage();
  cache.setStorageAdapter(adapter);
  const key = cache.storageKey("pending");
  adapter.set(key, ["draft"]);
  const user = { id: "acct_1", email: "fixture@example.com" };
  const serverUrl = "https://example.invalid";
  cache.saveSession({ token: "before", user, serverUrl, expiresAt: 1, timezone: "Asia/Shanghai" });
  let code = "session_expired";
  globalThis.wx = {
    reLaunch() {},
    request({ method, success }) {
      success(method === "POST" ? { statusCode: 201, data: { token: "after", account: user, expiresAt: 123456 } }
        : { statusCode: 401, data: { error: code } });
    },
  };
  await assert.rejects(api.fetchHome());
  assert.equal(cache.loadSession(), null);
  assert.deepEqual(adapter.get(key), ["draft"]);
  await assert.rejects(api.loginWithPassword(serverUrl,"another@example.com","pw"), { code: "resume_original_account" });
  await api.loginWithPassword(serverUrl,user.email,"pw");
  assert.equal(cache.loadSession().token, "after");
  assert.deepEqual(adapter.get(key), ["draft"]);
  code = "session_revoked";
  await assert.rejects(api.fetchHome());
  assert.equal(adapter.get(key), null);
});
