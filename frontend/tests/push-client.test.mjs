import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";

async function client({ token = null, storageFails = false } = {}) {
  const state = { token, unregistered: false, deleted: null };
  globalThis.__pushLogoutTest = {
    api: async (_path, options) => {
      state.deleted = options.body.token;
      throw new Error("Serveur indisponible");
    },
    isNativeApp: () => true,
    unregisterNativeToken: async () => { state.unregistered = true; },
  };
  globalThis.localStorage = {
    getItem: () => { if (storageFails) throw new Error("Stockage indisponible"); return state.token; },
    removeItem: () => { state.token = null; },
  };
  const source = fs.readFileSync(new URL("../src/lib/push-client.ts", import.meta.url), "utf8")
    .replace(/^import .*;$/gm, "");
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const setup = "const { api, isNativeApp, unregisterNativeToken } = globalThis.__pushLogoutTest;\n";
  const { forgetPushOnThisDevice } = await import(`data:text/javascript;base64,${Buffer.from(setup + js).toString("base64")}#${Math.random()}`);
  await forgetPushOnThisDevice();
  return state;
}

test("une déconnexion hors ligne invalide aussi le jeton natif", async () => {
  const state = await client({ token: "android-test-token" });
  assert.equal(state.deleted, "android-test-token");
  assert.equal(state.token, null);
  assert.equal(state.unregistered, true);
});

test("l'absence de stockage local n'empêche pas la désinscription native", async () => {
  for (const storageFails of [false, true]) {
    const state = await client({ storageFails });
    assert.equal(state.unregistered, true);
  }
});
