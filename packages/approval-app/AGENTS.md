# AGENTS.md: packages/approval-app

All harness MCP App views (approval, human input, run console, run inspector, reports) and their shared UI kit, each built to a single HTML file served as `ui://harness/<view>/v1` with MIME type `text/html;profile=mcp-app`.

<!-- BEGIN GENERATED: agents-index (node scripts/gen-agents-index.mjs) -->

## Allowed internal imports

- `@rovinos/schemas`, `@rovinos/app-telemetry`. Nothing else from `@rovinos/*`.
- Source: `docs/engineering/layers.json` (lint enforces it; change it there, never here).

<!-- END GENERATED: agents-index -->

## Boundaries

- Browser code: import only browser-safe exports; no Node APIs.
- Views live under `src/views/` and use the shared UI kit.

## Rules

- Build DOM with `createElement`/`textContent` only. Never `innerHTML`, `eval`, or inline event attributes.
- Single-file build with no external URLs (the build fails if it finds one).
- Shows tokenized values by default. Reveal is explicit, confirmed, audited server-side, and auto-masks after 30 s.
- Accessibility is required: axe checks must pass.

## Testing

- jsdom unit tests incl. XSS payloads; Playwright end-to-end in the integration stage.
