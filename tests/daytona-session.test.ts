import assert from "node:assert/strict";
import test from "node:test";
import { adaptSandbox } from "../lib/daytona-runner";

type Process = Parameters<typeof adaptSandbox>[0]["process"];

function fixture(overrides: Partial<Process> = {}) {
  const events: string[] = [];
  let session = "";
  const noop = async () => {};
  const box = adaptSandbox({
    id: "test",
    refreshData: noop,
    setAutostopInterval: noop,
    delete: noop,
    fs: { createFolder: noop, uploadFile: noop, downloadFile: async () => Buffer.alloc(0) },
    process: {
      async executeCommand() { throw Error("Unexpected synchronous execution"); },
      async createSession(id) {
        assert.match(id, /^studio-[a-f0-9-]{12}$/);
        session = id;
        events.push("create");
      },
      async executeSessionCommand(id, req) {
        assert.equal(id, session);
        assert.equal(req.runAsync, true);
        events.push(req.command);
        return { cmdId: "cmd" };
      },
      async getSessionCommand() { return { exitCode: 0 }; },
      async getSessionCommandLogs(id, cmd) {
        assert.deepEqual([id, cmd], [session, "cmd"]);
        events.push("logs");
        return { stdout: "out", stderr: "err" };
      },
      async deleteSession(id) {
        assert.equal(id, session);
        events.push("delete");
      },
      ...overrides,
    },
  }, { pollIntervalMs: 0 });
  return { box, events };
}

test("long commands quote cwd and poll until exit before reading logs", async () => {
  let polls = 0;
  const { box, events } = fixture({
    async getSessionCommand() {
      events.push("poll");
      return ++polls === 2 ? { exitCode: 0 } : {};
    },
  });
  assert.deepEqual(await box.exec("render", "Joe's studio", 480), { exitCode: 0, stdout: "out\nerr" });
  assert.deepEqual(events, ["create", `cd 'Joe'"'"'s studio' && render`, "poll", "poll", "logs", "delete"]);
});

test("transient status errors do not restart the command", async () => {
  let polls = 0;
  const { box, events } = fixture({
    async getSessionCommand() {
      if (++polls <= 2) throw Error("temporary");
      return { exitCode: 0 };
    },
  });
  assert.equal((await box.exec("render", ".", 480)).exitCode, 0);
  assert.deepEqual(events, ["create", "render", "logs", "delete"]);
});

test("deadline expires during polling and still deletes the session", async (t) => {
  let now = 0;
  t.mock.method(Date, "now", () => now);
  const { box, events } = fixture({
    async getSessionCommand() {
      now += 61000;
      return {};
    },
  });
  await assert.rejects(box.exec("render", ".", 61), /Worker command timed out after 61s/);
  assert.equal(events.at(-1), "delete");
});

for (const timeout of [60, 480]) {
  test(`direct execution at ${timeout}s${timeout > 60 ? " without session support" : ""}`, async () => {
    const { box, events } = fixture({
      ...(timeout > 60 ? { createSession: undefined } : {}),
      async executeCommand(...args) {
        assert.deepEqual(args, ["pwd", "studio", undefined, timeout]);
        return { exitCode: 0, result: "studio" };
      },
    });
    assert.deepEqual(await box.exec("pwd", "studio", timeout), { exitCode: 0, stdout: "studio" });
    assert.deepEqual(events, []);
  });
}
