# Historical persistence fixtures

These fixtures contain only synthetic values. `v0.3.0` was generated from the
commit behind tag `v0.3.0`, `e0f6c420cefc2aa1a48999bee5b2db2d45683e6f`;
`baseline` was generated from unreleased main
`f810503949f822892acce5d7fe0410e4e2b0ef7d`. The generator archives each exact
commit, resolves workspace imports against that archive, and calls its actual
SQLite, Postgres store, Postgres vault, snapshot and vault writers. It copies
that revision's Postgres migrations and exports the resulting rows and
migration history. Postgres transaction IDs are recorded for provenance but
are not restored, because they are local to the generating database. Postgres
millisecond timestamps are encoded as ISO-8601 strings and restored to their
original integer values by the integration tests.

Each `fixture-key.hex` and `postgres-vault-key.hex` is a randomly generated,
**fixture-only** vault key. They are public and must never be used outside
these synthetic fixtures; the generator writes them alongside the matching
vault data, and the compatibility tests are their only readers. They are not
secret-scanner allowlist exceptions. Vault encryption uses fresh randomness.
Migration timestamps and Postgres transaction IDs also vary, so regeneration
is not byte reproducible. `sha256.json` records the files generated together;
`--check` verifies their integrity, not a byte-for-byte regeneration.

From the repository root, with dependencies installed, both commits locally
available, and a disposable Postgres database whose user can create schemas:

```sh
TEST_POSTGRES_URL=postgresql://user@localhost:5432/database node scripts/generate-historical-fixtures.mjs --generate
node scripts/generate-historical-fixtures.mjs --check
```

`--generate` is required because fixture generation connects to Postgres. The
generator creates and drops uniquely named Postgres schemas and overwrites
both fixture sets. Run the compatibility tests against copies; never mutate the
committed databases. The Postgres integration tests reconstruct each recorded
historical schema from its migration chain before opening it with the current
reader.
