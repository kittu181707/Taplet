// Each HTTP request stays small enough for the serverless ingress.
// Larger files are assembled from short-lived, owner-bound Monid objects.
export const partSize = 4_000_000;
export const uploadLimit = 40_000_000;
export async function stageFile(
  file: Blob,
  signal?: AbortSignal,
  progress?: (done: number, total: number) => void,
): Promise<string> {
  if (!file.size || file.size > uploadLimit)
    throw Error(
      "Choose a file up to " + uploadLimit / 1e6 + " MB or use a hosted link.",
    );
  async function send(body: Blob, headers: Record<string, string> = {}) {
    const res = await fetch("/api/upload", {
      method: "POST",
      body,
      signal,
      headers,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok)
      throw Error(data.error || "Upload interrupted. Please try again.");
    return data;
  }
  if (file.size <= partSize) {
    const { url } = await send(file);
    if (!url) throw Error("No upload link was returned.");
    return url;
  }
  const group = crypto.randomUUID();
  const receipts: string[] = [];
  let next = 0,
    done = 0;
  async function worker() {
    while (next * partSize < file.size) {
      const index = next++;
      const bytes = file.slice(
        index * partSize,
        (index + 1) * partSize,
        file.type,
      );
      const { receipt } = await send(bytes, {
        "x-upload-group": group,
        "x-upload-part": String(index),
      });
      if (!receipt) throw Error("Upload interrupted. Reattach the file.");
      receipts[index] = receipt;
      done += bytes.size;
      progress?.(done, file.size);
    }
  }
  await Promise.all([worker(), worker()]);
  const { url } = await send(
    new Blob([JSON.stringify({ receipts })], { type: "application/json" }),
    { "x-upload-group": group, "x-upload-part": "finish" },
  );
  if (!url) throw Error("The file could not be assembled.");
  return url;
}
