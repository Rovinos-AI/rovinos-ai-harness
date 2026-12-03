# AGENTS.md: security

Security tooling configuration: Semgrep rules, cosign public key, scanner policies.

<!-- BEGIN GENERATED: agents-index (node scripts/gen-agents-index.mjs) -->

<!-- END GENERATED: agents-index -->

## Boundaries

- Configuration only.

## Rules

- Security tests cite sandbox threat ids.
- Every Semgrep rule has `# ruleid:` and `# ok:` fixtures run by `semgrep --test`.
- `nosemgrep` suppressions require a written reason; exceptions in vulnerability policies require an owner and an expiry date.
- Pin scanner versions. Each gate keeps a positive control that proves it can fail.
- Never commit private keys; `cosign.pub` is the only key material allowed here.
