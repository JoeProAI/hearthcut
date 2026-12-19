import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { verifiedOwner, hostedReady } from "../lib/studio-access";
import { readAccount, reserveOwnerRun } from "../lib/billing-store";
import { guides } from "../app/docs/guides";

test("owner requires exact verified email, with no anonymous or suffix match", () => {
  const user = { email: "test@example.org", email_confirmed_at: "2026-05-01" };
  assert.equal(verifiedOwner(user, "TEST@example.org"), true);
  for (const allowed of ["", "example.org", "test@example.org.evil", "*"])
    assert.equal(verifiedOwner(user, allowed), false);
  assert.equal(verifiedOwner({ ...user, is_anonymous: true }, user.email), false);
  assert.equal(verifiedOwner({ ...user, email_confirmed_at: undefined }, user.email), false);
});
test("internal rollout never enables paid generation for visitors", () => {
  const env = {
    ENABLE_TEAM_MUSE: "true",
    OPENROUTER_API_KEY: "fake",
    DATABASE_URL: "example",
    STUDIO_BUCKET: "fake",
    AWS_ACCESS_KEY_ID: "fake",
    AWS_SECRET_ACCESS_KEY: "fake",
  };
  assert.equal(hostedReady(true, env), true);
  assert.equal(hostedReady(false, env), false);
  assert.equal(hostedReady(false, { ...env, ENABLE_HOSTED_MUSE: "true" }), true);
  for (const key of Object.keys(env)) assert.equal(hostedReady(true, { ...env, [key]: "" }), false);
});
test("owner runs are metered separately, with no wallet change or duplicate reservations", async () => {
  process.env.HEARTHCUT_BILLING_FILE = join(mkdtempSync(join(tmpdir(), "studio-owner-")), "billing.json");
  process.env.STUDIO_OWNER_DAILY_UNITS = "6";
  const workspace = { id: "supabase:example", owner: true, person: true };
  const first = await readAccount(workspace.id);
  assert.throws(() => reserveOwnerRun({ ...workspace, owner: false }, "a", "Muse", 5, 0));
  assert.throws(() => reserveOwnerRun(workspace, "a", "Muse", 5, 5));
  assert.equal((await reserveOwnerRun(workspace, "a", "Muse", 5, 0)).ok, true);
  assert.equal((await reserveOwnerRun(workspace, "a", "Muse", 1, 0)).ok, false);
  const result = await Promise.all(["b", "c"].map((id) => reserveOwnerRun(workspace, id, "Smooth", 1, 0)));
  assert.equal(result.filter((r) => r.ok).length, 1);
  const last = await readAccount(workspace.id);
  assert.equal(last.starterCredits, first.starterCredits);
  assert.equal(last.credits, first.credits);
  assert.equal(last.ledger.filter((e) => e.kind === "owner").length, 2);
});
test("guide routes are unique and each has usable sections", () => {
  assert.equal(new Set(guides.map((g) => g.id)).size, guides.length);
  for (const id of ["", "muse", "credits", "help", "takes", "keys"]) assert.ok(guides.some((g) => g.id === id));
  for (const g of guides) assert.ok(g.sections.length >= 3);
});
