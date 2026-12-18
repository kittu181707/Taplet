# Taplet · An app in a tap

**[Open Taplet](https://burn-the-subscription.vercel.app/)** · [Run locally](#run-locally) · [Explore the architecture](#architecture)

I built Taplet to turn a one-off task into a small app I can use again. I choose the tool, see the price, and approve each run without signing up for a monthly plan.

## The problem

When I need a tool once, I can spend more time getting access to it than doing the work. I compare plans, check which tier includes the feature, learn the interface, and set a reminder to cancel the trial.

If the job needs a second tool, I start over. And the next time I have the same job, I have to remember which combination worked.

## How Taplet works

I describe the job in one sentence. **Monid** finds available tools and tells me what they accept and what they cost. **OpenUI** turns the tool I choose into a workspace where I can adjust inputs and work with the result.

> **Trying the public demo?** The wallet is shared. You can explore the tools and their controls without approving a run. Use non-sensitive inputs and choose a name you’re comfortable sharing. Recent app names and tool details appear on everyone's Home screen.

### From a noisy recording to a transcript

> I want to remove background noise from a recording and transcribe the cleaned audio.

1. **Find a tool.** I type or dictate the request and choose **Build my app**. Taplet shows up to three matches for the first step, with providers and rates. If I want to stick to free options, I turn on **Free tools only**.
2. **Check the price.** I pick a tool, add my recording, and review the inputs and quote. I decide whether to approve the run. For metered tools, the amount I authorize can exceed the estimate. The receipt shows the reported charge.
3. **Keep working.** I listen to the cleaned audio and choose **Use this audio in another tool**. I select a compatible transcription tool and approve a separate quote. When the transcript arrives, I can pick passages and keep them in their original order.
4. **Come back later.** I name the app and choose **Save app**. From **Saved apps**, I can reopen my result or choose **Run again** with a different recording and a fresh quote.

### From a data search to a shortlist

> Which US Census variables describe how people commute?

This time I need to compare records. I open **Customize view**, choose the columns I care about, and filter the results. I can revise my shortlist without running the lookup again, then export it as a CSV.

## Architecture

Taplet runs on Next.js and TypeScript. The server holds the credentials and checks each approval. The browser uses the OpenUI React renderer to display the controls and results.

| Stage | What happens | Source |
| --- | --- | --- |
| Discover | Search Monid, inspect candidate operations in parallel, and rank compatible matches. | [Discovery](server/discovery.ts) |
| Compose | Give the model the inspected fields and allowed controls. Validate its OpenUI Lang program before rendering. | [Form planning](server/presentation.ts) · [Renderer](app/studio.tsx) |
| Approve | Bind the chosen operation, inputs, price, and browser session to an expiring quote. | [Workspace API](app/api/workspace/route.ts) · [Quotes](server/engine.ts) |
| Run | Recheck the approved operation and record the run. Idempotency keys protect against duplicate submissions. | [Run journal](server/runs.ts) |
| Explore | Choose a view from the returned data and bind its controls to real fields or assets. | [View planning](server/views.ts) · [Record workspace](app/desk.tsx) |

### How I use Monid

I query Monid at runtime for available operations, input requirements, and rates. That lets Taplet discover a new provider without adding a rule for its name or building a custom page. Monid also handles temporary file storage and runs the selected operation after approval.

Taplet can show inspected matches while the model finishes composing the forms. It reuses public listings and schemas for up to 45 seconds. When I request a quote, the server checks the selected tool and its current price again. Under **Account**, I can see the shared balance and what I’ve spent this session.

### What OpenUI generates

I give the model the selected tool’s fields and the [controls available for each one](lib/studio.ts). It chooses which controls to emphasize and how to arrange them. For a tool that accepts a file and an output format, it might generate this OpenUI Lang program.

```text
root = Controls([Attachment("0"), Choices("1")], "canvas", "0,1")
```

`"0"` points to the file input and `"1"` to the format selector. Taplet checks each component against its field, adds any omitted controls, and uses a schema-based layout if validation fails. If I already mentioned a format in my request, Taplet can offer it as a one-tap suggestion when the tool supports it.

For results, the model can choose a comparison, timeline, chart, editor, or grouped view based on the returned fields.

I also wired a [tool provider](app/studio.tsx) into the OpenUI renderer. Selecting a media output updates `$selected` and reruns a local `Query`. Refreshing eligible file links uses `Mutation` and `@Run`. Neither interaction needs another model call, and the renderer cannot approve a paid run.

## Data and limits

- **Visibility.** Other visitors opening a recent app start with fresh inputs. Saved results and edit permissions belong to the browser's guest cookie. Taplet uses SQLite locally and a private Vercel Blob snapshot for the hosted demo.
- **Inputs.** Task descriptions go to catalog search and planning services. Dictation uses the browser's speech service. Requesting a file quote stages the upload on Monid for one hour, before approval. Only approval sends it to the selected tool.
- **Limits.** Taplet supports compatible public lookups and transformations, up to five approved steps and 40 MB per file or the provider's lower limit. Some providers require a manual download and upload between steps. Unsaved results expire after an hour. Saving an app does not extend provider download links.

## Run locally

Use **Node.js 24** and **npm**. These commands use PowerShell.

```powershell
git clone https://github.com/kittu181707/Burn-The-Subscription.git
Set-Location Burn-The-Subscription
npm.cmd ci
if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }
```

Add the following server-side credentials to `.env.local`. Keep that file out of Git. The OpenUI renderer needs no API key.

| Variable | Purpose |
| --- | --- |
| `MONID_API_KEY` | Required for catalog access, pricing, and tool calls. |
| `NEBIUS_API_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `THESYS_API_KEY` | Set at least one. The [planner](server/gateway.ts) tries configured providers in this order. |
| `MONID_STUDIO_API_KEY` | Use a separate key with `resources:create` for processing if the local primary key lacks that permission. Required for hosted processing. |

```powershell
npm.cmd run dev -- --hostname 127.0.0.1
```

Open [localhost on port 3000](http://127.0.0.1:3000). Choose **Search tools**, pick a recommendation, and open a matching tool to check the generated controls without running it.

### Deploy on Vercel

Configure the server variables in [.env.example](.env.example) for each deployment environment. Add a random `DEPLOYMENT_SECRET` of at least 32 characters and connect a private Blob store for `BLOB_READ_WRITE_TOKEN`. A public deployment can spend from the configured wallet. Set `PAID_PAUSED=1` and redeploy to pause paid runs.

## Verify

The default tests use synthetic tool contracts. Run these from the repository root.

```powershell
npm.cmd test
npm.cmd run typecheck
npm.cmd run build
```

<details>
<summary>Browser checks and optional live verification</summary>

With the local server running, open a second PowerShell window. The browser checks use Microsoft Edge by default. Set `$env:BROWSER_CHANNEL = "chrome"` to use Chrome or `$env:PORT` for a different port.

```powershell
foreach ($suite in 'studio','tap','handoff','desktop','workspace','interface','flow','dictation','launcher','wheel','recent-dock','record-workbench') {
  node "tests/$suite.mjs"
  if ($LASTEXITCODE -ne 0) { throw "Failed $suite" }
}
node --import tsx tests/studio-surprise.mjs
```

The [last check](tests/studio-surprise.mjs) exercises form generation with an unfamiliar synthetic tool schema.

For an optional deployed check, set `LIVE_URL` to your HTTPS deployment and run `node tests/deployed.mjs`. This uses live inference and approves two public lookups only after checking for zero-cost quotes. It checks mobile layout, CSV export, saving, reopening, browser isolation, and changing inputs, then deletes its own test app.

</details>
