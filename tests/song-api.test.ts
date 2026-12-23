import assert from "node:assert/strict";
import test from "node:test";
import { GET as songStatus, POST as songPost } from "../app/api/song/route";
import { GET as songGet, PATCH as songPatch, POST as songRender } from "../app/api/song/[id]/route";
import { POST as songUpload } from "../app/api/song/upload/route";
import { analysisFromSamples, decodeWav } from "../lib/song-decode";
import { wavBytes } from "../lib/song-audio";
import { forgetSongJobCache, getSongJob } from "../lib/song-store";
import { allowBurst } from "../lib/limits";
import {
  getSongObject,
  putSongIntake,
  readSongIntake,
  SONG_AUDIO_TTL_MS,
  sweepExpiredSongAudio,
} from "../lib/song-media";
import { songOwnerFrom } from "../lib/song-session";

function songSession() {
  let cookie = "";
  return {
    headers(extra: Record<string, string> = {}) {
      return cookie ? { ...extra, cookie } : extra;
    },
    absorb(response: Response) {
      const raw = response.headers.get("set-cookie");
      if (raw) cookie = raw.split(",")[0]!.split(";")[0]!;
      return response;
    },
  };
}

test("song status keeps live Daytona closed by default", async () => {
  delete process.env.ENABLE_SONG_VIDEO;
  const response = songStatus();
  const body = await response.json();
  assert.equal(body.dryRun, true);
  assert.equal(body.live, false);
});

test("demo plan returns a beat grid and keyframes without launching GPUs", async () => {
  const session = songSession();
  const response = session.absorb(
    await songPost(
      new Request("http://localhost/api/song", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ demo: true, action: "plan", pipeline: "fast", parallelism: 4, creditCapUsd: 6 }),
      }),
    ),
  );
  assert.equal(response.status, 200);
  const job = await response.json();
  assert.equal(job.status, "keyframes");
  assert.equal(job.grid.bpm, 120);
  assert.ok(job.grid.shots.length > 3);
  assert.ok(job.grid.shots.every((shot: { keyframe: string; qc: { ok: boolean } }) => shot.keyframe && shot.qc.ok));
  assert.equal(job.sandboxIds.length, 0);
  assert.equal(job.ownerId, undefined);

  const locked = await songPatch(
    new Request("http://localhost/api/song/" + job.id, {
      method: "PATCH",
      headers: session.headers({ "content-type": "application/json" }),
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
      headers: session.headers({ "content-type": "application/json" }),
      body: JSON.stringify({ action: "live" }),
    }),
    { params: Promise.resolve({ id: job.id }) },
  );
  assert.equal(live.status, 409);

  const dry = await songRender(
    new Request("http://localhost/api/song/" + job.id, {
      method: "POST",
      headers: session.headers({ "content-type": "application/json" }),
      body: JSON.stringify({ action: "dry-run" }),
    }),
    { params: Promise.resolve({ id: job.id }) },
  );
  assert.equal(dry.status, 200);
  const rendered = await dry.json();
  assert.equal(rendered.status, "succeeded");
  assert.equal(rendered.exports.length, 2);
  const fetched = await songGet(new Request("http://localhost/api/song/" + job.id, { headers: session.headers() }), {
    params: Promise.resolve({ id: job.id }),
  });
  assert.equal(fetched.status, 200);
  forgetSongJobCache(job.id);
  const reloaded = await songGet(new Request("http://localhost/api/song/" + job.id, { headers: session.headers() }), {
    params: Promise.resolve({ id: job.id }),
  });
  assert.equal(reloaded.status, 200);
});

test("browser beat analysis plans a storyboard and dry-run deletes the uploaded wav", async () => {
  const session = songSession();
  const bytes = wavBytes(12, 100);
  const decoded = decodeWav(bytes);
  const analysis = analysisFromSamples(decoded.samples, decoded.sampleRate);
  const planned = session.absorb(
    await songPost(
      new Request("http://localhost/api/song", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          analysis,
          audioBase64: Buffer.from(bytes).toString("base64"),
          action: "plan",
          pipeline: "fast",
          parallelism: 2,
          creditCapUsd: 6,
          source: "upload",
          label: "upload.wav",
        }),
      }),
    ),
  );
  assert.equal(planned.status, 200);
  const job = await planned.json();
  assert.equal(job.source.kind, "upload");
  assert.ok(job.audioName);
  assert.equal(JSON.stringify(job).includes("audioBase64"), false);
  const dry = await songRender(
    new Request("http://localhost/api/song/" + job.id, {
      method: "POST",
      headers: session.headers({ "content-type": "application/json" }),
      body: JSON.stringify({ action: "dry-run" }),
    }),
    { params: Promise.resolve({ id: job.id }) },
  );
  assert.equal(dry.status, 200);
  const rendered = await dry.json();
  assert.equal(rendered.status, "succeeded");
  assert.equal(rendered.exports.length, 2);
  assert.equal(rendered.audioName, undefined);
  assert.equal(await getSongObject(job.id, job.audioName), null);
  const stored = await getSongJob(job.id);
  assert.equal(stored?.audioName, undefined);
  assert.equal(JSON.stringify(stored).includes("audioBase64"), false);
  const master = await songGet(
    new Request("http://localhost/api/song/" + job.id + "?export=16:9", { headers: session.headers() }),
    { params: Promise.resolve({ id: job.id }) },
  );
  assert.equal(master.status, 200);
  assert.equal(master.headers.get("content-type"), "video/mp4");
});

test("small browser uploads keep the song when studio storage is unset", async () => {
  delete process.env.STUDIO_BUCKET;
  const bytes = wavBytes(8, 96);
  const decoded = decodeWav(bytes);
  const analysis = analysisFromSamples(decoded.samples, decoded.sampleRate);
  const planned = await songPost(
    new Request("http://localhost/api/song", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        analysis,
        audioBase64: Buffer.from(bytes).toString("base64"),
        audioWorkspace: "firebase:someone-else",
        action: "plan",
        pipeline: "fast",
        parallelism: 2,
        creditCapUsd: 6,
        source: "upload",
        label: "clip.wav",
      }),
    }),
  );
  assert.equal(planned.status, 200);
  const job = await planned.json();
  assert.ok(job.audioName);
  assert.match(job.audioName, /\.wav$/);
});

test("song upload presign stays closed without a studio bucket and oversized bodies are rejected", async () => {
  delete process.env.STUDIO_BUCKET;
  const upload = await songUpload(
    new Request("http://localhost/api/song/upload", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://127.0.0.1:3000", host: "127.0.0.1:3000" },
      body: JSON.stringify({ ext: "mp3", size: 8_000_000 }),
    }),
  );
  assert.equal(upload.status, 200);
  assert.equal((await upload.json()).mode, "client");
  const huge = await songPost(
    new Request("http://localhost/api/song", {
      method: "POST",
      headers: { "content-type": "application/json", "content-length": String(5 * 1024 * 1024) },
      body: JSON.stringify({ demo: true, action: "plan" }),
    }),
  );
  assert.equal(huge.status, 413);
});

test("song routes consult the existing render burst limiter", async () => {
  assert.equal(await allowBurst("render", "song-plan:test", 8), true);
  const previousUrl = process.env.KV_REST_API_URL;
  const previousToken = process.env.KV_REST_API_TOKEN;
  const original = globalThis.fetch;
  process.env.KV_REST_API_URL = "https://example.upstash.io";
  process.env.KV_REST_API_TOKEN = "token";
  globalThis.fetch = (async () =>
    new Response(JSON.stringify([{ result: 9 }, { result: 1 }]), { status: 200 })) as typeof fetch;
  try {
    assert.equal(await allowBurst("render", "song-plan:limited", 4), false);
  } finally {
    globalThis.fetch = original;
    if (previousUrl) process.env.KV_REST_API_URL = previousUrl;
    else delete process.env.KV_REST_API_URL;
    if (previousToken) process.env.KV_REST_API_TOKEN = previousToken;
    else delete process.env.KV_REST_API_TOKEN;
  }
});

test("another session cannot read, run, or export someone else's song job", async () => {
  const owner = songSession();
  const stranger = songSession();
  const planned = owner.absorb(
    await songPost(
      new Request("http://localhost/api/song", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ demo: true, action: "plan", pipeline: "fast", parallelism: 2, creditCapUsd: 6 }),
      }),
    ),
  );
  assert.equal(planned.status, 200);
  const job = await planned.json();
  stranger.absorb(
    await songPost(
      new Request("http://localhost/api/song", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ demo: true, action: "plan", pipeline: "fast", parallelism: 2, creditCapUsd: 6 }),
      }),
    ),
  );

  const read = await songGet(new Request("http://localhost/api/song/" + job.id, { headers: stranger.headers() }), {
    params: Promise.resolve({ id: job.id }),
  });
  assert.equal([403, 404].includes(read.status), true);

  const run = await songRender(
    new Request("http://localhost/api/song/" + job.id, {
      method: "POST",
      headers: stranger.headers({ "content-type": "application/json" }),
      body: JSON.stringify({ action: "dry-run" }),
    }),
    { params: Promise.resolve({ id: job.id }) },
  );
  assert.equal([403, 404].includes(run.status), true);

  const exported = await songGet(
    new Request("http://localhost/api/song/" + job.id + "?export=16:9", { headers: stranger.headers() }),
    { params: Promise.resolve({ id: job.id }) },
  );
  assert.equal([403, 404].includes(exported.status), true);

  const owned = await songGet(new Request("http://localhost/api/song/" + job.id, { headers: owner.headers() }), {
    params: Promise.resolve({ id: job.id }),
  });
  assert.equal(owned.status, 200);
});

test("one session cannot reference another session's audioKey", async () => {
  const ownerRequest = new Request("http://localhost/api/song", { method: "POST" });
  const owner = await songOwnerFrom(ownerRequest, true);
  assert.ok(owner);
  const audioName = "bbbbbbbb-cccc-dddd-eeee-ffffffffffff.wav";
  await putSongIntake(owner.id, audioName, Buffer.from(wavBytes(8, 96)), "audio/wav");

  const stranger = songSession();
  const bytes = wavBytes(8, 96);
  const decoded = decodeWav(bytes);
  const analysis = analysisFromSamples(decoded.samples, decoded.sampleRate);
  const stolen = stranger.absorb(
    await songPost(
      new Request("http://localhost/api/song", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          analysis,
          audioKey: audioName,
          action: "plan",
          pipeline: "fast",
          parallelism: 2,
          creditCapUsd: 6,
          source: "upload",
          label: "clip.wav",
        }),
      }),
    ),
  );
  assert.equal([403, 404].includes(stolen.status), true);

  const allowed = await songPost(
    new Request("http://localhost/api/song", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: owner.cookie!.split(";")[0]! },
      body: JSON.stringify({
        analysis,
        audioKey: audioName,
        action: "plan",
        pipeline: "fast",
        parallelism: 2,
        creditCapUsd: 6,
        source: "upload",
        label: "clip.wav",
      }),
    }),
  );
  assert.equal(allowed.status, 200);
  const planned = await allowed.json();
  const dry = await songRender(
    new Request("http://localhost/api/song/" + planned.id, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: owner.cookie!.split(";")[0]! },
      body: JSON.stringify({ action: "dry-run" }),
    }),
    { params: Promise.resolve({ id: planned.id }) },
  );
  assert.equal(dry.status, 200);
  assert.equal(await readSongIntake(owner.id, audioName), null);
  const stored = await getSongJob(planned.id);
  assert.equal(stored?.intakeName, undefined);
  assert.equal(JSON.stringify(stored).includes("audioBase64"), false);
});

test("abandoned uploaded audio expires and is swept", async () => {
  const owner = await songOwnerFrom(new Request("http://localhost/api/song"), true);
  assert.ok(owner);
  const audioName = "cccccccc-dddd-eeee-ffff-000000000000.wav";
  await putSongIntake(owner.id, audioName, Buffer.from(wavBytes(8, 90)), "audio/wav");
  assert.ok(await readSongIntake(owner.id, audioName));
  assert.equal(await sweepExpiredSongAudio(), 0);
  assert.ok((await sweepExpiredSongAudio(Date.now() + SONG_AUDIO_TTL_MS + 1)) >= 1);
  assert.equal(await readSongIntake(owner.id, audioName), null);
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
