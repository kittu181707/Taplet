import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { guest } from "@/server/store";
import {
  bindDraft,
  reference,
  saveRequest,
  reprice,
  openApp,
  saveApp,
  deleteApp,
  listApps,
  rerun,
} from "@/server/library";
import { z } from "zod";
import { assets } from "@/server/assets";
import { presentation } from "@/server/presentation";
import { catalogQuery, dataGuide, recommend } from "@/server/discovery";
import {
  model,
  type Transport,
  catalogPreview,
  plan,
  verify,
  guide,
  monid,
  studioTransport,
} from "@/server/engine";
import { values } from "@/server/schema";
import { GatewayUnavailable, RateLimited } from "@/server/gateway";
import { handoffTicket } from "@/server/handoff";
import {
  continuationLibrary,
  runs,
  continueFrom,
  PollInterrupted,
} from "@/server/runs";
import { compose, readView } from "@/server/views";
import { browseCatalog } from "@/server/studio";
import { funded, Unconfirmed, sharedAvailable } from "@/server/billing";
import { Problem } from "@/server/contracts";
import { deployed, trustedOrigin } from "@/server/access";
import { maxWorkspaceRequestBytes, type Guide } from "@/lib/workspace";

// Only successful public schema previews are reusable across searches.
// Never store requests, user inputs, quotes or credentials here.
const previews = new Map<string, { expires: number; spec: unknown }>();
async function previewSpec(key: string, body: unknown) {
  const hit = previews.get(key);
  if (hit && hit.expires > Date.now()) return hit.spec;
  const spec = await catalogPreview("inspect", body);
  if (
    spec &&
    typeof spec === "object" &&
    "input" in spec &&
    "provider" in spec &&
    "endpoint" in spec &&
    Buffer.byteLength(JSON.stringify(spec)) < 100000
  ) {
    if (previews.size >= 96) previews.delete(previews.keys().next().value!);
    previews.set(key, { spec, expires: Date.now() + 45000 });
  }
  return spec;
}
// Reuse only a short-lived public listing. Never cache the prompt, a
// quotation, approval, input or generated app in this map. A quote always
// re-discovers the exact operation and inspects the current rate directly.
const listings = new Map<string, { expires: number; items: unknown[] }>();
const outstanding = new Map<string, Promise<unknown>>();
async function listing(key: string, body: unknown) {
  const recent = listings.get(key);
  if (recent && recent.expires > Date.now()) return { items: recent.items };
  const res = await catalogPreview("discover/endpoints", body);
  if (
    res &&
    typeof res === "object" &&
    "items" in res &&
    Array.isArray(res.items) &&
    res.items.length &&
    Buffer.byteLength(JSON.stringify(res.items)) < 150000
  ) {
    if (listings.size >= 64) listings.delete(listings.keys().next().value!);
    listings.set(key, { expires: Date.now() + 45000, items: res.items });
  }
  return res;
}
// Share identical catalog reads between the form and public lookup discovery paths.
// Scope the promises to this request so quotes and executions always revalidate.
function searchTools(
  goal: string,
  budget: number,
  preview?: (options: Guide["options"]) => void,
) {
  const reads = new Map<string, Promise<unknown>>();
  const catalog: Transport = (path, body, id) => {
    if (id || (path !== "inspect" && path !== "discover/endpoints"))
      return monid(path, body, id);
    const key = JSON.stringify([path, body]);
    let pending = reads.get(key);
    if (!pending) {
      const digest = createHash("sha256").update(key).digest("hex");
      pending = outstanding.get(digest);
      if (!pending) {
        pending = (
          path === "inspect" ? previewSpec(key, body) : listing(digest, body)
        ).finally(() => outstanding.delete(digest));
        outstanding.set(digest, pending);
      }
      reads.set(key, pending);
    }
    return pending;
  };
  return recommend(
    goal,
    budget,
    catalog,
    model,
    (q, b) => guide(q, b, undefined, catalog, true),
    preview,
  );
}

export const runtime = "nodejs";
export const maxDuration = 300;
const budget = z
  .enum(["free", "all"])
  .default("all")
  .transform((mode) => (mode === "free" ? 0 : Infinity));
const query = z.string().trim().min(2).max(120);
const selection = z
  .object({
    query,
    studio: z
      .object({
        provider: z.string().min(1).max(200),
        endpoint: z.string().min(1).max(200),
        presentation: presentation.optional(),
      })
      .optional(),
    key: z.string().regex(/^[a-f0-9]{64}$/),
    input: values,
  })
  .strict()
  .optional();
const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("browse") }).strict(),
  z.object({ action: z.literal("usage") }).strict(),
  z
    .object({
      action: z.literal("guide"),
      query,
      budget,
      origin: z
        .object({ parent: z.uuid(), row: z.string().regex(/^\d{1,3}$/) })
        .strict()
        .optional(),
    })
    .strict(),
  saveRequest,
  reprice,
  z
    .object({
      action: z.literal("handoff"),
      parent: z.uuid(),
      saved: reference.optional(),
      budget,
      goal: z.string().trim().min(3).max(500),
      selection: selection.unwrap(),
      transfer: z
        .object({
          index: z.number().int().min(0).max(19),
          section: z.enum(["body", "queryParams"]),
          field: z.string().min(1).max(90),
        })
        .strict(),
    })
    .strict(),
  z.object({ action: z.literal("list") }).strict(),
  z.object({ action: z.literal("open"), ref: reference }).strict(),
  z.object({ action: z.literal("delete"), ref: reference }).strict(),
  z
    .object({
      action: z.literal("next"),
      selection,
      saved: reference.optional(),
      parent: z.uuid(),
      row: z.string().regex(/^\d{1,3}$/),
      goal: z.string().trim().min(3).max(500),
      budget,
    })
    .strict(),
  z.object({ action: z.literal("status"), id: z.uuid() }).strict(),
  z.object({ action: z.literal("links"), id: z.uuid() }).strict(),
  z.object({ action: z.literal("restore"), id: z.uuid() }).strict(),
  z
    .object({
      action: z.literal("view"),
      goal: z.string().trim().min(3).max(350),
      token: z.string().max(26000),
      previous: z.string().max(650),
    })
    .strict(),
  z
    .object({
      action: z.literal("plan"),
      selection,
      goal: z.string().trim().min(3).max(500),
      budget,
    })
    .strict(),
  z
    .object({
      action: z.literal("approve"),
      approvedPrice: z.number().nonnegative().optional(),
      token: z.string().max(128000),
    })
    .strict(),
]);
function reply(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function POST(request: NextRequest) {
  const host = request.headers.get("host");
  if (
    !trustedOrigin(host, request.headers.get("origin")) ||
    !request.headers.get("content-type")?.startsWith("application/json")
  )
    return reply({ error: "Open the app directly and try again." }, 403);
  const length = Number(request.headers.get("content-length"));
  if (!length || length > maxWorkspaceRequestBytes)
    return reply({ error: "Please shorten the request." }, 400);
  const data = body.safeParse(await request.json().catch(() => null)).data;
  if (!data)
    return reply(
      { error: "Enter a short public task or renew your plan." },
      400,
    );
  const identity = guest(request.cookies.get("burn-session")?.value);
  const session = identity.owner;
  const started = performance.now();
  function success(data: unknown) {
    const response = reply(data);
    response.headers.set(
      "Server-Timing",
      "workspace;dur=" + Math.round(performance.now() - started),
    );
    response.cookies.set("burn-session", identity.cookie, {
      httpOnly: true,
      secure: deployed(),
      sameSite: "strict",
      path: "/",
      maxAge: identity.maxAge,
    });
    return response;
  }
  // Opt-in progressive discovery. Preserve the JSON contract for quotes,
  // runs, errors, non-streaming models and clients without stream support.
  if (
    request.headers.get("x-taplet-preview") === "1" &&
    ((data.action === "plan" && !data.selection) ||
      (data.action === "guide" && !data.origin))
  ) {
    const initial = data.action === "plan",
      query = initial ? catalogQuery(data.goal) : data.query;
    let publish!: (options: Guide["options"]) => void;
    const early = new Promise<Guide["options"]>((resolve) => {
      publish = resolve;
    });
    const complete = respond(data, session, success, publish);
    const first = await Promise.race([early, complete]);
    if (!Array.isArray(first)) return first;
    // Only send inspected catalog metadata until the entire response passes validation.
    const options = first.map(
      ({ key, name, summary, price, provider, medianMs, studio }) => ({
        key,
        name,
        summary,
        price,
        provider,
        medianMs,
        rate: studio?.rate,
        parameters: [],
      }),
    );
    const head = success(null);
    head.headers.set("X-Taplet-Preview", "1");
    head.headers.set("Cache-Control", "private, no-store, no-transform");
    const encoder = new TextEncoder();
    const body = new ReadableStream({
      async start(controller) {
        try {
          controller.enqueue(
            encoder.encode(
              JSON.stringify({
                preview: initial ? { tools: { options }, query } : { options },
              }).slice(0, -1) + ",\n",
            ),
          );
          const response = await complete;
          controller.enqueue(
            encoder.encode((await response.text()).slice(1) + "\n"),
          );
          controller.close();
        } catch (e) {
          controller.error(e);
        }
      },
    });
    return new NextResponse(body, { headers: head.headers });
  }
  return respond(data, session, success);
}
async function respond(
  data: z.infer<typeof body>,
  session: string,
  success: (data: unknown) => NextResponse,
  preview?: (options: Guide["options"]) => void,
) {
  try {
    // Read-only previews do not create or overwrite a guest identity.
    if (data.action === "browse") return reply(await browseCatalog(monid));
    if (data.action === "usage")
      return reply({ available: await sharedAvailable() });
    if (data.action === "guide") {
      const parent = data.origin
        ? await runs.parent(session, data.origin.parent, data.origin.row)
        : undefined;
      if (parent)
        return success(
          dataGuide(data.query, await guide(data.query, data.budget, parent)),
        );
      return success(await searchTools(data.query, data.budget, preview));
    }
    if (data.action === "list") return success(await listApps(session));
    if (data.action === "save") return success(await saveApp(session, data));
    if (data.action === "open")
      return success(await openApp(session, data.ref));
    if (data.action === "delete")
      return success(await deleteApp(session, data.ref));
    if (data.action === "rerun")
      return success(await funded(await rerun(session, data.ref, data.input)));
    if (data.action === "view") {
      const p = readView(data.token, session);
      const view = await compose(data.goal, p, null, undefined, data.previous);
      if (view.adapted)
        throw new Problem(
          "Couldn’t validate a new layout. Your current view is unchanged.",
        );
      return reply(view);
    }
    if (data.action === "handoff") {
      const { ticket: parent, result } = await runs.completed(
        session,
        data.parent,
      );
      const library = await continuationLibrary(
        session,
        parent.id,
        parent.step,
        data.saved,
      );
      const ticket = await handoffTicket(
        parent,
        result.assets?.[data.transfer.index],
        data.transfer,
        data.selection,
        data.goal,
        data.budget,
        monid,
      );
      return success(
        await funded(await bindDraft(session, { ...ticket, library })),
      );
    }
    if (data.action === "next") {
      const quote = await continueFrom(
        session,
        data.parent,
        data.row,
        data.goal,
        data.budget,
        data.saved,
        data.selection,
      );
      return success(
        await funded(
          data.saved && quote.token
            ? await bindDraft(session, verify(quote.token, session))
            : quote,
        ),
      );
    }
    if (data.action === "status")
      return reply(await runs.run(session, data.id));
    if (data.action === "links") {
      const { ticket, result } = await runs.completed(session, data.id);
      if (!ticket.studio || !result.receiptId || !result.assets?.length)
        throw new Problem("No file to refresh.");
      const run = z
        .object({
          status: z.literal("COMPLETED"),
          runId: z.literal(result.receiptId),
          output: z.unknown(),
        })
        .parse(
          await (ticket.studio.readOnly ? monid : studioTransport)(
            "runs/" + encodeURIComponent(result.receiptId),
            undefined,
          ),
        );
      const files = assets(run.output);
      if (!files.length)
        throw new Problem(
          "The provider no longer has this result. Run again with new inputs.",
        );
      return reply({ assets: files });
    }
    if (data.action === "restore")
      return reply((await runs.completed(session, data.id)).result);
    if (data.action === "approve") {
      const ticket = verify(data.token, session);
      if (ticket.price > 0 && data.approvedPrice !== ticket.price)
        throw new Problem("Approve the exact current price first.");
      return success(await runs.run(session, ticket.id, ticket));
    }
    if (!data.selection) {
      const tools = await searchTools(data.goal, data.budget, preview).catch(
        () => undefined,
      );
      if (tools?.options.length)
        return success({
          tools,
          query: catalogQuery(data.goal),
          ...(tools.unverified ? { guided: true } : {}),
        });
    }
    const quote = await funded(
      await plan(
        data.goal,
        session,
        data.budget,
        undefined,
        undefined,
        data.selection,
      ),
    );
    if (data.selection) return success(quote);
    // A planner retry may find a single public lookup with prefilled inputs.
    // Keep its signed quote behind the same explicit choice as catalog results.
    return success({
      query: quote.discovery,
      tools: {
        choose: true,
        options: [
          {
            key: quote.id,
            provider: quote.provider,
            name: quote.source,
            summary: quote.reason,
            price: quote.price,
            parameters: quote.parameters ?? [],
            prepared: quote,
          },
        ],
      },
    });
  } catch (error) {
    if (error instanceof GatewayUnavailable || error instanceof RateLimited) {
      // Preserve the task and show live candidates directly during model outages.
      if (data.action === "plan" && !data.selection) {
        const query = catalogQuery(data.goal);
        const tools = await guide(query, data.budget).catch(() => undefined);
        if (tools?.options.length)
          return success({
            guided: true,
            query,
            tools: { ...dataGuide(query, tools), unverified: true },
          });
      }
      return reply({ error: error.message, guided: true }, 503);
    }
    if (error instanceof PollInterrupted || error instanceof Unconfirmed)
      return reply({ error: error.message, retryable: true }, 503);
    if (error instanceof Problem) return reply({ error: error.message }, 422);
    return reply(
      { error: "The connection or response was interrupted. Please retry." },
      502,
    );
  }
}
