# Repository Guidelines

## Project Overview

PPT Agent is an embeddable React presentation editor with live agent drawing and PPTX export. Hosts install the React runtime and copy shadcn registry components into their own codebase. A separate NestJS module connects the editor to an OpenAI-compatible model server; the demo can run without one.

## Architecture & Data Flow

1. The demo's `PptEditor` composes chat, canvas, and slide list. `PptAgentProvider` owns editor state; UI uses `usePptAgent()` instead of keeping a second deck. TanStack Query handles scoped `/status` discovery and the generation mutation, not project persistence.
2. For text generation, `useDesigner.js` calls `workflow.js`: `/design` streams a plan and independent role parts for Live Draw. The browser assembles and measures slides, sends editable text slides to `/review`, and commits the selected result after at most three review rounds. Non-text slides and text slides with photos are protected from automatic replacement.
3. With tool calling enabled, `/chat` returns a clarification, a text-design handoff, or a revision-tagged edit plan. The server validates tool arguments against user evidence; the browser validates the plan again and stages it. Only **Apply changes** commits it, and stale drafts cannot modify a different deck or scope.

## Key Directories

| Path | Responsibility |
| --- | --- |
| `packages/react/` | `@ppt-agent/react`: editor state, drawing and review orchestration, rendering, and PPTX export. |
| `packages/agents/` | `@ppt-agent/nest`: HTTP contracts, model access, design, review, and chat tools. |
| `packages/places/` | `@ppt-agent/places`: shared static place catalogue and exact/ambiguous name resolution. |
| `apps/demo/` | Vite host and source of the installable shadcn UI. |
| `apps/demo-api/` | Nest/Express host that mounts `PptAgentModule` at `/api`. |
| `docs/superpowers/` | Historical plans and specs; use current source and manifests for behavior. |

## Development Commands

Run from the repository root.

| Command | Use |
| --- | --- |
| `npm ci` | Install npm workspace dependencies from `package-lock.json`. |
| `npm run dev` | Build libraries and run both demos. Set `LLM_MODE=demo` for model-free UI work. |
| `npm run dev:web` / `npm run dev:api` | Run one demo and build its library first. |
| `npm run build` / `npm run build:packages` | Build everything, or just the React and Nest libraries. `places` ships as source. |
| `npm start` | Run both built demos. |
| `npm run typecheck` | Build libraries and typecheck the workspaces. No lint script is configured. |

## Code Conventions & Common Patterns

- Follow file-local formatting. React mixes TS/TSX with JS/JSX and JSDoc; keep shared types in `packages/react/src/types.ts`. Components use PascalCase, hooks use `useX`, and Nest services use `*.service.ts`.
- Keep Zod validation at the Nest request/model boundaries and normalization at React input/storage boundaries. When a contract changes, update both sides. Preserve the 12-slide limit across planning, tool edits, and persistence.
- Keep POST streams as `application/x-ndjson`: normal completion sends `done`; failures after headers send `error`. Preserve `AbortSignal` propagation through custom fetchers and model requests. Generation mutations are not retried.
- Inject backend settings with `PptAgentModule.register(options)`; the host owns auth and credentials. On the client, preserve the provider's `fetcher`, `queryScope`, and optional `storageKey` or host persistence callbacks. Photo blobs stay in the photo store; deck and chat payloads use references/metadata.

## Important Files

- Public entry points: `packages/react/src/index.ts` (plus `@ppt-agent/react/styles.css`) and `packages/agents/src/index.ts`. Demo entry points: `apps/demo/src/main.tsx` and `apps/demo-api/src/main.ts`.
- Runtime and API boundaries: `packages/react/src/runtime.tsx`, `packages/react/src/workflow.js`, `packages/agents/src/slides.controller.ts`, `packages/agents/src/contracts.ts`, and `packages/agents/src/chat-contracts.ts`.
- Registry changes go in `apps/demo/src/components/ppt-agent/` and, when registry membership changes, `apps/demo/scripts/build-registry.mjs`. Edit the sources, not generated `apps/demo/public/r/` or `dist/` output. Keep host shadcn imports behind `apps/demo/src/components/ppt-agent/ui.ts`.

## Runtime/Tooling Preferences

- Use Node.js **22.12+** and npm, not Bun or pnpm. `@ppt-agent/react` ships ESM with React 19 and TanStack Query 5 peers. `@ppt-agent/nest` ships CommonJS for Nest 11 and needs the ESM `@ppt-agent/places` package at runtime; pack it alongside Nest for standalone hosts.
- `apps/demo/vite.config.js` serves web on port 3000 and proxies `/api` to port 3001 by default; override the target with `PPT_AGENT_API`. Use `apps/demo-api/.env.example` as the server env template. `LLM_TOOL_CALLS=1` requires a model that supports native tools. Never put credentials in browser-exposed `VITE_` variables.
- For maps, register a PNG/EPSG:3857 WMS source with suitable CORS or a same-origin proxy. Keep source IDs stable for saved decks. See `packages/react/README.md` and `packages/agents/README.md` for host setup.

## Testing & QA

- `npm test` builds everything and runs the embedded-host browser smoke test and Nest API tests. `npm run test:web` builds and checks only the embed path. Neither runs the standalone package tests, map/chat browser suites, or packed-host smoke check.
- Use Node's built-in test runner for targeted unit checks, e.g. `node --test packages/react/test/chat-actions.test.mjs` or `node --test packages/places/test/place-deck.test.mjs`. For API changes, build Nest and the API first, then run `npm run test --workspace @ppt-agent/demo-api`; it uses a local fake model.
- Browser suites use Playwright Core with an installed Chromium. Set `CHROMIUM_PATH` explicitly on Windows: the embed test defaults to `/usr/bin/chromium`. After building the React package, run `npm run test:map --workspace @ppt-agent/demo -- --group=preview` or `npm run test:chat-tools --workspace @ppt-agent/demo -- --group=transaction`. These tests build a separate registry consumer and stub WMS/model responses as needed.
- For package export changes, build libraries and run `node scripts/test-packed-hosts.mjs` (requires `tar`). No coverage threshold is configured; choose checks for the layers affected.
