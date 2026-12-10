// SPDX-License-Identifier: Apache-2.0
import { createHash, randomBytes } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { Pool } from "pg";
import { z } from "zod";
import { Id, parseJson } from "@rovinos/schemas";
import { PostgresEventStore } from "./index.js";
import { describe, expect, it } from "vitest";

const root = join(process.cwd(), "test", "__fixtures__", "historical");
const connectionString =
  process.env.TEST_POSTGRES_URL ?? "postgresql://harness@127.0.0.1:5432/harness";
const runId = Id.parse("00000000000000000000000001");
const rows = z.array(z.record(z.string(), z.unknown()));
const fixtureSchema = z.object({
  schema_migrations: z.array(
    z.object({ version: z.string(), checksum: z.string(), applied_at: z.string() }),
  ),
  store_metadata: rows,
  runs: rows,
  events: rows,
  snapshots: rows,
});
const columns = {
  store_metadata: ["metadata_key", "metadata_value"],
  runs: ["run_id", "created_at", "status", "next_seq", "last_ts"],
  events: [
    "global_seq",
    "run_id",
    "seq",
    "ts",
    "type",
    "trace_id",
    "span_id",
    "segment_id",
    "meta",
    "content_blob",
    "key_id",
  ],
  snapshots: [
    "snapshot_id",
    "run_id",
    "at_seq",
    "created_at",
    "meta_json",
    "content_blob",
    "key_id",
  ],
} as const;
const timestampColumns: Readonly<Record<string, readonly string[]>> = {
  runs: ["created_at", "last_ts"],
  events: ["ts"],
  snapshots: ["created_at"],
};

describe.each(["v0.3.0", "baseline"])("%s Postgres fixture", (revision) => {
  it("replays the recorded migration chain and reads historical events and snapshots", async () => {
    const directory = join(root, revision);
    const fixture = parseJson(
      fixtureSchema,
      await readFile(join(directory, "postgres.json"), "utf8"),
    );
    const migrations = join(directory, "postgres-migrations");
    const files = await readdir(migrations);
    const schema = `fixture_${randomBytes(8).toString("hex")}`;
    const admin = new Pool({ connectionString });
    await admin.query(`CREATE SCHEMA "${schema}"`);
    const pool = new Pool({ connectionString, options: `-c search_path="${schema}"` });
    let store: PostgresEventStore | undefined;
    try {
      await pool.query(
        "CREATE TABLE schema_migrations (version TEXT PRIMARY KEY, checksum TEXT NOT NULL, applied_at BIGINT NOT NULL)",
      );
      for (const migration of fixture.schema_migrations) {
        const name = files.find((file) => file.startsWith(`${migration.version}_`));
        if (name === undefined) {
          throw new Error("Historical migration is missing");
        }
        const sql = await readFile(join(migrations, name), "utf8");
        expect(createHash("sha256").update(sql).digest("hex")).toBe(migration.checksum);
        await pool.query(sql);
        await pool.query("INSERT INTO schema_migrations VALUES ($1, $2, $3)", [
          migration.version,
          migration.checksum,
          Date.parse(migration.applied_at),
        ]);
      }
      for (const table of ["store_metadata", "runs", "events", "snapshots"] as const) {
        const names: readonly string[] = columns[table];
        for (const row of fixture[table]) {
          await pool.query(
            `INSERT INTO "${table}" (${names.map((name) => `"${name}"`).join(", ")}) VALUES (${names.map((_, index) => `$${String(index + 1)}`).join(", ")})`,
            names.map((name) =>
              (timestampColumns[table]?.includes(name) ?? false) && typeof row[name] === "string"
                ? Date.parse(row[name])
                : row[name],
            ),
          );
        }
      }
      await pool.query(
        "SELECT setval(pg_get_serial_sequence('events', 'global_seq'), (SELECT MAX(global_seq) FROM events))",
      );
      const before = (
        await pool.query("SELECT run_id, seq, meta, content_blob FROM events ORDER BY seq")
      ).rows;
      store = new PostgresEventStore(connectionString, { schema });
      const events = [];
      for await (const event of store.read(runId)) {
        events.push(event);
      }
      expect(events.map((event) => [event.seq, event.type, event.v])).toEqual([
        [0, "run_created", 3],
        [1, "checkpoint_written", 1],
      ]);
      expect(await store.latestSnapshot(runId)).toMatchObject({
        runId,
        atSeq: 1,
        v: 1,
        context: { messages: ["synthetic context"] },
        plan: ["synthetic plan"],
      });
      expect(
        (await pool.query("SELECT run_id, seq, meta, content_blob FROM events ORDER BY seq")).rows,
      ).toEqual(before);
      await pool.query("UPDATE snapshots SET meta_json = jsonb_set(meta_json, '{v}', '999')");
      await expect(store.latestSnapshot(runId)).rejects.toMatchObject({
        code: "store_unavailable",
      });
      await store.close();
      store = undefined;
      await pool.query("INSERT INTO schema_migrations VALUES ('9999', 'synthetic', 1)");
      store = new PostgresEventStore(connectionString, { schema });
      await expect(store.head(runId)).rejects.toMatchObject({ code: "schema_newer_than_code" });
    } finally {
      await store?.close();
      await pool.end();
      await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
      await admin.end();
    }
  });
});
