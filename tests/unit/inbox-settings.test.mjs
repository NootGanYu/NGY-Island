import test from "node:test";
import assert from "node:assert/strict";
import { manifestControls } from "../../src/features/plugins/pluginSettings.ts";

test("only the account inbox owns its session and navigation", () => {
  const settings = [{ key: "account-session" }, { key: "region" }];
  const actions = ["next", "previous", "activity", "refresh"].map(id => ({ id }));
  const manifest = { settings, actions, permissions: ["account"], contributes: ["notifications"] };
  assert.deepEqual(manifestControls(manifest), { fields: [settings[1]], actions: [actions[3]] });
  assert.deepEqual(manifestControls({ ...manifest, permissions: [] }), { fields: settings, actions });
});
