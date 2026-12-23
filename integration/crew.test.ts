import assert from "node:assert/strict";
import test from "node:test";
import postgres from "postgres";
import { commitLiveJob, grantPack, readAccount, refundLiveJob } from "../lib/billing-store";
import { shotQuote } from "../lib/shots";

test("Launch Crew concurrent reservations, isolation, limits and refunds", async () => {
  const url = process.env.CREW_TEST_URL;
  assert.ok(url && new URL(url).hostname === "127.0.0.1", "Use a disposable local database");
  process.env.DATABASE_URL = url;
  const sql = postgres(url);
  try {
    const [existing] = await sql`select to_regclass('studio_accounts') as accounts`;
    assert.equal(existing.accounts, null, "Use an empty database");
    await sql.file("ledger.sql");
    const shot = shotQuote("Retake", false).quote;
    const smooth = shotQuote("RIFE", false).quote;
    const seed = shotQuote("SeedVR2", false).quote;
    const debit = (user: string, ip: string, id = crypto.randomUUID(), quote = shot) =>
      commitLiveJob(user, quote, id, 0, ip);
    process.env.DAILY_FREE_CREDIT_CAP = "10";
    delete process.env.FREE_WATERMARK_ENABLED;
    const concurrent = await Promise.all(Array.from({ length: 10 }, (_, i) => debit("user" + i, "ip" + i)));
    assert.equal(concurrent.filter((r) => r.ok && !r.watermark).length, 5);
    assert.equal(concurrent.filter((r) => !r.ok && r.limited).length, 5);
    const [winner] = await sql`select job,workspace from studio_free_claims limit 1`;
    await refundLiveJob(winner.workspace, winner.job);
    await refundLiveJob(winner.workspace, winner.job);
    assert.equal((await readAccount(winner.workspace)).starterCredits, 10);
    const over = await debit("new", "another", crypto.randomUUID(), seed);
    assert.ok(!over.ok && over.limited);
    process.env.FREE_WATERMARK_ENABLED = "true";
    const replayId = crypto.randomUUID();
    const marked = await debit("new", "another", replayId);
    assert.ok(marked.ok && marked.watermark);
    const replay = await debit("new", "another", replayId);
    assert.ok(replay.ok && replay.replay);
    await grantPack("new", "starter", "cs_launch");
    const paid = await commitLiveJob("new", shot, crypto.randomUUID(), 2);
    assert.ok(paid.ok && !paid.watermark && paid.mode === "paid");
    assert.equal((await readAccount("new")).credits, 48);
    process.env.DAILY_FREE_CREDIT_CAP = "100";
    const account = await Promise.all(
      Array.from({ length: 8 }, (_, i) => debit("same", "network" + i, crypto.randomUUID(), smooth)),
    );
    assert.equal(account.filter((r) => r.ok).length, 5);
    const ip = await Promise.all(
      Array.from({ length: 18 }, (_, i) => debit("shared" + i, "shared", crypto.randomUUID(), smooth)),
    );
    assert.equal(ip.filter((r) => r.ok).length, 15);
    await sql`UPDATE studio_free_claims SET claimed_at=now()-interval '1 day'`;
    process.env.DAILY_FREE_CREDIT_CAP = "4";
    const after = await debit("same", "shared", crypto.randomUUID(), seed);
    assert.ok(after.ok);
    const wallet = await readAccount("same");
    assert.equal(wallet.starterCredits, 1);
    assert.equal(wallet.ledger.filter((e) => e.kind === "launch").length, 1);
  } finally {
    await sql.end();
  }
});
