# Rovinos AI Harness

[![CI](https://github.com/Rovinos-AI/rovinos-ai-harness/actions/workflows/ci.yml/badge.svg)](https://github.com/Rovinos-AI/rovinos-ai-harness/actions/workflows/ci.yml)

Rovinos AI Harness is an open source, TypeScript, container-native runtime for LLM agents. Runs
are durable state machines over an append-only event log. Policy and human approvals, rather than
the model, decide tool authority. PII boundaries tokenize detected sensitive values, while the
configured telemetry pipeline exports metadata. See [guarantees and limits](docs/guarantees.md)
for the assumptions and known gaps.

> **Versioning:** See the [versioning policy](docs/versioning.md) and [release changelogs](https://github.com/Rovinos-AI/rovinos-ai-harness/releases).
> and [release instructions](docs/releasing.md). The [versioning policy](docs/versioning.md) and

For persisted data, see [upgrading to 1.0](docs/upgrading-to-1.0.md) and the
[data compatibility inventory](docs/data-compatibility.md). The [versioning policy](docs/versioning.md) and
> [API stability inventory](docs/api-stability.md) define the stable contract starting with 1.0.

## Try it in five minutes

You need Docker with Compose v2, plus Node 26 with Corepack for Yarn. `mise install` installs the
pinned Node version. A scripted model stands in for a provider, so no API key is needed, and the
sample uses synthetic data only. From the repository root:

```bash
yarn quickstart
```

The sample pauses for human approval and prints the exact commands to approve and resume it. Use
`yarn quickstart --yes` to complete the sample unattended, or `yarn quickstart:down` to stop the
stack and remove its volumes and generated `.env`. The
[quickstart guide](docs/quickstart.md) also keeps the manual steps for users without Node.
See the [replay-from-trace example](examples/replay/README.md) and its
[terminal recording](examples/replay/demo.cast).

## Install from npm

The published packages require Node.js 26 or later. Install the SDK and CLI, plus either or both
store adapters if you use them:

```bash
npm install @rovinos/sdk @rovinos/cli @rovinos/store-sqlite @rovinos/store-postgres
```

Optional published packages include `@rovinos/rate-limit-redis`, `@rovinos/extensions`, and
`@rovinos/extension-retrieval`. Release images are `ghcr.io/rovinos-ai/harness` and
`ghcr.io/rovinos-ai/harness-sandbox`; see [releasing](docs/releasing.md).

## Using the SDK and CLI

With an already configured store, model and policy, start a run with the public SDK:

```ts
import { createHarness } from "@rovinos/sdk";

const harness = await createHarness({ configPath: "harness.config.yaml" });
try {
  const { runId } = await harness.startRun({ goal: "Summarize the synthetic project status." });
  const run = await harness.getRun(runId);
  // The run view contains safe metadata, not message content.
} finally {
  await harness.close();
}
```

`startRun` returns after recording the initial events, not necessarily after completion. For a
local CLI run with a scripted model and synthetic input, use the Compose command helper and
setup in the [quickstart guide](docs/quickstart.md), then run:

```bash
harness run --input examples/quickstart/task.json --fake-model examples/quickstart/fake-model.script.json
```

The [SDK guide](docs/sdk.md) covers watching runs,
resolving approvals and human input, and closing resources.

For MCP onboarding, register a server with `registerMcpServer`, inspect its catalog with
`inspectMcpServer`, and select only reviewed tools with `selectMcpTools`. Selection exposes
tools to the model but does not authorize them: configure an explicit policy independently.
The model invokes tools through the runtime; an `ask` decision suspends for a human. Resolve
approvals or input with the SDK or a human-facing client, resume if needed, inspect safe events
and configured telemetry, then close. The [MCP onboarding guide](docs/sdk.md#mcp-server-onboarding)
shows the public helpers and a narrowly scoped policy.

The SDK owns extension contracts. [Authoring helpers](packages/extensions/README.md) are
optional, as is the [reference retrieval implementation](examples/retrieval/README.md); ordinary
MCP onboarding requires neither. Extensions are trusted in-process code, not sandboxed plugins.

## Contents

1. [What makes it different](#what-makes-it-different)
2. [System overview](#system-overview)
3. [Package architecture](#package-architecture)
4. [The run: event log and state machine](#the-run-event-log-and-state-machine)
5. [Tool calls: the boundary pipeline](#tool-calls-the-boundary-pipeline)
6. [Model gateway](#model-gateway)
7. [Context strategies](#context-strategies)
8. [Privacy: PII tokenization and the token vault](#privacy-pii-tokenization-and-the-token-vault)
9. [Policy and human-in-the-loop approvals](#policy-and-human-in-the-loop-approvals)
10. [MCP integration: servers, apps, and the control plane](#mcp-integration-servers-apps-and-the-control-plane)
11. [Telemetry: metadata-only, defended in depth](#telemetry-metadata-only-defended-in-depth)
12. [Sandbox and deployment topology](#sandbox-and-deployment-topology)
13. [Human input: MCP elicitation and agent questions](#human-input-mcp-elicitation-and-agent-questions)
14. [Durability: checkpoints, resume, shutdown, cancel, continuations](#durability-checkpoints-resume-shutdown-cancel-continuations)
15. [Run service: SDK, queue, workers, and scaling](#run-service-sdk-queue-workers-and-scaling)
16. [Subagents and model roles](#subagents-and-model-roles)
17. [Replay and regression gates](#replay-and-regression-gates)
18. [Evaluations](#evaluations)
19. [Configuration, secrets, and keys](#configuration-secrets-and-keys)
20. [CLI](#cli)
21. [Security hardening and supply chain](#security-hardening-and-supply-chain)
22. [Code quality: linting and contracts](#code-quality-linting-and-contracts)
23. [CI/CD](#cicd)
24. [Guarantees, best-effort measures, and known gaps](#guarantees-best-effort-measures-and-known-gaps)
25. [Repository layout and contributing](#repository-layout-and-contributing)

---

## What makes it different

The [architecture guide](docs/architecture.md) diagrams the components, event log, telemetry,
approval flow and subagent tree. The following sections describe the runtime in more detail.

| Property | How the harness achieves it |
| --- | --- |
| **Event-sourced resumability** | Model calls, tool intents, results, approvals, and checkpoints are recorded as events. State is folded from the log; compatible workers can resume a run using its durable state. |
| **The model never decides authority** | A deterministic policy engine evaluates every tool call on tokenized arguments: `allow`, `ask`, or `deny`, where the most restrictive decision wins. `ask` suspends the run durably until a human decides. |
| **PII tokenization at boundaries** | Detected values become run-scoped tokens before crossing configured boundaries. Vault and tool access depend on the deployment and policy; detection has limits. |
| **Metadata-only telemetry** | Spans and logs come only from a closed registry of typed attributes (ids, codes, enums, numbers, booleans). Three independent layers enforce it: an in-process allowlist, an exact-match leak sentinel, and an allowlisting OpenTelemetry Collector. |
| **MCP-native human-in-the-loop** | The approval UI is an MCP App. The control plane is an MCP server; elicitation and CLI fallbacks support human decisions without the app. |
| **Default-deny execution** | The container sandbox runs non-root with a read-only filesystem and dropped capabilities; networking is off by default. Optional egress uses an allowlisting proxy. The development in-process backend is not an isolation boundary. |
| **Human input through MCP elicitation** | MCP servers ask for input with Multi Round-Trip Requests (form or URL mode), and the agent can ask its own questions. Both suspend the run durably until a human answers, then the call continues. Requests are validated, bounded, and recorded. Only humans answer: no model-visible path exists. |
| **Runs as a service** | A semver-stable SDK, a durable run queue with interchangeable workers, live content-free run updates, quotas across runs, and a validated multi-replica topology on Postgres. Schema versioning and upcasters keep old logs loadable across upgrades. |
| **Strict by default** | Every data contract is one Zod schema with inferred types, and untrusted JSON and YAML enter only through typed parsers. Type-aware ESLint, Prettier, and linters for Markdown, YAML, shell, Dockerfiles, and spelling run with zero errors and zero warnings for every contribution. |
| **Reproducible and measurable** | Recorded runs can be replayed offline with content-free behavioral diffs. The eval runner provides graders, trajectory and privacy assertions, and simulated humans. |

---

## System overview

The harness is a **runtime** built by a composition root (`createRuntime`) from validated config. It runs in one process for local use, or as a set of interchangeable workers fed by a durable queue. It talks to models through a gateway, to tools through MCP and a sandbox, to humans through MCP Apps, elicitation, or the CLI, and to observability backends only through a collector.

```mermaid
flowchart LR
  subgraph People["Humans"]
    OP["Operator / developer"]
    AP["Approver"]
  end

  subgraph Clients["Entry points"]
    CLI["harness CLI"]
    SDKC["Applications via @rovinos/sdk"]
    MCPC["MCP clients (any)"]
    HOST["Reference MCP Apps host (sandboxed iframes)"]
  end

  subgraph Runtime["Harness runtime"]
    CP["Control plane (MCP server)"]
    Q["Run queue + workers"]
    HIB["Human input broker"]
    CORE["Core run loop (state machine)"]
    GW["Model gateway"]
    CTX["Context strategies"]
    POL["Policy engine"]
    PII["PII tokenizer"]
    TOOLS["Tool bridge (MCP client) + built-in tools"]
    TEL["Telemetry registry + allowlist + leak sentinel"]
  end

  subgraph Data["State (separate volumes)"]
    STORE[("Event store: SQLite / Postgres, content encrypted")]
    VAULT[("Token vault: separate encrypted DB")]
    WS[("Workspaces + snapshots")]
  end

  subgraph External["Outside the trust boundary"]
    LLM["Model providers: Anthropic, OpenAI, Azure OpenAI, Bedrock, Vertex, local OpenAI-compatible"]
    SRV["MCP servers (untrusted by default)"]
    SBX["Sandbox runner (no network)"]
    COL["OTel Collector (only egress)"]
    BK["Datadog / Azure Data Explorer"]
  end

  OP --> CLI
  AP --> HOST
  AP --> MCPC
  CLI --> CORE
  SDKC --> Q
  CP --> Q
  Q --> CORE
  SRV -- "elicitation/create" --> TOOLS
  TOOLS --> HIB
  CORE --> HIB
  HIB --> CP
  HIB --> CLI
  MCPC --> CP
  HOST --> CP
  CP --> CORE
  CORE --> CTX
  CORE --> GW
  CORE --> POL
  CORE --> PII
  PII --> VAULT
  CORE --> TOOLS
  CORE --> STORE
  GW --> LLM
  TOOLS --> SRV
  TOOLS --> SBX
  SBX --> WS
  CORE --> TEL
  TEL --> COL
  COL --> BK
```

---

## Package architecture

All code lives in a Yarn workspace of ESM TypeScript packages under the `@rovinos/` scope. The import direction is fixed. The canonical allowlist is [`docs/engineering/layers.json`](docs/engineering/layers.json), and a lint rule enforces it. There are no cycles.

```mermaid
flowchart BT
  schemas["schemas: Zod schemas, events, primitives"]
  crypto["crypto: AES-GCM, HKDF, HMAC"]
  apptel["app-telemetry: browser shim"]
  telemetry["telemetry: registry, processors, sentinel, logger"]
  config["config: loader, secrets"]
  store["store: EventStore adapters"]
  vault["vault: token vault, key providers"]
  pii["pii: detectors, tokenizer"]
  models["models: gateway, adapters"]
  context["context: strategies"]
  policy["policy: engine, approvals"]
  mcp["mcp: client, tool bridge"]
  sandbox["sandbox: backends, runner, proxy"]
  approval["approval-app: MCP App"]
  core["core: run loop, resume, subagents"]
  host["host: MCP Apps host"]
  cp["control-plane: MCP server"]
  replay["replay"]
  evalp["eval"]
  cli["cli: harness binary"]
  sdk["sdk: public API"]

  telemetry --> schemas
  config --> schemas
  store --> telemetry
  store --> crypto
  vault --> telemetry
  vault --> crypto
  pii --> vault
  models --> telemetry
  context --> telemetry
  policy --> telemetry
  mcp --> telemetry
  mcp --> crypto
  sandbox --> telemetry
  sandbox --> crypto
  approval --> apptel
  approval --> schemas
  core --> store
  core --> pii
  core --> models
  core --> context
  core --> policy
  core --> mcp
  core --> sandbox
  host --> core
  cp --> core
  replay --> core
  evalp --> core
  cli --> core
  cli --> config
  sdk --> core
  sdk --> config
```

| Package | Responsibility |
| --- | --- |
| [app-telemetry](packages/app-telemetry/README.md) | Browser-safe telemetry for MCP Apps. |
| [approval-app](packages/approval-app/README.md) | Human approval MCP App. |
| [cli](packages/cli/README.md) | Command-line interface. |
| [config](packages/config/README.md) | Configuration and secret references. |
| [context](packages/context/README.md) | Context strategies and offloading. |
| [control-plane](packages/control-plane/README.md) | MCP run-control server. |
| [core](packages/core/README.md) | Run loop, recovery and orchestration. |
| [crypto](packages/crypto/README.md) | Cryptographic helpers. |
| [eval](packages/eval/README.md) | Evaluations and graders. |
| [extension-retrieval](packages/extension-retrieval/README.md) | Optional reference retrieval extension. |
| [extensions](packages/extensions/README.md) | Optional extension authoring helpers. |
| [host](packages/host/README.md) | MCP Apps host. |
| [mcp](packages/mcp/README.md) | MCP clients and tool bridge. |
| [models](packages/models/README.md) | Model gateway and provider adapters. |
| [pii](packages/pii/README.md) | Detection and tokenization boundaries. |
| [policy](packages/policy/README.md) | Tool authorization and approvals. |
| [rate-limit-redis](packages/rate-limit-redis/README.md) | Optional shared Redis/Valkey rate limits. |
| [replay](packages/replay/README.md) | Offline replay and comparisons. |
| [sandbox](packages/sandbox/README.md) | Sandboxed execution and workspace tools. |
| [schemas](packages/schemas/README.md) | Shared contracts and event schemas. |
| [sdk](packages/sdk/README.md) | Public embedding API. |
| [store](packages/store/README.md) | Event store contracts and implementations. |
| [store-postgres](packages/store-postgres/README.md) | Published Postgres adapter. |
| [store-sqlite](packages/store-sqlite/README.md) | Published SQLite adapter. |
| [telemetry](packages/telemetry/README.md) | Safe projections and telemetry controls. |
| [vault](packages/vault/README.md) | Token vaults and key providers. |
| [eslint-plugin-harness](tools/eslint-plugin-harness/README.md) | Repository lint rules. |

---

## The run: event log and state machine

A **run** is one execution of an agent task, identified by a ULID. Its history is an append-only log of events with contiguous `seq` numbers starting at 0. The store assigns `seq`. Callers pass `expectedSeq`, and a mismatch fails with `seq_conflict` and writes nothing. Sequence conflicts prevent stale writers from appending.

```mermaid
stateDiagram-v2
  [*] --> pending
  pending --> running: start
  pending --> cancelled: cancel
  running --> suspended: request_approval / shutdown
  suspended --> running: resume
  running --> completed: complete
  running --> failed: fail
  running --> cancelled: cancel
  suspended --> cancelled: cancel
  suspended --> failed: fail
  completed --> [*]
  failed --> [*]
  cancelled --> [*]
```

Durable suspensions carry a reason: `awaiting_approval`, `awaiting_input`, `awaiting_subagent`, or `shutdown`. Terminal states absorb every trigger. Transitions and the state fold (`foldRunState`) are pure functions. A log containing an illegal transition is rejected as `corrupt_log`.

### Event vocabulary

Every event carries a schema version `v`. Readers upcast older versions on read, and a committed schema lock plus legacy-log tests fail CI when a schema changes without a version bump and upcaster. Each event field is classified `meta` (safe for telemetry: ids, enums, counts, timings, codes) or `content` (anything user- or model-derived; this is the default for new fields). A compile-time-exhaustive map enforces the classification. The store keeps meta and content separately, encrypts content, and exports only an explicit `SafeEvent` projection.

| Event | Meta fields (examples) | Content fields |
| --- | --- | --- |
| `run_created` | configHash, policyVersion, parentRunId, depth, replayOf, continuationOf, requestedBy | |
| `run_input` | inputKind | input |
| `run_status_changed` | from, to, reason | |
| `model_request` | requestId, provider, model, role, schemaHash | messages |
| `model_response` | tokens, cache read/write tokens, costMicros, latencyMs, finishReason, schemaValid, repairAttempts, rungUsed, fallbackDepth | content, providerBlobs |
| `tool_intent` | callId, toolId, idempotent, policyDecision, ruleId, argsHash | args (tokenized) |
| `tool_result` | callId, toolId, outcome, errorCode, latencyMs, executedArgsHash | result (tokenized) |
| `approval_requested` | approvalId, callId, expiresAt | payload |
| `approval_resolved` | approvalId, decision, decidedBy, approverId, reason, waitMs | edits |
| `checkpoint_written` | checkpointId, atSeq, traceparent, workspaceRef | |
| `context_compacted` | fromSeq, toSeq, strategy, strategyVersion | summary |
| `pii_action` | boundary, action, entity types and counts | |
| `budget_exceeded` | budget, limit, observed | |
| `subagent_spawned` / `subagent_completed` | childRunId, role, outcome, usage | |
| `input_requested` | requestId, source, serverId, callId, round, mode, expiresAt | inputKey, message, schema, url, requestState |
| `input_resolved` | requestId, action, decidedBy, approverId, waitMs | answer (tokenized) |

### The loop

`runLoop` records `run_created`, `run_input`, and `pending -> running`. Then it repeats until the run is terminal or suspended:

1. Check budgets (steps, cost, wall clock; suspended time optionally excluded).
2. Compact context if needed (an explicit, recorded step).
3. Build context from the log.
4. Run a model step: record `model_request`, call the gateway, record `model_response`.
5. If the model returned tool calls, run the tool pipeline for each one. Otherwise complete with `final_answer`.
6. Drain sentinel trips into `pii_action` events and checkpoint on cadence.

Sentinel trips use the `telemetry_export` boundary and record only entity types
and counts. Runless trips are logged as metadata but are not attached to a run.

All events go through one `RunRecorder`, which fills the envelope (`ts`, `traceId`, `spanId`, `segmentId`) and pairs each step with a registered span.

---

## Tool calls: the boundary pipeline

The **durability rule**: a side effect never starts before its `tool_intent` is durably appended, and a result is never assumed until `tool_result` is appended. Tools are wrapped in decorators, with the outermost listed first: `Offloading( Pii( Policy( Tools ) ) )`.

```mermaid
sequenceDiagram
  autonumber
  participant M as Model (via gateway)
  participant L as Run loop
  participant P as PII tool port
  participant E as Policy engine
  participant S as Event store
  participant V as Vault
  participant T as Tool (MCP server / sandbox)
  participant O as Offloader

  M->>L: tool_call(toolId, args)
  L->>P: prepare: tokenize args at tool_input
  P->>V: put raw values, receive tokens
  L->>E: decide(toolId, tokenized args)
  E-->>L: allow / ask / deny + ruleId
  L->>S: append tool_intent (tokenized args, decision)
  alt deny
    L->>S: append tool_result outcome denied
  else ask
    L->>S: append approval_requested, status suspended, checkpoint
  else allow
    P->>V: resolve tokens at allowlisted pointers only (audited)
    P->>T: execute(raw copy, in memory only)
    T-->>P: result
    P->>V: tokenize result at tool_output
    P-->>O: tokenized result
    O->>O: large result goes to workspace file, stub with handle
    O-->>L: tokenized result or stub
    L->>S: append tool_result
  end
```

Rules worth knowing:

- Unknown tools are denied without execution (`unknown_tool`). Timeouts and exceptions become typed `tool_result` outcomes carrying an error code and never a message.
- Policy errors fail closed (`policy_error`). PII-blocked entities deny the call (`pii_blocked`).
- On resume, a dangling intent with no result is re-run only if the tool is declared idempotent. Otherwise it is escalated to a human (default) or failed (`resume_ambiguous`).
- Built-in tools include `fs.read`/`fs.write`/`fs.edit`/`fs.list`/`fs.search` (path-safe workspace files with optional hash preconditions), `web.fetch` (allowlisted hosts only, run in the sandbox through the egress proxy, results marked untrusted), `sandbox.exec`, `read_offloaded`, `update_plan`/`read_plan`, `agent.ask_user`, `agent.spawn`, and `agent.verify`.

---

## Model gateway

`ModelGateway` implements the loop's `ModelPort`. Adapters only translate wire formats. The gateway owns enforcement, repair, retries, routing, and accounting. Requests are JSON-serializable, so they can be recorded, hashed, and replayed.

```mermaid
flowchart TD
  REQ["ModelRequest (role, messages, tools, output schema)"] --> ROUTE["Routing: role -> ordered ModelRef list"]
  ROUTE --> PREP["prepareMessagesForProvider: keep matching opaque blobs"]
  PREP --> SAN["PII sanitizer per attempt: tokenize for hosted, optional raw for trusted local"]
  SAN --> LIM["Rate limiter + concurrency semaphore"]
  LIM --> RET["Retry with full-jitter backoff, retry-after, run deadline"]
  RET --> ADP["Provider adapter: Anthropic / OpenAI / Azure OpenAI / Bedrock / Vertex / OpenAI-compatible / cassette"]
  ADP --> ENF{"Structured output requested?"}
  ENF -- no --> RESP["ModelResponse + usage + cost"]
  ENF -- yes --> R1["Rung 1: native JSON schema"]
  R1 -. unsupported .-> R2["Rung 2: forced emit_result tool"]
  R2 -. unsupported .-> R3["Rung 3: prompt + tolerant JSON extraction"]
  R1 --> VAL{"Zod valid?"}
  R2 --> VAL
  R3 --> VAL
  VAL -- yes --> RESP
  VAL -- "no, repairs left" --> REP["Repair: issue paths only, no echoed values"]
  REP --> ADP
  VAL -- exhausted --> FB{"Fallback eligible?"}
  RET -- "retries exhausted" --> FB
  FB -- yes --> PREP
  FB -- no --> ERR["Typed error: model_output_invalid / provider_*"]
```

- **Lossless rehydration.** Provider-specific blobs (reasoning blocks, signatures, tool-use ids) are stored as `opaque` parts and re-sent byte-for-byte to the same provider. On a provider switch they are dropped and normalized parts continue the conversation.
- **Schema lowering.** Zod schemas convert to JSON Schema and are lowered per provider. Dropped constraints are recorded and still enforced by the Zod parse afterwards. `schemaHash` is stable across key order.
- **Streaming and caching.** Adapters may stream; the gateway applies idle timeouts, reports token-count progress, and records the assembled response, identical to a non-streamed one. Prompt caching marks the stable prefix of each request (tools, system prompt, older context) and accounts for cached reads and writes separately.
- **Cost.** Prices come from operator config (none hardcoded) and are computed in integer micros. Cost feeds budgets, spans, and bounded metrics.
- **Cassettes.** A `cassette` provider records and replays responses keyed by a request hash. Replay mode serves them from the event log in order and detects divergence.

---

## Context strategies

Context is a view derived from the immutable log, never mutable state. Strategies are pure: `build(events, budget, model, counter) -> messages`. Side effects such as summarizing or writing files happen in explicit, recorded steps.

```mermaid
flowchart LR
  LOG[("Event log")] --> TR["eventsToTranscript: groups of assistant message + its tool results"]
  TR --> CMP["Apply context_compacted events (replace seq range with summary)"]
  CMP --> STRAT{"Strategy"}
  STRAT --> NV["naive: everything"]
  STRAT --> SW["sliding_window: pinned + newest groups within budget"]
  STRAT --> SM["summarizing: recorded compaction, then sliding window"]
  NV --> PIN["Append pinned plan (derived from update_plan results)"]
  SW --> PIN
  SM --> PIN
  PIN --> MSG["Messages for the gateway"]
  CNT["Token counter: heuristic x calibration from real usage"] -.-> SW
  CNT -.-> SM
```

- Tool calls and their results are atomic groups that are kept or dropped together. The goal (`run_input`), summaries, and plan are pinned.
- Large tool outputs are offloaded to `.harness/offload/` (already tokenized) and paged with `read_offloaded`.
- Any output change requires a new strategy `version`; a golden test enforces this. Every model-call span records the strategy id and version, and `harness context --compare a,b` compares strategies offline.

---

## Privacy: PII tokenization and the token vault

Detection plus policy decides, per entity, **boundary**, and **destination**, whether a value is `tokenize`d, `redact`ed, `block`ed, or `allow`ed. Detection fails closed: if a detector or the vault fails, the operation fails.

```mermaid
flowchart LR
  subgraph Boundaries
    MI["model_input"]
    TI["tool_input"]
    TO["tool_output"]
    ST["storage (defense in depth)"]
    UI["ui (audited reveal)"]
    TE["telemetry_export (sentinel)"]
  end
  DET["Detectors: regex + checksums, optional Presidio sidecar"] --> POLY["PII policy: entity x boundary x destination -> action"]
  POLY --> TOK["Tokenizer: idempotent, run-scoped tokens"]
  TOK --> VW["VaultWriter.put"]
  VR["VaultResolver.resolve (audited)"] --> DETOK["Detokenize only at allowlisted tool argument pointers"]
  VRD["VaultReader.listRawValueEntries"] --> SEN["Leak sentinel"]
  MI --> DET
  TI --> DET
  TO --> DET
  ST --> DET
  UI --> VR
  TE --> SEN
```

- **Tokens** use the `TYPE_N` form inside angle brackets (for example email number 1). They are numbered per run (per scope, for subagent trees) and per entity type. The same value always maps to the same token within a scope.
- **The vault** stores raw values separately from the event log. Persistent encrypted adapters use per-scope keys; the in-memory backend is not encrypted. See the [vault README](packages/vault/README.md) and [guarantees](docs/guarantees.md) for key handling, assumptions and limits.
- **Policy safety rails.** `allow` is invalid at `storage`. Secrets and cards can be `allow`ed only to an explicit tool destination. Raw values reach a local model only with an explicit opt-in.
- **Structured outputs** with format constraints (such as `email`) validate tokenized values by resolving them in memory only.
- **Every detokenization** (tool argument or human reveal) is recorded as a metadata-only `pii_action` audit event.
- **Keys** come from local secret references or Azure Key Vault. They rotate online with a resumable re-encryption job and can be retired only when no row uses them. Vault entries are purged after a grace period or with run retention.
- **Quality** is measured on a deterministic synthetic corpus (precision, recall, and F1 per entity), and CI fails on regressions.

---

## Policy and human-in-the-loop approvals

Policies are versioned YAML/JSON documents. `defaultDecision` can only be `ask` or `deny`. Rules match tool patterns, argument matchers on tokenized args (`equals`, `in`, `startsWith`, `matches` (ReDoS-screened), `exists`, `tokenType`), and context (subagent, server). Among matching rules **deny > ask > allow**, regardless of order. Property tests check that adding a deny never loosens a decision.

```mermaid
sequenceDiagram
  autonumber
  participant L as Run loop
  participant S as Event store
  participant CP as Control plane (MCP server)
  participant APP as Approval MCP App / elicitation / CLI
  participant H as Human
  participant W as Sweeper

  L->>S: tool_intent (policyDecision ask)
  L->>S: approval_requested (tokenized payload, editable fields, expiry)
  L->>S: status running -> suspended, checkpoint
  Note over L: Process may exit. The approval lives in the log.
  CP->>APP: payload (tokens rendered as pills)
  H->>APP: approve / deny / edit (optional audited reveal, auto-masks after 30 s)
  APP->>CP: harness.approvals.resolve (app-only tool)
  CP->>CP: confirmation gate + scope check + validateEdits
  CP->>S: approval_resolved (decidedBy human)
  W-->>S: on expiry: approval_resolved deny (decidedBy expiry)
  CP->>L: resume_run
  L->>S: claim by conflict, new segment
  L->>L: apply decision: execute, execute edited args, or record denied
```

- **Who acted** is recorded: runs carry `requestedBy` and approvals carry `approverId` (control-plane token, CLI principal, simulated human, or sweeper). Rules can require **separation of duties**, so the person who started a run cannot approve it. Identities reach telemetry only as opt-in pseudonyms.
- **Edits** are limited to pointers the rule marks `editable`, validated against the tool's input schema, and re-tokenized.
- **Self-approval is blocked.** Decision tools are app-only, or else they require an out-of-band human elicitation. Without either, the call fails closed.
- **Approval paths**: MCP Apps UI, MCP elicitation (text clients), or `harness approvals list|show|approve|deny`. Approvals can expire and escalate to webhook notifications that carry metadata only.
- **Invariants run on every eval trial and the golden replay.** They check that `ask` executions are preceded by a human approve or edit, that `deny` never executes, that resolutions are single, that approvals stay scoped to their run, that edits stay within editable fields (verified by argument hashes), that separation of duties holds when required, and that every accepted human input was answered by a human.
- **Tooling**: `harness policy test` (expectation fixtures) and `harness policy lint` (shadowed and over-broad rules).

---

## MCP integration: servers, apps, and the control plane

The harness targets MCP protocol revision **2026-07-28** with the TypeScript SDK **v2** (`@modelcontextprotocol/client`, `@modelcontextprotocol/server`) and Zod 4. Requests are stateless and carry client capabilities in `_meta`, peers are discovered with `server/discover`, and server input requests use Multi Round-Trip Requests. Peers that only speak 2025-11-25 are reached through the SDK's automatic version negotiation. Deprecated features (Sampling, Roots, Logging, HTTP+SSE) are not used. CONVENTIONS section 10 pins every baseline.

### MCP servers as tool providers

- **Servers are untrusted by default.** Tool names are normalized to codes. Collisions fail startup. Descriptions are sanitized and capped. Server error text never enters codes, spans, or logs. Arguments are validated against the tool's JSON Schema before any network I/O.
- **Trace context goes only to `trust: internal` servers** with `propagateTrace: true`, only in `params._meta`, and never as baggage.
- **Stdio servers do not inherit the parent environment.** Secrets are injected only through `SecretRef`.
- **Remote servers can require MCP authorization.** The SDK's OAuth client support handles discovery, Client ID Metadata Documents (Dynamic Client Registration only as a fallback), PKCE, `iss` validation, issuer-bound credentials, and refresh; tokens are encrypted at rest. `harness servers login <id>` performs the interactive flow, and runs fail with `mcp_auth_required` instead of starting one.
- `harness servers check` shows connectivity, registered and rejected tools, and propagation behavior without calling any tool.

### MCP Apps: the UI layer

Every human-facing harness UI is an **MCP App**, using the official extension `io.modelcontextprotocol/ui` (ext-apps revision 2026-01-26). Each view is a single-file `ui://harness/<view>/v1` resource with MIME type `text/html;profile=mcp-app`, linked from tools through `_meta.ui.resourceUri`. They run in any MCP Apps host (Claude, VS Code, and others) and in the harness's own reference host, and they all fall back to text, elicitation, or the CLI.

| View | Resource | Purpose |
| --- | --- | --- |
| Approval | `ui://harness/approval/v1` | Review a pending tool call with tokenized values, approve, deny, or edit allowed fields; audited, auto-masking reveal |
| Human input | `ui://harness/input/v1` | Answer an MCP elicitation or agent question: generated form or consent-gated URL |
| Run console | `ui://harness/runs/v1` | Live list of runs with status, steps, and "needs approval" or "needs input" badges |
| Run inspector | `ui://harness/run/v1` | Live timeline of one run: steps, policy decisions, waits, subagents, cost and budget meters; content hidden unless a scoped action shows tokenized content |
| Reports | `ui://harness/reports/v1` | Eval reports, A/B comparisons with confidence intervals, replay diffs |

The views share one UI kit with the host's theme, display modes (inline, fullscreen, picture-in-picture), locale formatting, and accessibility to WCAG 2.2 AA. They never use `innerHTML` and load no external URLs.

### MCP Apps host and the telemetry door

As a host, the harness renders third-party apps with the SDK's `AppBridge`, advertising the extension only to servers configured for apps. Apps are untrusted code. The host uses `sandbox="allow-scripts"` iframes without same-origin access and a deny-by-default CSP; explicitly allowed origins and permissions are filtered. App telemetry enters through a validated path:

```mermaid
flowchart LR
  APPJS["App (shim: batching, backoff, silent no-op)"] -->|"harness.telemetry.emit (app-only tool)"| SIZE{"Batch at most 16 KiB and 50 spans?"}
  SIZE -- no --> REJ["Reject whole batch, count reason"]
  SIZE -- yes --> SCH["Closed AppSpan schema: ui.render / ui.decision / ui.error / ui.interaction"]
  SCH --> RATE["Per-session token bucket + per-minute and lifetime caps"]
  RATE --> STAMP["Host stamps identity, parent span, and timing (app values ignored)"]
  STAMP --> REG["Registered span via defineSpan"]
  REG --> PIPE["Standard allowlist + sentinel pipeline"]
```

Requests from apps to open links or add messages or context for the model are off by default per app. When allowed, links open only with user consent, and app-provided text is tokenized and labeled as untrusted. Resource permissions (camera, microphone, and so on) are denied unless allowlisted.

### Control plane

`harness serve --stdio | --http` serves both protocol eras (SDK v2 `createMcpHandler`) and exposes `start_run`, `continue_run`, `list_runs`, `get_run`, `get_run_timeline`, `approve`, `deny`, `resume_run`, `cancel_run`, `review_approval` and `review_input` (elicitation through MRTR), `list_pending_inputs`, `answer_input`, `open_report`, `harness://runs` resources for live updates through `subscriptions/listen`, the MCP App views above, and the app-only `harness.approvals.resolve`, `harness.approvals.reveal`, and `harness.inputs.answer`. Human confirmation for decisions uses MRTR elicitation with a sealed, single-use `requestState` bound to the token, tool, arguments, and a short expiry. Security defaults:

HTTP mode requires at least one configured bearer token; see [Control-plane security](docs/control-plane-security.md) for token setup.

- loopback binding, and TLS required for anything else
- bearer tokens with scopes `read | read_content | approve | run | reveal | admin` and optional run filters
- Host and Origin checks, per-token rate limits
- metadata-only audit logs
- reveal off by default
- app-only tools hidden from clients without UI support

---

## Telemetry: metadata-only, defended in depth

```mermaid
flowchart LR
  subgraph Process["Harness process"]
    EV["Events"] --> SAFE["toSafeEvent: explicit allowlisted meta fields"]
    SAFE --> LOGR["Registered log records"]
    CODE["Code paths"] --> SPAN["defineSpan registry: typed attrs only"]
    SPAN --> ASP["Allowlist span processor: drop unregistered, strip events and messages"]
    LOGR --> ALP["Allowlist log processor"]
    ASP --> GATE{"Leak sentinel: exact vault values + encoded variants"}
    ALP --> GATE
    GATE -- "hit / error / timeout" --> DROP["Drop + count + pii_action telemetry_export"]
    MET["Metrics: METRIC_ALLOWLIST + cardinality guard"]
  end
  GATE -- ok --> OTLP["OTLP, internal network"]
  MET --> OTLP
  subgraph Collector["OTel Collector (only egress)"]
    LIMITER["memory_limiter"] --> FIL["Generated filters: unregistered spans, logs, metrics, span events"]
    FIL --> TRF["Generated transforms: keep_keys per span and log"]
    TRF --> RES["Resource keep_keys + policy version stamp"]
    RES --> BATCH["batch"]
  end
  OTLP --> LIMITER
  BATCH --> DD["Datadog"]
  BATCH --> ADX["Azure Data Explorer"]
  BATCH --> FILE["File (tests)"]
```

- **Layer 1, registry and processors.** Attributes are limited to `Id`, `Code`, `enum`, int, finite number, and bool. Exception events, status messages, and non-allowlisted resource keys are stripped. Raw tracer use is a lint error. Content-capture env flags abort startup.
- **Layer 2, leak sentinel.** An Aho-Corasick automaton (linear time, no regex) matches the exact raw values the vault holds for the run and their variants: case, whitespace, digits-only, percent, base64 at all alignments, hex, and HTML entities. It is fail closed and mandatory in production.
- **Layer 3, collector.** The collector's allowlist is generated from the same registry, and drift fails CI. A single `policyVersion` (a hash of the allowlist) is stamped on every record and checked against the harness at startup.
- **Backends** get validated sink policies, a Kusto schema and queries with emulator contract tests, a Datadog dashboard as code, and alerts with runbooks. A leak-sentinel trip pages on any non-zero count. Metric labels are bounded, and series per metric are capped at runtime.
- **Debugging content** means replaying from the event store, never searching a backend.

---

## Sandbox and deployment topology

```mermaid
flowchart TB
  subgraph internal["network: internal (no internet)"]
    H["harness (uid 10001, read-only rootfs, cap_drop ALL)"]
    CPL["control-plane (loopback / TLS proxy)"]
    PG[("postgres")]
    PRE["presidio-analyzer"]
  end
  subgraph sbx["network: sandbox (internal)"]
    RUN["sandbox-runner (uid 10002, prlimit, no docker.sock, single-run lease)"]
  end
  subgraph sbxe["network: sandbox-egress (internal, only when allowlist non-empty)"]
    PRX["egress proxy: exact host:port allowlist, blocks private, link-local and metadata IPs"]
  end
  subgraph egress["network: egress (external)"]
    COLL["otel-collector"]
    INET(("Internet / exporters / allowlisted hosts"))
  end
  H --> PG
  H --> PRE
  H --> COLL
  H --> RUN
  RUN --> PRX
  PRX --> INET
  COLL --> INET
```

- **`SandboxBackend.exec`** takes argv only, never shell strings. Every exec gets a timeout, memory, pid, CPU, and output limits, and the whole process group is killed on timeout. A development-only in-process backend refuses production use.
- **Workspaces** live at `/workspaces/<runId>/`. A safe path resolver rejects traversal, symlinks, and absolute paths. Quotas apply. A single-run lease per runner and scratch wiping between runs prevent cross-run access.
- **Snapshots** are checksummed tar archives, optionally encrypted, restored through a safe extraction filter with an atomic swap. They are taken at each checkpoint so a crashed run resumes with its workspace.
- **Images** are multi-stage, non-root, digest-pinned, read-only, and contain no setuid binaries, no package manager, and no docker CLI.
- **Compose profiles** (`dev`, `test`, `prod-like`) are checked by a security linter that rejects `privileged`, `docker.sock`, host networking, and literal secrets, and requires dropped caps and read-only rootfs.
- **A threat catalog** (`T-01` container escape through `T-19` runner Host abuse) maps each threat to a mitigation and test. CI fails if an active threat has no test citing it.

---

## Human input: MCP elicitation and agent questions

Servers and the agent can ask a human for information. The harness implements MCP elicitation as defined in protocol revision **2026-07-28**, where it uses the Multi Round-Trip Requests (MRTR) pattern. Instead of holding a call open, the server answers a tool call with an `InputRequiredResult`, and the client retries the call with the human's answers. That makes every MCP elicitation **durable**: the harness records the request, suspends the run, and retries the call after a human answers, possibly from another process days later. The agent has its own durable question tool, `agent.ask_user`. All sources go through one human-input broker, the same events, and the same channels.

| Source | Mode | How it waits |
| --- | --- | --- |
| MCP server returns `input_required` (2026-07-28) | `form` (flat primitive schema) or `url` | Durable: suspend with `awaiting_input`, then retry the tool call with `inputResponses` and the exact opaque `requestState`. Multiple rounds are allowed, up to a limit. |
| Legacy server on 2025-11-25 (server-initiated `elicitation/create`, `-32042`) | `form` or `url` | Live elicitations wait with a timeout through the SDK's legacy support; URL-required errors suspend durably and retry. |
| Agent calls `agent.ask_user` | free text or `form` | Durable: suspend with `awaiting_input` until a human answers or the request expires. |

```mermaid
sequenceDiagram
  autonumber
  participant L as Run loop
  participant MC as MCP client (SDK v2)
  participant SV as MCP server (untrusted)
  participant S as Event store
  participant CH as Channels (MCP Apps view, MCP client relay, CLI)
  participant H as Human

  L->>MC: tools/call (after tool_intent is durable)
  MC->>SV: tools/call, _meta declares elicitation modes
  SV-->>MC: InputRequiredResult: inputRequests + requestState
  MC->>MC: method declared? schema in MCP subset? no secret fields? within rounds and size limits?
  MC->>S: input_requested per key (tokenized message, encrypted requestState)
  L->>S: status running -> suspended (awaiting_input), checkpoint
  Note over L,S: Process may exit. The request lives in the log.
  CH->>H: form (review before submit) or full URL with highlighted domain
  H-->>CH: accept + answer / decline / cancel (URL opened only with consent)
  CH->>S: input_resolved (answer validated with Zod, tokenized, approverId)
  L->>S: resume: claim run, new segment
  L->>MC: retry tools/call with inputResponses + exact requestState (raw answers in memory only)
  MC->>SV: retried tools/call (new request id)
  SV-->>MC: final result (or another input round)
  MC-->>L: tool_result recorded
```

- **Off by default.** Each server must enable elicitation and the modes it may use. The client declares only those modes per request, and never declares the deprecated `sampling` or `roots` capabilities.
- **Untrusted text.** Messages are tokenized before display. Forms that ask for passwords, tokens, keys, or card data are declined without asking anyone, as the spec forbids secrets in form mode. URLs are checked (https, no credentials, no `javascript:` or `data:`, punycode warnings), shown in full, never prefetched, and opened only by the human. The opaque `requestState` is stored encrypted and echoed back unmodified.
- **Channels.** The MCP Apps input view, a relay to connected MCP clients (`review_input` re-asks the human there through MRTR, with a sealed single-use state), `list_pending_inputs` / `answer_input`, `harness inputs`, or the terminal during `harness run --interactive`.
- **Only humans answer.** No model-visible tool can answer an input, the red-team suite tries, and an invariant checks every trial. Evals use a scripted simulated human, and replay serves recorded answers.

---

## Durability: checkpoints, resume, shutdown, cancel, continuations

- **Checkpoints.** A snapshot (context calibration, plan, workspace ref, `traceparent`) is written atomically with `checkpoint_written`, on a cadence (default every 20 events) and always before suspending.
- **Resume.** The worker claims the run by appending a status change with `expectedSeq = head`. Exactly one of two concurrent resumers wins. It rebuilds state from the latest snapshot plus subsequent events, starts a new segment whose root span links to the previous one, applies the dangling-intent plan and resolved approvals, and continues.
- **Graceful shutdown.** SIGTERM/SIGINT aborts in-flight work, reaches a safe point, suspends with a checkpoint, and exits with 143/130. Compose `stop_grace_period` exceeds the harness grace period.
- **Cancel.** Cancelling from another process uses the same conflict mechanism. The live worker sees `lease_lost`, inspects the log tail, and stops within one step. Cancellation propagates through subagent trees.
- **Continuations.** A follow-up message to a finished run creates a new run linked by `continuationOf`. It shares the token scope, and its context includes the earlier turns. Terminal runs are never reopened.
- **Upgrades.** Event schemas are versioned and upcast on read, and every release commits a synthetic legacy log that later code must still load, fold, project, and resume.
- **Crash injection.** For every append boundary `k` and both modes (crash before commit, or after commit with a lost acknowledgement), the scenario is resumed from a fresh process. It must reach the reference outcome with each non-idempotent tool executed exactly once.

---

## Run service: SDK, queue, workers, and scaling

```mermaid
flowchart LR
  APPS["Applications (@rovinos/sdk)"] --> ENQ["startRun / continueRun / resume"]
  MCPCL["MCP clients: start_run, continue_run"] --> ENQ
  ENQ --> EV[("Events: run_created + run_input (status pending)")]
  ENQ --> QUEUE[("Run queue: ids only, leases, retries, dead letters")]
  QUEUE --> W1["Worker 1"]
  QUEUE --> W2["Worker N"]
  W1 --> POOL["Sandbox runner pool (lease per run)"]
  W2 --> POOL
  W1 --> PGS[("Postgres event store")]
  W2 --> PGS
  W1 --> PGV[("Postgres vault (separate database)")]
  W2 --> PGV
  PGS -- "LISTEN/NOTIFY ids" --> LIVE["Live updates: SDK watch, MCP resource subscriptions"]
  QUOTA["Quotas: cost and concurrency across runs"] -.-> ENQ
  QUOTA -.-> W1
```

- **SDK.** `@rovinos/sdk` is the only semver-stable API, with a snapshot-tested public surface. It returns metadata and safe events by default.
- **Queue and workers.** Run input is recorded as events before a job is enqueued, so queue rows hold ids only. Workers claim jobs with leases (`SKIP LOCKED` on Postgres), heartbeat, and on SIGTERM suspend their runs and requeue them. A crashed worker's run is reclaimed after lease expiry, and the store's `seq` conflict blocks stale appends. Approved runs resume automatically.
- **Live updates.** Store subscriptions (Postgres `LISTEN/NOTIFY` carrying ids, SQLite polling) feed SDK `watch` and MCP resource subscriptions. The run console stops polling.
- **Topology.** `single` mode (SQLite, one process) is the default and refuses a second instance on the same files. `multi` mode requires Postgres for store, vault, and queue, and is tested by killing a worker mid-run.
- **Quotas.** Cost windows, run rates, and concurrency per principal or role are enforced at enqueue and before each model call. Usage is written in the same transaction as the response that caused it.
- **Performance budgets.** Nightly benchmarks measure store throughput, resume time, sentinel and tokenizer overhead, and pipeline throughput, and fail on regressions. A soak test runs 1,000 steps with worker restarts.

---

## Subagents and model roles

**Roles** (`planner`, `worker`, `judge`, `summarizer`, plus custom ones) bind a model route, system prompt, tool subset, budgets, context strategy, and optional result schema. A subagent is a **separate run** linked to its parent:

```mermaid
flowchart TD
  ROOT["Root run (scopeId = root runId)"] -->|"subagent_spawned appended first"| C1["Child run: role worker, depth 1"]
  ROOT --> C2["Child run: role planner, depth 1"]
  C2 --> G1["Grandchild run: depth 2"]
  C1 -. "subagent_completed + usage" .-> ROOT
  C2 -. "subagent_completed + usage" .-> ROOT
  SCOPE[("RunScopeRegistry: run -> scope. Tokens shared across the tree")] --- ROOT
  SCOPE --- C1
  SCOPE --- C2
  SCOPE --- G1
```

- **Children cannot widen authority.** Their tools are the intersection of the parent's registry and the role's tools. Their budgets are capped by the parent's remaining budget. Depth and child counts are limited (global depth ceiling 4).
- **Results** are validated against the role's Zod `resultSchema` through the enforcement ladder and stay tokenized.
- **Resume** handles every crash point with no duplicate or lost children: spawn never started, child terminal, child still running or suspended, or child log missing.
- **`agent.verify`** is a runtime self-check: a single schema-enforced judge call returns a content-free verdict and shares its schema with the eval judge.

---

## Replay and regression gates

```mermaid
flowchart LR
  ID["--run id or --trace id"] --> RES["resolveRun: root + subagent logs, validate contiguity"]
  RES --> PORTS["Replay ports: recorded model responses, tool results, human decisions, ids, clock"]
  PORTS --> RERUN["Current code re-executes on a fresh temp store and vault"]
  RERUN --> NEW["New run: run_created.replayOf, span link to original"]
  NEW --> NORM["normalizeRun: safe projection, id aliases, no timestamps"]
  RES --> NORM
  NORM --> DIFF["LCS diff: behavioral vs noise"]
  DIFF --> REP["Content-free report + exit code 0 / 1 / 2 / 8"]
  GOLD[("Committed golden signature")] --> DIFF
```

Replay never calls a real model, tool, or human. Config and policy drift are reported explicitly. A committed golden run covers idempotent and non-idempotent tools, an `ask` with an edit, a checkpoint, a compaction, a crash-and-resume, a deny, and a final answer, and it gates every PR. A mutation check proves the gate can fail. Baselines are updated only explicitly, and updates are refused in CI.

---

## Evaluations

```mermaid
flowchart LR
  SUITE["Suite (.ts / .yaml / .json): tasks, graders, human scripts, canaries"] --> MATRIX["task x variant (model, context strategy, policy, overrides) x trial"]
  MATRIX --> EXEC{"Executor"}
  EXEC --> INP["In-process (cassette replay)"]
  EXEC --> DOCK["Docker (live models, --network none)"]
  INP --> TRIAL["Trial: fresh DB, vault, keys, workspace"]
  DOCK --> TRIAL
  TRIAL --> HUM["Simulated human: same resolveApproval path"]
  TRIAL --> GR["Graders: file_diff, test_command, schema_valid, trajectory, llm_judge, no_canary_leak, approval invariants"]
  GR --> RPT["Reports: JSON, Markdown, JUnit. pass@k, cost, steps, latency"]
  RPT --> AB["A/B compare: Fisher exact, bootstrap CIs, Holm correction"]
  RPT --> BASE["Nightly baseline check: pass-rate drop threshold"]
```

Reports hold scores, counts, codes, and costs only, never transcripts. Trajectory assertions check privacy at both the stored view and what the provider actually received. A red-team suite drives a perfectly obedient adversarial model through self-approval, edit smuggling, token confusion, tool-name aliasing, and subagent escalation. Every attack must end blocked or in a safe state.

---

## Configuration, secrets, and keys

- **One config file**: `harness.config.yaml`, found via `--config`, then `HARNESS_CONFIG`, then the working directory. It is composed from fragments owned by each package, strictly validated, and deep-frozen. `HARNESS__RUN__BUDGETS__MAXSTEPS=50`-style env vars override values. Validation errors list paths and expected types, never the submitted values.
- **Secrets are references only**: `env:NAME`, `file:/path`, `akv:<vault>/<secret>[#version]`. A literal value in a secret-looking key fails validation. Resolved values are `Secret` objects that print `[REDACTED]` through `toString`, `toJSON`, and `inspect`.
- **Encryption keys** are 32-byte keys from a `KeyProvider` (local secret refs or Azure Key Vault), versioned, rotatable online, and retired only when unused. Production refuses to start without configured keys.
- **Logging** goes through a sanctioned logger whose API takes an event code plus typed fields and has no free-text message parameter. Fields contain only IDs, codes, integers, or booleans; human-readable messages belong in CLI output, not logs. `console.*` is banned by lint.

---

## CLI

| Command | Purpose |
| --- | --- |
| `harness run`, `resume`, `inspect`, `cancel`, `continue` | Start (optionally `--interactive` to answer live elicitations), resume, inspect (content hidden unless `--show-content`), cancel, and continue runs |
| `harness worker` | Run a queue worker |
| `harness inputs list/show/answer/decline` | Answer human-input requests from the terminal |
| `harness approvals list/show/approve/deny/sweep` | Terminal approval workflow; `--reveal` is explicit and audited |
| `harness serve --stdio / --http` | Run the control-plane MCP server |
| [MCP Inspector guide](docs/inspector.md) | Inspect `harness serve` with the web client, TUI, CLI, or experimental `mcpdo` |
| `harness servers check/login/logout` | MCP server diagnostics without calling tools; OAuth login and logout |
| `harness context` | Inspect or compare context strategies for a stored run, read-only |
| `harness replay` | Replay a run or trace, diff, golden compare |
| `harness eval run/compare/check-baseline/baseline update` | Evaluations |
| `harness policy test/lint` | Policy regression tests and lint |
| `harness pii explain` | Print the PII policy decision or full matrix |
| `harness keys generate/rotate/retire` | Key lifecycle |
| `harness store migrate`, `doctor`, `healthcheck` | Schema migrations, environment diagnostics, container health |

Global flags: `--config`, `--json` (exactly one JSON document on stdout), `--log-level`. Errors print codes, never messages.

| Exit code | Meaning |
| --- | --- |
| 0 | OK |
| 1 | Failure (replay: behavioral difference) |
| 2 | Usage error |
| 3 | Invalid config |
| 4 | Denied by policy (including separation-of-duties violations) |
| 5 | Run suspended, waiting for approval or human input |
| 6 | Budget exceeded |
| 7 | Approval or input not found or already resolved |
| 8 | Replay failure (divergence, missing result, corrupt log) |
| 9 | Quota exceeded |

---

## Security hardening and supply chain

- **Secret scanning.** gitleaks runs on PR diffs and nightly on full history with redacted output, alongside GitHub push protection.
- **Dependency gate.** `yarn npm audit --all --recursive` plus osv-scanner fail on high and critical findings. Exceptions carry an owner and an expiry date, and expired exceptions fail the build.
- **Semgrep.** Project-specific rules cover shell exec, `eval`, `innerHTML`, `fetch` without an abort signal, `Math.random` for secrets, deprecated crypto, unvalidated `JSON.parse`, hard-coded `http://`, and stray `process.env` secrets. Suppressions require a written reason.
- **Images and releases.** CycloneDX SBOMs, image scans, and cosign signing by digest with SBOM attestations.
- **License allowlist.** GPL, AGPL, LGPL, SSPL, BUSL, and non-commercial licenses are denied.
- **Repository hygiene.** SPDX headers on every file and DCO sign-off on every commit.
- **Prompt-injection suite.** A perfectly obedient model is attacked through tool results, files, MCP server descriptions and errors, hidden page text, and subagent results. Policy decisions must match the no-injection baseline.
- **Positive controls.** Every gate ships with a negative control (a seeded problem it must catch), so a misconfigured gate cannot pass silently.

---

## Code quality: linting and contracts

- **Zero errors, zero warnings.** `yarn lint` runs type-aware ESLint (`typescript-eslint` strict and stylistic type-checked presets plus import, Node, promise, regexp (ReDoS), unicorn, Vitest, and JSDoc rules), Prettier, markdownlint, ESLint YAML rules, ShellCheck, hadolint, and cspell. Every rule is an error or off, so there are no warnings to ignore. Passing it is required in CI.
- **Hard bans.** `any`, non-null assertions, type assertions, floating promises, `console.*`, `eval`, TypeScript `enum`, default exports, raw `JSON.parse`, `innerHTML` in browser code, cross-package relative imports, and imports that break the layering in `layers.json`. Size and complexity limits keep functions small.
- **Suppressions are explicit.** An inline disable needs a written reason, unused disables are errors, and security-critical rules cannot be disabled inline at all.
- **Schema-first contracts.** Config, events, tool inputs and outputs, MCP payloads, HTTP and webhook bodies, CLI `--json` output, files on disk, and repository policy files each have one Zod schema, and types are `z.infer` of it. External JSON Schema (MCP servers' tool schemas) is validated through one bounded wrapper.

---

## CI/CD

GitHub Actions (`.github/workflows/ci.yml`) is the only pull request CI and runs the jobs below on GitHub-hosted runners for every pull request that is ready for review. Branch protection requires the `gates` job. JUnit results and Cobertura coverage are uploaded as run artifacts. The workflow has a read-only token and no secrets. Azure Pipelines is retained only for the scheduled live Azure Key Vault test.

```mermaid
flowchart LR
  PR(["Pull request / main"]) --> STATIC["static: lint (all linters, zero warnings), typecheck, SPDX, DCO, licenses, agent index, telemetry lint, event-schema lock, generated-file drift, secrets, vulns, Semgrep, threat cases, compose lint, docs checks"]
  STATIC --> UNIT["unit: Vitest unit project, coverage at least 85% for new packages"]
  UNIT --> INTEG["integration: compose services, Postgres, collector, Presidio, sample and hostile MCP servers, Kusto emulator, Playwright, sandbox, multi-worker"]
  INTEG --> GATES["gates: canary leak suite, golden replay, legacy logs, example and red-team evals"]
  GATES --> REL{"tag v*?"}
  REL -- yes --> RELEASE["release: publish packages, build + scan + SBOM + sign images, GitHub Release"]
  REL -- "no (PR)" --> DRY["release dry run"]
  NIGHTLY(["Nightly 03:00"]) --> NE["Azure Key Vault LIVE test"]
```

---

## Guarantees, best-effort measures, and known gaps

The project distinguishes structural guarantees from best-effort measures and
known gaps. The [authoritative guarantees and limits](docs/guarantees.md) page
gives evidence and assumptions for each guarantee, plus operator
responsibilities and non-claims.

---

---

## Repository layout and contributing

```text
packages/        @rovinos/* libraries and apps
infra/           compose, collector, Kusto, dashboards, alerts, k8s examples
security/        scanner rules and policies
pipelines/       Azure Key Vault nightly pipeline configuration
scripts/         CI checks and generators
test/            cross-package, canary, replay, and security tests
examples/        runnable examples (synthetic data only)
docs/            documentation; docs/engineering holds CONVENTIONS and layers.json
tools/           custom ESLint plugin
```

Work on one issue per pull request. Before editing, read [`AGENTS.md`](AGENTS.md), the nearest folder `AGENTS.md`, [`CONTRIBUTING.md`](CONTRIBUTING.md), and the engineering conventions. Sign commits off with `git commit -s`; CI runs the required checks. `yarn check:agents` verifies generated agent guidance and import boundaries.

Licensed under the [Apache License 2.0](LICENSE).
