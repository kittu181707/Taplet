import { test } from "node:test";
import assert from "node:assert/strict";
import { canReceive, needsCopy, measurements } from "../lib/handoff";
import type { Asset, Control } from "../lib/studio";
import { maxSteps } from "../lib/workspace";
import { handoffTicket } from "../server/handoff";
import { findStudios } from "../server/studio";
import type { Transport } from "../server/engine";
const source = { id: "parent", source: "Source", step: 1 };
const asset: Asset = {
  kind: "audio",
  url: "https://example.org/audio.wav",
  mime: "audio/wav",
};
const destination: Control = {
  section: "body",
  kind: "string",
  key: "audio_url",
  optional: false,
  file: "audio",
};
const transfer = {
  index: 0,
  field: destination.key,
  section: destination.section,
};
function setup(text = false) {
  const key = text ? "input_text" : "audio_url";
  const schema = {
    provider: "fresh",
    endpoint: "/convert",
    method: "POST",
    description: "Generate audio from text or audio files",
    displayName: "Generate Audio",
    displayDescription: "Generate audio from text or audio files",
    price: { type: "PER_CALL", amount: { value: 0.01, currency: "USD" } },
    input: {
      body: {
        type: "object",
        properties: {
          [key]: { type: "string", ...(text ? {} : { format: "uri" }) },
        },
        required: [key],
      },
    },
  };
  const requests: unknown[] = [];
  const send: Transport = async (path, body) => {
    requests.push(body);
    if (path === "discover/endpoints") return { items: [schema] };
    if (path === "inspect") return schema;
    throw Error("Execution must wait for an explicit approval.");
  };
  const query = "Generate audio";
  return { requests, send, query, key };
}
test("handoff matches media, rejects unrelated controls and converts measured quantities", () => {
  assert.equal(canReceive(asset, destination), true);
  assert.equal(
    canReceive(asset, { ...destination, accept: ["video/*"] }),
    false,
  );
  assert.equal(canReceive(asset, { ...destination, file: "image" }), false);
  assert.equal(
    canReceive(asset, { ...destination, many: true, minItems: 2 }),
    false,
  );
  assert.equal(
    canReceive(
      { kind: "text", text: "Hello" },
      { ...destination, file: undefined, key: "source_language" },
    ),
    false,
  );
  assert.equal(
    needsCopy({ ...asset, url: asset.url + "?signature=abc" }),
    true,
  );
  assert.equal(
    needsCopy({ ...asset, url: "data:audio/wav;base64,aA==" }),
    true,
  );
  assert.deepEqual(
    measurements(
      [
        {
          ...destination,
          key: "expected_duration_minutes",
          kind: "number",
          file: undefined,
        },
      ],
      { duration: 90 },
    ),
    { body: { expected_duration_minutes: 1.5 } },
  );
});
test("handoff binds a media result to a freshly inspected quote and preserves prior data outside discovery", async () => {
  const { requests, send, query, key } = setup();
  const [option] = (await findStudios(query, Infinity, send)).options;
  const selection = {
    query,
    studio: option.studio,
    key: option.key,
    input: { body: { [key]: asset.url } },
  };
  const quote = await handoffTicket(
    source,
    asset,
    transfer,
    selection,
    query,
    Infinity,
    send,
  );
  assert.equal(quote.price, 0.01);
  assert.equal(quote.step, 2);
  assert.equal(quote.origin?.parent, source.id);
  assert.equal(quote.input.body?.[key], asset.url);
  assert.ok(!JSON.stringify(requests).includes(asset.url!));
  await assert.rejects(
    handoffTicket(
      source,
      { ...asset, url: "https://example.org/different.wav" },
      transfer,
      selection,
      query,
      Infinity,
      send,
    ),
    /original result/,
  );
  await assert.rejects(
    handoffTicket(
      { ...source, step: maxSteps },
      asset,
      transfer,
      selection,
      query,
      Infinity,
      send,
    ),
    /step limit/,
  );
  await assert.rejects(
    handoffTicket(
      source,
      { ...asset, kind: "image" },
      transfer,
      selection,
      query,
      Infinity,
      send,
    ),
    /cannot accept/,
  );
  await assert.rejects(
    handoffTicket(
      source,
      { ...asset, expires: "2024-01-01" },
      transfer,
      selection,
      query,
      Infinity,
      send,
    ),
    /expired/,
  );
});
test("a new handoff quote carries the other saved operations without executing or extending the chain", async () => {
  const { requests, send, query, key } = setup();
  const [option] = (await findStudios(query, Infinity, send)).options;
  const goal =
    "Generate audio from these field recordings and preserve each named source while separating the original speaker tracks from longer pauses and recording noise.";
  const followUps = [
    "Compare waveform boundaries",
    "Translate the descriptions",
    "Export the annotated list",
  ];
  const selection = {
    query,
    studio: option.studio,
    key: option.key,
    input: { body: { [key]: asset.url } },
  };
  let parent = { ...source, remaining: goal, followUps };
  for (const [i, upcoming] of followUps.entries()) {
    const next = await handoffTicket(
      parent,
      asset,
      transfer,
      selection,
      parent.remaining,
      Infinity,
      send,
    );
    assert.equal(next.operation, parent.remaining);
    assert.equal(next.origin?.parent, parent.id);
    assert.equal(next.price, 0.01);
    assert.equal(next.step, i + 2);
    assert.equal(next.remaining, upcoming);
    assert.deepEqual(
      next.followUps,
      i + 1 < followUps.length ? followUps.slice(i + 1) : undefined,
    );
    parent = {
      id: next.id,
      step: next.step,
      source: next.source,
      remaining: next.remaining ?? goal,
      followUps: next.followUps ?? [],
    };
  }
  const last = await handoffTicket(
    { ...parent, followUps: ["Never offer a sixth step"] },
    asset,
    transfer,
    selection,
    parent.remaining,
    Infinity,
    send,
  );
  assert.equal(last.step, maxSteps);
  assert.equal(last.remaining, undefined);
  assert.equal(last.followUps, undefined);
  assert.ok(!JSON.stringify(requests).includes(goal));
});
test("an explicitly edited next operation replaces the old saved continuation", async () => {
  const { requests, send, query, key } = setup();
  const [option] = (await findStudios(query, Infinity, send)).options;
  const parent = {
    ...source,
    remaining: "Generate audio from the result",
    followUps: ["Translate the transcript"],
  };
  const selection = {
    query,
    studio: {
      ...option.studio!,
      presentation: {
        remaining: "Remove personal names from the transcript",
        featured: [],
        expanded: [],
      },
    },
    key: option.key,
    input: { body: { [key]: asset.url } },
  };
  const unchanged = await handoffTicket(
    parent,
    asset,
    transfer,
    selection,
    parent.remaining,
    Infinity,
    send,
  );
  assert.equal(unchanged.remaining, "Translate the transcript");
  const edited = "Generate audio from the result, then remove personal names";
  const fresh = await handoffTicket(
    parent,
    asset,
    transfer,
    selection,
    edited,
    Infinity,
    send,
  );
  assert.equal(fresh.operation, edited);
  assert.equal(fresh.remaining, "Remove personal names from the transcript");
  assert.equal(fresh.followUps, undefined);
  assert.equal(fresh.price, unchanged.price);
  assert.equal(fresh.origin?.parent, parent.id);
  assert.ok(!JSON.stringify(requests).includes(edited));
});
test("text chaining carries explicit edits into the reviewed quote", async () => {
  const { requests, send, query, key } = setup(true);
  const [option] = (await findStudios(query, Infinity, send)).options;
  const selection = {
    query,
    studio: option.studio,
    key: option.key,
    input: { body: { [key]: "Changed words" } },
  };
  const quote = await handoffTicket(
    source,
    { kind: "text", text: "First words" },
    { ...transfer, field: key },
    selection,
    query,
    Infinity,
    send,
  );
  assert.match(quote.origin!.bindings[0].from, /Edited text/);
  assert.equal(quote.input.body?.[key], "Changed words");
  assert.ok(!JSON.stringify(requests).includes("words"));
});
