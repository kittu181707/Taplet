import test from "node:test";
import assert from "node:assert/strict";
import { browseCatalog } from "../server/studio";

const item = {
  displayName: "Read observations",
  displayDescription: "Look up public research.",
  provider: "example",
  endpoint: "/observations",
  categories: ["example", "field-reports"],
  price: { type: "PER_CALL", amount: { currency: "USD", value: 0 } },
};

test("catalog previews reflect live categories, remove duplicates and omit unavailable tools", async () => {
  const list = await browseCatalog(async (path, body) => {
    assert.equal(path, "discover/endpoints");
    if (!(body as { readonly?: boolean }).readonly) {
      return {
        items: [
          { ...item, displayName: "Edit image", categories: ["image-editing"] },
          item,
        ],
      };
    }
    return {
      items: [
        item,
        item,
        { ...item, displayName: "Account details" },
        { ...item, displayName: "Unavailable", metrics: { status: "outage" } },
        { ...item, displayName: "Unknown price", price: null },
        { ...item, displayName: "No topic", categories: ["example"] },
        { ...item, displayName: "/unlabeled" },
      ],
    };
  });
  assert.deepEqual(list, [
    {
      name: "Read observations",
      category: "Field reports",
      provider: "example",
    },
    { name: "Edit image", category: "Image editing", provider: "example" },
  ]);
});

test("a partial Monid outage preserves live suggestions and never fills empty results with samples", async () => {
  const list = await browseCatalog(async (_, body) => {
    if (!(body as { readonly?: boolean }).readonly) throw Error("Unavailable");
    return { items: [item] };
  });
  assert.equal(list.length, 1);
  assert.deepEqual(
    await browseCatalog(async () => {
      throw Error("Offline");
    }),
    [],
  );
});
