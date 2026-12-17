import { providerInput } from "./studio";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { dollars, type Quote, type Artifact } from "@/lib/workspace";
import { Problem } from "./contracts";
import {
  inspectAgain,
  decode,
  monid,
  Terminal,
  Refused,
  type Ticket,
  type Transport,
} from "./engine";
import { micros, reported, usd } from "./money";
import { directory, shared, checkpoint, type Entry } from "./store";

export class Unconfirmed extends Problem {}
const paused = (dir: string) =>
  process.env.PAID_PAUSED === "1" || existsSync(join(dir, "paid-paused"));
const wallet = z.object({ balance: usd, held: usd });
export async function balance(send: Transport = monid) {
  const w = wallet.safeParse(await send("wallet/balance", undefined)).data;
  if (!w || w.balance === null || w.held === null)
    throw new Problem("No verified Monid wallet balance. Try again.");
  return { available: w.balance, held: w.held };
}
function stamp(db: DatabaseSync) {
  return Number(
    db.prepare("SELECT value FROM settings WHERE name='settlements'").get()
      ?.value ?? 0,
  );
}
// The run receipt can arrive before the balance reflects its debit. Anchor
// overlapping submissions to one pre-run balance until Monid catches up.
type Settlement = { initial: number; expected: number };
function settlement(db: DatabaseSync): Settlement | undefined {
  const row = db
    .prepare("SELECT value FROM settings WHERE name='wallet'")
    .get();
  if (row) return JSON.parse(String(row.value));
}
function remember(db: DatabaseSync, state: Settlement) {
  db.prepare(
    "INSERT OR REPLACE INTO settings(name,value) VALUES ('wallet',?)",
  ).run(JSON.stringify(state));
}
// A live balance already excludes provider holds. Reserve unacknowledged
// submissions locally. A settlement during the wallet call invalidates the read.
async function funds<T>(
  dir: string,
  send: Transport,
  use: (db: DatabaseSync, available: number, gross: number) => T,
) {
  for (;;) {
    if (paused(dir))
      throw new Problem(
        "Paid runs are paused. Free tools are still available.",
      );
    const start = await shared(dir, stamp);
    const w = await balance(send);
    const attempt = await shared(dir, (db) => {
      if (stamp(db) !== start) return;
      if (paused(dir))
        throw new Problem(
          "Paid runs are paused. Free tools are still available.",
        );
      const holds = db
        .prepare(
          "SELECT COALESCE(SUM(quoted),0) AS total,COALESCE(SUM(CASE WHEN runId IS NOT NULL THEN quoted ELSE 0 END),0) AS known FROM charges WHERE actual IS NULL",
        )
        .get()!;
      const overlap = Math.min(Number(holds.known), w.held);
      const gross = w.available + w.held;
      const pending = settlement(db);
      let available = w.available + overlap;
      if (pending) {
        if (
          !holds.total &&
          (gross <= pending.expected || gross > pending.initial)
        ) {
          // The debit is visible, or the project received more funding.
          db.prepare("DELETE FROM settings WHERE name='wallet'").run();
        } else {
          available = Math.min(available, pending.expected);
        }
      }
      return {
        result: use(db, Math.max(0, available - Number(holds.total)), gross),
      };
    });
    if (attempt) return attempt.result;
  }
}

export async function sharedAvailable(
  send: Transport = monid,
  dir = directory,
) {
  return funds(dir, send, (_, amount) => amount / 1e6);
}

export async function funded(
  quote: Quote,
  send: Transport = monid,
  dir = directory,
): Promise<Quote> {
  if (!quote.price) return quote;
  try {
    const available = await sharedAvailable(send, dir);
    if (available >= quote.price) return { ...quote, funding: { available } };
    return {
      ...quote,
      token: "",
      funding: {
        available,
        unavailable: "Insufficient Monid credits for this step.",
      },
    };
  } catch (e) {
    return {
      ...quote,
      token: "",
      funding: {
        unavailable:
          e instanceof Problem
            ? e.message
            : "Unable to confirm the Monid wallet balance.",
      },
    };
  }
}

type Paid = {
  dir: string;
  owner: string;
  nonce: string;
  ticket: Ticket;
  send: Transport;
  expires: number;
  existing?: Entry;
};
async function reserve(p: Paid) {
  const { dir, owner, nonce, ticket, send, expires } = p;
  const quoted = micros(ticket.price);
  if (!quoted) throw new Problem("The price cannot be verified.");
  await funds(dir, send, (db, available, gross) => {
    if (paused(dir)) throw new Problem("Paid requests are paused.");
    if (ticket.expires <= Date.now())
      throw new Problem("The quote expired. Request a fresh quote.");
    if (available < quoted)
      throw new Problem(
        "Monid has " +
          dollars(available / 1e6) +
          " available. Nothing was submitted.",
      );
    if (!settlement(db)) remember(db, { initial: gross, expected: gross });
    // A deleted workspace or an expired local result cannot re-spend its ticket.
    const added = db
      .prepare(
        "INSERT OR IGNORE INTO charges(owner,id,quoted,at) VALUES(?,?,?,?)",
      )
      .run(owner, ticket.id, quoted, Date.now());
    if (!added.changes)
      throw new Problem("This approval has already been used.");
    checkpoint(db, owner, ticket.id, nonce, {
      status: "sending",
      expires,
      ticket,
    });
  });
}

const envelope = z.object({
  runId: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,180}$/)
    .optional(),
  provider: z.string().optional(),
  endpoint: z.string().optional(),
  status: z.string(),
});
const retry =
  "Monid has not confirmed the charge. Resume this step to check the original run.";
export async function paidStep(p: Paid): Promise<Artifact> {
  const { dir, owner, ticket, nonce, send, existing, expires } = p;
  const id = ticket.id;
  if (existing?.status === "received") return existing.artifact;
  const waiting = existing?.status === "waiting" ? existing.runId : undefined;
  if (!waiting) {
    if (paused(dir))
      throw existing
        ? new Unconfirmed(
            "Paid requests are paused. Resume the same step when enabled.",
          )
        : new Problem("Paid runs are paused. Free tools are still available.");
    if (existing?.status !== "sending") {
      await inspectAgain(ticket, send);
      await reserve(p);
    }
  }
  // A checkpoint is durable before the first POST. After a lost response
  // replay only this exact request and key. A known run is always polled.
  const record = async (
    actual: number | null,
    runId?: string,
    artifact?: Artifact,
  ) => {
    return shared(dir, (db) => {
      const lock = db
        .prepare("SELECT nonce FROM leases WHERE owner=? AND id=?")
        .get(owner, id);
      if (lock?.nonce !== nonce) throw new Unconfirmed(retry);
      if (actual === null) {
        if (runId) {
          db.prepare("UPDATE charges SET runId=? WHERE owner=? AND id=?").run(
            runId,
            owner,
            id,
          );
          checkpoint(db, owner, id, nonce, {
            ticket,
            expires,
            status: "waiting",
            runId,
          });
        }
        return;
      }
      const pending = settlement(db);
      if (pending)
        remember(db, {
          ...pending,
          expected: Math.max(0, pending.expected - actual),
        });
      db.prepare(
        "UPDATE charges SET actual=?,runId=? WHERE owner=? AND id=?",
      ).run(actual, runId ?? null, owner, id);
      db.prepare(
        "INSERT INTO settings VALUES ('settlements',1) ON CONFLICT(name) DO UPDATE SET value=value+1",
      ).run();
      checkpoint(
        db,
        owner,
        id,
        nonce,
        artifact
          ? { ticket, expires, status: "received", artifact }
          : {
              ticket,
              expires,
              status: "failed",
              error:
                "The step did not produce a result. Monid charge " +
                dollars(actual / 1e6) +
                ".",
            },
      );
    });
  };
  let raw: unknown;
  try {
    raw = waiting
      ? await send("runs/" + encodeURIComponent(waiting), undefined)
      : await send(
          "run",
          {
            provider: ticket.provider,
            endpoint: ticket.endpoint,
            maxCost: ticket.price,
            input: providerInput(ticket.input, ticket.studio),
          },
          id,
        );
  } catch (e) {
    if (e instanceof Refused && !existing) {
      await record(0);
      throw e;
    }
    throw new Unconfirmed(retry);
  }
  const r = envelope.safeParse(raw).data;
  if (
    !r ||
    (r.provider && r.provider !== ticket.provider) ||
    (r.endpoint && r.endpoint !== ticket.endpoint) ||
    (waiting && r.runId !== waiting)
  )
    throw new Unconfirmed(retry);
  if (["READY", "RUNNING", "STOPPING"].includes(r.status)) {
    if (!r.runId) throw new Unconfirmed(retry);
    await record(null, r.runId);
    return decode(raw, ticket, waiting);
  }
  const actual = reported(raw) ?? (r.status === "BLOCKED" ? 0 : null);
  if (
    actual === null ||
    !["COMPLETED", "FAILED", "STOPPED", "TIMED_OUT", "BLOCKED"].includes(
      r.status,
    )
  ) {
    await record(null, r.runId);
    throw new Unconfirmed(retry);
  }
  let artifact: Artifact;
  try {
    artifact = decode(raw, ticket, waiting);
  } catch (e) {
    await record(actual, r.runId);
    throw new Terminal(
      (e instanceof Problem ? e.message : "Result unavailable.") +
        " Monid charge " +
        dollars(actual / 1e6) +
        ".",
    );
  }
  if (actual > micros(ticket.price)!)
    artifact.notice =
      "Monid reported a charge above the approved price. Review this receipt before running again. " +
      (artifact.notice ?? "");
  await record(actual, r.runId, artifact);
  return artifact;
}
