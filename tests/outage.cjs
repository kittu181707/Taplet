// Loaded only into the isolated browser test server. All Monid requests
// pass through to the real service, with a zero-price assertion on execution.
const live = globalThis.fetch;
let n = 0;
globalThis.fetch = (url, init) => {
  const u = new URL(url.url ?? url);
  if (
    [
      "api.thesys.dev",
      "api.tokenfactory.nebius.com",
      "generativelanguage.googleapis.com",
      "api.groq.com",
    ].includes(u.host)
  ) {
    console.log("Simulated 429 request", ++n);
    return Promise.resolve(
      new Response(null, { status: 429, headers: { "Retry-After": "180" } }),
    );
  }
  if (
    u.host === "api.monid.ai" &&
    u.pathname.endsWith("/run") &&
    JSON.parse(init.body).maxCost !== 0
  )
    throw Error("Only free submissions allowed");
  return live(url, init);
};
