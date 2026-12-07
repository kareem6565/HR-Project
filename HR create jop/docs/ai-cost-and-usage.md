# AI cost and usage policy

This is the operator-facing description of how HERA limits and records AI
spend. The behaviour lives in `backend/app/ai/cost_policy.py`; if the code and
this page disagree, the code wins. It replaces four dated snapshots that used to
sit in the repository root (`AI_COST_AUDIT.md`, `AI_COST_POLICY.md`,
`AI_USAGE_MONITORING.md`, `AI_RUNTIME_VERIFICATION.md`), whose measured numbers
and provider lists no longer matched the code.

## Providers

- OpenRouter is the only live provider: `AI_PROVIDER=openrouter`,
  `OPENROUTER_BASE_URL=https://openrouter.ai/api/v1`, default model
  `openrouter/free`.
- `AI_PROVIDER=fake` is the deterministic offline provider. The test suite runs
  on it. Production startup refuses `fake` unless `ALLOW_FAKE_AI=true`.
- No other provider exists in the code; the Soal gateway, Ollama Cloud and the
  self-hosted adapters were removed.

## Cost rules

- External inference is permitted only through `https://openrouter.ai/api/v1`.
- `openrouter/free` is the default route.
- An explicit model id is allowed only when it ends in `:free`, appears in
  `AI_FREE_MODEL_ALLOWLIST`, and the public catalog reports both prompt and
  completion price as zero. Catalog eligibility is cached for ten minutes, and
  a catalog outage fails closed.
- Text input and text output are required. Structured requests to an explicit
  model additionally need catalog support for `response_format`; structured
  requests to `openrouter/free` need parameter-compatible routing.
- Paid inference is off by default. The one paid path is an owner-authorized
  route for a single allowlisted model with a positive `AI_PAID_BUDGET_USD`
  monthly cap: price-sorted routing, no provider fallback, rates capped at
  $0.03/M input and $0.20/M output. The monthly reservation is checked before
  each request and reconciled against reported usage; missing usage keeps the
  reservation, and a cost above it trips the global breaker.
- Everything else - unknown models, missing prices, non-canonical endpoints - is
  blocked before inference. There is no user-facing paid switch.

## Limits

Counters live in PostgreSQL (`ai_usage_counters`) as atomic upserts over UTC
windows, shared by every worker. Defaults:

| Window | Global | Per authenticated user |
|---|---:|---:|
| Requests per minute | 15 (`AI_GLOBAL_RPM_LIMIT`) | 5 (`AI_USER_RPM_LIMIT`) |
| Requests per day | 40 (`AI_GLOBAL_DAILY_LIMIT`) | 20 (`AI_USER_DAILY_LIMIT`) |

Each outbound attempt, including provider retries, reserves quota before network
access. A rejected request returns HTTP 429 and never changes the model. Workers
without an authenticated user still consume global quota. `ai_self_hosted_*`
limit settings still exist in config and in `cost_policy.py` but no self-hosted
provider is selectable any more.

## What is recorded

`ai_usage_events` gets a `started` row before the request and a finalised row
after it: feature, provider and model, timestamps, provider request id, token
counts and reported cost when the provider returns them, status, HTTP status, and
a bounded error category. Actor and organization UUIDs are recorded when request
context exists. Prompts, responses, candidate or employee content, API keys and
authorization headers are never stored in this ledger.

`ai_policy_controls.cost_alert` is a persistent global breaker: any reported
non-zero cost pauses later inference until an operator investigates and clears
it. Do not clear it to restore service; reconcile the reported cost first and
document the action.

Read-only queries for an incident:

```sql
SELECT date_trunc('day', created_at) AS utc_day,
       provider, model, status, count(*) AS requests,
       sum(input_tokens) AS input_tokens,
       sum(output_tokens) AS output_tokens,
       sum(reported_cost_usd) AS reported_cost_usd
FROM ai_usage_events
GROUP BY 1, 2, 3, 4
ORDER BY 1 DESC, 2, 3, 4;

SELECT bucket_key, window_start, request_count, updated_at
FROM ai_usage_counters
ORDER BY bucket_key;

SELECT control_key, enabled, updated_at
FROM ai_policy_controls;
```

## Retention

No automatic retention or compaction job exists. Agree a retention period before
running in production, then archive or delete usage rows under a documented
procedure. Counter rows are bounded by the global buckets plus one pair of keys
per active user.

## Deployment

Migration `027_ai_free_first` creates the usage tables; guarded requests fail
closed if they are missing. For the default route set `AI_PROVIDER=openrouter`,
`OPENROUTER_MODEL=openrouter/free`, and an operator-managed
`OPENROUTER_API_KEY`.
