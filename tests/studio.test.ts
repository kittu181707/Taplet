import { test } from "node:test";
import assert from "node:assert/strict";
import { assets } from "../server/assets";
import { findStudios, studioTicket, refreshStudio } from "../server/studio";
import { decode, type Transport } from "../server/engine";
import { type ToolInput } from "../lib/workspace";
const amount = (value: number) => ({ currency: "USD", value });
const per = (value: number, per = 60, unit = "second") => ({
  amount: amount(value),
  type: "PER_UNIT",
  unit,
  per,
});
function service() {
  const info = {
    provider: "unseen",
    endpoint: "/new-transformation",
    displayName: "Studio",
    displayDescription: "Transform video files",
    description: "Generate audio from video",
    method: "POST",
    price: {
      type: "PER_UNIT_MATRIX",
      amount: amount(0.12),
      selectors: [{ in: "body", key: "quality", default: "normal" }],
      variants: [
        { when: { quality: "normal" }, price: per(0.12) },
        { when: { quality: "high" }, price: per(0.24) },
      ],
    },
    input: {
      body: {
        type: "object",
        required: ["source_video_url", "duration_seconds"],
        properties: {
          source_video_url: { type: "string", format: "uri" },
          duration_seconds: { type: "number", minimum: 1, maximum: 120 },
          quality: { type: "string", enum: ["normal", "high"] },
          loop: { type: "boolean" },
        },
      },
    },
  };
  const send: Transport = async (path) => {
    if (path === "discover/endpoints") return { items: [info] };
    if (path === "inspect") return info;
    throw Error(path);
  };
  const input: ToolInput = {
    body: {
      source_video_url: "https://media.example.org/test.webm",
      duration_seconds: 6,
    },
  };
  async function plan() {
    const [option] = (await findStudios("process video", Infinity, send))
      .options;
    assert.ok(option.studio);
    const ticket = await studioTicket(
      "process video",
      { query: "process video", key: option.key, studio: option.studio, input },
      Infinity,
      send,
    );
    return ticket;
  }
  return { info, send, input, plan };
}
test("unseen providers generate typed controls and recalculate matrix prices on changed inputs", async () => {
  const { info, send, plan } = service();
  const t = await plan();
  assert.match(t.studio!.program, /Attachment.*Quantity.*Choices.*Choices/);
  assert.equal(t.studio!.fields[0].file, "video");
  assert.equal(t.price, 0.012);
  t.input.body!.quality = "high";
  await assert.rejects(refreshStudio(t, send), /price/);
  assert.equal((await refreshStudio(t, send, true)).price, 0.024);
  info.price.variants[1].price.amount = amount(1);
  await assert.rejects(refreshStudio(t, send, true), /pricing/);
});
test("invalid input, unsupported operations and altered price approvals are rejected", async () => {
  const { info, input, send, plan } = service();
  assert.deepEqual((await findStudios("video", 0, send)).options, []);
  input.body!.duration_seconds = 0;
  await assert.rejects(plan(), /duration/);
  input.body!.duration_seconds = 60;
  input.body!.callback = "https://example.org";
  await assert.rejects(plan(), /Unexpected/);
  info.method = "DELETE";
  assert.deepEqual((await findStudios("video", Infinity, send)).options, []);
  info.method = "POST";
  info.description = "Generate audio and publish it to your account";
  assert.deepEqual((await findStudios("video", Infinity, send)).options, []);
});
test("audio and mixed outputs remain playable without copying encoded content into table rows", async () => {
  const t = await service().plan();
  const r = decode(
    {
      status: "COMPLETED",
      cost: amount(0.012),
      output: {
        audio: {
          download_link: "https://example.org/signed",
          content_type: "audio/mpeg",
        },
        file: { download_link: "https://example.org/brief.pdf" },
        text: "A transcript",
      },
    },
    t,
  );
  assert.equal(r.cost, 0.012);
  assert.deepEqual(
    r.assets?.map((x) => x.kind),
    ["audio", "document", "text"],
  );
  assert.deepEqual(r.rows, []);
  assert.equal(
    assets({ audio_base64: "QUJDREVGR0hJ" }).at(0)?.url,
    "data:audio/mpeg;base64,QUJDREVGR0hJ",
  );
  assert.deepEqual(
    assets({
      image_url: "javascript:alert(1)",
      download_link: "https://127.0.0.1/a.pdf",
      secret: { audio_url: "https://example.org/file.mp3" },
    }),
    [],
  );
});
test("usage pricing understands text and explicit milliseconds, and rejects absent usage", async () => {
  for (const [name, unit, value, expected] of [
    ["text", "character", "Hello", 0.01],
    ["clip_length_ms", "second", 5500, 0.011],
  ] as const) {
    const { info, send, input, plan } = service();
    Object.assign(info.input.body, {
      required: [name],
      properties: { [name]: { type: typeof value } },
    });
    for (const v of info.price.variants) v.price = per(0.12, 60, unit);
    input.body = { [name]: value };
    const t = await plan();
    assert.equal(t.price, expected);
    await refreshStudio(t, send);
  }
});

test("input tiers and metered credit rules are derived from the inspection", async () => {
  const { info, input, plan } = service();
  const fixed = (value: number) => ({
    type: "PER_CALL",
    amount: amount(value),
  });
  Object.assign(info, {
    price: {
      ...fixed(0.05),
      type: "TIERED",
      tiers: [
        { when: { quality: "normal" }, price: fixed(0.05) },
        { when: { quality: "high" }, price: fixed(0.2) },
      ],
    },
  });
  input.body!.quality = "high";
  assert.equal((await plan()).price, 0.2);
  Object.assign(info, {
    price: {
      ...per(0.1, 1, "credit"),
      notes: ["1 credit per 24 megapixels of OUTPUT, rounded up"],
    },
  });
  Object.assign(info.input.body.properties, {
    source_width: { type: "integer" },
    source_height: { type: "integer" },
  });
  Object.assign(input.body!, { source_width: 6000, source_height: 5000 });
  assert.equal((await plan()).price, 0.2);
});
test("provider validation errors retain useful bounds and strip private links", async () => {
  const t = await service().plan();
  const error = (message: string) => () =>
    decode(
      {
        status: "COMPLETED",
        providerResponse: {
          httpStatus: 400,
          error: { detail: { type: "validation_error", message } },
        },
      },
      t,
    );
  assert.throws(error("Below the minimum of 4.6 seconds."), /4.6/);
  assert.throws(
    error("https://example.org/temporary"),
    (e) => e instanceof Error && !e.message.includes("https:"),
  );
});
test("estimated duration stays in the review only for schemas with no duration parameter", async () => {
  const { info, input, plan } = service();
  Object.assign(info.input.body, {
    required: ["source_video_url"],
    properties: { source_video_url: { type: "string", format: "uri" } },
  });
  delete input.body!.duration_seconds;
  input.body!.estimated_duration_seconds = 7;
  const t = await plan();
  const { providerInput } = await import("../server/studio");
  assert.equal(t.price, 0.014);
  assert.deepEqual(providerInput(t.input, t.studio), {
    body: { source_video_url: input.body!.source_video_url },
  });
});
test("five seconds priced in minutes do not pick up an extra microdollar", async () => {
  const { durationInput } = await import("../lib/studio");
  const { info, input, plan } = service();
  Object.assign(info.input.body, {
    required: ["source_video_url", "expected_duration_minutes"],
    properties: {
      source_video_url: { type: "string", format: "uri" },
      expected_duration_minutes: { type: "number" },
    },
  });
  delete input.body!.duration_seconds;
  input.body!.expected_duration_minutes = durationInput(
    {
      kind: "number",
      section: "body",
      key: "expected_duration_minutes",
      optional: false,
    },
    5,
  );
  assert.equal((await plan()).price, 0.01);
});
