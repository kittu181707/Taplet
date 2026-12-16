import { test } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { model } from "../server/engine";
import { inference } from "../server/gateway";

test("identical requests share only successful inference and return independent values", async () => {
  let calls = 0;
  const send = async () => {
    calls++;
    return { id: calls };
  };
  const get = () => inference("render", { fields: ["a"] }, send);
  const [a, b] = await Promise.all([get(), get()]);
  a.id = 75;
  assert.equal(b.id, 1);
  assert.equal((await get()).id, 1);
  assert.equal((await inference("render", { fields: ["b"] }, send)).id, 2);
  await assert.rejects(
    inference("other", {}, async () => {
      throw Error("offline");
    }),
  );
  assert.equal((await inference("other", {}, send)).id, 3);
});

test("only transient gateway failures retry on a second model", async (t) => {
  const now = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now });
  const key = process.env.THESYS_API_KEY;
  process.env.THESYS_API_KEY = "test-only";
  t.after(() => {
    if (key === undefined) delete process.env.THESYS_API_KEY;
    else process.env.THESYS_API_KEY = key;
  });
  const calls: string[] = [];
  let status = 503;
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "https://api.thesys.dev/v1/chat/completions");
    calls.push(JSON.parse(String(init.body)).model);
    if (calls.length === 1)
      return new Response(null, { status, headers: { "retry-after": "120" } });
    return Response.json({
      choices: [{ message: { content: '{"ok":true}' } }],
    });
  });
  const use = () =>
    model("Return the result", { status }, z.object({ ok: z.boolean() }));
  assert.deepEqual(await use(), { ok: true });
  assert.equal(new Set(calls).size, 2);
  calls.length = 0;
  status = 429;
  await assert.rejects(use, /rate limit/);
  t.mock.timers.tick(119999);
  await assert.rejects(use, /rate limit/);
  assert.equal(calls.length, 1);
  t.mock.timers.tick(1);
  assert.deepEqual(await use(), { ok: true });
  assert.equal(calls.length, 2);
});
