// Monid's promoted catalog can be ahead of the semantic search index.
// Listings supply candidates only. Inspect is authoritative for schema and price.
type Listing = {
  endpoint: string;
  displayName: string;
  displayDescription: string;
};
const origin = "https://monid.ai";
async function page(path: string) {
  const response = await fetch(origin + path, {
    signal: AbortSignal.timeout(3500),
    redirect: "error",
    cache: "no-store",
  });
  if (!response.ok) throw Error("Catalog unavailable");
  return (await response.text()).slice(0, 600000);
}
export function listings(html: string): Listing[] {
  const out: Listing[] = [];
  for (const [, name, endpoint, hint] of html.matchAll(
    />([^<>]{1,120})<code[^>]*>(\/free\/[a-z0-9-]+\/[a-z0-9-]+)([^<>]{0,200})<\/code>/gi,
  )) {
    out.push({
      endpoint,
      displayName: name.trim(),
      displayDescription: hint.trim(),
    });
  }
  return out;
}
async function refresh() {
  const home = await page("/");
  const paths = [
    ...new Set(
      Array.from(
        home.matchAll(/href="(\/lp\/free-[a-z-]+-api)"/g),
        (m) => m[1],
      ),
    ),
  ].slice(0, 6);
  return (
    await Promise.all(
      paths.map((p) =>
        page(p)
          .then(listings)
          .catch(() => []),
      ),
    )
  ).flat();
}
let cache: { expires: number; data: Promise<Listing[]> } | undefined;
export async function supplements(query: string) {
  if (!cache || cache.expires < Date.now()) {
    cache = { expires: Date.now() + 900000, data: refresh().catch(() => []) };
  }
  return matches(query, await cache.data);
}
export function matches(query: string, offers: Listing[]) {
  const tokens = (s: string) => new Set(s.toLowerCase().match(/[a-z0-9]{3,}/g));
  const words = tokens(query);
  return offers
    .map((o) => {
      const terms = tokens(
        o.endpoint + " " + o.displayName + " " + o.displayDescription,
      );
      const score = [...words].filter(
        (w) =>
          terms.has(w) &&
          ![
            "free",
            "api",
            "search",
            "find",
            "list",
            "get",
            "public",
            "for",
            "the",
            "and",
            "with",
            "from",
          ].includes(w),
      ).length;
      return { ...o, score, provider: "sft", listing: true };
    })
    .filter((o) => o.score > 0)
    .sort((a, b) => b.score - a.score);
}
// Limit the additional catalog to public read operations under Monid's free provider.
export function publicOffer(t: { provider: string; endpoint: string }) {
  return (
    t.provider === "sft" &&
    /^\/free\/[a-z0-9-]+\/(?:search(?:-by-description)?|enrich|user|profile|posts|videos?|comments|transcript|channel(?:-videos)?|subreddit-posts|post|reels|replies|followers)$/.test(
      t.endpoint,
    )
  );
}
