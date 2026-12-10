# Data compatibility

The 1.x compatibility policy is that a 1.x reader accepts data written by any
earlier 1.x release. Format changes must be additive or provide a forward
migration that runs automatically or through a documented command.

## Format inventory

| Format | Version identification |
| --- | --- |
| SQLite and Postgres event rows | Database migration history and each event's `v` |
| Run snapshots | Database migration history and snapshot `v` |
| SQLite vault records and key metadata | Checksummed vault migration history; key identifiers select keys, not format versions |
| Postgres vault records and key metadata | Vault migration history; key identifiers select keys, not format versions |
| Harness configuration | Optional `schemaVersion`; missing means version 1 |
| Recorded traces | Event rows and their `v`; there is no separate trace file format |
| Model replay cassette files | Optional `schemaVersion`; missing means version 1 |
| Replay signatures and reports | `schemaVersion` |
| Evaluation suites, trials, baselines, and JSON reports | `schemaVersion` |
| Workspace snapshot archives | Gzip `FEXTRA` subfield `RV` stores the format version; no subfield means legacy version 1 |

Store readers validate migration history and reject unknown versions. Event and
run snapshot readers validate and upcast known versions. Configuration and
cassette readers reject unsupported versions. Vault database readers check
their migration history. Workspace archive readers validate the gzip version
subfield before extraction; legacy gzip-only archives are version 1. Readers
reject unknown and corrupt data with typed errors. Presentation-only report
formats carry schema versions and are validated by their report readers, but
are not required to resume a run.

See the [upgrade guide](upgrading-to-1.0.md) for historical compatibility and
the tested 0.x behavior.
