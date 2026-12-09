// SPDX-License-Identifier: Apache-2.0
import { once } from "node:events";
import { readFile, writeFile } from "node:fs/promises";
import { setTimeout } from "node:timers/promises";
import { Worker } from "node:worker_threads";
import { describe, expect, it } from "vitest";
import { normalizeDeclarationText } from "../../../scripts/release/declaration-normalization.js";

const snapshotUrl = new URL("./__golden__/public-api.d.ts.snap", import.meta.url);

async function publicDeclarations(): Promise<string> {
  const worker = new Worker(new URL("../public-api-emit.mjs", import.meta.url));
  try {
    const message: unknown[] = await once(worker, "message", {
      signal: AbortSignal.timeout(150_000),
    });
    const declarations = message[0];
    if (typeof declarations !== "string") {
      throw new TypeError("SDK declaration output is invalid.");
    }
    return declarations;
  } finally {
    await worker.terminate();
  }
}

describe("public SDK declaration snapshot", () => {
  it("matches the committed declaration surface", async () => {
    let responsive = false;
    const heartbeat = setTimeout(0).then(() => {
      responsive = true;
    });
    const declarations = await publicDeclarations();
    expect(responsive).toBe(true);
    await heartbeat;
    const actual = normalizeDeclarationText(declarations);
    if (process.env.UPDATE_GOLDEN === "1") {
      await writeFile(snapshotUrl, actual);
    }
    expect(actual).toBe(await readFile(snapshotUrl, "utf8"));
  }, 180_000);
});

describe("public declaration normalization", () => {
  it("ignores ZodEnum and string-literal union member order", () => {
    const first = [
      'type Decision = z.ZodEnum<{ approve: "approve"; deny: "deny"; }>; ',
      'type Action = "approve" | "deny";',
    ].join("");
    const reordered = [
      'type Decision = z.ZodEnum<{ deny: "deny"; approve: "approve"; }>; ',
      'type Action = "deny" | "approve";',
    ].join("");

    expect(normalizeDeclarationText(first)).toBe(normalizeDeclarationText(reordered));
  });

  it.each([
    [
      "a removed enum member",
      'type Decision = z.ZodEnum<{ approve: "approve"; deny: "deny"; }>; ',
      'type Decision = z.ZodEnum<{ approve: "approve"; }>; ',
    ],
    [
      "a renamed enum member",
      'type Decision = z.ZodEnum<{ approve: "approve"; deny: "deny"; }>; ',
      'type Decision = z.ZodEnum<{ approve: "approve"; reject: "reject"; }>; ',
    ],
    ["a removed union member", 'type Action = "approve" | "deny";', 'type Action = "approve";'],
    [
      "a renamed union member",
      'type Action = "approve" | "deny";',
      'type Action = "approve" | "reject";',
    ],
  ])("preserves API changes such as %s", (_change, original, changed) => {
    expect(normalizeDeclarationText(original)).not.toBe(normalizeDeclarationText(changed));
  });

  it("preserves object property order", () => {
    const first = "type Options = { approve: string; deny: string; };";
    const reordered = "type Options = { deny: string; approve: string; };";

    expect(normalizeDeclarationText(first)).not.toBe(normalizeDeclarationText(reordered));
  });
});
