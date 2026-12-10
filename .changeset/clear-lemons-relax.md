---
'@rovinos/store-postgres': major
'@rovinos/store-sqlite': major
---

# Move internal adapter helpers off the public package indexes

The adapter root entry points no longer export the internal worker-store opener or SQLite heartbeat
helpers. Runtime composition can access them through each package's `/internal` subpath.
