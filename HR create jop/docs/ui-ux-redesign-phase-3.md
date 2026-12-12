# HERA UI/UX Redesign — Phase 3 Implementation Report

Date: 2026-12-12 · Branch: `ui-ux-redesign-phase-1` (local, uncommitted;
Phases 1–3 together) · Scope: Candidates, Candidate profile, Screening,
Applications, Application Review, Matching. UI/UX only — no backend,
schema, scoring, auth, or business-logic changes; no new dependencies;
no invented endpoints or data.

## Candidates (`CandidatesList.jsx`)
- Page header + metric cards (Total candidates / Active profiles /
  With skills) computed from the existing candidate list; toolbar in a
  panel; search placeholder now matches actual behavior
  (name/email/skill). Existing status filter, sorting, pagination,
  archive confirmation, and topbar `?search=` behavior unchanged.

## Candidate profile (`CandidateDetails.jsx`)
- Page header ("Candidate profile") and section tabs
  (Overview / Talent pool consent / Applications) anchoring to the
  existing hero, consent panel, and job-scoped applications. Consent
  creation/withdrawal and contact editing untouched.

## Screening (`ScreenCandidates.jsx`)
- Page header + summary cards: files selected vs the real upload
  config limit, supported formats (PDF/DOCX, image scans, ZIP where
  enabled), recent batches for the selected job.
- Step 1 renamed "1. Select a job" (Step 1 of 2) to match the
  reference; upload validation, batch creation, progress polling,
  recent batches, and retry behavior unchanged.

## Applications (`ApplicationsList.jsx`)
- Page header; **Pipeline board is now the default view** with
  New / Screening / HR Review / Advanced / Hold / Rejected columns
  (plus an Other catch-all so no application disappears), mapped onto
  the backend status vocabulary. Cards show candidate, job, advisory
  score (or "Not scored"), and Open review.
- Table view retains full screening/decision/pipeline detail. All
  existing filters, search, sorting, pagination, and `?status=` deep
  links unchanged. The board honestly labels that it shows the
  current page of the filtered query.

## Application Review (`ApplicationReview.jsx`)
- Page header ("Application review — make a clear, auditable human
  decision"); candidate name demoted to h2 for correct heading order.
- Evidence legend in the AI Evaluation panel: Evidence found /
  Partial / No evidence in CV, with the explicit note that missing
  evidence does not prove the candidate lacks the skill and the score
  is advisory. Decision actions are sticky at the bottom of the
  viewport. Evaluation, decision recording, interview invite, and
  GitHub evidence flows untouched.

## Matching (`MatchingResults.jsx`)
- Page headers for job picker and ranking states, framing scores as
  advisory and pointing to requirement-level evidence in review.
  Existing job scoping, search, score-band filter, and candidate
  comparison unchanged.

## Missing backend capabilities (documented, not simulated)
- Pipeline board cannot show all applications across pages without an
  unpaginated/board endpoint; it shows the current filtered page and
  says so.
- No candidate activity/audit endpoint; profile tabs anchor to
  existing sections instead of inventing a timeline.
- Global search and notifications remain missing (Phase 1 report).

## Validation (2026-12-12, this machine)
- `npm run lint` — 0 errors (7 warnings, unchanged).
- `npm run build` — succeeds (pre-existing chunk-size warning only).
- `npm test` — **64 files, 390 tests, all passed**.
- Runtime: frontend :5174 and backend :8000 healthy (servers were
  restarted after a VM restart). Backend tests not run — no
  backend/API contract code changed.

## Files
Modified: CandidatesList.jsx, CandidateDetails.jsx,
ScreenCandidates.jsx, ApplicationsList.jsx, ApplicationReview.jsx,
MatchingResults.jsx, index.css; test updates in
ApplicationsList.test.jsx, MatchingResults.test.jsx,
UI03Consistency.test.jsx where the approved redesign supersedes old
expectations (pipeline default, headings, "Not scored" label).
