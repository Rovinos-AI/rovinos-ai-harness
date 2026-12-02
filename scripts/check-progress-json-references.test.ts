// SPDX-License-Identifier: Apache-2.0
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { extname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = resolve(fileURLToPath(new URL("../", import.meta.url)));
const excludedTest = relative(root, fileURLToPath(import.meta.url));
const checkedExtensions = new Set([".ts", ".mjs", ".js", ".json", ".yml", ".yaml", ".sh"]);

describe("progress.json references", () => {
  it("does not appear in tracked source, script, workflow, or config files", () => {
    const trackedFiles = execFileSync("git", ["ls-files", "-z"], { cwd: root })
      .toString("utf8")
      .split("\0")
      .filter(
        (path) => path !== "" && path !== excludedTest && checkedExtensions.has(extname(path)),
      );
    const references = trackedFiles.filter((path) =>
      readFileSync(resolve(root, path), "utf8").includes("progress.json"),
    );

    expect(references).toEqual([]);
  });
});
