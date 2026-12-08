# @rovinos/extensions

<!-- package-readme: v1 -->

<!-- BEGIN GENERATED: readme-deps (yarn gen:readmes) -->
```mermaid
flowchart LR
  current["extensions"]
  may_sdk["sdk"]
  current --> may_sdk
  used_by_extension_retrieval["extension-retrieval"]
  used_by_extension_retrieval --> current
```
<!-- END GENERATED: readme-deps -->

## Purpose

Optional authoring helpers for applications that contribute extensions through the
[SDK](../sdk/README.md). Ordinary MCP server onboarding does not require this package.

## Where it fits

```mermaid
flowchart LR
  app["Application"] --> helpers["Extension helpers"]
  helpers --> sdk["SDK contracts"]
  app --> sdk
  sdk --> runtime["Governed runtime"]
```

The SDK owns contracts, grants and enforcement. The helpers do not grant capabilities or
replace policy. Extension implementations are separate, trusted application code.

## How it works

```mermaid
flowchart LR
  definition["Extension definition"] --> validate["SDK schema validation"]
  registrations["Explicit registrations and grants"] --> compose["Compose groups"]
  validate --> sdk["SDK runtime"]
  compose --> sdk
```

`defineExtension` validates a definition against the SDK schema, retaining its configuration type.
`composeExtensions` combines registration groups without modifying their grants.

## Public API

The root export provides `defineExtension` and `composeExtensions`. The separate
`@rovinos/extensions/testing` export provides `createTestRegistration`, which validates a
registration with the SDK schema. See the [extension guide](../../docs/extensions-authoring.md) and
[reference retrieval example](../../examples/retrieval/README.md).

## Inputs and outputs

Definitions and registrations use the SDK contracts. Registrations include explicit operator
grants; helpers do not infer them. Extension tool inputs and outputs enter the SDK's governed
tool pipeline.

## Configuration, telemetry and errors

The SDK validates extension configuration and reports extension errors; these helpers add no
telemetry. See the [SDK README](../sdk/README.md) for runtime configuration.

## Security and privacy

Extensions execute as trusted in-process application code, not sandboxed plugins. Grant only
the capabilities required and apply policy independently; the runtime owns tokenization and
event recording.

## Testing

Run `yarn test:unit packages/extensions` and `yarn workspace @rovinos/extensions build`.

## Related docs

- [SDK](../sdk/README.md)
- [Reference retrieval](../extension-retrieval/README.md)
