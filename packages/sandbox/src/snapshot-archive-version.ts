// SPDX-License-Identifier: Apache-2.0
import { HarnessError } from "@rovinos/schemas";
import { open } from "node:fs/promises";
import { Readable } from "node:stream";

// Gzip FEXTRA carries the version without changing the application/gzip wire format.
const VERSION_EXTRA = Buffer.from([8, 0, 0x52, 0x56, 4, 0, 0, 0, 0, 1]);

class UnsupportedWorkspaceSnapshotVersionError extends HarnessError {
  readonly code = "workspace_snapshot_version_unsupported";

  constructor() {
    super("The workspace snapshot version is unsupported.");
  }
}

/** Adds the version field to a gzip stream without buffering the archive. */
export function versionArchive(archive: Readable, invalid: () => HarnessError): Readable {
  return Readable.from(
    (async function* () {
      const header = Buffer.alloc(10);
      let length = 0;
      for await (const chunk of archive) {
        if (!Buffer.isBuffer(chunk)) {
          throw invalid();
        }
        let offset = 0;
        if (length < 10) {
          offset = chunk.copy(header, length, 0, 10 - length);
          length += offset;
          if (length === 10) {
            if (header[0] !== 0x1f || header[1] !== 0x8b || header[3] !== 0) {
              throw invalid();
            }
            header[3] = 4;
            yield header;
            yield VERSION_EXTRA;
          }
        }
        yield chunk.subarray(offset);
      }
      if (length < 10) {
        throw invalid();
      }
    })(),
  );
}

/** Validates the version before any entries are extracted; gzip without FEXTRA is legacy v1. */
export async function validateArchiveVersion(
  path: string,
  invalid: () => HarnessError,
): Promise<void> {
  const file = await open(path, "r");
  try {
    const header = Buffer.alloc(20);
    const { bytesRead } = await file.read(header, 0, header.length, 0);
    const versioned = (header.readUInt8(3) & 4) !== 0;
    if (
      bytesRead < 10 ||
      header[0] !== 0x1f ||
      header[1] !== 0x8b ||
      header[2] !== 8 ||
      (versioned &&
        (bytesRead < 20 || !header.subarray(10, 16).equals(VERSION_EXTRA.subarray(0, 6))))
    ) {
      throw invalid();
    }
    if (versioned && header.readUInt32BE(16) !== 1) {
      throw new UnsupportedWorkspaceSnapshotVersionError();
    }
  } finally {
    await file.close();
  }
}
