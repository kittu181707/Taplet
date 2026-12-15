# Burn the Subscription

Describe an occasional job, review a free tool and get a small workspace to finish it. Adjust the controls, choose the records to keep and export a CSV.

**Milestone 1** covers one approved, read-only public search at a time. Try a video queue with a time limit, a discussion shortlist or a comparison of video metrics. The starter buttons fill the same editable goal field used for custom requests. There is no example data in the app.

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

1. OpenUI Gateway processes the public goal into a discovery phrase, search terms and optional time limit. Select free models may use submitted data for training. Do not enter sensitive information.
2. The server asks Monid for read-only candidates, filters for free public content searches and inspects their input requirements. This first adapter accepts a JSON body with a single required query string. Unsupported goals can return no matches.
3. The model chooses an inspected option and writes a constrained OpenUI Lang program. A server-signed, session-bound quote expires in five minutes. The run requires an explicit click.
4. The server verifies the quote, inspects the tool again and sends a fixed zero-dollar ceiling and an idempotency key. It checks the returned status and reads actual rows. A missing charge is shown as unreported.
5. The OpenUI React renderer composes the components against the live artifact. A limited fallback view handles invalid programs. Selection, sorting, time adjustments, reordering and export all happen locally. Editing the goal or refreshing clears the previous result.

Only synchronous completed searches with usable HTTPS source links are supported. Time-fitting is greedy in the current row order. Unknown durations are excluded from timed queues. The free search path still consumes model quota. Saved apps, paid operations, uploads, background jobs and public hosting are future milestones.

## Verify

```powershell
npm.cmd test
npm.cmd run typecheck
npm.cmd run build
```

The default tests use synthetic contracts and make no external requests. The optional browser checks require a running local server and Microsoft Edge. Set `BROWSER_CHANNEL` to `chrome` for Chrome. Set `PORT` to the server port if different from 3000. Each live check uses model quota and approves one free public search.

```powershell
npm.cmd run test:live
npm.cmd run test:live -- "Find discussions"
npm.cmd run test:live -- "Compare videos"
```

See the [build plan](docs/BUILD-PLAN.md) for the architecture and future milestone checks.
