import { test } from "node:test";
import assert from "node:assert/strict";
import {
  aspect,
  controlName,
  composition,
  surface,
  layouts,
  type Control,
} from "../lib/studio";

const fields: Control[] = [
  { kind: "string", key: "caption", section: "body", optional: false },
  {
    kind: "string",
    key: "file",
    file: "video",
    section: "body",
    optional: false,
  },
  { kind: "number", key: "duration_seconds", section: "body", optional: true },
  {
    kind: "string",
    key: "format",
    section: "body",
    optional: true,
    choices: ["16:9", "1:1", "4:5"],
  },
  {
    kind: "boolean",
    key: "tags",
    section: "body",
    optional: true,
    featured: true,
  },
  { kind: "string", key: "extra", section: "body", optional: true },
];

test("paired media always receives a canvas while layout preferences order the complete control set", () => {
  for (const requested of layouts) {
    const { layout, hero, side, extra } = composition(
      fields,
      requested,
      [88, 1, -1, 4, 1, 2.3, 5, 3],
    );
    assert.equal(layout, "canvas");
    assert.deepEqual(hero, [1]);
    assert.deepEqual(side, [4, 5, 0, 2]);
    assert.deepEqual(extra, [3]);
    assert.deepEqual(
      [...hero, ...side, ...extra].sort(),
      fields.map((_, i) => i),
    );
    assert.equal(
      surface(fields, requested, [4, 1]),
      'root = Controls([Entry("0"), Attachment("1"), Quantity("2"), Frames("3"), Choices("4"), Entry("5")], "' +
        layout +
        '", "4,1")',
    );
  }
});
test("unknown or absent layout preferences produce responsive OpenUI fallbacks without code injection", () => {
  assert.equal(composition(fields).layout, "canvas");
  assert.equal(composition(fields.slice(0, 1)).layout, "focus");
  assert.equal(composition([fields[0], fields[2], fields[4]]).layout, "grid");
  assert.ok(
    !surface(fields, 'bad") Injected(' as never, [Infinity, 9]).includes(
      "Injected",
    ),
  );
  assert.ok(!surface(fields).includes("caption"));
});
test("aspect cards retain provider ratios, dimensions, and non-numeric auto options", () => {
  assert.equal(aspect("960x640"), 1.5);
  assert.equal(aspect("3:4"), 0.75);
  assert.equal(aspect("0:0"), undefined);
  assert.equal(aspect("90/0"), undefined);
  assert.equal(aspect("<svg/>"), undefined);
  assert.equal(
    controlName({ ...fields[3], choices: ["1:1", "5:8", "auto"] }),
    "Frames",
  );
  assert.equal(
    controlName({ ...fields[3], choices: ["fast", "slow"] }),
    "Choices",
  );
});
