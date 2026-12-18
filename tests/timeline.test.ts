import assert from "node:assert/strict";
import test from "node:test";
import { layoutTrack, moveClip, removeClip, splitAtTime, trackDuration, trimClip } from "../lib/timeline";
import type { Clip } from "../lib/timeline";

function clip(id: string, length: number, assetId = "a"): Clip {
  return { id, assetId, inPoint: 0, outPoint: length, grade: { contrast: 1, saturation: 1, sharpen: 0 }, volume: 1 };
}

test("magnetic layout closes gaps and split ripples cleanly", () => {
  const clips = [clip("a", 2), clip("b", 3)];
  const laid = layoutTrack(clips);
  assert.equal(laid[0].start, 0);
  assert.equal(laid[1].start, 2);
  assert.equal(trackDuration(clips), 5);
  const split = splitAtTime(clips, 1.2);
  assert.equal(split.split, true);
  assert.equal(split.clips.length, 3);
  assert.equal(trackDuration(split.clips), 5);
  assert.equal(layoutTrack(split.clips)[1].start, 1.2);
});

test("split ignores a playhead on a cut", () => {
  const clips = [clip("a", 2), clip("b", 2)];
  const split = splitAtTime(clips, 2);
  assert.equal(split.split, false);
  assert.equal(split.clips.length, 2);
});

test("delete and reorder stay magnetic", () => {
  const clips = [clip("a", 2), clip("b", 2), clip("c", 2)];
  const removed = removeClip(clips, "b");
  assert.deepEqual(
    layoutTrack(removed).map((item) => item.start),
    [0, 2],
  );
  const moved = moveClip(clips, "c", -1);
  assert.deepEqual(
    moved.map((item) => item.id),
    ["a", "c", "b"],
  );
});

test("trim clamps inside the asset", () => {
  const clips = [clip("a", 4)];
  const trimmed = trimClip(clips, "a", "in", 1.5, 4);
  assert.equal(trimmed[0].inPoint, 1.5);
  assert.equal(trimmed[0].outPoint, 4);
  const tooFar = trimClip(clips, "a", "out", 9, 4);
  assert.equal(tooFar[0].outPoint, 4);
});
