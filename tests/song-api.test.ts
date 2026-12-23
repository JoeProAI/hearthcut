import assert from "node:assert/strict";
import test from "node:test";
import { GET as songStatus, POST as songPost } from "../app/api/song/route";
import { GET as songGet, PATCH as songPatch, POST as songRender } from "../app/api/song/[id]/route";

test("song status keeps live Daytona closed by default", async () => {
  delete process.env.ENABLE_SONG_VIDEO;
  const response = songStatus();
  const body = await response.json();
  assert.equal(body.dryRun, true);
  assert.equal(body.live, false);
});

test("demo plan returns a beat grid and keyframes without launching GPUs", async () => {
  const response = await songPost(
    new Request("http://localhost/api/song", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ demo: true, action: "plan", pipeline: "fast", parallelism: 4, creditCapUsd: 6 }),
    }),
  );
  assert.equal(response.status, 200);
  const job = await response.json();
  assert.equal(job.status, "keyframes");
  assert.equal(job.grid.bpm, 120);
  assert.ok(job.grid.shots.length > 3);
  assert.ok(job.grid.shots.every((shot: { keyframe: string; qc: { ok: boolean } }) => shot.keyframe && shot.qc.ok));
  assert.equal(job.sandboxIds.length, 0);

  const locked = await songPatch(
    new Request("http://localhost/api/song/" + job.id, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ shotId: job.grid.shots[0].id, locked: true }),
    }),
    { params: Promise.resolve({ id: job.id }) },
  );
  assert.equal(locked.status, 200);
  const lockedJob = await locked.json();
  assert.equal(lockedJob.grid.shots[0].locked, true);

  const live = await songRender(
    new Request("http://localhost/api/song/" + job.id, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "live" }),
    }),
    { params: Promise.resolve({ id: job.id }) },
  );
  assert.equal(live.status, 409);

  const dry = await songRender(
    new Request("http://localhost/api/song/" + job.id, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "dry-run" }),
    }),
    { params: Promise.resolve({ id: job.id }) },
  );
  assert.equal(dry.status, 200);
  const rendered = await dry.json();
  assert.equal(rendered.status, "succeeded");
  assert.equal(rendered.exports.length, 2);
  const fetched = await songGet(new Request("http://localhost/api/song/" + job.id), {
    params: Promise.resolve({ id: job.id }),
  });
  assert.equal(fetched.status, 200);
});

test("live POST stays closed and a foreign Suno host is rejected", async () => {
  const live = await songPost(
    new Request("http://localhost/api/song", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ demo: true, action: "live", pipeline: "fast", parallelism: 4, creditCapUsd: 6 }),
    }),
  );
  assert.equal(live.status, 409);
  const bad = await songPost(
    new Request("http://localhost/api/song", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sunoUrl: "https://example.com/track.mp3", action: "plan" }),
    }),
  );
  assert.equal(bad.status, 400);
});
