import { test } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { model } from "../server/engine";

test("only transient gateway failures retry on a second model", async (t) => {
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
    if (calls.length === 1) return new Response(null, { status });
    return Response.json({
      choices: [{ message: { content: '{"ok":true}' } }],
    });
  });
  const use = () =>
    model("Return the result", {}, z.object({ ok: z.boolean() }));
  assert.deepEqual(await use(), { ok: true });
  assert.equal(new Set(calls).size, 2);
  calls.length = 0;
  status = 429;
  await assert.rejects(use, /rate limit/);
  assert.equal(calls.length, 1);
});
