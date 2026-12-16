import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { deployed, deploymentSecret } from "./access";
import { partSize, uploadLimit } from "@/lib/upload";
import { studioTransport } from "./engine";

const link = z
  .string()
  .url()
  .refine((s) => {
    const u = new URL(s);
    return u.origin === "https://sfs.monid.ai" && !u.username && !u.password;
  });
const part = z.object({
  group: z.uuid(),
  index: z
    .number()
    .int()
    .nonnegative()
    .lt(uploadLimit / partSize),
  size: z.number().int().positive().max(partSize),
  url: link,
  type: z.string(),
  expires: z.number(),
});
type Part = z.infer<typeof part>;

function signature(owner: string, payload: string) {
  const key = deployed() ? deploymentSecret() : process.env.MONID_API_KEY;
  if (!key) throw Error("Missing secret");
  return createHmac("sha256", key)
    .update("upload-v1/" + owner + "/" + payload)
    .digest();
}
export function receipt(owner: string, chunk: Part) {
  const raw = Buffer.from(JSON.stringify(part.parse(chunk))).toString(
    "base64url",
  );
  return raw + "." + signature(owner, raw).toString("base64url");
}
export function verifiedParts(owner: string, group: string, body: unknown) {
  const receipts = z
    .object({
      receipts: z
        .array(z.string().max(8192))
        .min(2)
        .max(uploadLimit / partSize),
    })
    .parse(body).receipts;
  const parts: Part[] = [];
  for (const token of receipts) {
    const [raw, sig, extra] = token.split(".");
    const mac = signature(owner, raw);
    const actual = Buffer.from(sig ?? "", "base64url");
    if (
      extra !== undefined ||
      mac.length !== actual.length ||
      !timingSafeEqual(actual, mac)
    )
      throw Error("Invalid part receipt");
    const entry = part.parse(
      JSON.parse(Buffer.from(raw, "base64url").toString()),
    );
    if (
      entry.expires < Date.now() ||
      entry.group !== group ||
      entry.index !== parts.length ||
      (parts.length && entry.type !== parts[0].type) ||
      (entry.index !== receipts.length - 1 && entry.size !== partSize)
    )
      throw Error("Invalid upload sequence");
    parts.push(entry);
  }
  return parts;
}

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
export async function stage(
  bytes: ArrayBuffer,
  type: string,
  extension: string,
) {
  const path = "inputs/" + randomUUID() + "." + extension;
  const upload = await storage("/put", {
    path,
    sizeBytes: bytes.byteLength,
    ttl: "1h",
  });
  const response = await fetch(link.parse(upload.uploadUrl), {
    method: "PUT",
    redirect: "error",
    headers: { "content-type": type },
    body: bytes,
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok) throw Error("Could not stage file");
  const file = await storage("/cat", { path, ttl: "1h", extension: true });
  return link.parse(file.url);
}
export async function assemble(parts: Part[]) {
  const result = new ArrayBuffer(parts.reduce((n, p) => n + p.size, 0));
  const bytes = new Uint8Array(result);
  let next = 0;
  async function worker() {
    while (next < parts.length) {
      const item = parts[next++];
      const r = await fetch(item.url, {
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(30000),
      });
      if (!r.ok || !r.body) throw Error("Missing part");
      let size = 0;
      const reader = r.body.getReader();
      while (true) {
        const block = await reader.read();
        if (block.done) break;
        if (size + block.value.length > item.size) {
          await reader.cancel();
          throw Error("Oversized part");
        }
        bytes.set(block.value, item.index * partSize + size);
        size += block.value.length;
      }
      if (size !== item.size) throw Error("Incomplete part");
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  return result;
}
