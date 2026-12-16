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
test("planner isolates quotas, ignores malformed plans and never routes execution", async (t) => {
  const names = ["NEBIUS", "GEMINI", "GROQ", "THESYS"];
  const hosts = [
    "api.tokenfactory.nebius.com",
    "generativelanguage.googleapis.com",
    "api.groq.com",
    "api.thesys.dev",
  ];
  const before = names.map((n) => process.env[n + "_API_KEY"]);
  names.forEach((n) => (process.env[n + "_API_KEY"] = n + "-fixture"));
  t.after(() =>
    names.forEach((n, i) => {
      if (before[i] === undefined) delete process.env[n + "_API_KEY"];
      else process.env[n + "_API_KEY"] = before[i];
    }),
  );
  const calls: { host: string; token: string | null; path: string }[] = [];
  let over = true;
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const { host, pathname: path } = new URL(url);
    calls.push({
      host,
      token: new Headers(init.headers).get("authorization"),
      path,
    });
    if (host === hosts[0] && over)
      return new Response(null, {
        status: 429,
        headers: { "retry-after": "90" },
      });
    if (host === hosts[1])
      return Response.json({
        choices: [{ message: { content: '{"unsafe":123}' } }],
      });
    return Response.json({
      choices: [{ message: { content: JSON.stringify({ answer: host }) } }],
    });
  });
  const now = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now });
  const get = (q: string) =>
    model("select a tool", { q }, z.object({ answer: z.string() }));
  assert.equal((await get("a")).answer, hosts[2]);
  over = false;
  assert.equal((await get("b")).answer, hosts[2]);
  t.mock.timers.tick(91000);
  assert.equal((await get("c")).answer, hosts[0]);
  assert.deepEqual(
    calls.map((c) => c.host),
    [hosts[0], hosts[1], hosts[2], hosts[1], hosts[2], hosts[0]],
  );
  for (const c of calls) {
    assert.ok(c.path.endsWith("/chat/completions"));
    assert.equal(
      c.token,
      "Bearer " + names[hosts.indexOf(c.host)] + "-fixture",
    );
  }
});
