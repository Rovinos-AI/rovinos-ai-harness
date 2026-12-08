# @rovinos/rate-limit-redis

<!-- package-readme: v1 -->

<!-- BEGIN GENERATED: readme-deps (yarn gen:readmes) -->
```mermaid
flowchart LR
  current["rate-limit-redis"]
  may_schemas["schemas"]
  current --> may_schemas
  may_store["store"]
  current --> may_store
  used_by_core["core"]
  used_by_core --> current
```
<!-- END GENERATED: readme-deps -->

## Purpose

Optional Redis/Valkey adapter for shared request-rate limits across replicas.

## Where it fits

```mermaid
flowchart LR
  workers["Harness replicas"] --> adapter["Rate-limit adapter"]
  adapter --> redis[("Redis or Valkey")]
```

Install this package when selecting the `redis` backend. Other backends do not require it.
See [deployment rate limits](../../docs/deployment/rate-limits.md).

## How it works

```mermaid
sequenceDiagram
  participant Caller
  participant Adapter
  participant Redis
  Caller->>Adapter: take key, limit and cost
  Adapter->>Redis: atomic token-bucket script
  Redis-->>Adapter: allowed, retry and remaining
  Adapter-->>Caller: rate-limit result
```

The atomic script uses Redis server time and expires idle buckets. The connection is lazy and
the adapter falls back to script evaluation when a cached script is unavailable.

## Public API

`RedisRateLimitStore` accepts a resolved connection URL and optional `keyPrefix` and `tls`
settings; it provides `take` and `close`. `RedisRateLimitStoreOptions` describes the options.
Harness configuration uses a secret reference for the URL rather than a literal secret.

## Inputs and outputs

`take` accepts a code key, capacity, refill rate and optional cost. It returns an allow decision,
remaining tokens and retry delay. Redis stores bucket state, not event or request content.

## Configuration, telemetry and errors

The deployment guide covers secret references, TLS and `onUnavailable` behavior. `local` fallback
is per replica and does not preserve the aggregate limit; `deny` fails closed. Connection and
command failures are mapped to `RateLimitStoreUnavailableError` without exposing URLs.

## Security and privacy

Protect Redis credentials and network access. Keys must be non-sensitive codes; the adapter is
not an event store. TLS and outage behavior must be configured for the deployment.

## Testing

Unit tests mock Redis commands; the integration test uses the Compose Valkey service. See the
[deployment guide](../../docs/deployment/rate-limits.md) for commands.

## Related docs

- [Store](../store/README.md)
- [Rate-limit deployment](../../docs/deployment/rate-limits.md)
