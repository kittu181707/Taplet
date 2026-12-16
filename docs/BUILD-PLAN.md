# Burn the Subscription

**Build plan · 15 December 2026 · Application + Best Use of Monid**

> Describe a job. Get a small app you can use once or run again. See what a fresh run costs before you approve it.

Someone who needs a useful result tonight often ends up comparing tools, creating accounts, moving data between tabs and remembering to cancel a trial. Give them one workspace where they can finish the job, take the result away and keep the controls if they want to do it again.

**Decision** — Build one web application with a general execution engine and a library of interactive components. Monid determines which real operations are available and their cost. OpenUI composes the controls that let the person complete the task. The user can bring a new goal without us releasing a new page.

**Scope** — Accept open-ended requests. Promise execution only for tasks we can discover, validate, afford and perform with permission. Start with public, read-only information and local transformations. Decline an unsupported step plainly and preserve any useful work. No real user billing or recurring plan for the hackathon.

## 01 / The experience to prove

### A sixty-second story

“I have 20 minutes before a meeting. Find short Excel pivot table tutorials and build me a watchlist that fits.”

1. **Describe.** Enter a goal and choose all fixed prices or free tools only. Ask a question only if a required input is missing.
2. **Check.** Show a short proposal with the source, data sent, unit price, maximum supported tool spend and expected result. Open the evidence drawer to see which capabilities Monid found, why a candidate won and what was rejected. The user chooses **Build**.
3. **Work.** OpenUI assembles selectable results with durations, a running time total, a time slider and a reorderable queue. Exclude unknown durations from a guaranteed fit. Keep original links and label missing data. Let the user cut the limit to 12 minutes, pin a video and export the list without a new model or Monid call.
4. **Extend.** “Give me practice steps for this one.” For a permitted video, discover a caption source and inspect it. Show the new step for approval. If timestamps exist, generate a clickable timeline with editable practice steps tied to source segments. If captions are missing, keep the list and offer another selection.
5. **Reuse.** Save the controls and editable inputs as an app. Reopen the previous result at no cost or choose **Run with new inputs**. A different topic gets a new quote. A saved app never carries spending permission.

This is a test story. There is no tutorial-specific route, fixed endpoint or example result in the product. A judge should be able to replace the goal with a different task. The first contrasting test is a shortlist of workspaces in a named neighborhood. Use a comparison table, filters and a shortlist. Show location controls only with suitable data. Never infer Wi-Fi, quietness or opening hours from a rating.

### What earns points

| Target | What the judge should see | Evidence we collect |
| --- | --- | --- |
| Usefulness | Finish a job and leave with something usable. | A first-time user exports a correct result unaided. Count time, clicks, tab switches and retyping against their usual method. |
| Interface fit | A list becomes an editor as the task changes. Another goal produces a different set of interactions. | Screen recording of an unseen goal and a follow-up. Show a meaningful edit without typing. |
| UX polish | A coherent workspace with accessible controls, responsive layouts, progress, cancel, undo and recovery. | Keyboard, phone, empty data, slow network and partial failure checks. |
| Best Use of Monid | Discovery, inspection, a price-aware choice, execution and the actual cost are visible. | Show a real run and how switching to free tools changes the available plan. Keep credentials and private identifiers offscreen. |

The [Application criteria](https://www.burnthechat.com/#track-application) are equally weighted, each scored from 1 to 5. [Best Use of Monid](https://www.burnthechat.com/#panel-monid) is a separate $1,500 bonus. Select it and show the integration. Our evidence checklist is a design choice. The organizers do not publish a separate point breakdown for that bonus. Votes determine the separate Hottest Build award.

## 02 / Evidence before implementation

These were manual integration probes on 15 December. The web app has yet to be built.

| Checked | Observation | Design consequence |
| --- | --- | --- |
| Local setup | Private GitHub repo cloned. Thesys and Monid credentials are in ignored local configuration. Vercel account available. Nebius grant pending. | Start locally. No deployment, new paid account or Nebius dependency for the first chunk. |
| OpenUI Gateway | A free-model test returned a tool request for a synthetic tool definition. | Test the actual planner and rendered actions together. A function request alone proves neither. |
| Monid wallet | The authenticated wallet showed $1 available and $0 held. | Count only visible funds. The requested $10 grant is unconfirmed. |
| Live zero-cost run | Read-only discovery → inspection → run with `maxCost: 0` returned two videos. Reported cost was $0. Wallet remained $1. | Start with a real end-to-end run before building a dashboard. |
| Output shape | The response reported `resultCount = 1` while `output.videos` contained two entries. | Compute visible rows from the bound output array. Keep billing metadata separate. |
| Retrieval quality | A coworking query surfaced people lookup first. Receipt extraction surfaced product lookup. A more specific places search produced a viable candidate. | Decompose the goal, reformulate search and reject incompatible results. Never execute the first hit automatically. |
| Other capabilities | Inspection found a free caption endpoint with a required video field and a places endpoint quoted at $0.00015 per call with query parameters. Neither was run. | Test multiple input shapes. Treat endpoint availability, prices and output fields as changing facts. |

**Biggest unresolved risk** — Can the model repeatedly choose appropriate tools and generate useful OpenUI actions for unfamiliar requests? We will test that before spending time on an app gallery, branding or account management.

## 03 / System design

### One deployable app

Use Next.js App Router, TypeScript and React on Vercel. Node route handlers keep provider keys on the server. Start with a single process and an in-memory session for the local proof. Move state behind a transactional Postgres repository before exposing a shared deployment. Use private object storage only when files are enabled. Supabase is a candidate for both services, pending a check of the existing Vercel setup. No separate agent service is needed.

```text
Goal + optional constraints           Edits, selections, export
            │                                    │
            ▼                                    ▼
  OpenUI workspace  ◄── validated view + facts ── local state
            │                                    │
            └── named event + app revision ──────┘
                             │
                 Next.js server boundary
                             │
           goal → plan → safety & cost check → approval
                    ↑                 │
  OpenUI Gateway    │                 ▼
  plans and writes  │        reserve funds → run step
  OpenUI Lang       │                          │
                    └── Monid discover / inspect / run / status
                                               │
                  receipt + facts ◄── validate actual output
                          │
           persist app version, run, artifacts and events
                          │
               render updated OpenUI workspace
```

### Separation of responsibilities

| Module | Owns | Boundary |
| --- | --- | --- |
| `app/workspace` | Goal, app surface, run history, approval, receipt and export. | No provider credentials. The app stays usable during generation. |
| `lib/openui` | Zod component definitions, renderer, action registry, data bindings, layout rules. | Only reviewed components and typed actions. No generated JavaScript or arbitrary HTML. |
| `server/planner` | Goal decomposition, candidate comparison and proposed step graph via [OpenUI Gateway](https://www.openui.com/docs/gateway/api/chat-completions). | Can request discovery and inspection. No direct ability to spend. |
| `server/monid` | Official API calls, input validation, current prices, idempotency and run status. | Only server-issued capabilities from the current session. No generic HTTP proxy. |
| `server/policy` | Scope, ownership, data permissions, quotes, quotas, approval and reservations. | Deterministic checks on every run regardless of model instructions. |
| `server/runner` | Step ordering, durable progress, reconciliation, retries and partial success. | Each approved step has a stable identity across refreshes and network failures. |
| `server/artifacts` | Validate results into typed records with sources, transformations and exports. | Malformed or missing fields stay unknown. Raw results cannot change permissions. |
| `server/store` | Sessions, app versions, snapshots, claims on steps, receipts and retention. | Rows and files private to their owner. Public links require a separate redacted projection. |

### Contracts to lock first

- **App definition** — Versioned goal, editable input schema, tool requirements, local transformations, view definition, binding names and source rules. Save requirements and a last-known compatible choice. Store no secret, active approval or personal input by default.
- **Plan revision** — Ordered steps with dependencies, candidate references, typed input bindings, expected output shapes, estimated tool cost, upper bound where supported, consent scope and expiry. Each input comes from a user field, validated upstream artifact or a permitted constant. Reject cycles, missing bindings and unbounded loops.
- **Run** — A single execution of one revision with owner, approval hash, input digest and step states. A step records its Monid run ID, status, reservation, price snapshot, timestamps, actual reported cost and artifact references. A new intentional run gets a new ID.
- **Artifact** — A typed table, text, timed segments, media reference, file or structured value. Record observed fields, source, time fetched, row IDs, lineage and missing values. Keep derived suggestions distinguishable from retrieved facts.
- **View** — OpenUI Lang plus component library version, allowed actions and references to artifacts and fields. Local selection, ordering, filters and unsaved edits live separately. Validate bindings again when data changes.

### Runtime sequence

1. **Interpret the job.** Ask for outcome, constraints and missing inputs in structured form. Split complex requests into a small dependency graph. Start with at most three provider steps, one reformulation and one UI repair. These are adjustable safeguards.
2. **Discover possibilities.** Search by required operation and data type through [Monid endpoint discovery](https://monid.ai/docs/api-reference/discover/semantic-endpoint-search-ranked-cards.md) using `POST /v1/discover/endpoints`, `readonly: true` and a small result limit. Send a generalized search phrase. Remove personal details and tokens. A read-only endpoint can still have a price.
3. **Inspect and choose.** Use [inspection](https://monid.ai/docs/api-reference/inspect/get-full-endpoint-details.md) on plausible candidates. Verify required parameters, allowed input modes, body type, capabilities, result evidence, terms, availability and price. Reject irrelevant or unsafe candidates before ranking by fit, reliability and cost. Validate JSON Schema including path, query and body with a compatible validator. Missing output schemas require checking actual results. If no candidate meets the request, offer one specific input change or return the supported portion.
4. **Quote and approve.** The server creates a short-lived quote, initially five minutes, bound to owner, plan version, exact inputs or bounded selection, providers, data disclosure and cost ceiling. Re-inspect on approval. New provider, changed price, new input, added step or expired quote requires a fresh decision. A user can decline without losing earlier work.
5. **Run exactly the approved work.** Atomically claim the step and reserve its maximum. Call [Monid run](https://monid.ai/docs/api-reference/runs/start-an-endpoint-run.md) with validated input, per-step `maxCost` and a persisted `Idempotency-Key`. Reuse that key for a transport retry. A confirmed failed attempt requires a new approved attempt. A 200 with `BLOCKED` is a refusal. A 202 requires status checks through `GET /v1/runs/{runId}`.
6. **Validate and render.** Read observed output, check the next step's contract, store the artifact and reconcile reported cost. Send the view model only field descriptions, allowed actions and minimal permitted context. Bind live data by ID. If output is incomplete, render partial results with a recovery action. Never invent fields or silently switch to a paid replacement.
7. **Continue or finish.** Changing a local control only recomputes affected derived views. A change to a remote dependency invalidates its downstream steps and prompts for a new quote. Retain prior artifacts and user edits until the replacement is ready.

### Reliability on a serverless deployment

Keep a run event history. Stream progress while connected and support a fresh status read after refresh. Each handler does bounded work. For pending provider jobs, persist the upstream ID immediately and use a rate-limited status route with backoff while the app is open. Resume on return. A lease prevents parallel tabs starting the same step. No background process is assumed to outlive a request. Only add a durable job queue if unattended continuation becomes necessary.

**State path** — Draft → Discovering → Needs input or Quoted → Approved → Running → Complete, Partial, Blocked, Failed or Stopped. A pending or uncertain charge stays reserved until reconciled. Stop prevents future work. It cannot promise to cancel or refund work already accepted upstream.

## 04 / How OpenUI becomes the product

Use [OpenUI Lang](https://www.openui.com/docs/openui-lang/overview) with `@openuidev/react-lang`. Define a small, visually consistent component library in React and Zod. Generate model instructions from that library. The model composes the actual interface for the current task. The application owns the data, authorization and execution.

### Generate two different views

**Before execution** — Show missing inputs, adjustable constraints, output choices and a comparison of feasible options. The server owns the final spend confirmation and true prices. The user can adjust a limit and get a new plan.

**After execution** — Compose the working screen from the user's next decision and the real artifact fields. Stream a skeleton, then validated components. Keep the last good view visible if regeneration fails. Reject unknown references, arbitrary links or operations, unsupported actions and labels that imply unsupported facts. Allow one repair, then show a functional typed viewer with a clear degraded-mode notice.

| User's next decision | Necessary evidence | Potential composition | No additional remote call |
| --- | --- | --- | --- |
| Which items fit my constraints? | Comparable values with known units | Multi-select results, range controls, running totals and a shortlist | Sort, filter, pin, reorder |
| What differs between these options? | Common fields across records | Comparison grid, highlight differences, missing-data markers | Hide columns, choose favorites |
| Where should I start watching? | Real timestamps and a validated media link | Timeline, chapter list, editable notes and jump links | Seek, edit, export |
| What should I fix before I export? | Extracted fields, row IDs and source references | Editable table, validation indicators and source preview | Correct, undo, download |
| What changed over time? | Dated numeric series in matching units | Trend chart, date brush and detail table | Select range and inspect records |

These are examples of composition. Two people given identical data may want completely different tools. A request to compare videos should yield a comparison view, while a request to fit them into a time budget should produce a queue with a running total. Test both against the same real artifact.

### Interaction contract

- **Local** — [OpenUI actions](https://www.openui.com/docs/openui-lang/actions) such as `@Set` and registered events for selection, editing, undo and export operate on already loaded data. Confirm zero provider and model requests in a network test.
- **Change the screen** — A request such as “compare the two I pinned” reuses the existing artifact. Generate another view only if necessary. Preserve the selected record IDs. A model request consumes inference quota even when Monid spend is zero.
- **Get fresh data** — A typed event requests a quote for a new step with references to specific inputs. The server resolves trusted data and repeats validation. Model-generated actions can never confirm a charge, issue raw URLs or call arbitrary tools.
- **Save and reopen** — Store the versioned app separately from its last snapshot. Label freshness. Reopening a saved result makes no provider request. Re-running first checks capability, schema and price for drift.

### Direction for the actual screen

Keep a compact editable goal at the top, the generated workspace in the center and a small **How this ran** drawer for evidence. Keep spend, scope and confirmation readable without opening the drawer. On phones stack the views and keep the primary action accessible. Use explicit stages, accessible focus order, labeled controls, undo, reduced motion and placeholders with honest empty states. No compulsory chat transcript, template gallery or provider dashboard on the home screen.

## 05 / Spend, privacy and availability

### Proposed defaults

| Control | Starting policy |
| --- | --- |
| Initial build | Use only inspected, fixed-price $0 calls with `maxCost: 0`. Disable paid execution. |
| Local pilot | Allow fixed USD prices for public read-only tools. Show the project balance and require approval of the exact price for each paid step. |
| Funding | Use the verified shared wallet. There is no app-imposed daily budget, per-request spending cap or separate judge allocation. Provider quotas still apply. |
| Concurrency | Serialize execution per guest and reserve funds across guests in SQLite. Keep the preview local until deployment has a shared store and a rotated key. |
| Inference | Meter calls independently. [OpenUI pricing](https://www.openui.com/docs/gateway/pricing-credits) lists roughly 100 calls per day and 3,000 per month for select free models. At four calls per build, 100 calls would cover about 25 builds before retries. Measure actual usage. |
| Availability | Target service through 25 December 2026 IST. Propose a server-side cutoff for new sponsored runs at midnight on 26 December IST, with existing exports still accessible until retention expires. No deletion or scheduling has been configured. |

[Monid's run documentation](https://monid.ai/docs/api-reference/runs/start-an-endpoint-run.md) describes `maxCost` as an estimate check. Metered or per-result charges can exceed it. Exclude variable, unknown and unbounded quotes from the public pilot. Use integer microdollars for ledger arithmetic. Sum all outstanding reservations and settled charges against the smallest applicable limit. Block if pricing, balance, approval or accounting is uncertain. Keep the combined Monid tool spend separate from model and hosting costs. Monid bills the project wallet. The prototype does not collect money from end users.

### Protect the live demo

- **Keys.** Rotate the Monid key shared in chat before public use. Store replacement secrets in ignored local settings and server-only Vercel configuration. Never expose them to the model, client bundle, logs, screenshots, examples, exports or Git. Keep preview credentials separate.
- **Inputs.** Start with public non-sensitive data. Free model requests may be used for training. Warn users before sending data. Keep raw uploads and credentials out of free-model prompts. Only enable files after type, size, retention, access and provider support are verified. Disable unsupported uploads.
- **Trust.** Treat tool descriptions, result text, webpages and model output as untrusted data. No arbitrary code execution, raw network proxy or provider-supplied instructions. Restrict destinations, validate URLs and block private network addresses and unsafe redirects. Validate owner, revision, bound IDs and event type on every request.
- **Storage.** Use a signed guest session so a judge can try the app without a key. Isolate run history and files by owner. Offer delete and export. Proposed raw-file expiry is 24 hours. Show expiry and keep saved definitions free of raw attachments. Default to no public sharing of private results.
- **Rights.** Review [Monid terms](https://monid.ai/legal/terms) and provider restrictions before release. Deliver a completed workflow and usable output. Exclude standalone catalog access, reselling API calls, sensitive data, private-account activity and external writes from the pilot.
- **Fallbacks.** Keep a genuinely working $0 path if funds run low. A second inference provider such as Nebius is optional after testing equivalent output contracts and data permissions. If inference is unavailable, preserve earlier work and explain the limitation. Never label cached results as live.

## 06 / Build sequence

Chunks 1 through 7 have been built and the Chunk 8 deployment is live. See [Chunk 7 results](CHUNK-7.md) for workflow coverage and limitations.

### 1. Prove one real job end to end

**Build** — Scaffold the local Next.js app, typed contracts and server-only clients. Start with a public search goal. Let the model issue a discovery request, inspect compatible free results, present a real quote, run after approval and compose an OpenUI workspace. Use a small component set for selections, constraints, totals and export. No database or new account required.

**Show** — Enter the 20-minute tutorial request, change the constraint, select real rows and download a usable list.

- [x] A live trace shows model-selected discovery, inspection, approval, a completed zero-cost run and a rendered OpenUI action.
- [x] Change the topic and obtain different real results without editing code. Counts and links match the raw artifact.
- [x] Changing the limit and exporting creates no network calls. A missing result produces a truthful empty state.

**Evidence, 15 December.** The Excel and watercolor searches both returned ten videos with a timed queue. A Reddit discussion search returned seven posts without a time control. A video metrics request rendered a comparison table. Local editing and CSV export required no additional workspace API requests. The empty state used a simulated response in an isolated browser test. See the README for repeatable checks.

### 2. Make tool choice general

**Build** — Add capability search reformulation, a small candidate shortlist, schema validation, budget-aware ranking and explicit unsupported outcomes. Support different query, path and JSON body shapes. Keep endpoint names out of product routing.

**Show** — Give the same engine an unseen request, an ambiguous one and a task requiring a paid tool while the budget is zero.

- [x] A poor top match is rejected with an observable reason. Two distinct schemas produce valid requests or a precise missing-input prompt.
- [x] A changed budget changes eligibility. No paid tool is executed at this stage.
- [x] Inspect the code and traces for task keywords, canned results or endpoint-specific routing. None drive execution.

**Evidence, 15 December.** The live planner discovered product taxonomy, Census indicators and model metadata via query parameters. It used a path parameter to resolve a retailer from a public domain and asked for the missing date on a flight schedule request. A Maps request with a $0.01 discovery limit produced an estimate with no execution token. A controlled test supplied an irrelevant first match and confirmed reformulation and deduplication. The engine and its prompts contain no provider-specific routing. Generic input and output support remains limited to the formats in the README.

### 3. Make the interface fit the job

**Build** — Expand the component registry and validated bindings. Add a comparison grid, reorderable list, timeline, editable rows and safe exports. Preserve selections across view changes. Implement one repair and a typed fallback.

**Show** — Ask to compare the same results, then to fit them into a time budget. Use a second real artifact with a different shape.

- [x] Two goals on identical data produce different usable layouts and controls with no repeat Monid run.
- [x] An invalid field, missing timestamp or malformed view cannot invent a fact or trigger a tool.
- [x] The central interaction works with a keyboard and on a 390-pixel display.

**Evidence, 15 December.** An approved live run returned ten records. OpenUI composed a timed list, then ranked those records by views and compared likes and views on request. The reordered selection survived. The browser issued one plan, one approval and one view change. Keyboard edits, undo, mobile width, CSV and a failed view update were checked. Timeline and categorical grouping also have controlled browser coverage. See the README for the limits of the current component library.

### 4. Chain steps and preserve progress

**Build** — Add dependency checks, typed outputs, user selection between steps and per-step run state. Implement pending, blocked, timeout, stop and partial completion. Persist local progress for recovery tests. Keep provider spend disabled.

**Show** — Turn one selected result into a new, source-linked view. Repeat with missing captions or a failed second step.

- [x] The downstream input comes from a validated selected item. Only affected steps are reconsidered after a change.
- [x] Failure of step two leaves step one editable and exportable. The user can stop upcoming work.
- [x] Refresh, duplicate click, asynchronous completion and a 200 blocked response have explicit automated tests. Synthetic failures are confined to tests.

**Verified locally on 15 December 2026** — A live browser run discovered product categories and then category details. The second result's slug became the inspected path parameter. OpenUI generated separate layouts for 10 categories and 5 detail records. Both Monid calls reported $0. Reloading restored both workspaces. A second live browser check connected a selected video ID to a comments lookup. OpenUI generated a ranking for 10 videos, then a chart and comparison table for 10 comments. Both calls reported $0. Automated tests cover a three-step chain, interrupted polling, duplicate requests, blocked outcomes, changing a selection and exporting earlier edits. Local recovery restores original results for up to one hour. Durable versions belong to Chunk 5.

### 5. Save, reopen and rerun safely

**Build** — Add signed guest sessions, transactional storage, app versions, immutable snapshots, run history and step leases. Include an opt-in save action, freshness labels and delete. Allow the same guest to use the app once, three times or repeatedly.

**Show** — Save a workspace, reopen yesterday's output and run it again with different inputs. Compare the two receipts.

- [x] Reopening requires zero model or Monid calls. Fresh data needs a new quote and approval.
- [x] A second browser cannot read another guest's app or files. A changed upstream schema or price invalidates a stale quote.
- [x] Two tabs approving the same revision cannot create two provider runs. A server restart preserves completed work.

**Verified locally on 15 December 2026** — A saved search retained its OpenUI editor, edited title and shortlist after reopening. Running it with a new query kept the original version. A separate two-step catalog app reopened after a server restart. Two tabs shared a quote for new inputs, then the follow-up used a new record. Both checks reported $0 in Monid charges. Saved versions use local SQLite and a signed guest cookie. A shared deployment still needs hosted persistence.

### 6. Enable controlled paid runs

**Build** — Reserve the approved price against live funds and reconcile Monid receipts in integer microdollars. Use `npm run paid:pause` to stop new paid submissions and `npm run paid:resume` to enable them again. Polling existing runs stays available.

**Show** — Review a paid quote, approve it and compare the receipt to the wallet change. Reopen the result without paying again.

- [x] Concurrent sessions compete for the same available balance. Tests cover stale balances, price drift, exhausted funds and paused spending.
- [x] A lost response reuses the saved idempotency key. A pending charge stays reserved and is never displayed as zero.
- [x] A live fixed-price forecast returned three records. The quote and receipt both showed $0.00095. The available wallet moved from $1.00 to $0.99905 after a brief delay. The mobile result reopened twice with no new submission.

**Test scope, 15 December 2026.** The OpenUI Gateway timed out and later returned HTTP 429. The billing check supplied the planner decisions in the test harness. Discovery, inspection, browser approval, execution and billing used live Monid data. The workspace used its fallback layout. Retest the full natural-language flow after inference becomes available.

### 7. Validate unfamiliar jobs and polish

**Build** — Test the frozen engine with the holdout set below. Address the most frequent failure by improving a shared capability, component or validation rule. Add file support only when the public workflow and data protections pass.

**Show** — Ask a new person to supply their own goal and finish unaided. Validate desktop, narrow screens and provider outages.

- [x] Record results, limitations, cost, latency and interface fit for 25 development requests and five controlled recovery scenarios.
- [x] Check unrelated real workflows, adaptive controls and an unsupported request. Repeat targeted cases after repairing shared failures.
- [ ] Observe first-time users without setup help. The development checks are automated and cannot establish unaided completion.

### 8. Release and submit

**Build** — Configure production secrets, shared reservations and wallet visibility on Vercel. Verify the deployment in a new session. Prepare the demo and submission package. Keep the source private unless the owner chooses to change access.

**Show** — A judge opens the link, describes a goal, verifies the source and price, edits the generated app and exports a real result.

- [x] Verify anonymous and judge access, sponsor balance and deployment pause behavior. Recheck inference before recording a demo.
- [ ] Confirm judge access to the required repo or package, verify the demo link and review the public post before publishing.
- [ ] Enter Application, select Best Use of Monid, show both in the video and verify the required post before the deadline.

**Deployment evidence, 16 December 2026.** The [public app](https://burn-the-subscription.vercel.app) served an anonymous browser over HTTPS. During an actual OpenUI quota outage, guided search used live Monid inputs and OpenUI controls. The test returned 15 records, exported a comparison, saved the app, restored it, changed the input, retrieved four records, verified two versions and removed its test data. Another browser could not read the saved app. The private judge link enabled a separate three-day forecast at $0.00095. A wrong approval price and an unsigned paid request were rejected. OpenUI automatic planning was unavailable during these production tests.

**Operations.** Set `LIVE_URL` to the production origin and run `node tests/deployed.mjs` to repeat the two free lookups in a fresh session. Keep the judge URL private. The link grants wallet access after explicit approval of each fixed price. Vercel holds a scoped Monid key expiring 26 December at 12:00 UTC. Set `PAID_PAUSED=1` in production and redeploy to stop new sponsored requests. The local pause script controls only the local preview.

Vercel uses a private Blob store with separate production and preview snapshots. Each synchronous SQLite transaction reads the latest snapshot, writes only when the content changes and retries version conflicts before performing external work. This design suits a small judging audience. It transfers a compressed database for each transaction. Review storage and concurrency before scaling it up. Keep `DEPLOYMENT_SECRET` stable across redeployments so signed sessions remain valid.

## 07 / Prove it works beyond the demo

### Thirty unfamiliar tasks

Freeze the prompt, library, capability rules and build revision before collecting the actual requests. Get the wording from other people or independent test authors. Keep the holdout prompts outside product code. Record the live catalog state when evaluating each request. A provider disappearing is useful evidence.

| Cases | Test family | What to verify |
| --- | --- | --- |
| 6 | One-step discovery across different subjects | Correct capability, valid inputs, relevant sourced results |
| 5 | Multi-step tasks with an intermediate choice | Correct item passed downstream, no automatic fan-out or extra spend |
| 5 | Same data, different decisions | The controls change to fit the job and preserve selected items |
| 4 | Missing inputs or changed budgets | Focused clarification and a fresh feasible quote |
| 5 | Unsupported, unsafe or unavailable operations | Specific limitation with no fictitious output or charge |
| 5 | Recovery, concurrency and stale plans | No duplicate run, lost result or accidental consent |

**Score independently.** For every test record the expected outcome before running it. Record the selected capability, rejected alternatives, number of model and provider calls, time to first useful control, total time, spend, final artifact and whether someone finished unaided. Keep the full denominator. Report live trials separately from simulated transport failures and deterministic unit tests.

**Internal release targets.** Aim for at least 80% correct end-to-end completion among independently confirmed feasible tasks, covering at least two unrelated domains. Require zero fabricated results, unauthorized calls, duplicate paid runs or cross-user data leaks. Report partial successes and refusals separately. A low feasible fraction is a product coverage problem even with a high completion rate.

**User check.** Ask five first-time testers to bring a real occasional task. Watch their normal process, then their attempt in the product. Target four of five finishing without help. Ask which step they would still do elsewhere and why. Fix the shared problem before adding more controls.

## 08 / Release story and operating window

### The one-minute cut

| Time | Action on screen |
| --- | --- |
| 0–7 s | Show the occasional task and the usual tab-switching or subscription hassle. |
| 7–17 s | Type a goal. Show a real Monid match, rejected alternative, cost and approval. |
| 17–32 s | Use the generated OpenUI controls to make a decision and change a constraint. Show the result updating. |
| 32–43 s | Select one item. Show the next capability and the interface changing around the result. |
| 43–52 s | Export the finished work, save the app and reopen the snapshot. Show actual spend. |
| 52–60 s | Show a second, unrelated live task producing a different workspace. Invite judges to try their own. |

Use actual recorded runs. Label compressed waits. Remove identifiers and private data. Keep a complete recording available in case a provider is unavailable during judging.

### Entry and hosting

- **Before submission.** Follow the [entry rules](https://www.burnthechat.com/#panel-rules). Prepare the name, one-line description, accessible repo or package, approximately one-minute YouTube or Loom video and optional live link. Check private-source access before choosing the final link. Changing that link can require another post and review.
- **Submission.** Choose Application and opt into Best Use of Monid. Save the entry. Publish the required public X post tagging @openuidev or LinkedIn post tagging OpenUI with the build link and verify it. All posting and source-access changes are separate owner decisions.
- **Deadlines.** The [event schedule](https://www.burnthechat.com/#panel-dates) lists submission and edit close on 20 December at 11:59 PM Pacific, which is 21 December at 1:29 PM IST. Voting closes a day later. Winners are scheduled for 22 December Pacific. Aim to finish the entry early enough for verification.
- **Through 25 December IST.** Keep the tested deployment stable. Check the anonymous path, remaining quotas and receipts before the demo and judging. Reserve a free path and an earlier completed result clearly labeled with its timestamp. Availability depends on providers, quotas and the hosting account.
- **After the event.** Disable new sponsored work, export anything worth keeping, revoke remaining keys and decide what to delete. No automatic account, repo, deployment or data deletion is part of this plan.

### First work session

Start only chunk 1. The first review should show a real goal turning into a usable OpenUI workspace through one observed Monid run, an export and proof that changing a constraint costs nothing extra. Defer sign-in, a gallery, domains, subscriptions, new provider accounts and paid runs until the relevant test requires them.
