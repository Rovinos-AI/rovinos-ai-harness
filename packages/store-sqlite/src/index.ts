// SPDX-License-Identifier: Apache-2.0
export { SqliteEventStore } from "./sqlite/adapter.js";
export { SqliteRunQueue } from "./queue/sqlite.js";
export type { SqliteStoreOptions } from "@rovinos/store/adapter-internal";
/**
 * Applies or lists migrations for a SQLite database file.
 *
 * @param path - SQLite database file path.
 * @param options - Dry-run and migration timestamp options.
 * @returns Applied migration versions, or pending versions in dry-run mode.
 */
export { migrateSqliteFile } from "./migrate-file.js";
export type { StoreFileMigrationOptions } from "./migrate-file.js";
