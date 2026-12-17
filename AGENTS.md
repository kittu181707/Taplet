<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Cinderkit · Burn the subscription

Build one-off tools that people can save and reuse. The Burn the Chat targets are the Application track and Best Use of Monid. The public deployment is https://burn-the-subscription.vercel.app/.

- Discover compatible operations and rates through Monid at runtime. Never hardcode a provider for a user task. Check server/discovery.ts, server/engine.ts and server/studio.ts.
- OpenUI renders interactive forms and results from inspected schemas. Keep generated controls concise, responsive and consistent with the light interface. See server/presentation.ts, app/studio.tsx and app/desk.tsx.
- The dock shows five recent apps. Older live windows stay accessible. Saved versions are browser-scoped. See app/desktop.ts, app/page.tsx and app/library.tsx.
- Keep keys server-side and out of Git and chat. Each tool run needs approval. Use offline tests by default. See README.md for verification commands.
- Check git status and recent commits before continuing. Use past-tense commit messages that describe the work completed.
