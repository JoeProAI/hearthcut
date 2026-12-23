import assert from "node:assert/strict";
import test from "node:test";
import { analyzeDemoSong, allowedSunoUrl, wavBytes } from "../lib/song-audio";
import { estimateBpm, planBeatGrid, planShots } from "../lib/beat-grid";
import { analysisFromSamples, decodeWav, extractAllowlistedAudioUrl, looksLikeAudio } from "../lib/song-decode";
import { quoteSongJob } from "../lib/song-video";
import { applyMockKeyframes, buildCastSheet, consistencyGate, lockShot } from "../lib/song-keyframes";
import { estimateSongJob, resolveSongCap, shardShots, songSandboxSpec } from "../lib/song-video";
import { assertNoSnapshot } from "../lib/daytona-runner";

test("demo beat grid finds 120 BPM, song sections and longer verse holds than drop cuts", () => {
  const grid = analyzeDemoSong({ style: "night highway" });
  assert.equal(grid.bpm, 120);
  assert.ok(grid.beats.length >= 16);
  assert.deepEqual(
    grid.sections.map((section) => section.kind),
    ["intro", "verse", "chorus", "drop", "outro"],
  );
  const verse = grid.shots.filter((shot) => shot.section === "verse");
  const drop = grid.shots.filter((shot) => shot.section === "drop");
  assert.ok(verse.length > 0 && drop.length > 0);
  const verseHold = verse.reduce((sum, shot) => sum + shot.duration, 0) / verse.length;
  const dropHold = drop.reduce((sum, shot) => sum + shot.duration, 0) / drop.length;
  assert.ok(verseHold > dropHold, `verse ${verseHold} should outlast drop ${dropHold}`);
  assert.ok(drop.every((shot) => shot.cut === "beat"));
  const covered = grid.shots.at(-1)?.end ?? 0;
  assert.ok(Math.abs(covered - grid.durationSec) < 0.05);
  const beatSet = new Set(grid.beats.map((beat) => Math.round(beat * 1000) / 1000));
  for (const shot of grid.shots.slice(0, -1)) {
    assert.ok(beatSet.has(shot.end) || Math.abs(shot.end - grid.durationSec) < 0.05, `${shot.id} ends at ${shot.end}`);
    assert.ok(Math.abs(shot.duration - (shot.end - shot.start)) < 0.002);
  }
  const durationSum = grid.shots.reduce((sum, shot) => sum + shot.duration, 0);
  assert.ok(Math.abs(durationSum - grid.durationSec) < 0.05);
});

test("long fast songs keep full coverage inside the shot cap", () => {
  const durationSec = 238;
  const beats = Array.from({ length: Math.floor(durationSec / 0.4) }, (_, index) => Math.round(index * 0.4 * 1000) / 1000);
  const shots = planShots({
    durationSec,
    beats,
    sections: [
      { kind: "intro", start: 0, end: 20 },
      { kind: "verse", start: 20, end: 80 },
      { kind: "chorus", start: 80, end: 120 },
      { kind: "drop", start: 120, end: 180 },
      { kind: "outro", start: 180, end: 238 },
    ],
    style: "night",
    pipelineHero: false,
  });
  assert.ok(shots.length <= 180);
  assert.equal(shots[0]?.start, 0);
  assert.equal(shots.at(-1)?.end, durationSec);
  const durationSum = shots.reduce((sum, shot) => sum + shot.duration, 0);
  assert.ok(Math.abs(durationSum - durationSec) < 0.05);
  assert.ok(shots.every((shot) => Math.abs(shot.duration - (shot.end - shot.start)) < 0.002));
});

test("WAV decode and beat analysis work without a server ffmpeg binary", () => {
  const bytes = wavBytes(12, 120);
  assert.equal(looksLikeAudio(bytes), true);
  const decoded = decodeWav(bytes);
  const analysis = analysisFromSamples(decoded.samples, decoded.sampleRate);
  assert.ok(analysis.durationSec >= 11.9);
  assert.ok(analysis.beats.length >= 8);
  assert.equal(analysis.bpm, 120);
});

test("Suno page HTML resolves to an allowlisted audio URL", () => {
  const html = `<html><audio src="https://cdn1.suno.ai/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.mp3"></audio></html>`;
  assert.equal(
    extractAllowlistedAudioUrl(html, allowedSunoUrl),
    "https://cdn1.suno.ai/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.mp3",
  );
  assert.equal(looksLikeAudio(new TextEncoder().encode("<!doctype html><html></html>")), false);
});

test("BPM estimate folds double-time gaps back into a musical range", () => {
  assert.equal(estimateBpm([0, 0.5, 1, 1.5, 2]), 120);
  const grid = planBeatGrid({ durationSec: 16, bpmHint: 100, style: "held vocal" });
  assert.equal(grid.bpm, 100);
  assert.ok(grid.shots.length >= 3);
});

test("Suno intake only accepts https allowlisted hosts", () => {
  assert.ok(allowedSunoUrl("https://suno.com/song/abc"));
  assert.ok(allowedSunoUrl("https://cdn1.suno.ai/abc.mp3"));
  assert.equal(allowedSunoUrl("http://suno.com/song/abc"), null);
  assert.equal(allowedSunoUrl("https://evil.example/song.mp3"), null);
  assert.equal(allowedSunoUrl("https://suno.com.evil.test/x"), null);
});

test("mock keyframes pass the cast-sheet QC gate and locked shots stay put", () => {
  const grid = analyzeDemoSong();
  const cast = buildCastSheet("night highway", "red coat");
  const keyed = applyMockKeyframes(grid, cast);
  assert.equal(consistencyGate(keyed).ok, true);
  const locked = lockShot(keyed, keyed.shots[0].id, true);
  const again = applyMockKeyframes(locked, cast, keyed.shots[0].id);
  assert.equal(again.shots[0].keyframe, locked.shots[0].keyframe);
});

test("song cap is independent of the $5 shot cap and shards across the GPU pool", () => {
  assert.equal(resolveSongCap(6), 6);
  assert.equal(resolveSongCap(80), 25);
  const grid = analyzeDemoSong();
  const cheap = estimateSongJob({ pipeline: "fast", parallelism: 4, shots: grid.shots, creditCapUsd: 6 });
  assert.ok(cheap.costUsd > 0);
  const blocked = estimateSongJob({ pipeline: "hybrid", parallelism: 1, shots: grid.shots, creditCapUsd: 0.5 });
  assert.equal(blocked.launchAllowed, false);
  assert.ok(blocked.blockers.some((blocker) => blocker.code === "CREDIT_CAP" || blocker.code === "AUTO_STOP_WINDOW"));
  const shards = shardShots(grid.shots, 4);
  assert.equal(shards.length, 4);
  assert.equal(shards.flat().length, grid.shots.length);
  const spec = songSandboxSpec("songtest");
  assert.equal(spec.spot, true);
  assert.equal(spec.autoStopInterval, 15);
  assert.equal("snapshot" in spec, false);
  assert.doesNotThrow(() => assertNoSnapshot(spec));
  const quote = quoteSongJob(cheap);
  assert.ok(quote.credits >= 1);
  assert.equal(quote.freeEligible, false);
});
