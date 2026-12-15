import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { plan, verify } from "@/server/engine";
import { runs, continueFrom, PollInterrupted } from "@/server/runs";
import { compose, readView } from "@/server/views";
import { Problem } from "@/server/contracts";

export const runtime = "nodejs";
const budget = z
  .union([z.literal(0), z.literal(0.01), z.literal(0.05)])
  .default(0);
const body = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("next"),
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
      goal: z.string().trim().min(3).max(500),
      budget,
    })
    .strict(),
  z
    .object({ action: z.literal("approve"), token: z.string().max(26000) })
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
    !host ||
    !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ||
    request.headers.get("origin") !== "http://" + host ||
    !request.headers.get("content-type")?.startsWith("application/json")
  )
    return reply({ error: "Local preview only." }, 403);
  const length = Number(request.headers.get("content-length"));
  if (!length || length > 28000)
    return reply({ error: "Please shorten the request." }, 400);
  const data = body.safeParse(await request.json().catch(() => null)).data;
  if (!data)
    return reply(
      { error: "Enter a short public task or renew your plan." },
      400,
    );
  const session = request.cookies.get("burn-session")?.value || randomUUID();
  try {
    if (data.action === "view") {
      const p = readView(data.token, session);
      const view = await compose(data.goal, p, null, undefined, data.previous);
      if (view.adapted)
        throw new Problem(
          "Couldn’t validate a new layout. Your current view is unchanged.",
        );
      return reply(view);
    }
    if (data.action === "next")
      return reply(
        await continueFrom(
          session,
          data.parent,
          data.row,
          data.goal,
          data.budget,
        ),
      );
    if (data.action === "status")
      return reply(await runs.run(session, data.id));
    if (data.action === "restore")
      return reply((await runs.completed(session, data.id)).result);
    if (data.action === "approve") {
      const ticket = verify(data.token, session);
      return reply(await runs.run(session, ticket.id, ticket));
    }
    const response = reply(await plan(data.goal, session, data.budget));
    response.cookies.set("burn-session", session, {
      httpOnly: true,
      sameSite: "strict",
      path: "/",
      maxAge: 3600,
    });
    return response;
  } catch (error) {
    if (error instanceof PollInterrupted)
      return reply({ error: error.message, retryable: true }, 503);
    if (error instanceof Problem) return reply({ error: error.message }, 422);
    return reply(
      { error: "The connection or response was interrupted. Please retry." },
      502,
    );
  }
}
