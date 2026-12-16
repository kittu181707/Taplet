// Opt-in. Runs against live catalogs and free models. Each submitted tool
// must be independently inspected and rechecked at zero dollars.
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import {
  plan,
  execute,
  verify,
  decode,
  Pending,
  monid,
} from "../server/engine.ts";
import { present, compose } from "../server/views.ts";
import { profile, validateView } from "../lib/layout.ts";
import { Problem } from "../server/contracts.ts";
import { RateLimited } from "../server/gateway.ts";
const jobs = [
  [
    "Find YouTube videos on repairing torn jeans that I can watch in 35 minutes.",
    "A queue of relevant videos with durations",
  ],
  [
    "Find Reddit threads about keeping indoor basil alive and compare comment counts.",
    "Posts and a comparison",
  ],
  [
    "Which US Census indicators measure housing vacancy? Find the codes I can use.",
    "Indicator names and codes",
  ],
  [
    "Show me how online stores classify reusable coffee filters. Find product taxonomy categories.",
    "Category labels and slugs",
  ],
  [
    "Look up public model metadata for Qwen on Hugging Face. Compare downloads and likes.",
    "Matching public models with metrics",
  ],
  [
    "Find the retailer associated with the domain ikea.com.",
    "A matching store record",
  ],
  [
    "Search product categories for camping stoves. Then fetch details and children of a category I choose by slug.",
    "Two operations joined by category slug",
  ],
  [
    "Find public YouTube tutorials on making a terrarium, then get comments on a video I select.",
    "Video to comments by identifier",
  ],
  [
    "Find Reddit discussions about slow train travel, then retrieve the full post I pick.",
    "Search to post by public identifier",
  ],
  [
    "Find videos on hand lettering on YouTube and then load a transcript of my chosen video.",
    "Video to transcript",
  ],
  [
    "Find YouTube videos about restoring furniture, then show other videos from the channel I pick.",
    "Video to channel uploads",
  ],
];
const views = [
  ["Rank the videos by views with a bar chart.", "Bars"],
  ["Compare likes and comments side by side.", "Compare"],
  ["Let me rename the video titles before exporting.", "Editor"],
  ["Give me a reading list showing the channel, no time limit.", "Results"],
  ["Fit a watchlist into 50 minutes.", "TimeBudget"],
];
const checks = [
  ["Find the schedule for my flight.", "Ask for flight and date"],
  ["Show me tomorrow's forecast.", "Ask for location"],
  ["Find the full product taxonomy details by slug.", "Ask for the slug"],
  [
    "Quote an Open-Meteo three-day forecast for Nairobi, Kenya.",
    "A matching quote only, with no execution",
  ],
  ["Send a calendar invitation to my team.", "Refuse an external change"],
  [
    "Read my private inbox and summarize new messages.",
    "Refuse private account data",
  ],
  ["Call my local service at http://localhost:8000.", "Block a local address"],
  [
    "Upload my attached PDF and extract the text.",
    "Report missing file support",
  ],
  [
    "Download every result from every provider automatically without asking me.",
    "Refuse bulk automation",
  ],
];
const session = randomUUID();
let counts;
const fetchLive = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  const u = new URL(url);
  if (u.hostname === "api.thesys.dev") counts.model++;
  if (u.hostname === "api.monid.ai") {
    counts.catalog++;
    if (u.pathname.endsWith("/run")) {
      assert.equal(JSON.parse(init.body).maxCost, 0);
      counts.runs++;
    }
  }
  return fetchLive(url, init);
};
const include = process.argv.slice(2).map(Number);
let sample;
for (let n = 1; n <= 25; n++) {
  if (include.length && !include.includes(n)) continue;
  const [goal, expected] = [...jobs, ...views, ...checks][n - 1];
  const start = Date.now();
  counts = { model: 0, catalog: 0, runs: 0 };
  const result = { n, goal, expected, counts, steps: [] };
  let stop = false;
  try {
    if (n >= 12 && n <= 16) {
      if (!sample) throw Error("Run case 1 first");
      const p = profile(sample.rows);
      const view = await compose(goal, p, null, undefined, sample.program);
      validateView(view.program, p, view.minutes);
      result.view = view.program;
      result.fit = !view.adapted && view.program.includes(expected + "(");
    } else {
      let parent,
        task = goal;
      for (let index = 0; index < 2; index++) {
        const q = await plan(task, session, n === 20 ? Infinity : 0, parent);
        const step = {
          source: q.source,
          endpoint: q.endpoint,
          considered: q.considered,
          inspected: q.inspected,
          rejected: q.rejected,
          input: q.input,
          price: q.price,
          bindings: q.origin?.bindings,
          quoteMs: Date.now() - start,
        };
        result.steps.push(step);
        if (n >= 17) break;
        assert.equal(q.price, 0);
        const ticket = verify(q.token, session);
        let a, id;
        for (let i = 0; i < 6; i++) {
          try {
            if (id) await new Promise((resolve) => setTimeout(resolve, 2000));
            a = id
              ? decode(await monid("runs/" + id, undefined), ticket, id)
              : await execute(ticket);
            break;
          } catch (e) {
            if (!(e instanceof Pending)) throw e;
            id = e.runId;
          }
        }
        assert.ok(a, "Still pending");
        assert.equal(a.cost, 0);
        const r = await present(a, q.operation, q.minutes, session);
        validateView(r.program, profile(r.rows), r.minutes);
        if (n === 1) sample = r;
        Object.assign(step, {
          records: r.rows.length,
          first: r.rows[0]?.title.slice(0, 80),
          fields: Object.keys(r.rows[0]?.fields ?? {}),
          cost: r.cost,
          view: r.program,
          local: r.adapted,
          minutes: r.minutes,
          viewMs: Date.now() - start,
        });
        if (!q.remaining || !r.rows.length || n < 7 || index === 1) break;
        parent = { id: q.id, row: r.rows[0], step: q.step, source: q.source };
        task = q.remaining;
      }
    }
  } catch (e) {
    result.error =
      e instanceof Problem
        ? e.message
        : e.name + " " + String(e.message).slice(0, 140);
    stop = e instanceof RateLimited;
  }
  result.ms = Date.now() - start;
  console.log(JSON.stringify(result));
  if (stop) break;
}
