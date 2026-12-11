---
"@rovinos/sdk": major
"@rovinos/cli": major
"@rovinos/store-sqlite": major
"@rovinos/store-postgres": major
"@rovinos/rate-limit-redis": major
"@rovinos/extensions": major
"@rovinos/extension-retrieval": major
---

# 1.0 stable release

The stable contract covers the published exports and types classified as stable in the
[API stability inventory](https://github.com/Rovinos-AI/rovinos-ai-harness/blob/main/docs/api-stability.md),
the documented CLI, and configuration and environment variables. Internal and experimental
interfaces remain outside that contract; see the
[versioning policy](https://github.com/Rovinos-AI/rovinos-ai-harness/blob/main/docs/versioning.md).

Before upgrading from 0.x, back up the event store, snapshots, vault, and key configuration.
See the [upgrade guide](https://github.com/Rovinos-AI/rovinos-ai-harness/blob/main/docs/upgrading-to-1.0.md)
for compatibility and migration details.

The latest 1.x minor receives security fixes; the previous minor receives fixes for 90 days after
the next minor is released. Older 1.x minors and 0.x are unsupported after 1.0 ships. See the
[security policy](https://github.com/Rovinos-AI/rovinos-ai-harness/blob/main/SECURITY.md) for
disclosure and response details.

Accepted residual risks include the active dependency and image vulnerability exceptions expiring
2026-12-31, tracked in issues [#812](https://github.com/Rovinos-AI/rovinos-ai-harness/issues/812)
and [#856](https://github.com/Rovinos-AI/rovinos-ai-harness/issues/856), and license exceptions
expiring in October 2027 that are still awaiting tracking issues. The
[exceptions inventory](https://github.com/Rovinos-AI/rovinos-ai-harness/blob/main/docs/security/supply-chain.md#active-exceptions)
lists the affected advisories and packages, expiry dates, and follow-up requirements.
