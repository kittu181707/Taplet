import type { Asset } from "@/lib/studio";
import { sourceText } from "./contracts";

const extensions: Record<string, Asset["kind"]> = {
  mp3: "audio",
  wav: "audio",
  ogg: "audio",
  m4a: "audio",
  flac: "audio",
  mp4: "video",
  mov: "video",
  webm: "video",
  jpg: "image",
  jpeg: "image",
  png: "image",
  webp: "image",
  gif: "image",
  pdf: "document",
  zip: "document",
  csv: "document",
  txt: "document",
  md: "document",
  docx: "document",
  xlsx: "document",
  pptx: "document",
  srt: "document",
  aac: "audio",
  opus: "audio",
  avif: "image",
};
function mediaKind(mime: string): Asset["kind"] | undefined {
  if (mime.startsWith("audio/")) return "audio";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("image/")) return "image";
}
export function assets(raw: unknown): Asset[] {
  const items: Asset[] = [];
  const seen = new Set<string>();
  function walk(
    v: unknown,
    key = "",
    parent: Record<string, unknown> = {},
    depth = 0,
  ) {
    if (depth > 7 || items.length >= 20) return;
    if (typeof v === "string") {
      const mime = String(
        parent.content_type ?? parent.mime_type ?? parent.mimeType ?? "",
      ).split(";")[0];
      const ext = v.startsWith("https://")
        ? URL.parse(v)?.pathname.split(".").pop()?.toLowerCase()
        : "";
      const media =
        mediaKind(mime) ??
        (ext ? extensions[ext] : undefined) ??
        /(audio|video|image)/i
          .exec(key.split(".").pop()!)?.[1]
          ?.toLowerCase() ??
        /(audio|video|image)/i.exec(key)?.[1]?.toLowerCase();
      const kind =
        (media as Asset["kind"]) || (ext && extensions[ext]) || "document";
      if (
        v.startsWith("https://") &&
        (/download|audio|video|image|file|output|result|url|link/i.test(key) ||
          !depth)
      ) {
        const u = URL.parse(v);
        if (
          !u ||
          u.username ||
          u.password ||
          u.port ||
          !u.hostname.includes(".") ||
          /(?:\.local|\.internal|\.localhost|\.\d+|\.)$/i.test(u.hostname) ||
          seen.has(v) ||
          v.length > 8192
        )
          return;
        if (
          kind === "document" &&
          !/download|file|output|result/i.test(key) &&
          !extensions[ext ?? ""] &&
          mime.trim().toLowerCase() !== "application/pdf"
        )
          return;
        seen.add(v);
        items.push({
          kind,
          url: v,
          mime,
          expires:
            typeof parent.expires_at === "string"
              ? parent.expires_at
              : undefined,
        });
        return;
      }
      if (
        /base64|b64_json/i.test(key) &&
        v.length >= 12 &&
        /^[A-Za-z0-9+/]+=*$/.test(v)
      ) {
        const type = /^(audio|image|video)\/[a-z0-9.+-]+$/i.test(mime)
          ? mime
          : v.startsWith("iVBOR")
            ? "image/png"
            : v.startsWith("/9j/")
              ? "image/jpeg"
              : v.startsWith("UklG")
                ? "audio/wav"
                : kind === "audio"
                  ? "audio/mpeg"
                  : kind === "video"
                    ? "video/mp4"
                    : "application/octet-stream";
        items.push({
          kind: mediaKind(type) ?? kind,
          url: "data:" + type + ";base64," + v,
          mime: type,
        });
        return;
      }
      if (
        (!depth ||
          /(?:^|\.)(?:transcript|text|content|translation|translated_text|markdown|output_text)$/i.test(
            key,
          )) &&
        v.trim() &&
        !seen.has(v)
      ) {
        seen.add(v);
        items.push({ kind: "text", text: v });
      }
    } else if (Array.isArray(v)) {
      for (const item of v.slice(0, 20)) walk(item, key, parent, depth + 1);
    } else if (v && typeof v === "object") {
      const object = v as Record<string, unknown>;
      for (const [k, item] of Object.entries(object))
        walk(item, key ? key + "." + k : k, object, depth + 1);
    }
  }
  const text = sourceText(raw);
  if (text) walk(JSON.parse(text));
  return items;
}
