# Versioning policy

Starting with 1.0.0, stable interfaces follow [Semantic Versioning](https://semver.org/).
The [API stability inventory](api-stability.md) records the classification of every published
entry-point export. Before 1.0, APIs may still change in minor releases.

## What semver covers

- Stable exports of `@rovinos/sdk`, `@rovinos/cli/programmatic`, `@rovinos/store-sqlite`,
  `@rovinos/store-postgres`, `@rovinos/rate-limit-redis`, `@rovinos/extensions`,
  `@rovinos/extensions/testing`, and `@rovinos/extension-retrieval`, including their public types.
- The documented `harness` CLI commands, flags, and [exit codes](cli.md).
- The [configuration file schema](configuration.md) and documented environment variables, including their
  defaults and interpretation.

An incompatible change to these interfaces requires a major release. Backward-compatible additions
require a minor release; compatible fixes and documentation or declaration-tag corrections require
a patch release. Supporting types reachable through stable declarations are part of that contract,
even when their implementation lives in a private workspace package.

## What is outside the stable contract

- Declarations tagged `@internal` are implementation details, even if an export remains accessible
  for runtime composition. Do not depend on them.
- Adapter `/internal` subpaths are implementation plumbing and are outside semver, even when
  exported for workspace runtime composition.
- Declarations tagged `@experimental` may change or disappear without a major release. Each must
  have an explicit experimental entry in the stability inventory.
- Telemetry attribute values beyond the [registry contract](telemetry/attribute-catalog.md), such
  as observed counts, timings, and identifiers, are not frozen. The registry's attribute names,
  allowed types, and bounded enum contracts remain the documented telemetry contract.
- Private workspace packages, unexported modules and build artifacts, and undocumented deep imports
  are not supported entry points.

An internal or experimental classification is not permission to weaken privacy, approval, or
sandbox guarantees. Experimental changes must still be announced in a Changeset.

## Deprecation and announcements

Deprecate a stable declaration in a minor release with a TSDoc `@deprecated` tag that explains the
replacement or migration, and a changelog entry. Retain the deprecated interface until **no earlier
than the next major release**. For CLI commands, flags, configuration keys, and environment variables
that have no TypeScript declaration, document the deprecation and replacement in their reference
and the changelog on the same minor-release schedule.

Changesets produce package changelogs; [GitHub releases](https://github.com/Rovinos-AI/rovinos-ai-harness/releases)
announce published versions. Breaking changes include migration instructions. Consult the
[release procedure](releasing.md) for publication mechanics.

## Node.js support

The current minimum runtime is **Node.js 26**, as declared by every published package's
`engines.node` field (`>=26`). Use the latest patched Node.js release in a supported release line.
The development and CI toolchain pins an exact Node version through
[mise](../mise.toml); that development pin is not an additional consumer runtime requirement.

We support Node release lines at or above the minimum while they receive upstream maintenance.
Newer lines are supported as CI verifies them; an open-ended engine range is not a claim that an
unreleased runtime has been tested. Raising the minimum or dropping a previously supported Node
release line requires a major harness release and a changelog announcement. Updating the development
pin within an already supported line does not require a major release.

## Changesets

| Changeset | Use |
| --- | --- |
| `major` | Incompatible stable export, type, CLI, configuration, environment, or supported Node change |
| `minor` | Backward-compatible functionality or exports; stable-interface deprecations |
| `patch` | Compatible fixes, documentation, and declaration-tag-only changes |
| Empty | Repository-only work with no user-visible published-package change |

The seven published packages form one fixed Changesets release group and receive the same version.
Use the highest required bump for the changes in a release. Do not include private packages in
published-package Changesets. A snapshot update records a reviewed declaration change; it never
replaces the required semver assessment or Changeset.
