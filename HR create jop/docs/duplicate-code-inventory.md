# Duplicate-code inventory

Produced on the `cleanup/live-code-and-fixes` branch. Method: parse every module
under `backend/app` with `ast`, hash the syntax tree of each function, and group
identical bodies; then check the results by hand. Only one group was
consolidated, because only that one is provably identical with no behaviour
change. Everything else is listed here for the owner instead of being touched.

## Consolidated (identical body, suite proves it)

| What | Was | Now |
|---|---|---|
| `_sha256(value: str) -> str` | defined four times: `app/ai/workflows/candidate_evaluation.py`, `hera_assistant.py`, `candidate_profile_extraction.py`, `job_profile_extraction.py` | one function, `app/core/hashing.py::sha256_hex`, imported as `_sha256` in those four files so the call sites are unchanged |

Identical syntax tree in all four copies, so behaviour is identical by
construction. Backend suite on PostgreSQL after the change: 1375 passed,
3 skipped, 1 failed (the Arabic OCR case that needs a tesseract language pack
this machine does not have). Nothing else changed.

## Not consolidated - identical bodies, but the owner should decide

These are byte-identical today. Each is small, and moving them means touching
the callers of two services that carry behaviour the suite covers only partly,
so they stay as they are until the owner says otherwise.

| Duplicate | Locations | Why it was left |
|---|---|---|
| `_serialize` | `app/ai/workflows/candidate_evaluation.py:73-75`, `app/ai/workflows/hera_assistant.py:60-62` | Trivial one-liner (`json.dumps(..., sort_keys=True, default=str)`). Consolidating is safe but changes nothing measurable; it belongs with a wider workflow cleanup, not alone. |
| `_get_application` | `app/ai/workflows/candidate_evaluation.py:883-895`, `app/ai/workflows/interview_questions.py:285-297` | Same query, but each raises its own workflow-specific error and the two workflows are being reshaped. Merging now would tie their error handling together. |
| `_get_current_candidate_profile` | `candidate_evaluation.py:920-933`, `interview_questions.py:313-326` | Same reason as above. |
| `_enforce_context_consistency` | `candidate_evaluation.py:936-946`, `interview_questions.py:329-339` | Same reason as above. |
| `_add_months` | `app/services/candidate_privacy_service.py:493-498`, `app/services/talent_pool_consent_service.py:33-38` | Retention/consent maths. Behaviour is identical, but a shared date helper for two privacy services deserves its own review, not a cleanup branch. |
| `_escape_like` | `app/services/candidate_service.py:116-117`, `app/services/candidate_pool_service.py:186-187` | Two-line SQL LIKE escaper. Consolidating means a shared `app/services/sql_utils.py`; low value, and both services are in active use. |
| `process_pending` | `app/services/calendar_outbox_service.py:232-238`, `app/services/email_outbox_service.py:128-134` | Same shape, different adapters and different failure semantics; a shared base class would change error handling. |
| `__init__` | `app/services/scheduling_workflow_service.py:48-49`, `app/services/interview_service.py:36-37` | Constructors that only assign dependencies. Not worth a base class. |

## Overlapping logic (not duplicates; a design decision)

These do similar work through different paths. Consolidating would change
behaviour, so they are listed, not merged.

- **Screening has two entry points.** `POST /jobs/{id}/screening-batches` queues
  items for the worker (what the UI uses) and `POST /jobs/{id}/screen` in
  `routes/workflows.py` runs synchronously. Pick one before adding a third.
- **Evaluation has two paths.** `POST /job-applications/{id}/evaluate` and the
  alias under `/evaluations` reach the same workflow.
- **Preranking.** `app/services/lexical_preranking_service.py` and
  `app/services/advisory_preranking_service.py` overlap; the advisory one is off
  by default (`A5_PRERANK_ENABLED`).
- **AI cost documentation exists twice.** Root `AI_COST_AUDIT.md`,
  `AI_COST_POLICY.md`, `AI_USAGE_MONITORING.md` and
  `HR create jop/docs/` describe the same rules; `app/ai/cost_policy.py` is the
  only source of truth for behaviour.
