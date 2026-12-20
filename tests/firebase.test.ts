import { test } from "node:test";
import assert from "node:assert/strict";
import { firebaseConfig, firebaseWorkspace } from "../lib/workspace";
import { allowBurst } from "../lib/limits";
import type { DecodedIdToken } from "firebase-admin/auth";

test("public Firebase settings exclude server keys and require a wallet database", () => {
  const env = {
    FIREBASE_WEB_API_KEY: "public",
    FIREBASE_PROJECT_ID: "demo",
    FIREBASE_APP_ID: "web",
    FIREBASE_SERVICE_ACCOUNT_JSON: "private",
    DATABASE_URL: "db",
  };
  assert.deepEqual(firebaseConfig(env), {
    apiKey: "public",
    projectId: "demo",
    appId: "web",
    authDomain: "demo.firebaseapp.com",
  });
  for (const k in env) assert.equal(firebaseConfig({ ...env, [k]: "" }), null);
});
test("only verified Google and password sessions map to wallets", () => {
  const user = {
    uid: "sample",
    email: "test@example.org",
    email_verified: true,
    firebase: { sign_in_provider: "google.com", identities: {} },
  } as DecodedIdToken;
  assert.equal(firebaseWorkspace(user)?.id, "firebase:sample");
  assert.equal(firebaseWorkspace({ ...user, email_verified: false }), null);
  for (const provider of ["password", "anonymous", "custom"])
    assert.equal(
      !!firebaseWorkspace({ ...user, firebase: { ...user.firebase, sign_in_provider: provider } }),
      provider === "password",
    );
});
test("Redis burst guard blocks excessive and malformed counters", async () => {
  const old = process.env,
    fetcher = global.fetch;
  try {
    process.env = {
      ...old,
      UPSTASH_REDIS_REST_URL: "https://example.invalid",
      UPSTASH_REDIS_REST_TOKEN: "test",
    };
    for (const value of [1, 6, null]) {
      global.fetch = async (_, options) => {
        assert.ok(!String(options?.body).includes("private-user"));
        return Response.json([{ result: value }, { result: 1 }]);
      };
      assert.equal(await allowBurst("render", "private-user", 5), value === 1);
    }
  } finally {
    global.fetch = fetcher;
    process.env = old;
  }
});
test("Vercel Neon prefix supports wallet configuration",()=>{
 assert.ok(firebaseConfig({NEON_DATABASE_URL:"db",FIREBASE_PROJECT_ID:"studio",FIREBASE_WEB_API_KEY:"public",FIREBASE_APP_ID:"test",FIREBASE_SERVICE_ACCOUNT_JSON:"private"}));
});
