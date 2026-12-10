// SPDX-License-Identifier: Apache-2.0
// Compare the declarations consumers receive; CI builds every package before the unit job.
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { parseJson } from "@rovinos/schemas";
import * as ts from "typescript";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { normalizeDeclarationText } from "./declaration-normalization.ts";

const root = new URL("../../", import.meta.url);
const manifestSchema = z.looseObject({
  name: z.string(),
  private: z.boolean().default(false),
  exports: z.unknown().optional(),
});
const exportsSchema = z.record(
  z.string(),
  z.looseObject({ source: z.string(), types: z.string() }),
);
const inventory = await readFile(new URL("docs/api-stability.md", root), "utf8");
const entryPoints: {
  readonly name: string;
  readonly declarationUrl: URL;
  readonly snapshotUrl: URL;
  readonly directoryUrl: URL;
}[] = [];
const internalEntryPoints: { readonly name: string; readonly source: string }[] = [];

for (const directory of await readdir(new URL("packages/", root))) {
  const packageUrl = new URL(`packages/${directory}/`, root);
  const manifest = parseJson(
    manifestSchema,
    await readFile(new URL("package.json", packageUrl), "utf8"),
  );
  if (manifest.private) {
    continue;
  }
  for (const [subpath, entry] of Object.entries(exportsSchema.parse(manifest.exports))) {
    const name = `${manifest.name}${subpath === "." ? "" : subpath.slice(1)}`;
    if (subpath === "./internal") {
      internalEntryPoints.push({ name, source: entry.source });
      continue;
    }
    entryPoints.push({
      name,
      declarationUrl: new URL(entry.types, packageUrl),
      snapshotUrl: new URL(
        `src/__golden__/${subpath === "." ? "published-api" : subpath.slice(2)}.d.ts.snap`,
        packageUrl,
      ),
      directoryUrl: new URL("src/__golden__/", packageUrl),
    });
  }
}

function exportedNames(declaration: string): string[] {
  const source = ts.createSourceFile(
    "public-api.d.ts",
    declaration,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const names: string[] = [];
  for (const statement of source.statements) {
    if (ts.isExportDeclaration(statement)) {
      if (statement.exportClause === undefined || !ts.isNamedExports(statement.exportClause)) {
        throw new Error("Public declaration exports must be explicitly named.");
      }
      names.push(...statement.exportClause.elements.map((element) => element.name.text));
    } else if (
      ts.canHaveModifiers(statement) &&
      ts
        .getModifiers(statement)
        ?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) === true
    ) {
      throw new Error("Update the inventory check to handle a new declaration export form.");
    }
  }
  return names.sort();
}

describe("published declaration snapshots", () => {
  it("keeps every inventoried module guarded when an export map changes", () => {
    const inventoried = [...inventory.matchAll(/^## (@rovinos\/\S+)$/gmu)]
      .map((match) => match[1])
      .filter((name) => name !== "@rovinos/cli");
    expect(entryPoints.map((entry) => entry.name).sort()).toEqual(inventoried.sort());
  });

  describe("internal adapter entry points", () => {
    it.each(internalEntryPoints)("$name resolves outside the API inventory", (entry) => {
      expect(inventory).not.toContain(`## ${entry.name}`);
      expect(entry.source).toBe("./src/internal.ts");
    });

    it("resolves the runtime-only adapter helpers", async () => {
      const [postgres, sqlite] = await Promise.all([
        import("@rovinos/store-postgres/internal"),
        import("@rovinos/store-sqlite/internal"),
      ]);
      expect(postgres.openPostgresEventStore).toBeTypeOf("function");
      expect(sqlite.openSqliteInstanceHeartbeat).toBeTypeOf("function");
    });
  });

  it.each(entryPoints)(
    "$name matches its committed declarations and stability inventory",
    async (entry) => {
      const actual = normalizeDeclarationText(await readFile(entry.declarationUrl, "utf8"));
      if (process.env.UPDATE_GOLDEN === "1") {
        await mkdir(entry.directoryUrl, { recursive: true });
        await writeFile(entry.snapshotUrl, actual);
      }
      expect(actual).toBe(await readFile(entry.snapshotUrl, "utf8"));

      const section = inventory.split(`\n## ${entry.name}\n`)[1]?.split("\n## ")[0];
      expect(section, `Missing stability inventory for ${entry.name}`).toBeDefined();
      const classified = [
        ...(section ?? "").matchAll(/^\| `([^`]+)` \| (?:stable|experimental|internal) \|$/gmu),
      ];
      expect(classified.map((match) => match[1]).sort()).toEqual(exportedNames(actual));
    },
  );

  it("keeps the CLI root executable-only rather than exposing an unguarded module", async () => {
    const manifest = parseJson(
      manifestSchema,
      await readFile(new URL("packages/cli/package.json", root), "utf8"),
    );
    expect(Object.hasOwn(exportsSchema.parse(manifest.exports), ".")).toBe(false);
  });

  it("includes type aliases and renamed exports in the inventory", () => {
    expect(exportedNames("export { type Source as Alias, operation };")).toEqual([
      "Alias",
      "operation",
    ]);
  });

  it.each(["export * from './other.js';", "export declare function added(): void;"])(
    "fails closed on unhandled declaration export forms: %s",
    (declaration) => {
      expect(() => exportedNames(declaration)).toThrow();
    },
  );
});
