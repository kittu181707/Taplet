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
import { plan, verify, guide } from "@/server/engine";
import { values } from "@/server/schema";
import { GatewayUnavailable, RateLimited } from "@/server/gateway";
import { runs, continueFrom, PollInterrupted } from "@/server/runs";
import { compose, readView } from "@/server/views";
import { funded, Unconfirmed } from "@/server/billing";
import { Problem } from "@/server/contracts";
import { deployed, hasAccess, trustedOrigin } from "@/server/access";
import type { Quote } from "@/lib/workspace";

export const runtime = "nodejs";
export const maxDuration = 300;
const budget = z
  .enum(["free", "all"])
  .default("all")
  .transform((mode) => (mode === "free" ? 0 : Infinity));
const query = z.string().trim().min(2).max(120);
const selection = z
  .object({ query, key: z.string().regex(/^[a-f0-9]{64}$/), input: values })
  .strict()
  .optional();
const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("access"), pass: z.string().max(100) }).strict(),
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
      token: z.string().max(26000),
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
  if (!length || length > 512000)
    return reply({ error: "Please shorten the request." }, 400);
  const data = body.safeParse(await request.json().catch(() => null)).data;
  if (!data)
    return reply(
      { error: "Enter a short public task or renew your plan." },
      400,
    );
  const identity = guest(request.cookies.get("burn-session")?.value);
  const session = identity.owner;
  const sponsored = hasAccess(request.cookies.get("burn-access")?.value);
  async function quoteForGuest(q: Quote) {
    if (q.price > 0 && !sponsored)
      return {
        ...q,
        token: "",
        funding: {
          unavailable:
            "Paid runs require the private judge link. You can switch to free tools.",
        },
      };
    return funded(q);
  }
  function success(data: unknown) {
    const response = reply(data);
    response.cookies.set("burn-session", identity.cookie, {
      httpOnly: true,
      secure: deployed(),
      sameSite: "strict",
      path: "/",
      maxAge: identity.maxAge,
    });
    return response;
  }
  try {
    if (data.action === "access") {
      if (!deployed() || !hasAccess(data.pass))
        return reply(
          { error: "The judge link is invalid. Free tools remain available." },
          403,
        );
      const response = success({ ok: true });
      response.cookies.set("burn-access", data.pass, {
        secure: true,
        httpOnly: true,
        sameSite: "strict",
        path: "/",
        maxAge: identity.maxAge,
      });
      return response;
    }
    if (data.action === "guide") {
      const parent = data.origin
        ? await runs.parent(session, data.origin.parent, data.origin.row)
        : undefined;
      return success(await guide(data.query, data.budget, parent));
    }
    if (data.action === "list") return success(await listApps(session));
    if (data.action === "save") return success(await saveApp(session, data));
    if (data.action === "open")
      return success(await openApp(session, data.ref));
    if (data.action === "delete")
      return success(await deleteApp(session, data.ref));
    if (data.action === "rerun")
      return success(
        await quoteForGuest(await rerun(session, data.ref, data.input)),
      );
    if (data.action === "view") {
      const p = readView(data.token, session);
      const view = await compose(data.goal, p, null, undefined, data.previous);
      if (view.adapted)
        throw new Problem(
          "Couldn’t validate a new layout. Your current view is unchanged.",
        );
      return reply(view);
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
        await quoteForGuest(
          data.saved && quote.token
            ? await bindDraft(session, verify(quote.token, session))
            : quote,
        ),
      );
    }
    if (data.action === "status")
      return reply(await runs.run(session, data.id));
    if (data.action === "restore")
      return reply((await runs.completed(session, data.id)).result);
    if (data.action === "approve") {
      const ticket = verify(data.token, session);
      if (ticket.price > 0 && !sponsored)
        return reply(
          { error: "Open your judge link to approve a paid step." },
          403,
        );
      if (ticket.price > 0 && data.approvedPrice !== ticket.price)
        throw new Problem("Approve the exact current price first.");
      return success(await runs.run(session, ticket.id, ticket));
    }
    return success(
      await quoteForGuest(
        await plan(
          data.goal,
          session,
          data.budget,
          undefined,
          undefined,
          data.selection,
        ),
      ),
    );
  } catch (error) {
    if (error instanceof GatewayUnavailable || error instanceof RateLimited)
      return reply({ error: error.message, guided: true }, 503);
    if (error instanceof PollInterrupted || error instanceof Unconfirmed)
      return reply({ error: error.message, retryable: true }, 503);
    if (error instanceof Problem) return reply({ error: error.message }, 422);
    return reply(
      { error: "The connection or response was interrupted. Please retry." },
      502,
    );
  }
}
