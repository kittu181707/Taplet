import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync, gunzipSync } from "node:zlib";
import { get, put, BlobPreconditionFailedError } from "@vercel/blob";
import { Problem } from "./contracts";

type Snapshot = { etag: string; data: Buffer };
export interface Snapshots {
  read(): Promise<Snapshot | null>;
  replace(data: Buffer, etag?: string): Promise<boolean>;
}

export function writeTag(value: string) {
  const etag = value.replace(/^W\//, "");
  if (!etag) throw Error("Storage returned no version");
  return etag;
}
function privateStore(): Snapshots {
  const key = "workspace/" + process.env.VERCEL_ENV + "/v1.sqlite.gz";
  return {
    async read() {
      const item = await get(key, { access: "private", useCache: false });
      if (!item) return null;
      if (item.statusCode !== 200) throw Error("Storage read failed");
      // A compressed download may carry W/"digest" while Blob writes
      // require the stored object's quoted tag. Keep the exact digest.
      const etag = writeTag(item.blob.etag);
      return {
        etag,
        data: Buffer.from(await new Response(item.stream).arrayBuffer()),
      };
    },
    async replace(data, etag) {
      try {
        await put(key, data, {
          access: "private",
          contentType: "application/octet-stream",
          addRandomSuffix: false,
          allowOverwrite: !!etag,
          ifMatch: etag,
        });
        return true;
      } catch (error) {
        if (error instanceof BlobPreconditionFailedError) return false;
        if (!etag && (await this.read())) return false;
        throw error;
      }
    },
  };
}

// Small, low-traffic judging deployment. Only retry synchronous SQLite
// transactions on a write conflict. External calls must stay outside.
export async function snapshot<T>(
  work: (dir: string) => T,
  store: Snapshots = privateStore(),
): Promise<T> {
  for (let i = 0; i < 8; i++) {
    const current = await store.read();
    const dir = mkdtempSync(join(tmpdir(), "burn-"));
    const path = join(dir, "workspace.sqlite");
    try {
      const before = current ? gunzipSync(current.data) : null;
      if (before) writeFileSync(path, before, { mode: 0o600 });
      const result = work(dir);
      if (result instanceof Promise)
        throw Error("Snapshot callbacks must be synchronous.");
      const after = readFileSync(path);
      if (
        before?.equals(after) ||
        (await store.replace(gzipSync(after), current?.etag))
      )
        return result;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    await new Promise((resolve) =>
      setTimeout(resolve, 30 + Math.random() * 100),
    );
  }
  throw new Problem("Other sessions are updating the workspace. Please retry.");
}
