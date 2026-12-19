import { test } from "node:test";
import assert from "node:assert/strict";
import { POST } from "../app/api/meta/route";

const origin = "https://studio.example";
const token = "fake-key-for-contract-test";
function call(body: unknown, key = token, site = origin) {
  return POST(new Request(origin + "/api/meta", {
    method: "POST", headers: { "content-type": "application/json", "x-meta-key": key, origin: site },
    body: JSON.stringify(body),
  }));
}
const input = {
  kind: "video", prompt: "Wave", ratio: "16:9", size: "1024x1024", count: 5,
  images: ["https://example.org/a.png"], videos: [], audios: [],
};
test("Meta key stays on the fixed API origin for checks, image edits, video continuation and download", async () => {
  const real = global.fetch;
  const calls: {path: string; data: Record<string, unknown>}[] = [];
  try {
    global.fetch = async (url, init) => {
      const target = new URL(String(url));
      assert.equal(target.origin, "https://api.meta.ai");
      assert.equal(init?.redirect, "error");
      assert.equal(init?.cache, "no-store");
      assert.equal(new Headers(init?.headers).get("authorization"), "Bearer " + token);
      assert.ok(!String(init?.body).includes(token));
      calls.push({ path: target.pathname, data: JSON.parse(String(init?.body ?? "{}")) });
      return Response.json({ id: "abc", privateData: "secret" });
    };
    assert.deepEqual(await (await call({ op: "check" })).json(), { ok: true });
    for (const body of [
      { op: "submit", input: { ...input, previous: "https://example.org/ref.mp4" } },
      { op: "poll", id: "abc" }, { op: "content", id: "abc" },
      { op: "submit", input: { ...input, kind: "image", count: 1 } },
      { op: "submit", input: { ...input, kind: "image", images: [], count: 1 } },
    ]) assert.equal((await call(body)).status, 200);
    assert.deepEqual(calls.map(c => c.path), ["/v1/videos","/v1/videos","/v1/videos/abc","/v1/videos/abc/content","/v1/images/edits","/v1/images/generations"]);
    assert.deepEqual(calls[1].data.previous_video, { video_url: "https://example.org/ref.mp4" });
    assert.equal(calls[1].data.model, "muse-video-2.0");
    assert.equal(calls[4].data.model, "muse-image-2.0");
    assert.deepEqual(calls[4].data.images, [{ image_url: input.images[0] }]);
  } finally { global.fetch = real; }
});
test("reject wrong key, foreign origins, malformed IDs and references before sending a request", async () => {
  const real = global.fetch;
  let sent = false;
  try {
    global.fetch = async () => { sent = true; return Response.json({ detail: token }, { status: 401 }); };
    assert.equal((await call({ op: "check" }, "sk-or-incorrect-provider")).status, 403);
    assert.equal((await call({ op: "check" }, token, "https://other.example")).status, 403);
    assert.equal((await call({ op: "poll", id: "../../abc" })).status, 400);
    assert.equal((await call({ op: "submit", input: { ...input, videos: ["file:///test"] } })).status, 400);
    assert.equal(sent, false);
    const res = await call({ op: "check" });
    assert.equal(res.status, 401);
    assert.ok(!(await res.text()).includes(token));
  } finally { global.fetch = real; }
});
