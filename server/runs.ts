import type { Result, VersionRef, Selection } from "@/lib/workspace";
import {
  plan,
  execute,
  decode,
  monid,
  studioTransport,
  Pending,
  Terminal,
  type Ticket,
  type Transport,
} from "./engine";
import { paidStep } from "./billing";
import { Problem } from "./contracts";
import { monthFilter, present, issueView } from "./views";
import { profile, validateView } from "@/lib/layout";
import {
  claim,
  finish,
  directory,
  shared,
  completed,
  readVersion,
  unavailable,
} from "./store";

type Response = Result | { status: "waiting"; id: string };
type Dependencies = {
  send: Transport;
  render: typeof present;
  directory: string;
};
export class PollInterrupted extends Problem {}
export function journal({ send, render, directory: dir }: Dependencies) {
  const active = new Map<string, Promise<Response>>();
  async function advance(
    session: string,
    id: string,
    approval?: Ticket,
  ): Promise<Response> {
    const { existing, ticket, nonce, busy } = await claim(
      dir,
      session,
      id,
      approval,
    );
    if (existing?.status === "done") return existing.result;
    if (existing?.status === "failed") throw new Problem(existing.error);
    if (busy || !ticket || !nonce) return { status: "waiting", id };
    const base = { ticket, expires: existing?.expires ?? Date.now() + 3600000 };
    try {
      const transport =
        ticket.studio && !ticket.studio.readOnly && send === monid
          ? studioTransport
          : send;
      let artifact;
      if (ticket.price > 0)
        artifact = await paidStep({
          dir,
          owner: session,
          ticket,
          send: transport,
          existing,
          nonce,
          expires: base.expires,
        });
      else if (existing?.status === "waiting") {
        let raw;
        try {
          raw = await transport(
            "runs/" + encodeURIComponent(existing.runId),
            undefined,
          );
        } catch {
          throw new PollInterrupted(
            "Couldn’t check the provider. Resume to retry the same run.",
          );
        }
        artifact = decode(raw, ticket, existing.runId);
      } else artifact = await execute(ticket, transport);
      const month = monthFilter(ticket.operation, artifact.rows);
      if (month) artifact = { ...artifact, initialFilter: month };
      const reused = ticket.library
        ? await shared(dir, (db) => {
            const { appId, from } = ticket.library!;
            const previous = readVersion(db, session, appId, from).steps[
              ticket.step - 1
            ];
            if (!previous || !artifact.rows.length) return;
            const original = completed(db, session, previous.id);
            if (
              original.ticket.provider !== ticket.provider ||
              original.ticket.endpoint !== ticket.endpoint
            )
              return;
            const p = profile(artifact.rows);
            const shape = (data: typeof p) =>
              JSON.stringify(data.fields.map((f) => [f.id, f.key, f.kind]));
            if (shape(p) !== shape(profile(original.result.rows))) return;
            try {
              const limit = ticket.minutes ?? null;
              const program = previous.program ?? original.result.program;
              // Reuse the user's layout, not an unmarked limit from a legacy result.
              const view = validateView(
                limit === null
                  ? program.replace(/TimeBudget\("f\d+"\),\s*/, "")
                  : program,
                p,
                limit,
                limit,
              );
              return {
                ...artifact,
                ...view,
                icon: original.result.icon,
                viewToken: issueView(p, session),
              };
            } catch {
              return;
            }
          })
        : undefined;
      const inputs = ticket.studio?.fields.filter(
        (f) => f.file && ticket.input[f.section]?.[f.key],
      );
      const original = inputs?.length === 1 ? inputs[0] : undefined;
      const source =
        original &&
        String(ticket.input[original.section]?.[original.key]).startsWith(
          "https://",
        )
          ? original.file
          : undefined;
      const result =
        reused ??
        (await render(
          artifact,
          ticket.operation,
          ticket.minutes,
          session,
          !ticket.icon,
          source,
        ));
      await finish(dir, session, id, nonce, {
        ...base,
        status: "done",
        result,
      });
      return result;
    } catch (error) {
      if (error instanceof Pending) {
        await finish(dir, session, id, nonce, {
          ...base,
          status: "waiting",
          runId: error.runId,
        });
        return { status: "waiting", id };
      }
      await finish(
        dir,
        session,
        id,
        nonce,
        error instanceof Terminal
          ? { ...base, status: "failed", error: error.message }
          : undefined,
      );
      throw error;
    }
  }
  function run(session: string, id: string, approval?: Ticket) {
    if (approval && id !== approval.id)
      throw new Problem("This approval is for another step.");
    const key = JSON.stringify([session, id]);
    let promise = active.get(key);
    if (!promise) {
      promise = advance(session, id, approval).finally(() =>
        active.delete(key),
      );
      active.set(key, promise);
    }
    return promise;
  }
  async function get(session: string, id: string) {
    return shared(dir, (db) => completed(db, session, id));
  }
  async function parent(session: string, id: string, rowId: string) {
    const { ticket, result } = await get(session, id);
    const row = result.rows.find((r) => r.id === rowId);
    if (!row) throw new Problem("Choose an existing record from this step.");
    return {
      id: ticket.id,
      step: ticket.step,
      source: ticket.source,
      row,
      remaining: ticket.remaining,
      followUps: ticket.followUps,
    };
  }
  return { run, completed: get, parent };
}
export const runs = journal({ send: monid, render: present, directory });

export async function continueFrom(
  session: string,
  id: string,
  rowId: string,
  request: string,
  budget: number,
  saved?: Pick<VersionRef, "appId" | "version">,
  selection?: Selection,
) {
  const { remaining, followUps, ...parent } = await runs.parent(
    session,
    id,
    rowId,
  );
  const library = await continuationLibrary(session, id, parent.step, saved);
  const savedPath =
    request.trim() === remaining?.trim() ? followUps : undefined;
  return plan(request, session, budget, parent, library, selection, savedPath);
}
export async function continuationLibrary(
  session: string,
  id: string,
  step: number,
  saved?: Pick<VersionRef, "appId" | "version">,
) {
  return saved
    ? await shared(directory, (db) => {
        const source = readVersion(db, session, saved.appId, saved.version);
        if (source.steps[step - 1]?.id !== id) throw unavailable();
        return {
          appId: source.appId,
          from: source.version,
          base: readVersion(db, session, source.appId).version,
        };
      })
    : undefined;
}
