import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("Studio shares a large social card and declares its canonical URL", async (t) => {
  // Node runs the layout without Next's CSS loader.
  require.extensions[".css"] = () => {};
  t.after(() => { delete require.extensions[".css"]; });
  const { metadata } = await import("../app/layout");

  assert.equal(metadata.alternates.canonical, "/");
  assert.equal(metadata.twitter.card, "summary_large_image");
  assert.ok(metadata.twitter.images.includes("/og-studio.png"));
  assert.ok(metadata.openGraph.images.some(
    ({ url, width, height }) => url === "/og-studio.png" && width === 1200 && height === 630,
  ));
});

test("Studio card is a 1200 × 630 PNG under 1 MB", () => {
  const png = readFileSync("public/og-studio.png");
  assert.ok(png.length < 1_000_000);
  assert.equal(png.toString("hex", 0, 8), "89504e470d0a1a0a");
  assert.equal(png.toString("ascii", 12, 16), "IHDR");
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
});
