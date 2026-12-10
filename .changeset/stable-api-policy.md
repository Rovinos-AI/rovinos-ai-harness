---
"@rovinos/sdk": patch
"@rovinos/cli": patch
"@rovinos/store-sqlite": patch
"@rovinos/store-postgres": patch
"@rovinos/rate-limit-redis": patch
"@rovinos/extensions": patch
"@rovinos/extension-retrieval": patch
---

# Freeze the public API and publish the versioning policy

Document every published export's stability, define the 1.0 semver and deprecation policy, mark
runtime-only adapter composition helpers internal without removing exports, and guard published
declarations with snapshots.
