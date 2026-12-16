import { createHash } from "node:crypto";
import { Problem } from "./contracts";

export class GatewayUnavailable extends Problem {}
export class RateLimited extends Problem {
  constructor(readonly until: number) {
    super(
      "OpenUI reached its rate limit. Choose a live tool or try automatic planning later.",
    );
  }
}

let until = 0;
export function throttled(header: string | null, now = Date.now()) {
  const reset =
    header && /^\d+$/.test(header)
      ? now + 1000 * Number(header)
      : Date.parse(header ?? "");
  until = Math.max(
    until,
    Number.isFinite(reset) && reset > now ? reset : now + 60000,
  );
  return new RateLimited(until);
}

// Share identical inference only. Catalogs, prices, bindings, approvals,
// tool runs and returned records never pass through this cache.
const inFlight = new Map<string, Promise<unknown>>();
const cache = new Map<string, { expires: number; value: unknown }>();
export async function inference<T>(
  prompt: string,
  data: unknown,
  ask: () => Promise<T>,
): Promise<T> {
  const key = createHash("sha256")
    .update(JSON.stringify([prompt, data]))
    .digest("hex");
  const now = Date.now();
  for (const [k, v] of cache) if (v.expires <= now) cache.delete(k);
  const hit = cache.get(key);
  if (hit) return structuredClone(hit.value) as T;
  const pending = inFlight.get(key);
  if (pending) return structuredClone(await pending) as T;
  if (now < until) throw new RateLimited(until);
  const request = ask();
  inFlight.set(key, request);
  try {
    const value = await request;
    if (cache.size >= 128) cache.delete(cache.keys().next().value!);
    cache.set(key, {
      value: structuredClone(value),
      expires: Date.now() + 600000,
    });
    return value;
  } finally {
    inFlight.delete(key);
  }
}
