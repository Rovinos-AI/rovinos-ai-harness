// SPDX-License-Identifier: Apache-2.0
import { readdirSync, readFileSync } from "node:fs";
import { basename, dirname, extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const skippedDirectories = new Set([
  ".changeset",
  ".git",
  ".tmp",
  ".yarn",
  "coverage",
  "dist",
  "node_modules",
]);
const sourceExtensions = new Set([
  ".bash",
  ".cjs",
  ".css",
  ".html",
  ".js",
  ".json",
  ".jsx",
  ".mjs",
  ".sh",
  ".sql",
  ".ts",
  ".tsx",
  ".yaml",
  ".yml",
]);
const bannedPatterns = [
  new RegExp(["epic", String.raw`[- ]\d+`].join(""), "iu"),
  new RegExp(["task", String.raw`\s+\d+\.\d+`].join(""), "iu"),
  new RegExp(["TASKS", ".md"].join(""), "iu"),
  new RegExp(["docs/engineering", "/tasks"].join(""), "iu"),
  new RegExp(["docs", "/progress.json"].join(""), "iu"),
];

/** A Markdown or source file supplied to the reference checker. */
export interface ScannedSource {
  readonly path: string;
  readonly contents: string;
}

/** A prohibited planning reference, identified by path and one-based line number. */
export interface TaskReferenceIssue {
  readonly path: string;
  readonly line: number;
}

/** Finds prohibited planning references while excluding changelog and changeset history. */
export function findTaskReferenceIssues(sources: readonly ScannedSource[]): TaskReferenceIssue[] {
  const issues: TaskReferenceIssue[] = [];
  for (const source of sources) {
    if (isHistoricalFile(source.path)) {
      continue;
    }
    for (const [index, line] of source.contents.split(/\r?\n/u).entries()) {
      if (bannedPatterns.some((pattern) => pattern.test(line))) {
        issues.push({ path: source.path, line: index + 1 });
      }
    }
  }
  return issues;
}

function isHistoricalFile(path: string): boolean {
  return (
    basename(path).toLowerCase() === "changelog.md" ||
    path.split(/[\\/]/u).includes(".changeset")
  );
}

function isScannableFile(path: string): boolean {
  return (
    extname(path).toLowerCase() === ".md" ||
    sourceExtensions.has(extname(path).toLowerCase())
  );
}

function collectSources(rootDirectory: string): ScannedSource[] {
  const sources: ScannedSource[] = [];
  function collect(directory: string): void {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        if (!skippedDirectories.has(entry.name)) {
          collect(path);
        }
      } else if (entry.isFile() && isScannableFile(path) && !isHistoricalFile(path)) {
        sources.push({
          path: relative(rootDirectory, path).split(sep).join("/"),
          contents: readFileSync(path, "utf8"),
        });
      }
    }
  }
  collect(rootDirectory);
  return sources;
}

function main(): void {
  const rootDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
  const issues = findTaskReferenceIssues(collectSources(rootDirectory));
  if (issues.length > 0) {
    for (const issue of issues) {
      process.stderr.write(`${issue.path}:${String(issue.line)}: prohibited planning reference\n`);
    }
    process.exitCode = 1;
    return;
  }
  process.stdout.write("No prohibited planning references found.\n");
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
