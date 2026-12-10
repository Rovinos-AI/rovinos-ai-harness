// SPDX-License-Identifier: Apache-2.0
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Id, parseJson, type KeyProvider } from "@rovinos/schemas";
import { Pool } from "pg";
import { z } from "zod";
import { describe, expect, it } from "vitest";
import { PostgresVault } from "./postgres.js";
import { Token } from "./token.js";

const root = join(process.cwd(), "test", "__fixtures__", "historical");
const connectionString =
  process.env.TEST_VAULT_POSTGRES_URL ?? "postgresql://harness@127.0.0.1:5432/harness_vault";
const runId = Id.parse("00000000000000000000000001");
const postgresVaultFixtureSchema = z.object({
  vault_schema_migrations: z.array(z.object({ version: z.string() })),
  vault_scope_keys: z.array(
    z.object({
      scope_id: z.string(),
      wrapped_dek: z.string(),
      key_id: z.string(),
      created_at: z.string(),
    }),
  ),
  vault_entries: z.array(
    z.object({
      run_id: z.string(),
      token: z.string(),
      entity_type: z.string(),
      lookup: z.string().nullable(),
      value_enc: z.string(),
      key_id: z.string(),
      lookup_key_id: z.string(),
      created_at: z.string(),
    }),
  ),
  vault_counters: z.array(
    z.object({ run_id: z.string(), entity_type: z.string(), next_n: z.string() }),
  ),
  vault_purge_epochs: z.array(z.object({ run_id: z.string(), purge_epoch: z.string() })),
  run_meta: z.array(z.object({ run_id: z.string(), terminal_at: z.string() })),
});

async function readVaultState(pool: Pool) {
  return postgresVaultFixtureSchema.parse({
    vault_schema_migrations: (
      await pool.query("SELECT version FROM vault_schema_migrations ORDER BY version")
    ).rows,
    vault_scope_keys: (
      await pool.query(
        "SELECT scope_id, encode(wrapped_dek, 'hex') AS wrapped_dek, key_id, created_at FROM vault_scope_keys ORDER BY scope_id",
      )
    ).rows,
    vault_entries: (
      await pool.query(
        "SELECT run_id, token, entity_type, encode(lookup, 'hex') AS lookup, value_enc, key_id, lookup_key_id, created_at FROM vault_entries ORDER BY run_id, token",
      )
    ).rows,
    vault_counters: (
      await pool.query(
        "SELECT run_id, entity_type, next_n FROM vault_counters ORDER BY run_id, entity_type",
      )
    ).rows,
    vault_purge_epochs: (
      await pool.query("SELECT run_id, purge_epoch FROM vault_purge_epochs ORDER BY run_id")
    ).rows,
    run_meta: (await pool.query("SELECT run_id, terminal_at FROM run_meta ORDER BY run_id")).rows,
  });
}

async function withRestoredFixture(
  revision: string,
  test: (context: {
    readonly fixture: z.infer<typeof postgresVaultFixtureSchema>;
    readonly keyProvider: KeyProvider;
    readonly pool: Pool;
    readonly schema: string;
    readonly openVault: () => PostgresVault;
  }) => Promise<void>,
): Promise<void> {
  const directory = join(root, revision);
  const fixture = parseJson(
    postgresVaultFixtureSchema,
    await readFile(join(directory, "postgres-vault.json"), "utf8"),
  );
  const key = Buffer.from(await readFile(join(directory, "postgres-vault-key.hex"), "utf8"), "hex");
  if (key.byteLength !== 32) {
    throw new Error("Historical fixture key must be 32 bytes");
  }
  const keyProvider: KeyProvider = {
    currentKeyId: () => "fixture-only",
    getKey: () => Promise.resolve(Uint8Array.from(key)),
  };
  const schema = `historical_vault_${randomBytes(8).toString("hex")}`;
  const admin = new Pool({ connectionString, max: 1 });
  await admin.query(`CREATE SCHEMA "${schema}"`);
  const pool = new Pool({
    connectionString,
    max: 1,
    options: `-c search_path="${schema}"`,
  });
  let vault: PostgresVault | undefined;
  try {
    await pool.query("CREATE TABLE vault_schema_migrations (version text PRIMARY KEY)");
    await pool.query(
      await readFile(join(directory, "postgres-vault-migrations", "0001_init.sql"), "utf8"),
    );
    for (const migration of fixture.vault_schema_migrations) {
      await pool.query("INSERT INTO vault_schema_migrations (version) VALUES ($1)", [
        migration.version,
      ]);
    }
    for (const row of fixture.vault_scope_keys) {
      await pool.query(
        "INSERT INTO vault_scope_keys (scope_id, wrapped_dek, key_id, created_at) VALUES ($1, $2, $3, $4)",
        [row.scope_id, Buffer.from(row.wrapped_dek, "hex"), row.key_id, Date.parse(row.created_at)],
      );
    }
    for (const row of fixture.vault_entries) {
      await pool.query(
        "INSERT INTO vault_entries (run_id, token, entity_type, lookup, value_enc, key_id, lookup_key_id, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
        [
          row.run_id,
          row.token,
          row.entity_type,
          row.lookup === null ? null : Buffer.from(row.lookup, "hex"),
          row.value_enc,
          row.key_id,
          row.lookup_key_id,
          Date.parse(row.created_at),
        ],
      );
    }
    for (const row of fixture.vault_counters) {
      await pool.query(
        "INSERT INTO vault_counters (run_id, entity_type, next_n) VALUES ($1, $2, $3)",
        [row.run_id, row.entity_type, row.next_n],
      );
    }
    for (const row of fixture.vault_purge_epochs) {
      await pool.query("INSERT INTO vault_purge_epochs (run_id, purge_epoch) VALUES ($1, $2)", [
        row.run_id,
        row.purge_epoch,
      ]);
    }
    for (const row of fixture.run_meta) {
      await pool.query("INSERT INTO run_meta (run_id, terminal_at) VALUES ($1, $2)", [
        row.run_id,
        Date.parse(row.terminal_at),
      ]);
    }

    await test({
      fixture,
      keyProvider,
      pool,
      schema,
      openVault: () => {
        vault = new PostgresVault(connectionString, keyProvider, { schema, poolSize: 1 });
        return vault;
      },
    });
  } finally {
    await vault?.close();
    await pool.end();
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.end();
    key.fill(0);
  }
}

describe.each(["v0.3.0", "baseline"])("%s Postgres vault fixture", (revision) => {
  it("opens and resolves the historical encrypted record without rewriting it", async () => {
    await withRestoredFixture(revision, async ({ pool, openVault }) => {
      const before = await readVaultState(pool);
      const vault = openVault();
      await expect(
        vault.resolve(runId, Token.parse("<EMAIL_1>"), { boundary: "ui" }),
      ).resolves.toBe("synthetic@example.test");
      await expect(readVaultState(pool)).resolves.toEqual(before);
    });
  });

  it("rejects an unknown future vault migration with a typed code", async () => {
    await withRestoredFixture(revision, async ({ pool, openVault }) => {
      await pool.query("INSERT INTO vault_schema_migrations (version) VALUES ($1)", [
        "9999_future",
      ]);
      await expect(openVault().initialize()).rejects.toMatchObject({
        code: "vault_migration_newer_than_code",
      });
    });
  });

  it("rejects a corrupt encrypted record with a typed code", async () => {
    await withRestoredFixture(revision, async ({ pool, openVault }) => {
      await pool.query("UPDATE vault_entries SET value_enc = 'not-base64' WHERE run_id = $1", [
        runId,
      ]);
      await expect(
        openVault().resolve(runId, Token.parse("<EMAIL_1>"), { boundary: "ui" }),
      ).rejects.toMatchObject({ code: "vault_decrypt_failed" });
    });
  });
});
