# Taplet · An app in a tap

[Open Taplet](https://burn-the-subscription.vercel.app/)

A job that takes five minutes can come with a monthly subscription. Taplet lets you describe the job, compare available tools, and use one through a small app built for that task. Keep the app if you need it again.

## Try it

1. Type or dictate a task, or choose **Search tools** to browse the live catalog. Categories and recommendations come from Monid. Taplet preloads a public preview of names, providers and categories that revalidates every five minutes. Searches and quotes still check Monid directly. Select a suggestion to search for matching tools. **Free tools only** on the results screen repeats the search with a zero price limit.
2. Compare up to three matches by provider and rate. Select a tool to open its controls, even when only one matches. The form comes from its live input schema.
3. Tap a suggestion to reuse a detail from your request, or choose **Use all** when the planner identifies several field matches. You can undo them before requesting a quote. Available controls follow the selected tool’s schema. Review the quote. Each operation needs approval. The demo pays from a shared Monid wallet. A metered tool may need a higher authorization than the estimated usage. The receipt shows the reported charge.
4. Work directly with the result. **Pick passages** lets you tap parts of longer text and keep them in their original order. For ranked records, drag the cutoff to preview matches and tap **Shortlist** to apply the selection. For records, **Customize view** lets you choose fields, a category filter and quick picks from the returned data without a new request. Open **Use this … in another tool** to continue with a compatible input.
5. Enter a name beside **Save app** and confirm the save, or minimize the app to keep working in this tab. **Account** shows this session’s charges and the available shared demo balance. Session totals clear on refresh. Home shows up to five recent apps across all browsers. Completed runs use the public tool label. When you save, the name you confirm is visible to everyone, so leave personal details out. Older private saves keep the public tool label until saved again. Scroll over Home, swipe or drag the cards, or use the arrows beside **Recent apps**. Unused spots show illustrations. Visitors start with fresh inputs for the first tool. If the catalog has changed, Taplet offers the current matches. Owners can still restore saved work, and the in-app switcher stays personal. Use **Open windows** for older live windows. A new tab checks your saved shortcuts against the library before displaying them. Use **Saved apps** to reopen saved versions in this browser. **Run again** lets you change inputs and review a new quote.

For a quick walkthrough, ask for narration from a paragraph. Compare the voices and rates available, generate a short clip, then use the audio in a transcription tool. For a different experience, ask to compare US Census indicator codes about commuting. Available tools, prices and results depend on the live catalog.

## How it works

- **Monid** provides catalog search, inspection, pricing, temporary file storage and execution. [Discovery](server/discovery.ts) checks semantic matches against inspected operations and returns up to three distinct choices. [The planner](server/engine.ts) can also bind a public lookup to a selected record. The app switcher restores workspaces without starting a new run.
- **OpenUI Lang** renders [tool controls and media](app/studio.tsx) and interactive record workspaces. The model ranks matches and writes [form programs](server/presentation.ts) against the inspected controls. [Result design](server/views.ts) uses a record profile or the available editors for each asset. Taplet checks component names and bindings before rendering. Unsupported programs fall back to local layouts.
- **OpenUI actions** use a scoped tool provider. Reactive queries switch outputs locally and fetch the Monid balance on request. A mutation refreshes links for the current result. Paid execution stays behind a separate server-verified approval.
- **Planning** uses [server-side inference](server/gateway.ts) through Nebius, with Gemini, Groq and Thesys as fallbacks. Only inference switches providers. A failed model request cannot trigger an extra tool run.
- **Execution** uses signed, expiring quotes bound to a browser session. The server rechecks the tool, schema, price, input and wallet before a paid call. A run journal and idempotency keys protect against duplicate approval. Each handoff requires a new quote and approval.
- **Storage** uses SQLite locally and a private, version-checked Vercel Blob snapshot for this low-traffic demo. No Supabase account is required. Saved results, edits, and permissions to update or delete a save belong to this browser's guest cookie. The shared cards expose app names and public tool details. Unsaved results last an hour. Download files promptly because saving the app does not extend provider links.

## Scope

Use non-sensitive data you have permission to process. Your task goes to planning services and catalog search. Browser dictation uses the browser's speech service. Requesting a file quote stages the upload on Monid for one hour. Only approval sends the input to the selected tool.

This build handles compatible public lookups and supported file, text and media transformations. It skips unavailable endpoints, private account actions, unsupported schemas and prices it cannot verify. It supports up to five approved steps, one compatible result at a time. Files are limited to 40 MB each or the lower provider limit. Some providers block automatic copying. In that case download the result and upload it yourself.

## Run locally

Use Node.js 24 and npm. From PowerShell in the repository root, install dependencies and create a local environment file.

```powershell
npm.cmd ci
if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }
```

Set `MONID_API_KEY` and at least one planner key in `.env.local`. Use a separate `MONID_STUDIO_API_KEY` with resource creation access for processing if the primary key lacks that permission. The OpenUI renderer runs without a dedicated key. Keep all credentials server-side.

```powershell
npm.cmd run dev -- --hostname 127.0.0.1
```

Open [the local app](http://127.0.0.1:3000). For Vercel, set the server variables in [.env.example](.env.example), including the processing key, a random deployment secret of at least 32 characters and a private Blob store token. Set `PAID_PAUSED=1` and redeploy to pause paid runs. A public deployment can spend the shared wallet.

## Verify

```powershell
npm.cmd test
npm.cmd run typecheck
npm.cmd run build
```

The default tests use synthetic contracts. With a local server running, run the browser checks in Microsoft Edge or set `BROWSER_CHANNEL` to `chrome`. Set `PORT` if the app uses a port other than 3000.

```powershell
foreach ($suite in 'studio','tap','handoff','desktop','workspace','interface','flow','dictation','launcher','wheel','recent-dock') {
  node "tests/$suite.mjs"
  if ($LASTEXITCODE -ne 0) { throw "Failed $suite" }
}
```

For a deployed check, set `LIVE_URL` to your HTTPS deployment and run `node tests/deployed.mjs`. This uses live inference and checks for zero-cost quotes before approving two public lookups. It exercises mobile layout, CSV export, save, reopen, browser isolation, changed inputs and deletion of its own test app.
