# Burn the Subscription

Describe an occasional job, review a free tool and get a small workspace to finish it. Adjust the controls, choose the records to keep and export a CSV.

**Milestone 4** chains up to three public read-only operations. Each step gets an OpenUI workspace based on its own results. The planner looks up the capability and validates its specific inputs at runtime. You can enter a new goal directly. The starter buttons only populate the same goal field. No example data or provider routes are embedded in the app.

## Local preview

Use Node.js 24 and npm. From the project root run these commands in PowerShell.

```powershell
npm.cmd ci
Copy-Item -LiteralPath .env.example -Destination .env.local
```

Skip the copy if the file exists. Supply your own `THESYS_API_KEY` and `MONID_API_KEY` in the ignored `.env.local`. No Nebius key is needed. Keep keys out of the browser and Git.

```powershell
npm.cmd run dev -- --hostname 127.0.0.1
```

Open [the local app](http://127.0.0.1:3000). The workspace API requires a same-origin loopback request over HTTP. This build intentionally does not serve public traffic.

## What happens on a run

1. OpenUI Gateway separates the next operation from any remaining goal. It generates a capability query and an alternative phrasing. It may ask for missing details. Free model requests can be used for training. Keep sensitive data out.
2. The server queries Monid for read-only operations, screens for restricted scopes, availability and fixed USD pricing, then inspects up to five candidates per phrase. The model selects from inspected schemas and proposes the exact input. If necessary the server tries one reformulation and one repair per shortlist.
3. The server checks JSON body, path and query input against the inspected JSON Schema. It shows proposed values and sample rejection reasons. The discovery limit defaults to $0. Increasing the limit lets you preview fixed-price operations up to $0.01 or $0.05 per call. Paid previews receive no approval token.
4. Only a signed free quote can run. Approval is session-bound and expires after five minutes. The server inspects the tool again, compares its schema fingerprint, validates inputs and enforces a zero-dollar ceiling and an idempotency key. An unreported charge stays labeled as unreported.
5. After execution, the server profiles the actual results. It sends the goal, field labels, types, coverage counts and eligible controls to OpenUI Gateway. Raw provider rows stay out of that request. The model writes an OpenUI Lang program. The server validates every field reference and component, tries one correction and falls back to a simple view when needed.
6. To change the decision, type in **Describe a new view**. This reuses the same result. A separate session-bound token lasts one hour and can only request a presentation change. The API sends the new instruction, previous layout and field metadata to the model. A failed update leaves the existing workspace visible.

## Connect tools

Ask a question with a follow-up, such as “Find product categories for yoga mats, then look up the full details and subcategories for a category I select by its slug.” You can also open **Use a result in another tool** on a single-step result. Choose one record and edit the proposed next task. **Find next tool** discovers a compatible operation at that moment. Availability depends on the live catalog.

The planner receives field names, types and opaque references. The server resolves the references from the original selected record, validates the new input against the inspected schema and shows the exact mapping for approval. Local edits stay in the workspace and CSV. No future operation runs automatically. Replanning from an earlier step replaces later steps when a new quote succeeds.

Each step keeps its own controls, shortlist and export while you move between steps. **Stop waiting** pauses client checks. An approved provider job can still finish. **Resume status** checks the same run. The app pauses after four automatic status checks. A failed lookup leaves earlier work available.

This preview uses one local server process. The tab stores step metadata and pending quotes in session storage. The server stores session-scoped public inputs, results and initial OpenUI layouts in the ignored `.burn-runs/` directory. Runs expire after an hour and expired files are cleaned up on later writes. Reloading retrieves original completed workspaces without new approvals, execution or inference. Edits, filters, shortlist changes and regenerated layouts reset. Closing the tab or starting over clears access through this interface.

## Try the same data twice

Ask for a 45-minute queue of public video lessons. Then ask to rank those results by views and compare likes in a table. The underlying rows and shortlist stay available. Use **How this ran** to see the current OpenUI program and the original Monid receipt.

- The reusable library supports filtering, category grouping, time limits, rankings, lists, comparison grids, timelines, text editing and a reorderable shortlist. Only compatible controls are offered. Numeric rankings require nonnegative values. Timelines require ISO dates or explicit start times in milliseconds or seconds.
- Local view buttons, filtering, chart interactions, edits, undo and CSV export use no inference or Monid calls. A new time limit can trim the selection to fit. The time slider refills the shortlist from visible rows.
- Enter commits a text change. Escape cancels. CSV includes selected edits. The source JSON preserves the returned data with credential-like fields removed. Editing the original task starts over.
- Model-generated views use a restricted component grammar. The app binds up to 32 observed fields and supports the reviewed controls only. A view change cannot fetch missing data, launch code or run another tool.

## Current limits

This local preview supports a single chain of up to three steps with inspectable object inputs. Each handoff consumes one public record from the previous result. Bulk processing, branching, file uploads, private workspaces, external writes and variable prices are outside this milestone. JSON Schema references and unsupported dialects are rejected. Model selection and scope screening can miss a match. Review the source and exact parameters before approving.

The renderer uses a compact preview of up to 100 rows and 18 additional fields per record. Nested outputs with several collections use a heuristic to select the main one. Check the JSON for the other fields. Results larger than 3 MB require a narrower request. Time-fitting follows row order and skips unknown durations. Both planning and testing use inference quota. Saved apps, paid operations, uploads, background jobs and public hosting are future milestones.

## Verify

```powershell
npm.cmd test
npm.cmd run typecheck
npm.cmd run build
```

The default tests use synthetic contracts and make no external requests. The optional browser checks require a running local server and Microsoft Edge. Set `BROWSER_CHANNEL` to `chrome` for Chrome. Set `PORT` to the server port if different from 3000. The workspace and flow checks intercept requests with test data. The chain-live check approves two free public calls and uses live model quota. The adaptive check uses live model quota and approves one free public search, followed by a model-only view change. The price preview test stops before approval.

```powershell
node tests/workspace.mjs
node tests/flow.mjs
node tests/chain-live.mjs
node tests/adaptive.mjs
npm.cmd run test:live
npm.cmd run test:live -- "Find discussions"
npm.cmd run test:live -- "Compare videos"
npm.cmd run test:live -- "goal=Explore US Census variables about broadband"
$env:PREVIEW_PRICE = "0.01"
npm.cmd run test:live -- "goal=Find Google Maps coffee shops in Hyderabad"
Remove-Item Env:PREVIEW_PRICE
```

See the [build plan](docs/BUILD-PLAN.md) for the architecture and future milestone checks.
