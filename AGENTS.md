# AGENTS.md (repository root)

Rovinos AI Harness: an open source, TypeScript, container-native agent harness with an event-sourced run log, metadata-only telemetry, PII tokenization at every boundary, MCP Apps human-in-the-loop approvals, and GitHub Actions CI. License: Apache-2.0.

Instruction precedence: explicit user instructions, then the nearest `AGENTS.md` to the files you edit, then this file. Folder files add rules; they never relax these. This file is always in effect, so folder files do not repeat it.

## Current state

The Yarn workspace and `@rovinos/schemas` package are scaffolded; later work adds the remaining packages and tooling.

## How to work here

1. Work from one GitHub issue. Each folder's `AGENTS.md` lists its local rules and boundaries.
2. Read `docs/engineering/CONVENTIONS.md`, the nearest folder `AGENTS.md`, and the issue body. The issue defines scope, expected behavior, tests, and acceptance criteria. Meet all of them and do not add scope.
3. Keep one issue per PR. Use the issue title for the PR title. Sign commits off with `git commit -s`.
4. Write the tests the issue lists and run them in the matching CI job: `static`, `unit`, `integration`, or `gates`.
5. In the PR description list what changed, how it was tested, any "(verify)" decisions, and follow-ups.
6. Add an empty progress marker under `docs/progress/`.
7. Before every push, merge current `origin/main`, then run the **full** repo-wide checks, not only the scoped ones: `yarn build`, `yarn lint`, `yarn typecheck`, and `yarn test:unit --coverage`. Push only when all four pass with zero errors and warnings, and report each command's result in the PR description. If your environment cannot run one (for example the Docker integration suites), say so explicitly; never call a failure "unrelated" without checking that `main` passes the same command.

## Repo map

- `packages/*`: libraries and apps. Allowed internal imports per package are in `docs/engineering/layers.json` (rendered into CONVENTIONS section 1 and each package's `AGENTS.md`; lint enforces it). No cycles.
- `infra/*`: compose, collector, dashboards, Kusto, alerts, k8s examples. `security/`: scanner rules and policies. `scripts/`: CI and generator scripts. `test/`: cross-package tests. `docs/`: documentation. `examples/`: runnable examples. `pipelines/`: Azure nightly pipeline configuration. `tools/eslint-plugin-harness/`: custom lint rules.

## Commands

- Install: `mise trust && mise install && yarn install --immutable` (Node 26, Corepack, and Yarn 4 are pinned).
- Repo-wide: `yarn lint`, `yarn typecheck`, `yarn test:unit`, `yarn test:integration` (needs compose services), `yarn test:canary`, `yarn test:replay`.
- Scope tests to one folder by passing its path, which is forwarded to Vitest: `yarn test:unit packages/core`, `yarn test:integration packages/store`.
- Checks: `yarn check:spdx`, `yarn check:dco`, `yarn check:licenses`, `yarn lint:telemetry`, `yarn docs:catalog --check`, `yarn gen:collector --check`.
- Agent index: `yarn gen:agents` regenerates the generated blocks in folder `AGENTS.md` files and CONVENTIONS section 1; `yarn check:agents` checks for drift and broken links and runs its tests. Folder `AGENTS.md` files list only extra, folder-specific commands.

## Rules that always apply

- TypeScript strict. No `any`, no non-null assertions, no `console.*`. Zod at every boundary. Inject `Clock`, `IdGenerator`, randomness.
- Errors are typed with a closed `code`. Telemetry and logs carry codes, never messages.
- Every source, shell, and YAML file starts with `// SPDX-License-Identifier: Apache-2.0` (or `#`).
- Telemetry: create spans only via `defineSpan`; attributes are Ids, Codes, enums, integers, booleans. Never export prompts, completions, tool arguments or results, exception messages, URLs with query strings, or file paths.
- Privacy: raw sensitive values exist only in the vault and in-flight memory at the tool boundary. Events, context, snapshots, files, and telemetry carry tokens. Tests use synthetic data only.
- Approvals: the model never decides authority. Policy runs in code on tokenized args; approvals are human decisions recorded in the log.
- Sandbox: never mount `docker.sock`; argv only, no shell strings; default deny.
- Lint: `yarn lint` must pass with zero errors and zero warnings. Never relax a rule to make code pass; inline suppressions need `-- <reason>` and some rules cannot be suppressed.
- Contracts: every data contract is one Zod schema with `z.infer` types; parse untrusted JSON and YAML only with `parseJson`/`parseYaml` (CONVENTIONS 3.10).
- MCP: target protocol 2026-07-28 with the TypeScript SDK v2 and MCP Apps (`io.modelcontextprotocol/ui`) for every human-facing UI (CONVENTIONS section 10). Never use the v1 SDK or deprecated MCP features.
- Never commit secrets, real keys, or real personal data. Never edit generated files (including the `BEGIN GENERATED` blocks in `AGENTS.md`) by hand; regenerate and commit.
- Do not weaken a guarantee, remove a negative-control test, or relax a lint rule to make a change pass.

## Done means

CONVENTIONS section 8: one issue per PR, signed-off commits, `yarn lint` and `yarn typecheck` clean (zero errors and zero warnings), the tests the issue lists in the job it names, SPDX headers, docs updated, a progress marker, and `yarn check:agents` passing.

## Stop and ask when

- The issue is ambiguous or contradicts CONVENTIONS or an `AGENTS.md`.
- A "(verify)" item turns out different from the issue (record the decision in the PR description).
- The change would weaken any rule under "Rules that always apply" or a folder's rules.
- The change touches a public interface, a schema listed in CONVENTIONS section 4, a boundary in `layers.json`, or a security-relevant default.
- A task is growing beyond one PR (split it and say so).

Otherwise prefer the simplest behavior that satisfies the acceptance criteria, and note the choice in a code header comment and the PR.
