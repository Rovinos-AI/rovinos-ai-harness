# Control-plane security

`approve` and `deny` are marked app-only so a compliant MCP Apps host can keep them out of the
model's tool list. `review_approval` is model-visible, but accepts a decision only after MCP form
elicitation; clients without elicitation receive CLI instructions instead. Visibility metadata is
enforced by the host, not by the MCP server. A host that exposes the app-only tools to a model does
not satisfy the control-plane trust assumption.
The optional `ControlPlaneServerOptions.consoleUrl` is included in those fallback instructions
when a hosted console is configured.

Evidence: [decision tool tests](../packages/control-plane/src/server.test.ts)
and [transport tests](../packages/control-plane/src/server-transports.test.ts).

Decision tools assume a human-facing MCP client. Form elicitation is a user-interface request, not
proof of a human decision: an automated client that advertises `elicitation.form` and submits an
accepted answer can bypass the intended human review. Only connect trusted human-facing clients to
decision tools.

## HTTP authentication and network binding

HTTP mode requires at least one configured token. Each `controlPlane.auth.tokens` entry has a
`Code` id, a `SecretRef`, one or more scopes, and an optional `runIds` allowlist. The secret is
resolved at startup and must contain at least 32 characters; only its SHA-256 digest is kept for
request verification. Token ids must be unique, and a configured `runIds` allowlist cannot be
empty. Comparisons use
fixed-size SHA-256 digests and `timingSafeEqual`. Missing and invalid credentials receive the same
401 response before MCP dispatch, including for `initialize`, `tools/list`, and `tools/call`.
Credentials are not included in audit records or response bodies.

The default listener is `127.0.0.1:3000`, with loopback hostnames allowed by default. A non-loopback
bind is rejected unless `controlPlane.tls` supplies `certFile` and `keyFile` SecretRefs; in that
case the server starts an HTTPS listener using the resolved certificate and key. Set
`controlPlane.allowedHosts` to the hostnames clients will use. Requests with a Host outside that
allowlist or a mismatched Origin are rejected before MCP handling. An absent Origin is allowed for
non-browser MCP clients; browser requests with an Origin must match the request host and listener
scheme.

`controlPlane.rateLimitPerMinute` configures token buckets (default 120 requests/minute).
Authenticated requests are limited per token using an injectable store, which defaults to an
in-memory store local to the server process. Failed authentication attempts are limited per remote
address using an in-memory limiter local to the server process.

Evidence: [authentication tests](../packages/control-plane/src/auth.test.ts) and
[HTTP transport tests](../packages/control-plane/src/server-transports.test.ts).

## Scopes, runs, and audit

`read` grants `list_runs`, `get_run`, and the metadata-only `harness://runs` resources; `approve`
grants `approve`, `deny`, `review_approval`, and `harness.approvals.resolve`; `run` grants
`start_run`, `continue_run`, `resume_run`, and
`cancel_run`; and `reveal` grants `harness.approvals.reveal`. `read_content` is reserved for the
tokenized run-inspector content operation. `admin` grants all current scopes.
`tools/list` omits tools outside the token's scopes. A token with `runIds` can list only those runs
and cannot inspect, approve, reveal, continue, resume, or cancel another run. `start_run` ignores
the filter when creating a new run, but an idempotent retry cannot return an existing run outside
the allowlist. Omitting `runIds` grants access to every run for the token's scopes.

`start_run` and `continue_run` accept a goal as content and return only a run id, status, or coded
failure. A `start_run` request with an MCP progress token remains open through run completion and
receives count-only output-token progress; without a progress token it returns once startup is durable.
The goal is passed to the runtime, whose PII event-store boundary tokenizes `run_input`
before persistence. Audit records contain the tool name, token id, and outcome code, not the goal or
metadata. A start idempotency key is passed to the runtime operation; the CLI's store-backed claim uses a
control-plane-specific digest scoped to the requesting token rather than persisting the supplied key.

The server requires its human-confirmation gate for `start_run` and `continue_run` unless the
embedding host asserts trusted app provenance. Set `controlPlane.allowAgentStartedRuns: true` only
when the deployment intentionally permits model-driven clients to create runs without that gate.
HTTP token-bucket limits are checked before MCP dispatch. The quota preflight runs before either
creation operation when supplied by the embedding runtime. The cross-run quota service described
is not yet implemented here, so this control-plane version does not enforce configured
run quotas by itself.
See the [quota preflight tests](../packages/control-plane/src/run-creation-tools.test.ts).

Authenticated tool calls emit metadata-only audit records with `tokenId`, `tool`, and `outcome`
codes. Rejected HTTP requests are also audited with a fixed `unauthenticated` token id when no
identity was authenticated. The log does not contain bearer values, remote addresses, run content,
tool arguments, or error messages.
Stdio mode is treated as trusted local access and does not require a bearer token.

The pinned MCP server SDK does not provide a trusted app-origin marker to a tool handler. The
control plane skips elicitation only when its embedding host supplies an `isAppContext` assertion
based on host-controlled app-session metadata. The assertion must not be based on client-supplied
tool arguments or ordinary request metadata. `isAppContext` remains `false` unless a trusted host
explicitly asserts app provenance. Without the assertion, calls require accepted human elicitation;
clients without form elicitation fail closed.

Elicitation retries carry SDK HMAC-sealed request state bound to the client/token identity, tool,
argument digest, and approval or run id. State expires after five minutes and can be consumed only
once through the event store, including across server restarts and instances sharing the same
database. The default HMAC key is generated per process, so outstanding requests fail closed after
a restart; multi-instance serving is not supported by `harness serve`. The SDK's legacy shim
preserves the same decision gate for 2025-era connections. Approval decisions are recorded
separately from resumption; use `resume_run` to continue a run.

Evidence: [control-plane tests](../packages/control-plane/src/server.test.ts) and
[run creation tests](../packages/control-plane/src/run-creation-tools.test.ts).

(verify) MCP SDK 2.4.0 does not expose trusted app-origin provenance to tool handlers. App bypass
therefore remains gated on an explicit assertion from the embedding host.
