import { randomUUID, createHash } from "node:crypto";
import { refreshStudio } from "./studio";
import { resolveIcon } from "@/lib/dock-icon";
import { z } from "zod";
import { durationBudget, profile, value, validateView } from "@/lib/layout";
import { canSaveStudioText, maxStudioTextEditLength } from "@/lib/studio";
import {
  maxSteps,
  plannedFollowUps,
  type Quote,
  type Result,
  type ToolInput,
} from "@/lib/workspace";
import type { HomeApp, Opened, Summary } from "@/lib/library";
import { Problem } from "./contracts";
import {
  monid,
  inspectAgain,
  sign,
  type Ticket,
  type Transport,
} from "./engine";
import { issueView } from "./views";
import { checkData, values } from "./schema";
import {
  shared,
  readVersion,
  completed,
  append,
  unavailable,
  directory,
  type Revision,
  type SavedStep,
} from "./store";

export const reference = z
  .object({ appId: z.uuid(), version: z.number().int().positive() })
  .strict();
const row = z.string().regex(/^\d{1,3}$/);
const settings = z
  .object({
    ids: z.array(row).max(100),
    filter: z.string().max(2000),
    sort: z.string().max(30),
    group: z.string().max(2000),
    onlyPicked: z.boolean(),
    limit: z.number().int().min(1).max(720).nullable(),
    edits: z
      .array(
        z
          .object({
            id: row,
            key: z.string().max(250),
            text: z.string().trim().min(1).max(2000),
          })
          .strict(),
      )
      .max(1000),
  })
  .strict();
export const saveRequest = z
  .object({
    action: z.literal("save"),
    publicName: z.boolean().optional(),
    name: z.string().trim().min(1).max(80),
    ref: reference.optional(),
    index: z
      .number()
      .int()
      .min(0)
      .max(maxSteps - 1),
    steps: z
      .array(
        z
          .object({
            id: z.uuid(),
            program: z.string().max(650),
            desk: settings.optional(),
            textEdits: z
              .array(
                z
                  .object({
                    index: z.number().int().min(0).max(19),
                    text: z
                      .string()
                      .max(maxStudioTextEditLength)
                      .refine(canSaveStudioText),
                  })
                  .strict(),
              )
              .max(20)
              .optional(),
          })
          .strict(),
      )
      .min(1)
      .max(maxSteps),
  })
  .strict();
export const reprice = z
  .object({ action: z.literal("rerun"), ref: reference, input: values })
  .strict();

function checked(step: SavedStep, result: Result) {
  // The editor overlay is view state, not a new provider result or a receipt.
  const edited = new Set<number>();
  for (const { index, text } of step.textEdits ?? []) {
    if (
      edited.has(index) ||
      result.assets?.[index]?.kind !== "text" ||
      !canSaveStudioText(text)
    )
      throw new Problem(
        "These text edits no longer match the original result.",
      );
    edited.add(index);
  }
  const p = profile(result.rows),
    desk = step.desk;
  if (!p.count) return;
  if (!step.program) throw new Problem("Choose a layout before saving.");
  try {
    validateView(step.program, p, desk?.limit ?? result.minutes);
  } catch {
    throw new Problem("Choose a compatible layout before saving.");
  }
  if (!desk) return;
  const rows = new Map(result.rows.map((r) => [r.id, r]));
  if (
    new Set(desk.ids).size !== desk.ids.length ||
    desk.ids.some((id) => !rows.has(id))
  )
    throw new Problem("Review the selected records.");
  for (const edit of desk.edits) {
    const row = rows.get(edit.id);
    if (
      !row ||
      typeof value(row, edit.key) !== "string" ||
      !p.fields.some((f) => f.key === edit.key && f.canEdit)
    )
      throw new Problem("These edits no longer match the original result.");
  }
}

export async function saveApp(
  owner: string,
  request: z.infer<typeof saveRequest>,
  dir = directory,
) {
  return shared(dir, (db) => {
    if (request.index >= request.steps.length) throw unavailable();
    if (
      request.ref &&
      db
        .prepare(
          "SELECT 1 FROM leases WHERE owner=? AND expires>? AND json_extract(ticket,'$.library.appId')=?",
        )
        .get(owner, Date.now(), request.ref.appId)
    )
      throw new Problem(
        "Wait for the running step before saving another version.",
      );
    const previous = request.ref
      ? readVersion(db, owner, request.ref.appId, request.ref.version)
      : undefined;
    const path = request.steps.map((step, i) => {
      const { ticket, result } = completed(db, owner, step.id);
      if (
        ticket.step !== i + 1 ||
        ticket.origin?.parent !== request.steps[i - 1]?.id
      )
        throw unavailable();
      checked(step, result);
      return ticket;
    });
    if (previous && previous.steps[0].id !== path[0].id) throw unavailable();
    return append(
      db,
      owner,
      {
        goal: path[0].goal,
        index: request.index,
        steps: request.steps,
        name: request.name,
        publicName: request.publicName,
        appId: previous?.appId ?? randomUUID(),
      },
      previous?.version ?? 0,
    );
  });
}

export async function openApp(
  owner: string,
  ref: z.infer<typeof reference>,
  dir = directory,
): Promise<Opened> {
  return shared(dir, (db) => {
    const v = readVersion(db, owner, ref.appId, ref.version);
    return {
      ref: { ...ref, name: v.name },
      goal: v.goal,
      index: v.index,
      steps: v.steps.map((s, i) => {
        const { ticket, result } = completed(db, owner, s.id);
        const { library, schema, goal, ...details } = ticket;
        const next = v.steps[i + 1];
        const quote: Quote = {
          ...details,
          token: "",
          remaining: next
            ? completed(db, owner, next.id).ticket.goal
            : details.remaining,
        };
        return {
          quote,
          task: goal,
          result: {
            ...result,
            desk: s.desk,
            textEdits: s.textEdits,
            program: s.program ?? result.program,
            minutes: s.desk ? s.desk.limit : result.minutes,
            viewToken: issueView(profile(result.rows), owner),
            saved: { ...ref, name: v.name },
          },
        };
      }),
    };
  });
}
// Home only needs the latest name and icon for each saved app. Do not read
// receipt inputs or send full versions when loading the launcher.
export async function recentApps(owner: string, dir = directory) {
  return shared(dir, (db) =>
    db
      .prepare(
        `
SELECT v.app AS appId,v.version,json_extract(v.data,'$.name') AS name,
coalesce(json_extract(r.data,'$.ticket.icon'),json_extract(r.data,'$.result.icon')) AS icon
FROM versions v
LEFT JOIN runs r ON r.owner=v.owner AND
 r.id=json_extract(v.data,'$.steps[' || json_extract(v.data,'$.index') || '].id')
WHERE v.owner=? AND v.version=(SELECT max(version) FROM versions WHERE owner=v.owner AND app=v.app)
ORDER BY json_extract(v.data,'$.savedAt') DESC,v.app
`,
      )
      .all(owner)
      .map((row) => ({
        appId: String(row.appId),
        version: Number(row.version),
        name: String(row.name),
        icon: resolveIcon(
          String(row.name),
          row.icon ? JSON.parse(String(row.icon)) : undefined,
        ),
      })),
  );
}

// Only approved, completed operations can appear on the shared wheel. Older
// saves were private, so display their public catalog label until re-saved.
// Never project a goal, generated title, inputs, results or signed token here.
export async function homeApps(
  owner?: string,
  dir = directory,
): Promise<HomeApp[]> {
  return shared(dir, (db) => {
    const rows = db
      .prepare(
        `
      WITH latest AS (
        SELECT owner, app, max(version) AS version FROM versions GROUP BY owner, app
      ), cards AS (
        SELECT v.owner, v.app, v.version, r.id,
          CASE WHEN json_extract(v.data,'$.publicName') = 1
            THEN json_extract(v.data,'$.name') END AS label,
          json_extract(r.data,'$.ticket.source') AS source,
          json_extract(r.data,'$.ticket.provider') AS provider,
          json_extract(v.data,'$.savedAt') AS used
        FROM latest l JOIN versions v USING(owner, app, version)
        JOIN runs r ON r.owner=v.owner AND r.id=json_extract(v.data,'$.steps[0].id')
        WHERE json_extract(r.data,'$.status')='done'
        UNION ALL
        SELECT r.owner, NULL, NULL, r.id, NULL,
          json_extract(r.data,'$.ticket.source'),
          json_extract(r.data,'$.ticket.provider'),
          json_extract(r.data,'$.result.fetchedAt')
        FROM runs r
        WHERE json_extract(r.data,'$.status')='done'
          AND json_extract(r.data,'$.ticket.step')=1
          AND NOT EXISTS (SELECT 1 FROM pins p WHERE p.owner=r.owner AND p.run=r.id)
      ), ranked AS (
        SELECT *, row_number() OVER (
          PARTITION BY coalesce(label,source),source,provider ORDER BY used DESC,id
        ) AS position FROM cards
        WHERE length(source) BETWEEN 2 AND 120 AND provider IS NOT NULL
      )
      SELECT coalesce(label,source) AS title, source, provider,
        CASE WHEN owner=? THEN app END AS app,
        CASE WHEN owner=? THEN version END AS version,
        CASE WHEN owner=? THEN id END AS run
      FROM ranked WHERE position=1 ORDER BY used DESC,id LIMIT 5
    `,
      )
      .all(owner ?? null, owner ?? null, owner ?? null);
    return rows.map((row) => ({
      title: String(row.title),
      source: String(row.source),
      provider: String(row.provider),
      ...(row.app
        ? {
            saved: {
              appId: String(row.app),
              version: Number(row.version),
              name: String(row.title),
            },
          }
        : {}),
      ...(row.run ? { runId: String(row.run) } : {}),
    }));
  });
}

export async function listApps(
  owner: string,
  dir = directory,
): Promise<Summary[]> {
  return shared(dir, (db) => {
    const read =
      db.prepare(`SELECT json_extract(data,'$.ticket.source') AS source,json_extract(data,'$.ticket.input') AS input,
  json_extract(data,'$.ticket.title') AS title, coalesce(json_extract(data,'$.ticket.icon'), json_extract(data,'$.result.icon')) AS icon,
  json_array_length(data,'$.result.rows') AS count,json_extract(data,'$.result.cost') AS cost,json_extract(data,'$.result.fetchedAt') AS fetchedAt
  FROM runs WHERE owner=? AND id=?`);
    return db
      .prepare("SELECT data FROM versions WHERE owner=?")
      .all(owner)
      .map((row) => {
        const v: Revision = JSON.parse(String(row.data));
        let icon: Summary["icon"];
        const receipts = v.steps.map((s, i) => {
          const r = read.get(owner, s.id)!;
          if (i === v.index)
            icon = resolveIcon(
              String(r.title ?? v.name),
              r.icon && JSON.parse(String(r.icon)),
            );
          return {
            source: String(r.source),
            input: JSON.parse(String(r.input)),
            count: Number(r.count),
            cost: r.cost === null ? null : Number(r.cost),
            fetchedAt: Number(r.fetchedAt),
          };
        });
        return {
          appId: v.appId,
          version: v.version,
          name: v.name,
          savedAt: v.savedAt,
          icon,
          receipts,
        };
      })
      .sort((a, b) => b.savedAt - a.savedAt || b.version - a.version);
  });
}

export async function deleteApp(
  owner: string,
  ref: z.infer<typeof reference>,
  dir = directory,
) {
  return shared(dir, (db) => {
    const id = ref.appId;
    if (readVersion(db, owner, id).version !== ref.version)
      throw new Problem("This app changed. Reopen Saved apps to review it.");
    const busy = db
      .prepare(
        "SELECT 1 FROM leases WHERE owner=? AND expires>? AND json_extract(ticket,'$.library.appId')=?",
      )
      .get(owner, Date.now(), id);
    if (busy)
      throw new Problem("Wait for the active step to finish before deleting.");
    db.prepare(
      `DELETE FROM runs WHERE owner=? AND
   (id IN (SELECT run FROM pins WHERE owner=? AND app=?) OR json_extract(data,'$.ticket.library.appId')=?)
   AND NOT EXISTS(SELECT 1 FROM pins WHERE pins.owner=runs.owner AND pins.run=runs.id AND pins.app<>?)`,
    ).run(owner, owner, id, id, id);
    for (const table of ["drafts", "pins", "versions"])
      db.prepare("DELETE FROM " + table + " WHERE owner=? AND app=?").run(
        owner,
        id,
      );
    return { deleted: true };
  });
}

// Identical quotes opened concurrently for a saved revision share one
// idempotency key. A completed rerun advances the head and unlocks the next run.
export async function bindDraft(
  owner: string,
  ticket: Ticket,
  dir = directory,
): Promise<Quote> {
  const { library, goal, schema, ...quote } = ticket;
  if (library)
    await shared(dir, (db) => {
      const { appId, base, from } = library;
      if (readVersion(db, owner, appId).version !== base)
        throw new Problem("This app changed. Please review your inputs again.");
      const digest = createHash("sha256")
        .update(
          JSON.stringify(
            [
              base,
              from,
              ticket.step,
              ticket.origin?.parent,
              ticket.origin?.row,
              ticket.provider,
              ticket.endpoint,
              schema,
              ticket.input,
            ],
            (_, v) =>
              v && typeof v === "object" && !Array.isArray(v)
                ? Object.fromEntries(
                    Object.entries(v).sort(([a], [b]) => a.localeCompare(b)),
                  )
                : v,
          ),
        )
        .digest("hex");
      const draft = db
        .prepare("SELECT * FROM drafts WHERE owner=? AND app=? AND digest=?")
        .get(owner, appId, digest);
      if (draft && Number(draft.expires) > Date.now()) {
        quote.id = ticket.id = String(draft.id);
        quote.expires = ticket.expires = Number(draft.expires);
      } else
        db.prepare("INSERT OR REPLACE INTO drafts VALUES(?,?,?,?,?)").run(
          owner,
          appId,
          digest,
          ticket.id,
          ticket.expires,
        );
    });
  return { ...quote, token: sign(ticket, owner) };
}
export async function rerun(
  owner: string,
  ref: z.infer<typeof reference>,
  input: ToolInput,
  send?: Transport,
  dir = directory,
) {
  checkData(input);
  const { first, base, follow, name } = await shared(dir, (db) => {
    const v = readVersion(db, owner, ref.appId, ref.version);
    const base = readVersion(db, owner, v.appId).version;
    const { ticket, result } = completed(db, owner, v.steps[0].id);
    const first = {
      ...ticket,
      // Older tickets could carry a model-proposed cap; only the saved request
      // can ground a limit for this new quote.
      minutes: durationBudget(v.goal),
      icon: resolveIcon(ticket.title, ticket.icon ?? result.icon),
    };
    const later = v.steps
      .slice(1)
      .map((s) => completed(db, owner, s.id).ticket);
    const last = later.at(-1) ?? first;
    return {
      first,
      base,
      name: v.name,
      follow: [
        ...later.map((t) => t.operation),
        ...(last.remaining ? [last.remaining] : []),
        ...(last.followUps ?? []),
      ],
    };
  });
  // Reinspect the original capability. Never trust a browser-supplied provider,
  // schema, amount, binding, or old approval.
  const studioPrice = first.studio
    ? await refreshStudio({ ...first, input }, send ?? monid, true)
    : undefined;
  const current =
    studioPrice ?? (await inspectAgain({ ...first, input }, send));
  const changed = JSON.stringify(input) !== JSON.stringify(first.input);
  const operation = changed
    ? "Display the new " +
      first.source +
      " results for this app using the available fields."
    : first.operation;
  return bindDraft(
    owner,
    {
      ...first,
      ...studioPrice,
      library: { appId: ref.appId, base, from: ref.version },
      id: randomUUID(),
      input,
      operation,
      title: name,
      reason:
        "Fresh quote for " +
        first.source +
        ". Check the new inputs before running.",
      offer: current.offer ?? undefined,
      ...plannedFollowUps(1, follow),
      expires: Date.now() + 300000,
    },
    dir,
  );
}
