import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { plan, execute, verify } from "@/server/engine";
import { Problem } from "@/server/contracts";

export const runtime = "nodejs";
const body = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("plan"),
      goal: z.string().trim().min(3).max(500),
      budget: z
        .union([z.literal(0), z.literal(0.01), z.literal(0.05)])
        .default(0),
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
    if (data.action === "approve")
      return reply(await execute(verify(data.token, session)));
    const response = reply(await plan(data.goal, session, data.budget));
    response.cookies.set("burn-session", session, {
      httpOnly: true,
      sameSite: "strict",
      path: "/",
      maxAge: 3600,
    });
    return response;
  } catch (error) {
    if (error instanceof Problem) return reply({ error: error.message }, 422);
    return reply(
      { error: "The connection or response was interrupted. Please retry." },
      502,
    );
  }
}
