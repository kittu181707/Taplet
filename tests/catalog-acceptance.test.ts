import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { POST } from "../app/api/workspace/route";
import { canReceive } from "../lib/handoff";
import { recommend } from "../server/discovery";
import { handoffTicket } from "../server/handoff";
import { refreshStudio, studioTicket } from "../server/studio";
import type { Transport } from "../server/engine";
import type { Infer } from "../server/presentation";

const fixedPrice = {
  type: "PER_CALL",
  amount: { currency: "USD", value: 0.02 },
};
function candidate(
  name: string,
  description: string,
  properties: Record<string, unknown>,
  required: string[],
  price: unknown = fixedPrice,
) {
  return {
    provider: "unnamed-fixture",
    endpoint: "/transform",
    displayName: name,
    displayDescription: description,
    description,
    method: "POST",
    price,
    input: { body: { type: "object", properties, required } },
  };
}
function catalog(item: ReturnType<typeof candidate>) {
  const actions: string[] = [];
  const send: Transport = async (path, payload) => {
    actions.push(path);
    if (path === "discover/endpoints") return { items: [item] };
    if (path === "inspect") {
      assert.deepEqual(payload, {
        provider: item.provider,
        endpoint: item.endpoint,
      });
      return item;
    }
    throw Error("The fixture must not execute a tool");
  };
  return { send, actions };
}
const verifiesSole: Infer = async (_prompt, _data, schema) =>
  schema.parse({ matches: [0], index: 0 });

test("the inverse PDF operation is an unverified choice, never auto-opened", async () => {
  const q = "Extract text from this PDF";
  const { send } = catalog(
    candidate(
      "Convert text to PDF",
      "Create a PDF document from text",
      { text: { type: "string" } },
      ["text"],
    ),
  );
  const down: Infer = async () => {
    throw Error("Model unavailable");
  };
  const automatic = await recommend(q, Infinity, send, down);
  assert.equal(automatic.options[0]?.name, "Convert text to PDF");
  assert.equal(automatic.choose, true);
  assert.equal(automatic.unverified, true);
  const manual = await recommend(q, Infinity, send, down, async () => ({
    options: [],
  }));
  assert.equal(manual.options[0]?.key, automatic.options[0].key);
  assert.ok(manual.choose && manual.unverified);
  const rejected = await recommend(q, Infinity, send, async (_p, _d, schema) =>
    schema.parse({ matches: [] }),
  );
  assert.equal(rejected.options.length, 0);
});

test("an inspected mixed document/image field accepts a PDF handoff and preserves its exact MIME list", async () => {
  const q = "Extract text from a scanned PDF";
  const pdf = {
    kind: "document",
    url: "https://example.org/public.pdf",
    mime: "application/pdf",
  } as const;
  const accept = ["application/pdf", "image/png"];
  const { send, actions } = catalog(
    candidate(
      "Document extraction",
      "Extract text from a PDF document or image",
      {
        file_url: {
          type: "string",
          format: "uri",
          description: "URL of the PDF or image",
          allowedMimeTypes: accept,
        },
        ocr: { type: "boolean", default: false },
      },
      ["file_url"],
      {
        type: "PER_UNIT",
        amount: { currency: "USD", value: 0.002 },
        unit: "credit",
        per: 1,
        notes: ["1 credit per call. ocr: true holds 51 credits."],
      },
    ),
  );
  const guide = await recommend(q, Infinity, send, verifiesSole);
  assert.equal(guide.choose, true);
  assert.equal(guide.unverified, undefined);
  const [o] = guide.options;
  const field = o.studio!.fields[0];
  assert.equal(field.file, "file");
  assert.deepEqual(field.accept, accept);
  assert.equal(canReceive(pdf, field), true);
  assert.equal(
    canReceive({ ...pdf, kind: "image", mime: "image/png" }, field),
    true,
  );
  assert.equal(
    canReceive({ ...pdf, kind: "image", mime: "image/jpeg" }, field),
    false,
  );
  assert.equal(canReceive({ ...pdf, mime: "application/zip" }, field), false);
  assert.equal(
    canReceive({ ...pdf, kind: "audio", mime: undefined }, field),
    false,
  );
  const selection = {
    query: q,
    key: o.key,
    studio: o.studio,
    input: { body: { file_url: pdf.url, ocr: true } },
  };
  const t = await handoffTicket(
    { id: "parent", source: "Document exporter", step: 1 },
    pdf,
    { index: 0, section: "body", field: "file_url" },
    selection,
    q,
    Infinity,
    send,
  );
  assert.equal(t.step, 2);
  assert.equal(t.input.body?.file_url, pdf.url);
  assert.equal(t.price, 0.102);
  assert.equal((await refreshStudio(t, send, true)).price, t.price);
  assert.deepEqual(actions, [
    "discover/endpoints",
    "discover/endpoints",
    "inspect",
    "inspect",
    "discover/endpoints",
    "inspect",
  ]);
});

test("audio and image keep their specialized controls and fresh quote checks", async () => {
  for (const kind of ["audio", "image"] as const) {
    const q =
      kind === "audio"
        ? "Remove noise from audio"
        : "Remove background from an image";
    const key = kind + "_url";
    const mime = kind === "audio" ? "audio/wav" : "image/png";
    const metered = kind === "audio";
    const { send } = catalog(
      candidate(
        q,
        q,
        { [key]: { type: "string", format: "uri", allowedMimeTypes: [mime] } },
        [key],
        metered
          ? {
              type: "PER_UNIT",
              amount: { currency: "USD", value: 0.12 },
              unit: "second",
              per: 60,
            }
          : fixedPrice,
      ),
    );
    const [o] = (await recommend(q, Infinity, send, verifiesSole)).options;
    assert.equal(o.studio?.fields[0].file, kind);
    const url = "https://example.org/sample." + mime.split("/")[1];
    const t = await studioTicket(
      q,
      {
        query: q,
        key: o.key,
        studio: o.studio,
        input: {
          body: {
            [key]: url,
            ...(metered ? { estimated_duration_seconds: 4 } : {}),
          },
        },
      },
      Infinity,
      send,
    );
    assert.equal(t.price, metered ? 0.12 : 0.02);
    if (metered) assert.equal(t.usageEstimate, 0.008);
    assert.equal((await refreshStudio(t, send, true)).price, t.price);
  }
  const q = "Extract speech from audio or video";
  const { send } = catalog(
    candidate(
      q,
      q,
      {
        file_url: {
          type: "string",
          format: "uri",
          allowedMimeTypes: ["audio/*", "video/*"],
        },
      },
      ["file_url"],
      {
        type: "PER_UNIT",
        amount: { currency: "USD", value: 0.12 },
        unit: "second",
        per: 60,
      },
    ),
  );
  const [o] = (await recommend(q, Infinity, send, verifiesSole)).options;
  assert.equal(o.studio?.fields[0].file, "file");
  assert.equal(o.studio?.fields[1].key, "estimated_duration_seconds");
});

test(
  "ranked choices stream before validated forms, keeping the same catalog keys and one model call",
  { timeout: 6000 },
  async (t) => {
    const env = {
      MONID_API_KEY: "fixture",
      NEBIUS_API_KEY: "fixture",
      GEMINI_API_KEY: "",
      GROQ_API_KEY: "",
      THESYS_API_KEY: "",
      VERCEL_ENV: "production",
      VERCEL_URL: "taplet-fixture.example",
      DEPLOYMENT_SECRET: "x".repeat(40),
    };
    for (const [k, v] of Object.entries(env)) {
      const old = process.env[k];
      process.env[k] = v;
      t.after(() => {
        if (old === undefined) delete process.env[k];
        else process.env[k] = old;
      });
    }
    const item = {
      ...candidate(
        "Generate audio",
        "Generate audio from text",
        { text: { type: "string" } },
        ["text"],
      ),
      endpoint: "/render-speech",
    };
    const program = 'root = Controls([Composer("0")], "focus", "0")';
    const encoder = new TextEncoder();
    const event = (content: string) =>
      encoder.encode(
        "data: " +
          JSON.stringify({ choices: [{ delta: { content } }] }) +
          "\n\n",
      );
    let finish!: () => void,
      calls = 0;
    const { post, pendingForms } = await import("../app/use-flow");
    const origin = "https://" + env.VERCEL_URL;
    let full!: Promise<unknown>;
    t.mock.method(
      globalThis,
      "fetch",
      async (url: string, init: RequestInit) => {
        if (url === "/api/workspace") {
          const response = await POST(
            new NextRequest(origin + url, {
              method: init.method,
              body: init.body,
              headers: {
                ...init.headers,
                host: env.VERCEL_URL,
                origin,
                "content-length": String(Buffer.byteLength(String(init.body))),
              },
            }),
          );
          full = response.clone().json();
          return response;
        }
        if (url === "https://monid.ai/") return new Response("");
        if (url.endsWith("/discover/endpoints"))
          return Response.json({ items: [item] });
        if (url.endsWith("/inspect")) return Response.json(item);
        if (!url.endsWith("/chat/completions"))
          throw Error("Unexpected request");
        calls++;
        assert.equal(JSON.parse(String(init.body)).stream, true);
        return new Response(
          new ReadableStream({
            start(c) {
              const prefix = event('{"matches":[0],');
              c.enqueue(prefix.slice(0, 9));
              c.enqueue(prefix.slice(9));
              finish = () => {
                c.enqueue(
                  event(
                    '"forms":' + JSON.stringify([{ index: 0, program }]) + "}",
                  ),
                );
                c.enqueue(encoder.encode("data: [DONE]\n\n"));
                c.close();
              };
            },
          }),
          { headers: { "content-type": "text/event-stream" } },
        );
      },
    );
    const { tools } = await post<{ tools: import("../lib/workspace").Guide }>({
      action: "plan",
      budget: "all",
      goal: "Generate audio from text",
    });
    assert.equal(tools.options[0].name, "Generate audio");
    assert.equal(tools.options[0].studio, undefined);
    assert.ok(pendingForms.has(tools));
    finish();
    const final = await pendingForms.get(tools);
    assert.equal(final?.options[0].key, tools.options[0].key);
    assert.equal(final?.options[0].studio?.designSource, "model");
    assert.equal(final?.options[0].studio?.program, program);
    assert.deepEqual(((await full) as { tools: unknown }).tools, final);
    assert.equal(calls, 1);
  },
);

test("a planner outage returns inspected, explicitly unverified candidates without a run", async (t) => {
  const env = {
    VERCEL_ENV: "production",
    VERCEL_URL: "taplet-fixture.example",
    DEPLOYMENT_SECRET: "x".repeat(40),
    MONID_API_KEY: "monid-fixture",
    NEBIUS_API_KEY: "nebius-fixture",
    GEMINI_API_KEY: "",
    GROQ_API_KEY: "",
    THESYS_API_KEY: "",
  };
  for (const [key, value] of Object.entries(env)) {
    const before = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (before === undefined) delete process.env[key];
      else process.env[key] = before;
    });
  }

  const item = {
    ...candidate(
      "Collection lookup",
      "Read public collection metadata",
      {},
      [],
      { type: "PER_CALL", amount: { currency: "USD", value: 0 } },
    ),
    method: "GET",
  };
  const calls: string[] = [];
  const model = "https://api.tokenfactory.nebius.com/v1/chat/completions";
  const monid = "https://api.monid.ai/v1/";
  const home = "https://monid.ai/";
  const discovery = monid + "discover/endpoints";
  const inspection = monid + "inspect";
  t.mock.method(globalThis, "fetch", async (url: string) => {
    calls.push(url);
    if (url === model) return new Response(null, { status: 503 });
    if (url === home) return new Response("");
    if (url === discovery) return Response.json({ items: [item] });
    if (url === inspection) return Response.json(item);
    throw Error("Unexpected request in offline fixture: " + url);
  });

  const origin = "https://" + env.VERCEL_URL;
  const body = JSON.stringify({
    action: "plan",
    goal: "Look up collection metadata",
    budget: "free",
  });
  const response = await POST(
    new NextRequest(origin + "/api/workspace", {
      method: "POST",
      headers: {
        origin,
        host: env.VERCEL_URL,
        "content-type": "application/json",
        "content-length": String(Buffer.byteLength(body)),
      },
      body,
    }),
  );
  const payload = await response.json();
  assert.equal(response.status, 200);
  assert.equal(payload.guided, true);
  assert.equal(payload.tools.choose, true);
  assert.equal(payload.tools.unverified, true);
  assert.deepEqual(
    payload.tools.options.map(({ name }: { name: string }) => name),
    ["Collection lookup"],
  );
  assert.deepEqual(Object.keys(payload).sort(), ["guided", "query", "tools"]);
  assert.ok(calls.includes(model), "planner gateway path was exercised");
  assert.equal(
    calls.filter((url) => url === inspection).length,
    1,
    "shared candidate was inspected once",
  );
  assert.ok(
    calls.every((url) => [model, home, discovery, inspection].includes(url)),
  );
});
