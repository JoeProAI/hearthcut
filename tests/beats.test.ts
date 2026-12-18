import assert from "node:assert/strict";
import test from "node:test";
import { detectBeats } from "../lib/beats";

test("detects impulses spaced half a second apart", () => {
  const sampleRate = 8000;
  const samples = new Float32Array(sampleRate * 3);
  const expected = [0.2, 0.7, 1.2, 1.7, 2.2];
  for (const time of expected) {
    const index = Math.floor(time * sampleRate);
    samples[index] = 1;
    samples[index + 1] = 0.8;
    samples[index + 2] = 0.4;
  }
  const beats = detectBeats(samples, sampleRate);
  assert.ok(beats.length >= 4, `expected several beats, got ${beats.join(",")}`);
  for (const time of expected.slice(0, 4)) {
    assert.ok(
      beats.some((beat) => Math.abs(beat - time) < 0.04),
      `missing beat near ${time}: ${beats.join(",")}`,
    );
  }
});
