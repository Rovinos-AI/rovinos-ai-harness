# Architecture

The diagrams describe the standard runtime paths. Deployments and custom adapters have their own
assumptions; consult [guarantees and limits](guarantees.md) before relying on them.

## System context

```mermaid
flowchart LR
  app["Application or CLI"] --> sdk["SDK and runtime"]
  human["Human"] --> ui["MCP App or CLI"]
  ui --> control["Control plane"]
  control --> sdk
  sdk --> store[("Event store")]
  sdk --> vault[("Token vault")]
  sdk --> model["Model gateway"]
  sdk --> mcp["MCP servers"]
  sdk --> sandbox["Sandbox runner"]
  sdk --> collector["Telemetry collector"]
  collector --> backend["Observability backends"]
```

The runtime composes the store, privacy, policy, model and tool components. The control plane
provides an MCP interface for human operations. See [SDK](../packages/sdk/README.md),
[core](../packages/core/README.md), [MCP](../packages/mcp/README.md),
[sandbox](../packages/sandbox/README.md) and [control plane](../packages/control-plane/README.md).

## Event log and run state

```mermaid
flowchart LR
  run["Run loop"] -->|"append events"| log[("Event log")]
  log -->|"fold history"| state["Run state"]
  log --> checkpoint["Checkpoint"]
  checkpoint -->|"resume"| run
```

```mermaid
stateDiagram-v2
  [*] --> pending
  pending --> running: start
  pending --> cancelled: cancel
  running --> suspended: approval, input, subagent or shutdown
  suspended --> running: resume
  running --> completed
  running --> failed
  running --> cancelled
  suspended --> failed
  suspended --> cancelled
  completed --> [*]
  failed --> [*]
  cancelled --> [*]
```

The append-only event log records transitions and run work. State is folded from history;
checkpoints support recovery. A resumed run continues from durable state, not from an assumed
tool result. See [core](../packages/core/README.md) and [store](../packages/store/README.md).

## Telemetry path

```mermaid
flowchart LR
  events["Events"] --> projection["Safe metadata projection"]
  projection --> allowlist["Registered log allowlist"]
  spans["Registered spans"] --> allowlist
  allowlist --> sentinel{"Leak sentinel"}
  sentinel -->|"pass"| collector["Collector allowlists"]
  sentinel -->|"match or error"| drop["Drop"]
  collector --> backends["Configured backends"]
```

The safe projection selects metadata rather than event content. Registered attributes, export
processors, the sentinel and Collector filters provide layered controls; their guarantees depend
on the configured pipeline. See [telemetry](../packages/telemetry/README.md),
[PII](../packages/pii/README.md) and [guarantees](guarantees.md).

## MCP Apps approval

```mermaid
sequenceDiagram
  participant Runtime
  participant Store
  participant Control as Control plane
  participant App as Approval MCP App
  actor Human
  Runtime->>Store: record intent and approval request
  Runtime->>Store: suspend and checkpoint
  Control->>App: provide approval payload
  Human->>App: approve, deny or edit
  App->>Control: submit human decision
  Control->>Store: record resolution
  Human->>Control: request resume when needed
  Control->>Runtime: resume or enqueue
  Runtime->>Store: record outcome
```

Policy evaluates tokenized arguments and can require a human decision. The model does not grant
authority; approval is recorded before execution resumes. Queue-backed resolution can schedule a
resume; otherwise a client must request it. Text and CLI fallbacks are available.
See [policy](../packages/policy/README.md), [approval app](../packages/approval-app/README.md),
[host](../packages/host/README.md) and [control plane](../packages/control-plane/README.md).

## Subagent run tree

```mermaid
flowchart TD
  root["Root run"] --> child["Child run"]
  root --> other["Child run"]
  child --> grandchild["Grandchild run"]
  child -. "completion and usage" .-> root
  other -. "completion and usage" .-> root
```

Subagents are separate runs linked to their parent. Their tool access and budgets are bounded by
the parent and role; spawn and completion are recorded. See [core](../packages/core/README.md)
and [SDK](../packages/sdk/README.md).
