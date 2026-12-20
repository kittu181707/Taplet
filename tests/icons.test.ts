import { test } from "node:test";
import assert from "node:assert/strict";
import {
  iconProgram,
  iconSchema,
  offlineIcon,
  objects,
} from "../lib/dock-icon";
import { intent } from "../server/schema";
import { compose } from "../server/views";
import { profile } from "../lib/layout";

const icon = {
  subject: "🔬",
  base: "#3693cd",
  accent: "#ad93fc",
  shape: "gem",
  motion: "rock",
  finish: "satin",
} as const;
const plan = {
  title: "New papers",
  operation: "Find papers",
  discovery: "academic papers",
  alternative: "find papers",
  minutes: null,
};
const p = profile([{ id: "1", title: "Private result", byline: "" }]);
const program = "root = Workspace([Filters(), Results(), Shortlist()])";

test("each supported subject renders a distinct icon and offline designs survive a reload", () => {
  const programs = objects.map((subject) => {
    const design = iconSchema.parse({ ...icon, subject });
    assert.equal(design.subject, subject);
    return iconProgram(design);
  });
  assert.equal(new Set(programs).size, objects.length);
  assert.deepEqual(offlineIcon("Atlas"), offlineIcon("Atlas"));
  assert.notDeepEqual(offlineIcon("Atlas"), offlineIcon("Beacon"));
  assert.doesNotThrow(() => iconProgram(offlineIcon("海")));
});

test("OpenUI can design an unseen topic during planning or guided view generation", async () => {
  assert.deepEqual(intent.parse({ ...plan, icon }), { ...plan, icon });
  assert.equal(
    iconProgram(icon),
    'root = DockIcon("🔬", "#3693cd", "#ad93fc", "satin", "gem", "rock")',
  );
  let calls = 0;
  const view = await compose(
    "New papers",
    p,
    null,
    async (prompt, data, schema) => {
      calls++;
      assert.match(prompt, /dock icon/);
      assert.ok(!JSON.stringify(data).includes("Private result"));
      return schema.parse({ program, icon });
    },
  );
  assert.equal(calls, 1);
  assert.deepEqual(view.icon, icon);
  assert.equal(view.program, program);
});

test("unsafe or unsupported icon instructions never reach the renderer or break a valid plan", async () => {
  for (const bad of [
    { ...icon, base: "url(https://example.org)" },
    { ...icon, subject: '");Run()' },
    { ...icon, shape: "image" },
    { ...icon, action: "Send" },
  ]) {
    assert.throws(() => iconProgram(bad));
    const parsed = intent.parse({ ...plan, icon: bad });
    assert.ok("title" in parsed && !parsed.icon);
    const view = await compose("New papers", p, null, async (_, __, schema) =>
      schema.parse({ program, icon: bad }),
    );
    assert.equal(view.program, program);
    assert.equal(view.icon, undefined);
    assert.equal(view.adapted, false);
  }
});
