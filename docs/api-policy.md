# API documentation and compatibility

The generated reference in `docs/api/` describes the publishable package entry points: the CLI's
`programmatic` export, the SDK, store and rate-limit adapters, extensions (including `/testing`),
and retrieval extension. Anything
exported from one of those entry points is public and is included in API documentation coverage.
The shared store contracts used by the adapters are included as supporting reference material, but
are not counted as publishable API exports.

Mark a declaration that is intentionally not part of the supported API with a TSDoc `@internal`
tag. TypeDoc omits those declarations from the generated reference and the coverage calculation.
Do not use `@internal` to avoid documenting an API that consumers are expected to use.

Mark an experimental declaration with `@experimental` and list it explicitly in the
[API stability inventory](api-stability.md). The inventory classifies every published export;
test-only helpers are not automatically internal or experimental.

The [versioning policy](versioning.md) defines the stable contract from 1.0, deprecation timing,
Node.js support, and release announcements. It extends the original SDK-only stability guarantee
to all stable published interfaces, including the CLI and adapters.

Changes to a public API must include a Changeset. Use a `major` Changeset for breaking API changes,
`minor` for backward-compatible additions, and `patch` for compatible fixes and documentation-only
changes.
