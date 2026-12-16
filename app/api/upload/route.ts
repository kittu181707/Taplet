import { partSize, uploadLimit } from "@/lib/upload";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { trustedOrigin } from "@/server/access";
import { stage, receipt, verifiedParts, assemble } from "@/server/upload";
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
  "text/markdown": "md",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
    "docx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation":
    "pptx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "audio/opus": "opus",
  "audio/x-m4a": "m4a",
  "image/avif": "avif",
};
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
  const bytes = Number(req.headers.get("content-length"));
  if (!Number.isSafeInteger(bytes) || bytes < 1 || bytes > partSize)
    return reply({ error: "Use the file picker to upload large files." }, 413);
  const group = req.headers.get("x-upload-group");
  const index = req.headers.get("x-upload-part");
  const owner = cookie.split(".")[0];
  if (group !== null || index !== null) {
    if (!group || !z.uuid().safeParse(group).success || index === null)
      return reply({ error: "Invalid upload." }, 400);
    if (index === "finish") {
      let parts;
      try {
        if (type !== "application/json" || bytes > 100000) throw Error();
        parts = verifiedParts(owner, group, await req.json());
      } catch {
        return reply(
          { error: "Upload expired or incomplete. Please reattach the file." },
          400,
        );
      }
      try {
        const mime = parts[0].type;
        return reply({
          url: await stage(await assemble(parts), mime, formats[mime]),
        });
      } catch {
        return reply(
          { error: "Could not assemble the file. Try a hosted HTTPS link." },
          502,
        );
      }
    }
    if (!/^\d+$/.test(index) || Number(index) >= uploadLimit / partSize)
      return reply({ error: "Invalid upload part." }, 400);
  }
  const extension = Object.hasOwn(formats, type) ? formats[type] : undefined;
  if (!extension)
    return reply(
      { error: "Unsupported file type. Use a public HTTPS link instead." },
      415,
    );
  try {
    const data = await req.arrayBuffer();
    if (data.byteLength !== bytes) throw Error();
    const url = await stage(data, type, extension);
    if (group)
      return reply({
        receipt: receipt(owner, {
          group,
          index: Number(index),
          size: bytes,
          url,
          type,
          expires: Date.now() + 1800000,
        }),
      });
    return reply({ url });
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
