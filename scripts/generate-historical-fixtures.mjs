// SPDX-License-Identifier: Apache-2.0
// Archive exact commits and execute their own writers with isolated workspace resolution.
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { cp, mkdir, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { createViteServer } from "vitest/node";

const root = process.cwd();
const scratch = join(root, ".tmp", `historical-fixtures-${randomUUID()}`);
const output = join(root, "test", "__fixtures__", "historical");
const revisions = [
  ["v0.3.0", "e0f6c420cefc2aa1a48999bee5b2db2d45683e6f"],
  ["baseline", "f810503949f822892acce5d7fe0410e4e2b0ef7d"],
];
// This module is written only inside the archived tree so all workspace imports resolve there.
const writerSource = `
import { randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Code, Id } from "@rovinos/schemas";
import { createEventBuilders } from "@rovinos/store/testing";
import { SqliteEventStore } from "@rovinos/store-sqlite";
import { PostgresEventStore } from "@rovinos/store-postgres";
import { PostgresVault, SqliteVault } from "@rovinos/vault";
import { Pool } from "pg";

function encodeTimestamps(rows, columns) {
  for (const row of rows) {
    for (const column of columns) {
      if (row[column] != null) {
        row[column] = new Date(Number(row[column])).toISOString();
      }
    }
  }
}

export async function generate(output, postgresUrl) {
  const builders = createEventBuilders();
  const runId = Id.parse("00000000000000000000000001");
  const snapshotId = Id.parse("00000000000000000000000002");
  const snapshot = builders.snapshot(runId, snapshotId, 1);
  const events = [builders.runCreated(runId), builders.checkpointWritten(runId, snapshotId, 1)];
  const sqlite = new SqliteEventStore(join(output, "store.sqlite"));
  try {
    await sqlite.appendWithSnapshot(runId, events, 0, snapshot);
  } finally {
    await sqlite.close();
  }
  const key = randomBytes(32);
  const keyProvider = {
    currentKeyId: () => "fixture-only",
    getKey: () => Promise.resolve(Uint8Array.from(key)),
  };
  const vault = new SqliteVault(join(output, "vault.sqlite"), keyProvider, () => 1);
  try {
    await vault.put(runId, Code.parse("email"), "synthetic@example.test");
  } finally {
    vault.close();
  }
  await writeFile(join(output, "fixture-key.hex"), key.toString("hex") + "\\n");
  key.fill(0);
  const postgresKey = randomBytes(32);
  const postgresKeyProvider = {
    currentKeyId: () => "fixture-only",
    getKey: () => Promise.resolve(Uint8Array.from(postgresKey)),
  };
  const vaultSchema = "fixture_vault_" + randomBytes(8).toString("hex");
  const vaultAdmin = new Pool({ connectionString: postgresUrl });
  await vaultAdmin.query('CREATE SCHEMA "' + vaultSchema + '"');
  const postgresVault = new PostgresVault(postgresUrl, postgresKeyProvider, {
    schema: vaultSchema,
  });
  try {
    await postgresVault.put(runId, Code.parse("email"), "synthetic@example.test");
    const vaultPool = new Pool({
      connectionString: postgresUrl,
      options: '-c search_path="' + vaultSchema + '"',
    });
    try {
      const data = {};
      data.vault_schema_migrations = (
        await vaultPool.query('SELECT * FROM "vault_schema_migrations" ORDER BY 1')
      ).rows;
      data.vault_scope_keys = (
        await vaultPool.query(
          "SELECT scope_id, encode(wrapped_dek, 'hex') AS wrapped_dek, key_id, created_at FROM vault_scope_keys ORDER BY 1",
        )
      ).rows;
      data.vault_entries = (
        await vaultPool.query(
          "SELECT run_id, token, entity_type, encode(lookup, 'hex') AS lookup, value_enc, key_id, lookup_key_id, created_at FROM vault_entries ORDER BY 1, 2",
        )
      ).rows;
      data.vault_counters = (
        await vaultPool.query("SELECT * FROM vault_counters ORDER BY 1, 2")
      ).rows;
      data.vault_purge_epochs = (
        await vaultPool.query("SELECT * FROM vault_purge_epochs ORDER BY 1")
      ).rows;
      data.run_meta = (await vaultPool.query("SELECT * FROM run_meta ORDER BY 1")).rows;
      encodeTimestamps(data.vault_scope_keys, ["created_at"]);
      encodeTimestamps(data.vault_entries, ["created_at"]);
      encodeTimestamps(data.run_meta, ["terminal_at"]);
      await writeFile(
        join(output, "postgres-vault.json"),
        JSON.stringify(data, null, 2) + "\\n",
      );
    } finally {
      await vaultPool.end();
    }
    await writeFile(
      join(output, "postgres-vault-key.hex"),
      postgresKey.toString("hex") + "\\n",
    );
  } finally {
    await postgresVault.close();
    await vaultAdmin.query('DROP SCHEMA "' + vaultSchema + '" CASCADE');
    await vaultAdmin.end();
    postgresKey.fill(0);
  }
  const schema = "fixture_" + randomBytes(8).toString("hex");
  const admin = new Pool({ connectionString: postgresUrl });
  await admin.query('CREATE SCHEMA "' + schema + '"');
  const store = new PostgresEventStore(postgresUrl, { schema });
  try {
    await store.appendWithSnapshot(runId, events, 0, snapshot);
    const pool = new Pool({ connectionString: postgresUrl, options: '-c search_path="' + schema + '"' });
    try {
      const data = {};
      for (const table of ["schema_migrations", "store_metadata", "runs", "events", "snapshots"]) {
        data[table] = (await pool.query('SELECT * FROM "' + table + '" ORDER BY 1')).rows;
      }
      encodeTimestamps(data.schema_migrations, ["applied_at"]);
      encodeTimestamps(data.runs, ["created_at", "last_ts"]);
      encodeTimestamps(data.events, ["ts"]);
      encodeTimestamps(data.snapshots, ["created_at"]);
      await writeFile(join(output, "postgres.json"), JSON.stringify(data, null, 2) + "\\n");
    } finally {
      await pool.end();
    }
  } finally {
    await store.close();
    await admin.query('DROP SCHEMA "' + schema + '" CASCADE');
    await admin.end();
  }
}
`;
const postgresUrl = process.env.TEST_POSTGRES_URL;
const generate = process.argv.includes("--generate");
const check = process.argv.includes("--check");
if (generate === check) {
  throw new Error("Use exactly one of --generate or --check");
}
if (generate && !postgresUrl) {
  throw new Error("TEST_POSTGRES_URL is required with --generate");
}

async function manifest(directory) {
  const files = [
    "store.sqlite",
    "vault.sqlite",
    "fixture-key.hex",
    "postgres.json",
    "postgres-vault.json",
    "postgres-vault-key.hex",
  ];
  const migrations = (await readdir(join(directory, "postgres-migrations"))).sort();
  files.push(...migrations.map((name) => `postgres-migrations/${name}`));
  const vaultMigrations = (await readdir(join(directory, "postgres-vault-migrations"))).sort();
  files.push(...vaultMigrations.map((name) => `postgres-vault-migrations/${name}`));
  const result = {};
  for (const file of files) {
    result[file] = createHash("sha256")
      .update(await readFile(join(directory, file)))
      .digest("hex");
  }
  return `${JSON.stringify(result, null, 2)}\n`;
}

async function generateRevision(name, commit) {
  const archive = join(scratch, `${name}.tar`);
  const checkout = join(scratch, name);
  await mkdir(checkout);
  await writeFile(
    archive,
    execFileSync("git", ["archive", "--format=tar", commit], { maxBuffer: 150_000_000 }),
  );
  execFileSync("tar", ["-xf", archive, "-C", checkout]);
  const modules = join(checkout, "node_modules");
  await mkdir(modules);
  for (const entry of await readdir(join(root, "node_modules"))) {
    if (entry !== "@rovinos") {
      await symlink(join(root, "node_modules", entry), join(modules, entry));
    }
  }
  const scope = join(modules, "@rovinos");
  await mkdir(scope);
  for (const entry of await readdir(join(checkout, "packages"))) {
    await symlink(join(checkout, "packages", entry), join(scope, entry));
  }
  await writeFile(join(checkout, "historical-fixture-writer.mjs"), writerSource);
  const destination = join(output, name);
  await mkdir(destination, { recursive: true });
  await rm(join(destination, "postgres-migrations"), { recursive: true, force: true });
  await rm(join(destination, "postgres-vault-migrations"), { recursive: true, force: true });
  await cp(
    join(checkout, "packages", "store-postgres", "migrations", "postgres"),
    join(destination, "postgres-migrations"),
    { recursive: true },
  );
  await cp(
    join(checkout, "packages", "vault", "migrations", "postgres"),
    join(destination, "postgres-vault-migrations"),
    { recursive: true },
  );
  await rm(join(destination, "store.sqlite"), { force: true });
  await rm(join(destination, "vault.sqlite"), { force: true });
  const server = await createViteServer({
    configFile: false,
    root: checkout,
    logLevel: "silent",
    server: { middlewareMode: true },
    resolve: { conditions: ["source", "node"] },
    ssr: { noExternal: [/^@rovinos\//], resolve: { conditions: ["source", "node"] } },
  });
  try {
    const writer = await server.ssrLoadModule("/historical-fixture-writer.mjs");
    await writer.generate(resolve(destination), postgresUrl);
    await writeFile(join(destination, "sha256.json"), await manifest(destination));
  } finally {
    await server.close();
  }
}

if (check) {
  for (const [name] of revisions) {
    const directory = join(output, name);
    if ((await manifest(directory)) !== (await readFile(join(directory, "sha256.json"), "utf8"))) {
      throw new Error(`Fixture integrity check failed for ${name}`);
    }
  }
} else if (generate) {
  await mkdir(scratch, { recursive: true });
  try {
    for (const [name, commit] of revisions) {
      await generateRevision(name, commit);
    }
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
