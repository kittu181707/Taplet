import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { receipt, verifiedParts, assemble } from "../server/upload";
import { stageFile, partSize } from "../lib/upload";
import { validateInput } from "../server/schema";

test("large uploads stay bound to their owner, order and batch", async (t) => {
  const previous = process.env.MONID_API_KEY;
  process.env.MONID_API_KEY = "local test";
  t.after(() => {
    if (previous === undefined) delete process.env.MONID_API_KEY;
    else process.env.MONID_API_KEY = previous;
  });
  const group = randomUUID();
  const make = (index: number, size: number, expires = Date.now() + 60000) =>
    receipt("guest", {
      index,
      size,
      expires,
      group,
      type: "audio/wav",
      url: "https://sfs.monid.ai/test/" + index,
    });
  const a = make(0, partSize),
    b = make(1, 3);
  const receipts = [a, b];
  assert.throws(() => verifiedParts("other", group, { receipts }));
  assert.throws(() => verifiedParts("guest", randomUUID(), { receipts }));
  for (const bad of [
    [b, a],
    [a, a],
    [a, b + "x"],
    [a, make(1, 3, 0)],
    [make(0, 2), b],
  ])
    assert.throws(() => verifiedParts("guest", group, { receipts: bad }));
  const parts = verifiedParts("guest", group, { receipts });
  t.mock.method(
    globalThis,
    "fetch",
    async (url: string) =>
      new Response(
        url.endsWith("0")
          ? new Uint8Array(partSize)
          : new Uint8Array([8, 7, 6]),
      ),
  );
  const bytes = await assemble(parts);
  assert.equal(bytes.byteLength, partSize + 3);
  assert.deepEqual([...new Uint8Array(bytes, partSize)], [8, 7, 6]);
});
test("browser uploader sends bounded chunks and finishes in order", async (t) => {
  const steps: number[] = [];
  t.mock.method(globalThis, "fetch", async (_: string, init: RequestInit) => {
    const index = new Headers(init.headers).get("x-upload-part");
    const file = init.body as Blob;
    if (index === "finish") {
      assert.deepEqual(JSON.parse(await file.text()).receipts, ["0", "1", "2"]);
      return Response.json({ url: "https://sfs.monid.ai/test" });
    }
    steps.push(file.size);
    return Response.json({ receipt: index });
  });
  const data = new Blob([new Uint8Array(partSize * 2 + 11)]);
  assert.equal(await stageFile(data), "https://sfs.monid.ai/test");
  assert.deepEqual(steps, [partSize, partSize, 11]);
});
test("long text is accepted only within the inspected provider constraints", () => {
  const schema = {
    input: {
      body: {
        type: "object",
        properties: { text: { type: "string", maxLength: 16000 } },
      },
    },
  };
  validateInput(schema, { body: { text: "hello ".repeat(2000) } });
  assert.throws(() =>
    validateInput(schema, { body: { text: "x".repeat(16001) } }),
  );
  assert.throws(() =>
    validateInput(schema, { body: { text: "x".repeat(32001) } }),
  );
});
