---
---

# Drop the tar 7 vulnerability exceptions

node-gyp 13.2.0 depends on tar 8, so the lockfile no longer resolves tar 7 and the
time-limited tar exceptions are removed from both vulnerability policies.
