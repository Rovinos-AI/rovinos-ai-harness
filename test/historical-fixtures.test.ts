// SPDX-License-Identifier: Apache-2.0
import { randomUUID } from "node:crypto";
import { copyFile, mkdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import Database from "better-sqlite3";
import { Id } from "@rovinos/schemas";
import { SqliteEventStore } from "@rovinos/store-sqlite";
import { SqliteVault, Token } from "@rovinos/vault";
import { describe, expect, it } from "vitest";

const runId = Id.parse("00000000000000000000000001");
const root = join(process.cwd(), "test", "__fixtures__", "historical");
const scratch = join(process.cwd(), ".tmp", "historical-tests");

async function copiedFixture(revision: string, name: string): Promise<string> {
  await mkdir(scratch, { recursive: true });
  const path = join(scratch, `${randomUUID()}.sqlite`);
  await copyFile(join(root, revision, name), path);
  return path;
}

async function provider(revision: string) {
  const key = Buffer.from(await readFile(join(root, revision, "fixture-key.hex"), "utf8"), "hex");
  return {
    currentKeyId: () => "fixture-only",
    getKey: () => Promise.resolve(Uint8Array.from(key)),
  };
}

describe.each(["v0.3.0", "baseline"])("%s persisted fixtures", (revision) => {
  it("reads event rows and the checkpoint snapshot without rewriting them", async () => {
    const path = await copiedFixture(revision, "store.sqlite");
    const before = await readFile(path);
    const store = new SqliteEventStore(path, undefined, { readOnly: true });
    try {
      const events = [];
      for await (const event of store.read(runId)) {
        events.push(event);
      }
      expect(events.map((event) => [event.seq, event.type, event.v])).toEqual([
        [0, "run_created", 3],
        [1, "checkpoint_written", 1],
      ]);
      expect(await store.latestSnapshot(runId)).toMatchObject({
        snapshotId: "00000000000000000000000002",
        runId,
        v: 1,
        atSeq: 1,
        context: { messages: ["synthetic context"] },
        plan: ["synthetic plan"],
      });
    } finally {
      await store.close();
      expect(await readFile(path)).toEqual(before);
      await rm(path, { force: true });
    }
  });

  it("opens and resolves the historical encrypted vault record", async () => {
    const path = await copiedFixture(revision, "vault.sqlite");
    const vault = new SqliteVault(path, await provider(revision), () => 1);
    try {
      await expect(
        vault.resolve(runId, Token.parse("<EMAIL_1>"), { boundary: "ui" }),
      ).resolves.toBe("synthetic@example.test");
    } finally {
      vault.close();
      await rm(path, { force: true });
    }
  });

  it.each([
    ["future snapshot", "UPDATE snapshots SET meta_json = json_set(meta_json, '$.v', 999)"],
    ["corrupt snapshot", "UPDATE snapshots SET content_blob = 'not-json'"],
  ])("rejects a %s with a typed code", async (_label, sql) => {
    const path = await copiedFixture(revision, "store.sqlite");
    const db = new Database(path);
    db.exec(sql);
    db.close();
    const store = new SqliteEventStore(path);
    try {
      await expect(store.latestSnapshot(runId)).rejects.toMatchObject({
        code: "store_unavailable",
      });
    } finally {
      await store.close();
      await rm(path, { force: true });
    }
  });

  it("rejects a future store migration with a typed code", async () => {
    const path = await copiedFixture(revision, "store.sqlite");
    const db = new Database(path);
    db.prepare("INSERT INTO schema_migrations VALUES (?, ?, ?)").run("9999", "synthetic", 1);
    db.close();
    try {
      expect(() => new SqliteEventStore(path)).toThrow(
        expect.objectContaining({ code: "schema_newer_than_code" }),
      );
    } finally {
      await rm(path, { force: true });
    }
  });

  it("rejects a future vault migration with a typed code", async () => {
    const path = await copiedFixture(revision, "vault.sqlite");
    const db = new Database(path);
    db.prepare("INSERT INTO schema_migrations VALUES (?, ?, ?)").run("9999_future", "synthetic", 1);
    db.close();
    const keys = await provider(revision);
    try {
      expect(() => new SqliteVault(path, keys)).toThrow(
        expect.objectContaining({ code: "vault_migration_newer_than_code" }),
      );
    } finally {
      await rm(path, { force: true });
    }
  });

  it("rejects a corrupt event with a typed code", async () => {
    const path = await copiedFixture(revision, "store.sqlite");
    const db = new Database(path);
    db.exec("UPDATE events SET meta_json = '{}' WHERE seq = 0");
    db.close();
    const store = new SqliteEventStore(path);
    try {
      await expect(async () => {
        for await (const event of store.read(runId)) {
          expect(event).toBeDefined();
        }
      }).rejects.toMatchObject({ code: "store_unavailable" });
    } finally {
      await store.close();
      await rm(path, { force: true });
    }
  });

  it("rejects corrupted vault ciphertext with a typed code", async () => {
    const path = await copiedFixture(revision, "vault.sqlite");
    const db = new Database(path);
    db.exec("UPDATE vault_entries SET value_enc = 'invalid'");
    db.close();
    const vault = new SqliteVault(path, await provider(revision), () => 1);
    try {
      await expect(
        vault.resolve(runId, Token.parse("<EMAIL_1>"), { boundary: "ui" }),
      ).rejects.toMatchObject({ code: "vault_decrypt_failed" });
    } finally {
      vault.close();
      await rm(path, { force: true });
    }
  });
});
