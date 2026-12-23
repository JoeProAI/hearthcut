import test from "node:test";
import assert from "node:assert/strict";
import {
  activeBeats,
  arc,
  beat,
  direct,
  duration,
  findMoments,
  makePlans,
  portable,
  trim,
  type Sample,
} from "../lib/takes";
const fixture = (n = 96): Sample[] =>
  Array.from({ length: n }, (_, i) => ({
    motion: [16, 40, 64].includes(i) ? 1 : 0,
    audio: i === 64 ? 1 : 0,
    x: 0.5,
    y: 0.5,
    signature: [0.3],
    tracked: false,
    edge: i === 65 ? 1 : 0,
  }));
const f = fixture(),
  hits = findMoments(f),
  plans = makePlans(f, hits);
test("reaction lifts the strongest impact with a clean end", () => {
  assert.equal(hits[0].peak, 8);
  assert.equal(hits[0].reaction, 1);
  assert.ok(hits[0].payoff > 0.8);
  assert.equal(arc(f, hits).length, 3);
  assert.equal(
    arc(
      f.map((q, i) => ({ ...q, signature: [Math.floor(i / 24)] })),
      hits,
    ).length,
    0,
  );
});
test("six recipes preserve the lead, last payoff, reply length and sharp frame", () => {
  assert.equal(plans.length, 6);
  assert.equal(plans[0].beats[0].start, 7.5);
  assert.equal(plans[1].beats.length, 3);
  assert.ok(plans[1].beats.at(-1)!.end > 10);
  assert.equal(plans[2].loop, true);
  assert.equal(plans[5].beats[0].start, 65 / 8);
  assert.equal(activeBeats(f, beat(0, 12, hits[0], 12)).length, 3);
});
test("director patches only this EDL and strips private text from portable formulas", () => {
  const cmd = "cut 0.3s before every crash and let the last one play out";
  const cut = direct(cmd, plans[0], f, hits);
  assert.equal(cut.beats[0].start, 1.7);
  assert.equal(cut.beats.at(-1)?.end, 12);
  assert.deepEqual(direct(portable(cmd), plans[0], f, hits), cut);
  assert.equal(direct("zoom 120% on impact", cut, f, hits).beats[1].zoom, 1.2);
  assert.equal(portable("zoom 120% on impact for Joe"), "Zoom 120%");
  assert.equal(direct("make it loop seamlessly", cut, f, hits).loop, true);
  assert.equal(plans[0].beats.length, 1);
  assert.throws(() => direct("zoom 999%", cut, f, hits));
  assert.throws(() => direct(cmd, plans[2], f, hits));
});
test("quiet material, short clips and edge trims stay in bounds", () => {
  for (let n = 16; n <= 240; n += 4) {
    const samples = fixture(n).map((q) => ({ ...q, audio: 0, motion: 0 }));
    const h = findMoments(samples);
    assert.equal(h[0].reason, "Quiet beat");
    const p = makePlans(samples, h);
    assert.ok(duration(p[2].beats) >= 2 && duration(p[2].beats) <= 5);
    for (const b of p.flatMap((t) => t.beats))
      for (const side of ["start", "end"] as const)
        for (const delta of [-1.5, 1.5]) {
          const a = trim(b, side, delta, n / 8);
          assert.ok(a.start >= 0 && a.start <= a.peak && a.peak < a.end && a.end <= n / 8);
        }
  }
});
