// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from "vitest";
import { findTaskReferenceIssues } from "./check-no-task-refs.ts";

describe("planning reference checker", () => {
  it.each([
    ["hyphenated epic number", ["epic", "-", "12"].join("")],
    ["spaced epic number", ["epic", " ", "12"].join("")],
    ["numbered task", ["task", " ", "2.3"].join("")],
    ["task index filename", ["TASKS", ".md"].join("")],
    ["task directory path", ["docs/engineering", "/tasks/README.md"].join("")],
    ["progress json path", ["docs", "/progress.json"].join("")],
  ])("rejects a %s reference", (_description, contents) => {
    expect(findTaskReferenceIssues([{ path: "docs/example.md", contents }])).toEqual([
      { path: "docs/example.md", line: 1 },
    ]);
  });

  it("allows threat markers and semantic versions", () => {
    expect(
      findTaskReferenceIssues([
        {
          path: "src/example.ts",
          contents: "// threat: T-123\nconst version = '1.2.3';",
        },
      ]),
    ).toEqual([]);
  });

  it("leaves changelog and changeset history alone", () => {
    expect(
      findTaskReferenceIssues([
        { path: "CHANGELOG.md", contents: ["epic", "-", "12"].join("") },
        { path: ".changeset/example.md", contents: ["task", " ", "2.3"].join("") },
      ]),
    ).toEqual([]);
  });
});
