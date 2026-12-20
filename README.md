# <img src="app/icon.svg" width="38" height="38" align="absmiddle" alt=""> Taplet · An app in a tap

**Describe a task, compare live tools, and build an app you can keep. Pay only for the runs you approve.**

[Try Taplet](https://burn-the-subscription.vercel.app/) · [See a real run](#a-real-run) · [How I built it](#how-i-built-it) · [Run locally](#run-locally)

## The problem

We've all been there. You find the perfect tool for a job, get everything ready, and the last step is signing up for a monthly subscription.

What bothered me was paying for a whole month when I only needed the tool once. Even if I canceled five minutes later, I'd already paid for weeks I wouldn't use. When one job took two or three tools, that wasted money added up.

I built **Taplet** so I could use a tool when I need it, see the cost up front, and keep the setup for next time.

## How it works

I type or dictate what I want to do. **Monid** finds tools that can do the work. **OpenUI** turns the one I choose into an interactive app.

1. **Compare tools.** Taplet shows up to three compatible options with their providers and rates. I can filter for free tools or browse the catalog directly.
2. **Set up the app.** I can pick a model, adjust a slider, choose dates, or drop in a file. The available controls depend on the tool.
3. **Review the price.** Taplet checks the current rate for my inputs and shows the approval limit. I decide whether to run it.
4. **Use the result.** I can compare outputs, filter records, export a shortlist, or pass a compatible result to another tool. Each new run gets its own quote.
5. **Save the app.** I give it a name and reopen it with new inputs whenever I need it again.

## A real run

I used Taplet to make two parts of the demo itself. A 3D model cost **$0.10**, and the 96-second instrumental soundtrack cost **$0.24**. Those were the charges for these runs. Taplet checks live rates each time.

![Taplet after generating the soundtrack. The Monid receipt shows a $0.24 charge above the OpenUI player with a waveform, playback speed, loop controls and a download button.](.github/assets/taplet-execution.png)

For the model, I compared the concept image with the mesh preview and saved the app as **Vinyl Studio**. For the soundtrack, I could listen, set loop points, and download the audio right inside Taplet.

> The public demo uses a shared wallet. Recent app names are visible on Home. Use non-sensitive inputs and names. You can explore the controls and review a quote without approving a run.

## How I built it

I built Taplet with Next.js, TypeScript, and the OpenUI React renderer. The key design decision was to use the same tool schema to generate the interface and validate the request. That lets Taplet handle unfamiliar tools without a custom page for every provider.

### Monid for discovery and execution

- **Discovery.** Taplet [searches the live catalog](server/discovery.ts), [inspects candidate operations](server/studio.ts) in parallel, and ranks compatible options. It can show matches and rates while the interface is still being generated.
- **Approval.** The server validates the inputs, rechecks the rate, and [signs an expiring quote](server/engine.ts) tied to the inputs, price, and browser session. Changing the settings requires a fresh quote.
- **Execution.** After approval, the [workspace API](app/api/workspace/route.ts) submits the operation through Monid. A [run journal](server/runs.ts) and idempotency keys protect against duplicate submissions. The receipt shows the reported charge alongside the approved limit.

### OpenUI for inputs and results

I give the [form planner](server/presentation.ts) the inspected fields, allowed values, and a [library of controls](lib/studio.ts). The model writes **OpenUI Lang** to choose a layout and bind controls to fields. Taplet checks those bindings, restores omitted controls, and uses a schema-based layout if the generated program fails validation.

| What the tool exposes                            | What I can do in Taplet                                               |
| ------------------------------------------------ | --------------------------------------------------------------------- |
| A list of model versions or a true/false setting | Tap a version or switch a setting on and off                          |
| Audio or images                                  | Loop a passage or compare previews side by side                       |
| Structured records                               | Filter a table, explore a chart or timeline, and export selected rows |
| Long text                                        | Select the passages I need and keep them in their original order      |

The [result planner](server/views.ts) uses the returned fields to choose a workspace. I connected the [renderer](app/studio.tsx) to a scoped `toolProvider` so ordinary interactions stay responsive. Changing `$selected` runs a local `Query` to switch media outputs without another AI call. A `Mutation` triggered by `@Run` can refresh eligible file links. Paid execution stays behind server-side approval.

## Run locally

Use **Node.js 24** and **npm**. These commands use PowerShell.

```powershell
git clone https://github.com/kittu181707/Taplet.git
Set-Location Taplet
npm.cmd ci
if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }
```

Add your server-side credentials to `.env.local`. Keep this file out of Git.

| Variable                                                             | What to configure                                                                                                                                             |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MONID_API_KEY`                                                      | Required for catalog access, pricing, and tool calls.                                                                                                         |
| `NEBIUS_API_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `THESYS_API_KEY` | Set at least one for model-generated interfaces. The [planner](server/gateway.ts) tries configured providers in this order. The renderer itself needs no key. |
| `MONID_STUDIO_API_KEY`                                               | Optional locally. Use a separate key with `resources:create` if your primary key lacks permission to run processing tools.                                    |

```powershell
npm.cmd run dev -- --hostname 127.0.0.1
```

Open [Taplet locally](http://127.0.0.1:3000). Try **Build a text to 3D model generator** and choose a match to explore the generated controls.
