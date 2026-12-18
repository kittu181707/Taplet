import { test } from "node:test";
import assert from "node:assert/strict";
import { assets } from "../server/assets";
import { findStudios, studioTicket, refreshStudio } from "../server/studio";
import { decode, type Transport } from "../server/engine";
import { type ToolInput } from "../lib/workspace";
import { outputPlan, resultSurface } from "../lib/studio";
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
test("a WAV returned under a generic base64 key still produces an audio player", () => {
  const wav = Buffer.from(
    "524946462600000057415645666d74201000000001000100401f0000803e00000200100064617461020000000000",
    "hex",
  ).toString("base64");
  const files = assets({ b64_json: wav });
  assert.deepEqual(files, [
    { kind: "audio", mime: "audio/wav", url: "data:audio/wav;base64," + wav },
  ]);
  assert.equal(resultSurface(files), 'root = Outputs([AudioPlayer("0")])');
});

test("a signed PDF link does not need a file suffix, but still needs a safe URL", () => {
  const url = "https://example.org/signed?sig=test";
  const files = assets({ url, content_type: "application/pdf" });
  assert.equal(files[0]?.kind, "document");
  assert.equal(files[0]?.mime, "application/pdf");
  assert.equal(files[0]?.url, url);
  assert.equal(resultSurface(files), 'root = Outputs([DocumentLink("0")])');
  assert.deepEqual(assets({ url, content_type: "text/html" }), []);
  for (const invalid of [
    "http://example.org/signed",
    "https://user:pass@example.org/signed",
    "https://example.org:444/signed",
    "https://127.0.0.1/signed",
  ])
    assert.deepEqual(
      assets({ url: invalid, content_type: "application/pdf" }),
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
  assert.equal(t.usageEstimate, 0.014);
  assert.equal(t.price, 0.12);
  input.body!.estimated_duration_seconds = 90;
  assert.equal((await plan()).price, 0.18);
  input.body!.estimated_duration_seconds = 7;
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
test("a later inspected utility wins over an unrelated top match without a provider rule", async () => {
  const { info } = service();
  const wrong = {
    ...info,
    provider: "other",
    displayName: "Convert Video",
    description: "Convert video files",
    score: 0.9,
  };
  const target = {
    ...info,
    provider: "unknown-utility",
    endpoint: "/calculate",
    displayName: "Calculate distances",
    displayDescription: "Calculate distances between coordinates",
    description: "Calculate distances between coordinates",
    score: 0.82,
    price: { type: "PER_CALL", amount: amount(0.005) },
    input: {
      body: {
        type: "object",
        properties: {
          points: { type: "array", items: { type: "string" } },
          style: {
            type: "object",
            properties: {
              date: { type: "string", format: "date" },
              color: { type: "string", format: "color" },
            },
          },
        },
        required: ["points"],
      },
    },
  };
  let eligible = true;
  const send: Transport = async (path, body) => {
    const req = body as { readonly?: boolean; provider?: string };
    if (path === "inspect")
      return req.provider === target.provider ? target : wrong;
    if (path === "discover/endpoints")
      return { items: req.readonly && !eligible ? [wrong] : [wrong, target] };
    throw Error(path);
  };
  const query = "Calculate distances between coordinates";
  const [o] = (await findStudios(query, Infinity, send, true)).options;
  assert.equal(o.name, target.displayName);
  assert.match(o.studio!.program, /Collection.*Group/);
  const input = {
    body: {
      points: ["New York", "San Francisco"],
      style: { color: "#efad02", date: "2026-12-10" },
    },
  };
  const t = await studioTicket(
    query,
    { query, input, key: o.key, studio: o.studio },
    Infinity,
    send,
  );
  assert.equal(t.price, 0.005);
  assert.deepEqual(t.input, input);
  eligible = false;
  await assert.rejects(refreshStudio(t, send), /access/);
});
test("the planner can arrange real fields but cannot add inputs or change billing", async () => {
  const { arrange, presentation } = await import("../server/presentation");
  const { send } = service();
  const guide = await findStudios("transform video", Infinity, send);
  const app = guide.options[0].studio!;
  const original = structuredClone(app);
  const tool = arrange(
    app,
    presentation.parse({
      featured: [3, 99],
      expanded: [0],
      price: 0,
      fields: ["bad"],
    }),
  );
  assert.equal(tool.fields[3].featured, true);
  assert.equal(tool.fields.length, app.fields.length);
  assert.equal(tool.rate, app.rate);
  assert.equal(tool.program, app.program);
  assert.deepEqual(app, original);
  assert.equal(arrange(app), app);
});
test("array options derived from the inspection change the price on edit", async () => {
  const { info, input, plan } = service();
  Object.assign(info.input.body.properties, {
    hints: { type: "array", items: { type: "string" } },
  });
  Object.assign(info.price, {
    selectors: [{ in: "body", key: "hints_enabled" }],
    variants: [
      { when: { hints_enabled: "false" }, price: per(0.12) },
      { when: { hints_enabled: "true" }, price: per(0.24) },
    ],
  });
  assert.equal((await plan()).price, 0.012);
  input.body!.hints = ["multi word phrase"];
  assert.equal((await plan()).price, 0.024);
});
test("schema controls keep embedded strings inert, and file extensions override enclosing categories", async () => {
  const { controls } = await import("../server/controls");
  const { surface, decodeControl } = await import("../lib/studio");
  const fields = controls({
    input: {
      body: {
        properties: {
          sample: {
            anyOf: [{ type: "string", format: "date" }, { type: "null" }],
          },
          aliases: { type: "array", items: { type: "string" } },
          palette: { type: "string", format: "color" },
          prompt: { type: "string", description: '") injected()' },
        },
      },
    },
  });
  assert.equal(
    surface(fields),
    'root = Controls([Calendar("0"), Collection("1"), Swatches("2"), Composer("3")])',
  );
  assert.deepEqual(
    decodeControl(fields[1], '["two words","three more words"]'),
    ["two words", "three more words"],
  );
  assert.equal(
    assets({
      video: { thumbnail_url: "https://media.example.org/cover.png" },
    })[0].kind,
    "image",
  );
});

test("model-written controls keep inspected bindings and reject injected programs", async () => {
  const { arrange, presentation } = await import("../server/presentation");
  const { send } = service();
  const app = (await findStudios("transform video", Infinity, send)).options[0]
    .studio!;
  const draft = app.program.replace("])", '], "canvas", "1,0")');
  const plan = (program: string) =>
    arrange(app, presentation.parse({ program }));
  assert.equal(plan(draft).program, draft);
  assert.deepEqual(plan(draft).lead, [1, 0]);
  for (const bad of [
    draft.replace('"0"', '"1"'),
    draft.replace("Attachment", "Mutation"),
    draft + '\nrun = Query("run", {})',
    draft.replace('"1,0"', '"1000"'),
  ]) {
    assert.equal(plan(bad).program, app.program);
  }
});
test("output programs can focus an asset, never invent a binding or remote action", () => {
  const files = [{ kind: "audio" as const }, { kind: "document" as const }];
  const draft = 'root = Outputs([AudioCompare("0"), DocumentLink("1")], "1")';
  assert.equal(outputPlan(files, "audio", draft).program, draft);
  for (const bad of [
    draft.replace("AudioCompare", "VideoCompare"),
    draft.replace('"0"', '"1"'),
    draft.replace('], "1"', '], "2"'),
    draft + '\nrenew = Mutation("run", {})',
  ]) {
    assert.equal(
      outputPlan(files, "audio", bad).program,
      resultSurface(files, "audio"),
    );
  }
});

test("named preview collections preserve distinct records and file transformations remain assets", async () => {
  const ticket = await service().plan();
  const output = {
    items: ["Lift", "Drop"].map((action_name, id) => ({
      id,
      action_name,
      thumbnail_url: "https://example.org/" + id + ".png",
      domain: "example.org",
    })),
  };
  const raw = { status: "COMPLETED", output };
  assert.equal(decode(raw, ticket).assets?.length, 2);
  assert.equal(
    decode(raw, {
      ...ticket,
      studio: { ...ticket.studio!, fields: [], readOnly: false },
    }).rows.length,
    2,
  );
  const board = decode(raw, {
    ...ticket,
    studio: { ...ticket.studio!, readOnly: true },
  });
  assert.deepEqual(
    board.rows.map((r) => r.title),
    ["Lift", "Drop"],
  );
  assert.equal(board.rows[0].url, "https://example.org/");
  assert.equal(
    board.rows[1].fields?.thumbnail_url,
    output.items[1].thumbnail_url,
  );
  const { monthFilter } = await import("../server/views");
  const dates = board.rows.map((row, i) => ({
    ...row,
    fields: { date: i ? "2028-03-03" : "2028-04-03" },
  }));
  assert.equal(monthFilter("In March 2028", dates), "2028-03");
  assert.equal(monthFilter("Since March 2028", dates), undefined);
  assert.equal(monthFilter("March and April 2028", dates), undefined);
  assert.equal(monthFilter("September 2028", dates), undefined);
});
