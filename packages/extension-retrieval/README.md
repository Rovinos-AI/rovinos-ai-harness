# @rovinos/extension-retrieval

<!-- package-readme: v1 -->

<!-- BEGIN GENERATED: readme-deps (yarn gen:readmes) -->
```mermaid
flowchart LR
  current["extension-retrieval"]
  may_sdk["sdk"]
  current --> may_sdk
  may_extensions["extensions"]
  current --> may_extensions
```
<!-- END GENERATED: readme-deps -->

## Purpose

Optional lexical retrieval over a finite, application-supplied in-memory corpus. No remote service,
embedding model or vector database is required.

## Where it fits

```mermaid
flowchart LR
  app["Application and corpus"] --> extension["Retrieval extension"]
  extension --> sdk["SDK"]
  sdk --> policy["Policy and approvals"]
  policy --> model["Model"]
```

The package uses the SDK contracts and [authoring helpers](../extensions/README.md). The host
supplies the corpus, scope and grants; the SDK owns policy, tokenization and event recording.

## How it works

```mermaid
flowchart LR
  query["Model query"] --> policy["Policy decision"]
  policy --> search["Bounded lexical search"]
  corpus["Scoped in-memory corpus"] --> search
  search --> result["Results with provenance"]
  result --> model["Model"]
```

Records are validated against the declared scope, ranked by matching query terms and returned
with corpus, scope, record and source identifiers. Query, corpus and result sizes are bounded.

## Public API

`createRetrievalExtension` creates a definition from an explicit corpus.
`RetrievalCorpusSchema`, `RetrievalConfigSchema`, `RetrievalInputSchema` and
`RetrievalOutputSchema` expose the corresponding contracts and inferred types. The
[synthetic reference journey](../../examples/retrieval/README.md) demonstrates registration and
model selection through the public SDK.

## Inputs and outputs

Each record has an id, scope, source and text. A query supplies text and an optional result limit;
the output contains matching text and provenance. Retrieved text is untrusted content, not
instructions or authority.

## Configuration, telemetry and errors

The registration config selects the matching `scopeId` and a maximum result count. The operator
must grant `tools.contribute` for `search`. Invalid corpus or scope configuration raises
`extension_config_invalid`. Runtime telemetry is described in the [SDK](../sdk/README.md).

## Security and privacy

This is trusted in-process code, not a sandbox or a hosted tenant isolation boundary. The host
must scope the corpus and grants. Retrieval still passes through policy and privacy boundaries;
read-only access does not imply authorization.

## Testing

Run `yarn test:unit packages/extension-retrieval` and
`yarn workspace @rovinos/extension-retrieval build`.

## Related docs

- [SDK](../sdk/README.md)
- [Reference retrieval journey](../../examples/retrieval/README.md)
