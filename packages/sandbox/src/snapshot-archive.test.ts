// SPDX-License-Identifier: Apache-2.0
import { mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { gunzipSync } from "node:zlib";
import * as tar from "tar";
import { afterEach, describe, expect, it } from "vitest";
import { createWorkspaceArchive, extractWorkspaceArchive } from "./snapshot-archive.js";

const roots: string[] = [];

async function setup(): Promise<{ source: string; destination: string }> {
  const root = await mkdtemp(join(process.cwd(), ".snapshot-archive-test-"));
  roots.push(root);
  const source = join(root, "source");
  const destination = join(root, "destination");
  await mkdir(source);
  await mkdir(destination);
  await writeFile(join(source, "file"), "synthetic content");
  return { source, destination };
}

async function collect(stream: Readable): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  for await (const chunk of stream) {
    if (!(chunk instanceof Uint8Array)) {
      throw new TypeError("Expected bytes");
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("workspace snapshot archive versions", () => {
  // threat: T-04
  it("writes a versioned archive and accepts a header split across stream chunks", async () => {
    const { source, destination } = await setup();
    const archive = await collect(createWorkspaceArchive(source));
    expect(archive.subarray(0, 3)).toEqual(Buffer.from([0x1f, 0x8b, 8]));
    expect(archive.subarray(12, 14).toString("ascii")).toBe("RV");
    expect(archive.readUInt32BE(16)).toBe(1);
    expect(gunzipSync(archive).length).toBeGreaterThan(0);
    await extractWorkspaceArchive(
      Readable.from([
        ...[...archive.subarray(0, 20)].map((byte) => Buffer.from([byte])),
        archive.subarray(20),
      ]),
      destination,
      1024,
      1024,
    );
    expect(await readFile(join(destination, "file"), "utf8")).toBe("synthetic content");
  });

  // threat: T-04
  it("reads legacy gzip archives as implicit v1", async () => {
    const { source, destination } = await setup();
    const legacy = await collect(Readable.from(tar.c({ cwd: source, gzip: true }, ["."])));
    await extractWorkspaceArchive(
      Readable.from([legacy.subarray(0, 1), legacy.subarray(1)]),
      destination,
      1024,
      1024,
    );
    expect(await readFile(join(destination, "file"), "utf8")).toBe("synthetic content");
  });

  // threat: T-04
  it("rejects unknown versions before extracting anything", async () => {
    const { source, destination } = await setup();
    const archive = await collect(createWorkspaceArchive(source));
    archive.writeUInt32BE(2, 16);
    await expect(extractWorkspaceArchive(archive, destination, 1024, 1024)).rejects.toMatchObject({
      code: "workspace_snapshot_version_unsupported",
    });
    expect(await readdir(destination)).toEqual([]);
  });

  // threat: T-04
  it("rejects corrupt headers and corrupt gzip payloads", async () => {
    const { source, destination } = await setup();
    const archive = await collect(createWorkspaceArchive(source));
    const badExtra = Buffer.from(archive);
    badExtra.writeUInt16LE(5, 14);
    const badIdentifier = Buffer.from(archive);
    badIdentifier[12] = 0;
    for (const corrupt of [
      archive.subarray(0, 15),
      badExtra,
      badIdentifier,
      Buffer.concat([archive.subarray(0, 20), Buffer.from("not gzip")]),
    ]) {
      await expect(extractWorkspaceArchive(corrupt, destination, 1024, 1024)).rejects.toMatchObject(
        {
          code: "workspace_snapshot_invalid",
        },
      );
      expect(await readdir(destination)).toEqual([]);
    }
  });

  // threat: T-04
  it("continues rejecting unsafe links in versioned archives", async () => {
    const { source, destination } = await setup();
    await symlink("../../outside", join(source, "unsafe"));
    const archive = await collect(createWorkspaceArchive(source));
    await expect(extractWorkspaceArchive(archive, destination, 1024, 1024)).rejects.toMatchObject({
      code: "workspace_snapshot_unsafe",
    });
    expect(await readdir(destination)).toEqual([]);
  });
});
