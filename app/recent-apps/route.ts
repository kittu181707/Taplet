import type { NextRequest } from "next/server";
import { recentApps } from "@/server/library";
import { guest } from "@/server/store";

export async function GET(request: NextRequest) {
  const cookie = request.cookies.get("burn-session")?.value;
  const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
  if (!cookie) return Response.json([], { headers });
  try {
    return Response.json(await recentApps(guest(cookie).owner), { headers });
  } catch {
    return Response.json([], { headers, status: 503 });
  }
}
