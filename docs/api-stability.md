# API stability inventory

This is the 1.0 public-surface freeze. Classifications take effect at 1.0.0 under the
[versioning policy](versioning.md): **stable** exports are semver-covered; **experimental**
exports require `@experimental` and may change outside that contract; **internal** exports require
`@internal` and are unsupported implementation details. No exports are currently experimental.
Type-only exports are classified just like runtime exports. No exports are removed or renamed here.

## @rovinos/sdk

| Export | Stability |
| --- | --- |
| `createHarness` | stable |
| `ExtensionCapabilitySchema` | stable |
| `ExtensionCapabilityStatusSchema` | stable |
| `ExtensionDefinitionSchema` | stable |
| `ExtensionError` | stable |
| `ExtensionGrantSchema` | stable |
| `ExtensionGrantRevocationSchema` | stable |
| `ExtensionManifestSchema` | stable |
| `ExtensionRegistrationSchema` | stable |
| `ExtensionRegistrationStatusSchema` | stable |
| `SDK_VERSION` | stable |
| `ExtensionCapability` | stable |
| `ExtensionCapabilityStatus` | stable |
| `ExtensionContributions` | stable |
| `ExtensionDefinition` | stable |
| `ExtensionGrant` | stable |
| `ExtensionGrantRevocation` | stable |
| `ExtensionManifest` | stable |
| `ExtensionRegistration` | stable |
| `ExtensionRegistrationStatus` | stable |
| `ExtensionToolDefinition` | stable |
| `ToolInvocationContext` | stable |
| `ExtensionErrorCode` | stable |
| `CodeSchema` | stable |
| `IdSchema` | stable |
| `JsonValueSchema` | stable |
| `ModelRefSchema` | stable |
| `ModelRequestSchema` | stable |
| `ModelUsageSchema` | stable |
| `PartSchema` | stable |
| `Code` | stable |
| `Id` | stable |
| `JsonValue` | stable |
| `ModelRequest` | stable |
| `ModelUsage` | stable |
| `Part` | stable |
| `ProviderDeltaSchema` | stable |
| `ProviderResultSchema` | stable |
| `ProviderAdapter` | stable |
| `ProviderContext` | stable |
| `ProviderDelta` | stable |
| `ProviderResult` | stable |
| `inspectMcpServer` | stable |
| `registerMcpServer` | stable |
| `selectMcpTools` | stable |
| `McpCatalogInspectionSchema` | stable |
| `InspectMcpServerOptionsSchema` | stable |
| `McpToolSelectionSchema` | stable |
| `InspectMcpServerOptions` | stable |
| `McpCatalogInspection` | stable |
| `McpServerConfig` | stable |
| `McpToolSelection` | stable |
| `McpToolSelectionResult` | stable |
| `HarnessConfigSchema` | stable |
| `HarnessConfig` | stable |
| `PrincipalSchema` | stable |
| `Principal` | stable |
| `SdkError` | stable |
| `CreateHarnessOptionsSchema` | stable |
| `ApprovalDecision` | stable |
| `AnswerInputOptions` | stable |
| `CancelRunResult` | stable |
| `ContentAccessRequestSchema` | stable |
| `ContentAccessRequest` | stable |
| `ContentAuthorizer` | stable |
| `ContinueRunOptions` | stable |
| `CreateHarnessOptions` | stable |
| `CreateHarnessOptionsInput` | stable |
| `GetRunContentOptions` | stable |
| `Harness` | stable |
| `HarnessOverrides` | stable |
| `InputResolutionResultSchema` | stable |
| `InputResolutionResult` | stable |
| `ListRunsFilter` | stable |
| `ResolveApprovalOptions` | stable |
| `RunContent` | stable |
| `RunContentStreamEntrySchema` | stable |
| `RunContentStreamEntry` | stable |
| `RunPage` | stable |
| `RunId` | stable |
| `RunStartResult` | stable |
| `RunSummary` | stable |
| `RunView` | stable |
| `SdkMcpConnectionErrorCode` | stable |
| `StartRunOptions` | stable |
| `StreamRunContentOptionsSchema` | stable |
| `StreamRunContentOptions` | stable |
| `WatchOptions` | stable |
| `WithExtensionRegistrations` | stable |
| `SdkMcpResourceOperationErrorCode` | stable |
| `SafeEvent` | stable |
| `defineTool` | stable |

`HarnessConfigSchema` accepts an optional `schemaVersion` of `1`. Configurations
without this field retain their existing interpretation as version 1; other
versions are rejected.

## @rovinos/cli

There is no JavaScript root export in the package export map. The root package installs the
`harness` executable; its documented commands, flags, and exit codes are stable. Importing the
executable is not a programmatic API; use the following subpath instead.

## @rovinos/cli/programmatic

| Export | Stability |
| --- | --- |
| `main` | stable |
| `createDefaultContext` | stable |
| `createOutput` | stable |
| `createControlPlaneOperations` | stable |
| `ExitCode` | stable |
| `CliContext` | stable |

## @rovinos/store-sqlite

| Export | Stability |
| --- | --- |
| `SqliteEventStore` | stable |
| `SqliteRunQueue` | stable |
| `SqliteStoreOptions` | stable |
| `migrateSqliteFile` | stable |
| `StoreFileMigrationOptions` | stable |
| `openSqliteInstanceHeartbeat` | internal |
| `SqliteInstanceHeartbeat` | internal |

The heartbeat exports coordinate the harness's single-instance runtime lifecycle, not application
store access. `SqliteStoreOptions` remains stable despite its private workspace implementation path.

## @rovinos/store-postgres

| Export | Stability |
| --- | --- |
| `PostgresEventStore` | stable |
| `PostgresEventStoreOptions` | stable |
| `PostgresRunQueue` | stable |
| `PostgresRateLimitStore` | stable |
| `PostgresRateLimitStoreError` | stable |
| `openPostgresEventStore` | internal |
| `migratePostgresConnection` | stable |
| `StoreFileMigrationOptions` | stable |

`openPostgresEventStore` is worker-thread composition plumbing; applications can construct
`PostgresEventStore` directly. Migration functions and their options remain supported.

## @rovinos/rate-limit-redis

| Export | Stability |
| --- | --- |
| `RedisRateLimitStore` | stable |
| `RedisRateLimitStoreOptions` | stable |

## @rovinos/extensions

| Export | Stability |
| --- | --- |
| `defineExtension` | stable |
| `composeExtensions` | stable |

## @rovinos/extensions/testing

| Export | Stability |
| --- | --- |
| `createTestRegistration` | stable |

This supported helper is for tests only. It is not a production authority or grant source.

## @rovinos/extension-retrieval

| Export | Stability |
| --- | --- |
| `RetrievalCorpusSchema` | stable |
| `RetrievalCorpus` | stable |
| `RetrievalConfigSchema` | stable |
| `RetrievalConfig` | stable |
| `RetrievalInputSchema` | stable |
| `RetrievalOutputSchema` | stable |
| `RetrievalInput` | stable |
| `RetrievalOutput` | stable |
| `createRetrievalExtension` | stable |

Retrieved text remains untrusted application-supplied content. Extensions are trusted in-process
application code, not sandboxed plugins.

## Declaration guards

The SDK retains its source-emitted declaration golden. The unit job also compares every published
entry point's bundled declarations with committed goldens, including the supporting types shipped
inside each bundle. The export maps drive this check, so a new subpath requires a snapshot too.
The inventory check rejects missing, stale, or duplicate classifications.
Both guards normalize only string-literal union and Zod enum member ordering; signatures,
memberships, and ordinary object property order remain exact.

After reviewing an intentional API change and its Changeset, regenerate with:

```sh
yarn build
UPDATE_GOLDEN=1 yarn test:unit scripts/release/public-api.test.ts packages/sdk/src/public-api.test.ts
```

Run the same unit tests without `UPDATE_GOLDEN` to check for drift. Snapshots freeze declarations,
not CLI behavior; the CLI's command, output, and exit-code unit tests guard that behavior.
