import { createHash, randomUUID } from "node:crypto";
import {
  mkdir,
  readFile,
  rename,
  writeFile,
  readdir,
  unlink,
  stat,
} from "node:fs/promises";
import { join } from "node:path";
import type { Result } from "@/lib/workspace";
import {
  plan,
  execute,
  decode,
  monid,
  Pending,
  Terminal,
  type Ticket,
  type Transport,
} from "./engine";
import { Problem } from "./contracts";
import { present } from "./views";

type Entry = { ticket: Ticket; expires: number } & (
  | { status: "waiting"; runId: string }
  | { status: "done"; result: Result }
  | { status: "failed"; error: string }
);
type Response = Result | { status: "waiting"; id: string };
type Dependencies = {
  send: Transport;
  render: typeof present;
  directory: string;
};

export class PollInterrupted extends Problem {}
const ttl = 3600_000;
// One local preview process. Across restarts the persisted provider ID and
// Monid idempotency key still identify the original step.
export function journal({ send, render, directory }: Dependencies) {
  const active = new Map<string, Promise<Response>>();
  const pathFor = (session: string, id: string) =>
    join(
      directory,
      createHash("sha256")
        .update(JSON.stringify([session, id]))
        .digest("hex") + ".json",
    );
  async function load(path: string): Promise<Entry | undefined> {
    try {
      const entry: Entry = JSON.parse(await readFile(path, "utf8"));
      if (entry.expires <= Date.now()) return undefined;
      return entry;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return undefined;
      throw e;
    }
  }
  async function save(path: string, entry: Entry) {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const tmp = path + "." + randomUUID() + ".tmp";
    await writeFile(tmp, JSON.stringify(entry), { flag: "wx", mode: 0o600 });
    await rename(tmp, path);
    // Only remove expired records in this cache with names we generate.
    for (const file of await readdir(directory)) {
      if (!/^[a-f0-9]{64}\.json(?:\.[a-f0-9-]+\.tmp)?$/.test(file)) continue;
      const target = join(directory, file);
      await stat(target)
        .then((s) =>
          s.mtimeMs + ttl < Date.now() ? unlink(target) : undefined,
        )
        .catch(() => {});
    }
  }
  async function advance(
    path: string,
    session: string,
    approval?: Ticket,
  ): Promise<Response> {
    const entry = await load(path);
    if (entry?.status === "done") return entry.result;
    if (entry?.status === "failed") throw new Problem(entry.error);
    const ticket = entry?.ticket ?? approval;
    if (!ticket)
      throw new Problem(
        "No saved run found for this step. Request a new plan.",
      );
    const base = { ticket, expires: entry?.expires ?? Date.now() + ttl };
    let artifact;
    try {
      if (entry?.status === "waiting") {
        let raw;
        try {
          raw = await send(
            "runs/" + encodeURIComponent(entry.runId),
            undefined,
          );
        } catch {
          throw new PollInterrupted(
            "Couldn’t check the provider. Resume to retry the same run.",
          );
        }
        artifact = decode(raw, ticket, entry.runId);
      } else {
        artifact = await execute(ticket, send);
      }
    } catch (e) {
      if (e instanceof Pending) {
        if (!entry)
          await save(path, { ...base, status: "waiting", runId: e.runId });
        return { status: "waiting", id: ticket.id };
      }
      if (e instanceof Terminal)
        await save(path, { ...base, status: "failed", error: e.message });
      throw e;
    }
    const result = await render(
      artifact,
      ticket.operation,
      ticket.minutes,
      session,
    );
    await save(path, { ...base, status: "done", result });
    return result;
  }
  function run(session: string, id: string, approval?: Ticket) {
    if (approval && id !== approval.id)
      throw new Problem("This approval is for another step.");
    const path = pathFor(session, id);
    let promise = active.get(path);
    if (!promise) {
      promise = advance(path, session, approval).finally(() =>
        active.delete(path),
      );
      active.set(path, promise);
    }
    return promise;
  }
  async function completed(session: string, id: string) {
    const entry = await load(pathFor(session, id));
    if (entry?.status !== "done")
      throw new Problem(
        "No completed result for this session. Run or resume that step first.",
      );
    return entry;
  }
  async function parent(session: string, id: string, rowId: string) {
    const { ticket, result } = await completed(session, id);
    const row = result.rows.find((r) => r.id === rowId);
    if (!row) throw new Problem("Choose an existing record from this step.");
    return { id: ticket.id, step: ticket.step, source: ticket.source, row };
  }
  return { run, completed, parent };
}
export const runs = journal({
  send: monid,
  render: present,
  directory: join(process.cwd(), ".burn-runs"),
});

export async function continueFrom(
  session: string,
  id: string,
  rowId: string,
  request: string,
  budget: number,
) {
  const parent = await runs.parent(session, id, rowId);
  return plan(request, session, budget, parent);
}
