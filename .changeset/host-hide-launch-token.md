---
"@rovinos/cli": patch
---

# Remove the host launch token from the address bar

The MCP Apps host page now removes the bearer token from the launch URL's fragment once it loads and keeps it in the tab's session storage, so it no longer stays in the address bar or browser history and a reload of the same tab still works.
