# <img src="app/icon.svg" width="38" height="38" align="absmiddle" alt=""> Taplet · An app in a tap

**Describe a task, compare tools, and pay only for the runs you approve.**

[Open Taplet](https://burn-the-subscription.vercel.app/) · [How it works](#how-taplet-works) · [Architecture](#architecture) · [Run locally](#run-locally)

## The problem

Sometimes I need one feature, once. If the only way to use it is to buy a monthly subscription, I’m paying for weeks of access I won’t use. Canceling right after I finish prevents the next charge, but I’ve already paid for the entire month.

The cost adds up when a single job requires several tools. Each one comes with its own pricing, setup, and interface to learn.

I built Taplet so I could **pay for a single use and keep the app for next time**.

## How Taplet works

I describe what I want to accomplish in plain language. Taplet uses **Monid** to find tools that can do the work and **OpenUI** to build an interactive app around the one I choose.

1. **Compare options.** I can type or dictate a task, or browse the live catalog. Taplet shows up to three compatible tools with their providers and rates. I can narrow the search to free options.
2. **Adjust the inputs.** The app presents controls suited to the task. I can tap to reuse details from my request, change settings, and review what will be sent.
3. **Approve a run.** I see a fresh quote before committing. For metered tools, I can review how much I’m authorizing and see the reported charge on the receipt.
4. **Work with the result.** I can filter, compare, edit, or export supported outputs. I can also pass a result to another compatible tool with its own quote and approval.
5. **Keep the app.** I can name and save a working setup, reopen it later, and run it with new inputs. There’s no recurring fee to keep it.

> **Public demo** · The wallet is shared, and recent app names are public. Use non-sensitive inputs. You can explore the generated controls without approving a run.

## Architecture

Taplet runs on Next.js and TypeScript with the OpenUI React renderer. I use the same input schema to build the interface and validate the request sent to Monid. That lets Taplet support unfamiliar tools without a custom page for each provider.

### Monid · Discovery, pricing, and execution

- **Discovery.** Taplet [searches the catalog](server/discovery.ts) and [inspects candidate operations](server/studio.ts) in parallel. The planner ranks compatible options against the request. Taplet can display the matches and their rates while the model finishes designing the controls.
- **Pricing.** The server rechecks the selected operation and its current rate. It binds the inputs, price, and browser session to a [signed, expiring quote](server/engine.ts).
- **Execution.** After approval, the [workspace API](app/api/workspace/route.ts) submits the operation through Monid. A [run journal](server/runs.ts) and idempotency keys protect against duplicate submissions. Monid also provides temporary storage for file inputs.

### OpenUI · From a request to a working interface

I use OpenUI at both ends of a run. Before execution, it helps me specify what I want. After execution, it gives me controls for working with what came back.

| What Taplet receives | What I can do in the generated app |
| --- | --- |
| Input fields, allowed values, and formats | Pick dates, select options, adjust quantities, or attach files |
| Structured records | Compare columns, explore a chart or timeline, filter results, and export a shortlist |
| Long text | Select passages and keep them in their original order |
| Media files | Preview outputs, switch between versions, or choose an asset for the next step |

The [form planner](server/presentation.ts) gives the model the inspected fields and a [library of compatible controls](lib/studio.ts). The model writes **OpenUI Lang** to choose the layout and emphasize the most useful inputs. Taplet checks every binding against the tool’s schema, restores omitted controls, and falls back to a schema-based layout if validation fails.

For structured results, the [view planner](server/views.ts) examines the available fields and chooses a [workspace](app/desk.tsx) suited to the decision at hand. A date field can support a timeline, while two numeric fields can support a plot.

I connected the [renderer](app/studio.tsx) to a scoped `toolProvider` so routine interactions work without another model call. Changing `$selected` reruns a local `Query` to switch media outputs. A `Mutation` triggered by `@Run` can refresh eligible file links. Only the server can authorize execution after I approve a quote.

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
| `MONID_STUDIO_API_KEY` | Use a separate key with `resources:create` for processing if the local primary key lacks that permission. |

```powershell
npm.cmd run dev -- --hostname 127.0.0.1
```

Open [Taplet locally](http://127.0.0.1:3000). Choose **Search tools**, pick a recommendation, and open a matching tool to check the generated controls without running it.
