import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { journal } from "../server/runs";
import { transaction } from "../server/store";
import { funded, Unconfirmed } from "../server/billing";
import { micros, reported } from "../server/money";
import { detail, fingerprint } from "../server/schema";
import { Refused, monid, type Ticket, type Transport } from "../server/engine";
import { dollars } from "../lib/workspace";
const amount = (value: number) => ({ currency: "USD", value });
const wallet = (value: number, held = 0) => ({
  balance: amount(value),
  held: amount(held),
});
const complete = (cost: number) => ({
  runId: "rx",
  status: "COMPLETED",
  cost: amount(cost),
  output: { items: [{ title: "Test record" }] },
});
function setup(t: TestContext, price = 0.00095) {
  const directory = mkdtempSync(join(tmpdir(), "burn-charges-"));
  t.after(() => rmSync(directory, { force: true, recursive: true }));
  const spec = detail.parse({
    provider: "provider",
    endpoint: "/reports",
    price: { type: "PER_CALL", amount: amount(price) },
    input: { body: { type: "object", properties: { q: { type: "string" } } } },
  });
  const ticket: Ticket = {
    id: randomUUID(),
    price,
    title: "Test report",
    source: "Reports",
    input: { body: { q: "Example" } },
    minutes: null,
    operation: "Look up",
    goal: "Look up",
    step: 1,
    provider: spec.provider,
    endpoint: spec.endpoint,
    schema: fingerprint(spec),
    expires: Date.now() + 300000,
    discovery: "lookup",
    considered: 1,
    inspected: 1,
    rejected: [],
    attempts: [],
    reason: "Direct match",
  };
  const book = () =>
    transaction(directory, (db) =>
      db
        .prepare("SELECT quoted,actual FROM charges")
        .all()
        .map((r) => ({ ...r })),
    );
  const open = (send: Transport) =>
    journal({
      directory,
      send,
      render: async (data) => ({
        ...data,
        viewToken: "t",
        program: "test",
        repaired: false,
        adapted: false,
        minutes: null,
      }),
    });
  return { directory, spec, ticket, book, open };
}
test("normalizes wallet amounts, receipts and subcent prices without rounding to zero", () => {
  assert.equal(micros(0.0000001), null);
  assert.equal(dollars(0.00095), "$0.00095");
  assert.equal(dollars(0.000001), "$0.000001");
  for (const [value, unit] of [
    [1, "DOLLAR"],
    [100, "CENT"],
    [1000000, "MICRO_DOLLAR"],
  ]) {
    assert.equal(
      reported({ billing: { reportedCost: { currency: "USD", value, unit } } }),
      1e6,
    );
  }
  assert.equal(reported({ cost: amount(0.00095) }), 950);
  assert.equal(
    reported({ cost: amount(2), billing: { reportedCost: amount(1) } }),
    null,
  );
  for (const cost of [
    { value: 10, currency: "EUR" },
    { ...amount(1), unit: "token" },
    amount(-1),
    undefined,
  ])
    assert.equal(reported({ cost }), null);
});
test("full funded balance is usable with no daily, per-judge or per-request allowance", async (t) => {
  const { ticket, spec, open, book, directory } = setup(t, 12.345678);
  const send: Transport = async (path, body, id) => {
    if (path === "wallet/balance") return wallet(ticket.price);
    if (path === "inspect") return spec;
    assert.equal(id, ticket.id);
    assert.equal((body as { maxCost: number }).maxCost, ticket.price);
    return complete(12.34);
  };
  assert.equal(
    (await funded({ ...ticket, token: "signed" }, send, directory)).token,
    "signed",
  );
  const r = await open(send).run("guest", ticket.id, ticket);
  assert.ok("cost" in r && r.cost === 12.34);
  assert.deepEqual(book(), [{ quoted: 12345678, actual: 12340000 }]);
});
test("a stale balance cannot re-spend a receipt before the wallet catches up", async (t) => {
  const { ticket, spec, open, directory } = setup(t, 0.75);
  let available = 1;
  let runs = 0;
  const send: Transport = async (path) => {
    if (path === "wallet/balance") return wallet(available);
    if (path === "inspect") return spec;
    runs++;
    return complete(ticket.price);
  };
  await open(send).run("one", ticket.id, ticket);
  const next = { ...ticket, id: randomUUID() };
  const quote = () => funded({ ...next, token: "signed" }, send, directory);
  assert.equal((await quote()).funding?.available, 0.25);
  await assert.rejects(open(send).run("two", next.id, next), /available/);
  assert.equal(runs, 1);
  available = 0.25;
  assert.equal((await quote()).funding?.available, 0.25);
  available = 10.25;
  assert.equal((await quote()).funding?.available, 10.25);
  assert.equal((await quote()).token, "signed");
});
test("concurrent guests cannot reserve the same funds and acknowledged holds are counted once", async (t) => {
  const { ticket, spec, open, book, directory } = setup(t, 0.75);
  const ids: string[] = [];
  const send: Transport = async (path, _, key) => {
    if (path === "wallet/balance") return wallet(1);
    if (path === "inspect") return spec;
    if (path === "run") {
      ids.push(key!);
      return { status: "RUNNING", runId: "rx" };
    }
    assert.equal(path, "runs/rx");
    return complete(0.75);
  };
  const two = { ...ticket, id: randomUUID() };
  const responses = await Promise.allSettled([
    open(send).run("one", ticket.id, ticket),
    open(send).run("two", two.id, two),
  ]);
  assert.equal(ids.length, 1);
  assert.equal(responses.filter((r) => r.status === "rejected").length, 1);
  assert.deepEqual(book(), [{ quoted: 750000, actual: null }]);
  const q = await funded(
    { ...ticket, token: "ok" },
    async () => wallet(0.25, 0.75),
    directory,
  );
  assert.equal(q.funding?.available, 0.25);
  assert.equal(q.token, "");
  await open(send).run(ids[0] === ticket.id ? "one" : "two", ids[0]);
  assert.equal(book()[0].actual, 750000);
});
test("interrupted submission reuses its durable key, then polls unreported charges until settled", async (t) => {
  const { ticket, spec, open, book } = setup(t);
  const keys: string[] = [];
  let polls = 0;
  const send: Transport = async (path, _, key) => {
    if (path === "wallet/balance") return wallet(1);
    if (path === "inspect") return spec;
    if (path === "run") {
      keys.push(key!);
      if (keys.length === 1) throw Error("network interruption");
      return { ...complete(0), cost: undefined };
    }
    assert.equal(path, "runs/rx");
    polls++;
    return complete(ticket.price);
  };
  await assert.rejects(open(send).run("a", ticket.id, ticket), Unconfirmed);
  await assert.rejects(open(send).run("a", ticket.id), Unconfirmed);
  assert.deepEqual(book(), [{ quoted: 950, actual: null }]);
  await open(send).run("a", ticket.id);
  await open(send).run("a", ticket.id, ticket);
  assert.deepEqual(keys, [ticket.id, ticket.id]);
  assert.equal(polls, 1);
  assert.equal(book()[0].actual, 950);
});
test("deployment pause leaves free tools enabled without contacting the wallet", async (t) => {
  const before = process.env.PAID_PAUSED;
  t.after(() => {
    if (before === undefined) delete process.env.PAID_PAUSED;
    else process.env.PAID_PAUSED = before;
  });
  process.env.PAID_PAUSED = "1";
  const { ticket, directory } = setup(t);
  const send: Transport = async () => {
    throw Error("No wallet calls expected");
  };
  const paid = await funded({ ...ticket, token: "signed" }, send, directory);
  assert.equal(paid.token, "");
  assert.match(paid.funding!.unavailable!, /paused/);
  assert.equal(
    (await funded({ ...ticket, price: 0, token: "free" }, send, directory))
      .token,
    "free",
  );
});
test("stale price, unavailable wallet, exhausted funds and immediate pause never dispatch a paid call", async (t) => {
  const { ticket, spec, open, book, directory } = setup(t);
  let runs = 0;
  for (const testCase of ["changed", "unknown", "exhausted", "paused"]) {
    if (testCase === "paused")
      writeFileSync(join(directory, "paid-paused"), "paused");
    const send: Transport = async (path) => {
      if (path === "inspect")
        return testCase === "changed"
          ? { ...spec, price: { ...spec.price, amount: amount(0.1) } }
          : spec;
      if (path === "wallet/balance")
        return testCase === "unknown"
          ? {}
          : wallet(testCase === "exhausted" ? 0 : 1);
      runs++;
      return complete(0.1);
    };
    await assert.rejects(open(send).run("a", ticket.id, ticket));
  }
  assert.equal(runs, 0);
  assert.deepEqual(book(), []);
});
test("a forwarded provider 404 with a completed receipt is reconciled before reporting the failure", async (t) => {
  const prior = process.env.MONID_API_KEY;
  process.env.MONID_API_KEY = "test-only";
  t.after(() => {
    if (prior === undefined) delete process.env.MONID_API_KEY;
    else process.env.MONID_API_KEY = prior;
  });
  const { ticket, spec, open, book } = setup(t);
  t.mock.method(globalThis, "fetch", async () =>
    Response.json(
      {
        ...complete(ticket.price),
        providerResponse: { httpStatus: 404 },
        output: null,
      },
      { status: 404 },
    ),
  );
  const send: Transport = async (path, body, id) =>
    path === "wallet/balance"
      ? wallet(1)
      : path === "inspect"
        ? spec
        : monid(path, body, id);
  await assert.rejects(open(send).run("a", ticket.id, ticket), /404.*0\.00095/);
  assert.equal(book()[0].actual, 950);
});
test("explicit refusal releases funds, including HTTP 200 blocked", async (t) => {
  const { ticket, spec, open, book } = setup(t);
  for (const blocked of [true, false]) {
    const req = { ...ticket, id: randomUUID() };
    const send: Transport = async (path) => {
      if (path === "inspect") return spec;
      if (path === "wallet/balance") return wallet(0.1);
      if (blocked) return { status: "BLOCKED" };
      throw new Refused("Wallet rejected");
    };
    await assert.rejects(open(send).run("a", req.id, req), /blocked|rejected/);
  }
  assert.deepEqual(
    book().map((x) => x.actual),
    [0, 0],
  );
});
