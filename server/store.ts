import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import {
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import type { Ticket } from "./engine";
import type { Result, VersionRef, DeskState } from "@/lib/workspace";
import { Problem } from "./contracts";
import { deployed, deploymentSecret } from "./access";
import { snapshot } from "./snapshot";

export type Entry = { ticket: Ticket; expires: number } & (
  | { status: "sending" }
  | { status: "received"; artifact: import("@/lib/workspace").Artifact }
  | { status: "waiting"; runId: string }
  | { status: "done"; result: Result }
  | { status: "failed"; error: string }
);

export type SavedStep = {
  id: string;
  program?: string;
  desk?: DeskState;
  textEdits?: Result["textEdits"];
};
export type Revision = VersionRef & {
  publicName?: boolean;
  savedAt: number;
  goal: string;
  index: number;
  steps: SavedStep[];
};
export const directory = join(process.cwd(), ".burn-runs");
export const unavailable = () =>
  new Problem("This saved app is unavailable in this browser.");
// Persist each transaction before allowing a provider call or a response.
export async function shared<T>(
  dir: string,
  work: (db: DatabaseSync) => T,
): Promise<T> {
  if (deployed() && dir === directory)
    return snapshot((local) => transaction(local, work));
  return transaction(dir, work);
}
export function transaction<T>(dir: string, work: (db: DatabaseSync) => T): T {
  if (deployed() && dir === directory)
    throw Error("Local workspace unavailable on Vercel");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(join(dir, "workspace.sqlite"));
  try {
    db.exec(`PRAGMA busy_timeout=5000;
  PRAGMA secure_delete=ON;
  BEGIN IMMEDIATE;
  CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS runs (owner TEXT,id TEXT,expires INTEGER,data TEXT,PRIMARY KEY(owner,id));
  CREATE TABLE IF NOT EXISTS leases (owner TEXT,id TEXT,nonce TEXT,expires INTEGER,ticket TEXT,PRIMARY KEY(owner,id));
  CREATE TABLE IF NOT EXISTS versions (owner TEXT,app TEXT,version INTEGER,data TEXT,PRIMARY KEY(owner,app,version));
  CREATE TABLE IF NOT EXISTS pins (owner TEXT,app TEXT,run TEXT,PRIMARY KEY(owner,app,run));
  CREATE TABLE IF NOT EXISTS drafts (owner TEXT,app TEXT,digest TEXT,id TEXT,expires INTEGER,PRIMARY KEY(owner,app,digest));
  CREATE TABLE IF NOT EXISTS charges (owner TEXT,id TEXT,quoted INTEGER NOT NULL,actual INTEGER,runId TEXT,at INTEGER,PRIMARY KEY(owner,id));
  CREATE INDEX IF NOT EXISTS pin_run ON pins(owner,run);`);
    const result = work(db);
    db.exec("COMMIT");
    return result;
  } finally {
    db.close();
  }
}
const guestLifetime = 30 * 86400;
export function guest(cookie?: string, dir = directory) {
  const secret = deployed()
    ? deploymentSecret()
    : transaction(dir, (db) => {
        const row = db
          .prepare("SELECT value FROM settings WHERE name='signing'")
          .get();
        if (row) return String(row.value);
        const value = randomBytes(32).toString("hex");
        db.prepare("INSERT INTO settings VALUES ('signing',?)").run(value);
        return value;
      });
  const mac = (s: string) =>
    createHmac("sha256", secret)
      .update("guest-v1/" + s)
      .digest("base64url");
  const [id, expires, sig, ...extra] = (cookie ?? "").split(".");
  const expected = mac(id + "." + expires);
  const valid =
    !!sig &&
    !extra.length &&
    Number(expires) > Date.now() &&
    Buffer.byteLength(sig) === expected.length &&
    timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
  const owner = valid ? id : randomUUID();
  const payload = owner + "." + (Date.now() + guestLifetime * 1000);
  return { owner, cookie: payload + "." + mac(payload), maxAge: guestLifetime };
}

export function entry(
  db: DatabaseSync,
  owner: string,
  id: string,
): Entry | undefined {
  const row = db
    .prepare(
      `SELECT data FROM runs WHERE owner=? AND id=? AND
 (expires>? OR EXISTS (SELECT 1 FROM pins WHERE owner=? AND run=?))`,
    )
    .get(owner, id, Date.now(), owner, id);
  return row ? JSON.parse(String(row.data)) : undefined;
}
export function completed(db: DatabaseSync, owner: string, id: string) {
  const found = entry(db, owner, id);
  if (found?.status !== "done")
    throw new Problem(
      "No completed result for this session. Run or resume that step first.",
    );
  return found;
}
export function readVersion(
  db: DatabaseSync,
  owner: string,
  app: string,
  version?: number,
): Revision {
  const row =
    version === undefined
      ? db
          .prepare(
            "SELECT data FROM versions WHERE owner=? AND app=? ORDER BY version DESC LIMIT 1",
          )
          .get(owner, app)
      : db
          .prepare(
            "SELECT data FROM versions WHERE owner=? AND app=? AND version=?",
          )
          .get(owner, app, version);
  if (!row) throw unavailable();
  return JSON.parse(String(row.data));
}
export function append(
  db: DatabaseSync,
  owner: string,
  v: Omit<Revision, "version" | "savedAt">,
  base: number,
): VersionRef {
  if (base && readVersion(db, owner, v.appId).version !== base)
    throw new Problem("This app has a newer version. Reopen it before saving.");
  const version = base + 1;
  const ref = { appId: v.appId, name: v.name, version };
  db.prepare("INSERT INTO versions VALUES(?,?,?,?)").run(
    owner,
    v.appId,
    version,
    JSON.stringify({ ...v, ...ref, savedAt: Date.now() }),
  );
  for (const s of v.steps)
    db.prepare("INSERT OR IGNORE INTO pins VALUES(?,?,?)").run(
      owner,
      v.appId,
      s.id,
    );
  return ref;
}
function recordRun(db: DatabaseSync, owner: string, ticket: Ticket) {
  const link = ticket.library!;
  const original = readVersion(db, owner, link.appId, link.from);
  const steps = original.steps.slice(0, ticket.step - 1);
  if (steps.at(-1)?.id !== ticket.origin?.parent) throw unavailable();
  steps.push({ id: ticket.id });
  return append(
    db,
    owner,
    {
      appId: link.appId,
      name: original.name,
      publicName: original.publicName,
      goal: ticket.step === 1 ? ticket.goal : original.goal,
      steps,
      index: steps.length - 1,
    },
    link.base,
  );
}
export function claim(
  dir: string,
  owner: string,
  id: string,
  approval?: Ticket,
) {
  return shared(dir, (db) => {
    const existing = entry(db, owner, id);
    if (existing?.status === "done" || existing?.status === "failed")
      return { existing };
    const lock = db
      .prepare("SELECT * FROM leases WHERE owner=? AND id=?")
      .get(owner, id);
    if (lock && Number(lock.expires) > Date.now()) return { busy: true };
    const ticket: Ticket | undefined =
      existing?.ticket ?? (lock ? JSON.parse(String(lock.ticket)) : approval);
    if (!ticket)
      throw new Problem(
        "No saved run found for this step. Request a new plan.",
      );
    if (ticket.library) {
      const { appId, base } = ticket.library;
      if (readVersion(db, owner, appId).version !== base)
        throw new Problem("The app changed. Review a fresh quote.");
    }
    const other = db
      .prepare("SELECT id FROM leases WHERE owner=? AND id<>? AND expires>?")
      .get(owner, id, Date.now());
    if (other)
      throw new Problem("Another step is running. Wait until it finishes.");
    const nonce = randomUUID();
    db.prepare("INSERT OR REPLACE INTO leases VALUES(?,?,?,?,?)").run(
      owner,
      id,
      nonce,
      Date.now() + 360000,
      JSON.stringify(ticket),
    );
    return { ticket, nonce, existing };
  });
}
export function checkpoint(
  db: DatabaseSync,
  owner: string,
  id: string,
  nonce: string,
  data: Entry,
) {
  const lease = db
    .prepare("SELECT nonce FROM leases WHERE owner=? AND id=?")
    .get(owner, id);
  if (!lease || lease.nonce !== nonce)
    throw new Problem("This step was resumed elsewhere.");
  db.prepare("INSERT OR REPLACE INTO runs VALUES(?,?,?,?)").run(
    owner,
    id,
    data.expires,
    JSON.stringify(data),
  );
}
export function finish(
  dir: string,
  owner: string,
  id: string,
  nonce: string,
  data?: Entry,
) {
  return shared(dir, (db) => {
    const removed = db
      .prepare("DELETE FROM leases WHERE owner=? AND id=? AND nonce=?")
      .run(owner, id, nonce);
    if (!removed.changes) throw new Problem("This run was resumed elsewhere.");
    if (!data) return;
    if (data.status === "failed")
      db.prepare("DELETE FROM drafts WHERE owner=? AND id=?").run(owner, id);
    if (data.status === "done" && data.ticket.library)
      data.result.saved = recordRun(db, owner, data.ticket);
    db.prepare("INSERT OR REPLACE INTO runs VALUES(?,?,?,?)").run(
      owner,
      id,
      data.expires,
      JSON.stringify(data),
    );
    db.prepare(
      "DELETE FROM runs WHERE expires<=? AND NOT EXISTS(SELECT 1 FROM pins WHERE pins.owner=runs.owner AND pins.run=runs.id)",
    ).run(Date.now());
    db.prepare("DELETE FROM drafts WHERE expires<=?").run(Date.now());
    db.prepare("DELETE FROM leases WHERE expires<?").run(Date.now() - 3600000);
  });
}
