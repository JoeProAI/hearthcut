import assert from "node:assert/strict";
import test from "node:test";
import { grainPixels } from "../engine/frame";
import {
  DEFAULT_EFFECTS, DEFAULT_GRADE, layoutTrack, normalizeEffects, splitAtTime, trackDuration,
  transitionAt, transitionMix, type Clip, type ClipEffects,
} from "../lib/timeline";
import { validateManifest } from "../lib/validate";

const legacy: Clip = { id: "a", assetId: "film", inPoint: 0, outPoint: 2, volume: 1, grade: DEFAULT_GRADE };
const effects: ClipEffects = {
  transitionIn: "crossfade", transitionDuration: 1, blendMode: "soft-light", look: "35mm-warm", grain: 42, vignette: 70,
};

test("legacy clips default to an ungraded hard cut with no texture", () => {
  const [first] = layoutTrack([legacy]);
  assert.deepEqual(normalizeEffects(first), {
    transitionIn: "cut", transitionDuration: .5, blendMode: "source-over", look: "none", grain: 0, vignette: 0,
  });
  assert.equal(transitionAt([{ ...first, ...effects }], 0), null);
  assert.equal(legacy.transitionIn, undefined);
});

test("transition length and texture values clamp before playback", () => {
  assert.equal(normalizeEffects({ transitionDuration: -2 }).transitionDuration, .15);
  assert.equal(normalizeEffects({ transitionDuration: 2 }).transitionDuration, 1.5);
  assert.equal(normalizeEffects({ transitionDuration: NaN }).transitionDuration, .5);
  assert.deepEqual(normalizeEffects({ grain: -3, vignette: 150 }), { ...DEFAULT_EFFECTS, vignette: 100 });
});

test("transition weights match both endpoints, the midpoint and out-of-range times", () => {
  for (const kind of ["crossfade", "dip-black", "flash"] as const) {
    const start = { progress: 0, outOpacity: 1, inOpacity: 0, black: 0, white: 0 };
    const end = { progress: 1, outOpacity: 0, inOpacity: 1, black: 0, white: 0 };
    assert.deepEqual(transitionMix(kind, 0), start);
    assert.deepEqual(transitionMix(kind, -1), start);
    assert.deepEqual(transitionMix(kind, 1), end);
    assert.deepEqual(transitionMix(kind, 3), end);
    assert.deepEqual(transitionMix(kind, .5), {
      progress: .5, outOpacity: kind === "crossfade" ? .5 : 0, inOpacity: kind === "crossfade" ? .5 : 0,
      black: kind === "dip-black" ? 1 : 0, white: kind === "flash" ? 1 : 0,
    });
  }
  assert.equal(transitionMix("dip-black", .25).outOpacity, .5);
  assert.equal(transitionMix("flash", .75).inOpacity, .5);
  assert.equal(transitionMix("cut", .49).inOpacity, 0);
  assert.equal(transitionMix("cut", .5).inOpacity, 1);
});

test("transitions straddle cuts without rippling time, overlapping or duplicating on split", () => {
  const clips = [legacy, { ...legacy, id: "b", ...effects }, { ...legacy, id: "c", ...effects, outPoint: .25 }];
  const laid = layoutTrack(clips);
  assert.deepEqual(laid.map(c => c.start), [0, 2, 4]);
  assert.equal(trackDuration(clips), 4.25);
  assert.equal(transitionAt(laid, 1.49), null);
  assert.equal(transitionAt(laid, 1.75)?.inOpacity, .25);
  assert.equal(transitionAt(laid, 2)?.incoming.id, "b");
  assert.equal(transitionAt(laid, 2.25)?.outOpacity, .25);
  assert.equal(transitionAt(laid, 3.87), null);
  assert.equal(transitionAt(laid, 4)?.progress, .5);
  assert.equal(transitionAt(laid, 4.13), null);
  const split = splitAtTime(clips, 3).clips;
  assert.equal(split[1].transitionIn, "crossfade");
  assert.equal(split[2].transitionIn, "cut");
  assert.equal(split[2].look, effects.look);
  assert.equal(trackDuration(split), 4.25);
});

test("old and new manifest clips survive JSON and validation, invalid settings fail visibly", () => {
  const clip = { ...legacy, name: "Film", track: "video", start: 0 };
  const validate = (extra: object) => validateManifest(JSON.parse(JSON.stringify({
    projectName: "Film", fps: 30, aspect: "16:9", clips: [clip, { ...clip, id: "b", start: 2, ...extra }],
  })));
  const result = validate(effects);
  assert.ok(result.ok);
  assert.deepEqual(normalizeEffects(result.manifest.clips[0]), DEFAULT_EFFECTS);
  assert.deepEqual(normalizeEffects(result.manifest.clips[1]), effects);
  const again = validateManifest(JSON.parse(JSON.stringify(result.manifest)));
  assert.ok(again.ok);
  assert.deepEqual(again.manifest.clips, result.manifest.clips);
  for (const invalid of [{ grain: "2" }, { vignette: null }, { transitionDuration: false },
    { transitionIn: "wipe" }, { look: "toString" }, { blendMode: "lighter" }]) {
    assert.equal(validate(invalid).ok, false);
  }
});

test("grain depends on frame time, independent of render order", () => {
  const pixels = (frame: number) => {
    const bytes = new Uint8ClampedArray(400);
    grainPixels(bytes, frame);
    return bytes;
  };
  const before = pixels(6);
  assert.notDeepEqual(before, pixels(7));
  assert.deepEqual(before, pixels(6));
});
