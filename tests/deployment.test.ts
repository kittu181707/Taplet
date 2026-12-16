import { test } from "node:test";
import assert from "node:assert/strict";
import { snapshot, type Snapshots, writeTag } from "../server/snapshot";
test("conditional writes keep the stored digest on compressed responses", () => {
  assert.equal(writeTag('W/"digest"'), '"digest"');
  assert.equal(writeTag('"digest"'), '"digest"');
  assert.throws(() => writeTag(""));
});
import { transaction, guest } from "../server/store";
import { judgePass, hasAccess, trustedOrigin } from "../server/access";

test("separate workers retry a colliding snapshot write without losing a transaction", async () => {
  let value: Buffer | undefined;
  let version = 0;
  let conflicts = 0;
  const store: Snapshots = {
    async read() {
      return value ? { data: value, etag: String(version) } : null;
    },
    async replace(data, etag) {
      if (etag !== (value ? String(version) : undefined)) {
        conflicts++;
        return false;
      }
      version++;
      value = data;
      return true;
    },
  };
  const update = (name: string) =>
    snapshot(
      (dir) =>
        transaction(dir, (db) => {
          db.prepare("INSERT INTO settings VALUES (?,?)").run(name, "ok");
        }),
      store,
    );
  const read = () =>
    snapshot(
      (dir) =>
        transaction(
          dir,
          (db) => db.prepare("SELECT COUNT(*) AS n FROM settings").get()?.n,
        ),
      store,
    );
  await Promise.all([update("A"), update("B")]);
  assert.equal(await read(), 2);
  assert.equal(version, 2);
  assert.equal(conflicts, 1);
  await assert.rejects(update("A"));
  assert.equal(await read(), 2);
  assert.equal(version, 2);
});
test("deployment credentials bind judge access, origin and guest sessions without local state", (t) => {
  const env = {
    VERCEL_ENV: "production",
    VERCEL_PROJECT_PRODUCTION_URL: "live.example",
    VERCEL_URL: "built.example",
    DEPLOYMENT_SECRET: "z".repeat(44),
  };
  for (const [k, v] of Object.entries(env)) {
    const before = process.env[k];
    process.env[k] = v;
    t.after(() => {
      if (before === undefined) delete process.env[k];
      else process.env[k] = before;
    });
  }
  assert.ok(trustedOrigin("live.example", "https://live.example"));
  assert.ok(trustedOrigin("built.example", "https://built.example"));
  assert.ok(!trustedOrigin("live.example", "https://evil.example"));
  assert.ok(!trustedOrigin("evil.example", "https://evil.example"));
  assert.ok(!trustedOrigin("live.example", "http://live.example"));
  const user = guest();
  assert.equal(guest(user.cookie).owner, user.owner);
  assert.ok(!hasAccess(user.cookie));
  assert.ok(!hasAccess());
  const pass = judgePass();
  assert.ok(hasAccess(pass));
  assert.ok(!hasAccess(pass + "x"));
  process.env.VERCEL_ENV = "preview";
  assert.ok(!hasAccess(pass));
});
