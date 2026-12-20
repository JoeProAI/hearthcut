import { test } from "node:test";
import assert from "node:assert/strict";
import { compose, scoreWave, rate, scores } from "../engine/score";
test("stereo scores have beat markers, headroom and an exact WAV duration", () => {
  for (const [i, s] of scores.entries()) {
    const track = compose(i, 4, s.bpm, 45);
    const wav = new DataView(scoreWave(track));
    assert.equal(wav.byteLength, 44 + rate * 4 * 4);
    assert.equal(wav.getUint16(22, true), 2);
    assert.equal(wav.getUint32(24, true), rate);
    assert.equal(track.beats[1], 60 / s.bpm);
    assert.equal(track.left[0], 0);
    assert.equal(Math.abs(track.right.at(-1)!), 0);
    assert.ok(track.left.every((x) => Math.abs(x) < 0.9));
    assert.ok(track.left.some((x) => Math.abs(x) > 0.25));
    assert.ok(track.left.some((x, j) => Math.abs(x - track.right[j]) > 0.05));
  }
});
test("variations differ, the same seed reproduces a track, invalid length fails", () => {
  const make = (seed: number) => new Uint8Array(scoreWave(compose(0, 1, 110, seed)));
  assert.deepEqual(make(10), make(10));
  assert.ok(make(10).some((x, i) => (i === 0 ? false : x !== 0)));
  const alt = make(11);
  assert.ok(make(10).some((x, i) => x !== alt[i]));
  assert.throws(() => compose(0, 61, 110, 10));
});
