import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { trustedOrigin } from "@/server/access";
import { studioTransport } from "@/server/engine";
import { guest } from "@/server/store";
export const runtime = "nodejs";
export const maxDuration = 120;

const formats: Record<string, string> = {
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/wave": "wav",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/ogg": "ogg",
  "audio/flac": "flac",
  "audio/webm": "webm",
  "audio/aac": "aac",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/tiff": "tiff",
  "application/pdf": "pdf",
  "text/plain": "txt",
  "text/csv": "csv",
};
const link = z
  .string()
  .url()
  .refine((s) => {
    const u = new URL(s);
    return u.origin === "https://sfs.monid.ai" && !u.username && !u.password;
  });
async function storage(endpoint: string, body: object) {
  const res = await studioTransport(
    "run",
    { provider: "sfs", endpoint, input: { body }, maxCost: 0 },
    randomUUID(),
  );
  return z
    .object({
      status: z.literal("COMPLETED"),
      output: z.record(z.string(), z.unknown()),
    })
    .parse(res).output;
}
export async function POST(req: NextRequest) {
  const reply = (body: object, status = 200) =>
    NextResponse.json(body, {
      status,
      headers: { "Cache-Control": "private, no-store" },
    });
  const cookie = req.cookies.get("burn-session")?.value;
  if (
    !trustedOrigin(req.headers.get("host"), req.headers.get("origin")) ||
    !cookie ||
    guest(cookie).owner !== cookie.split(".")[0]
  )
    return reply({ error: "Reopen the tool before uploading." }, 403);
  const type =
    req.headers.get("content-type")?.split(";")[0].toLowerCase() ?? "";
  const extension = formats[type];
  if (!extension)
    return reply(
      { error: "Unsupported file type. Use a public HTTPS link instead." },
      415,
    );
  const size = Number(req.headers.get("content-length"));
  if (!Number.isSafeInteger(size) || size < 1 || size > 4000000)
    return reply(
      { error: "Choose a file up to 4 MB or paste a hosted HTTPS link." },
      413,
    );
  try {
    const bytes = await req.arrayBuffer();
    if (bytes.byteLength !== size) throw Error();
    // The caller never supplies a storage path or a PUT destination.
    const path = "inputs/" + randomUUID() + "." + extension;
    const upload = await storage("/put", { path, sizeBytes: size, ttl: "1h" });
    const response = await fetch(link.parse(upload.uploadUrl), {
      method: "PUT",
      redirect: "error",
      headers: { "content-type": type },
      body: bytes,
      signal: AbortSignal.timeout(40000),
    });
    if (!response.ok) throw Error();
    const file = await storage("/cat", { path, ttl: "1h", extension: true });
    return reply({ url: link.parse(file.url) });
  } catch {
    return reply(
      {
        error:
          "Monid could not stage this file. Try again or use an HTTPS link.",
      },
      502,
    );
  }
}
