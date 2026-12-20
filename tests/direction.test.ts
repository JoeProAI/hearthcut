import test from "node:test";
import assert from "node:assert/strict";
import { direction, highlight, accent } from "../engine/direction";
import { rate } from "../engine/score";
import { readRhyme, musicRequest } from "../lib/music-request";
test("match strongest frame change, keep still footage quiet, place a single accent", () => {
  assert.equal(highlight([1, 70, 1], 12).drop, 6);
  assert.equal(highlight([1, 1, 1], 12).drop, 0);
  const score = accent(
    { left: new Float32Array(rate * 2), right: new Float32Array(rate * 2), beats: [0, 0.99, 1.5] },
    1,
  );
  assert.deepEqual(score.beats, [0, 1, 1.5]);
  assert.ok(score.left.some((v) => Math.abs(v) > 0.25));
});
test("prompt maps to tempo and style with bounded job options", () => {
  assert.deepEqual(direction("dark trap 138 bpm"), { style: 3, bpm: 138 });
  assert.equal(direction("cinematic piano").style, 2);
  const job = { prompt: "jazz", bpm: 90, seconds: 14, lyrics: "" };
  assert.deepEqual(musicRequest({ ...job, put: "ignored" }), job);
  for (const invalid of [
    { bpm: 500 },
    { seconds: -1 },
    { seconds: 61 },
    { lyrics: "x".repeat(1501) },
    { prompt: "  " },
    { seconds: "15" },
  ])
    assert.equal(musicRequest({ ...job, ...invalid }), null);
});
test("Rhyme score handoff retains lyrics, flags clipped imports and rejects unrelated JSON", () => {
  const row = { format: "rhyme.score.v1", prompt: "trap", lyrics: "Sunrise", seconds: 120, vocal: true };
  const imported = readRhyme(JSON.stringify(row));
  assert.equal(imported.lyrics, row.lyrics);
  assert.equal(imported.seconds, 60);
  assert.ok(imported.limited);
  assert.throws(() => readRhyme("{}"));
});
