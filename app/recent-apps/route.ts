import type { NextRequest } from "next/server";
import { homeApps, recentApps } from "@/server/library";
import { guest } from "@/server/store";

export async function GET(request: NextRequest) {
  const cookie = request.cookies.get("burn-session")?.value;
  const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
  try {
    if (request.nextUrl.searchParams.get("scope") === "home") {
      return Response.json(
        await homeApps(cookie ? guest(cookie).owner : undefined),
        { headers },
      );
    }
    if (!cookie) return Response.json([], { headers });
    return Response.json(await recentApps(guest(cookie).owner), { headers });
  } catch {
    return Response.json([], { headers, status: 503 });
  }
}
