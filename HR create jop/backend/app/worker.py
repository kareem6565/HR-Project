"""PostgreSQL-backed asynchronous screening worker (HERA Prompt 7).

Provides durable, atomic work claiming via PostgreSQL FOR UPDATE SKIP LOCKED,
per-file failure isolation, idempotent execution, lease recovery, exponential
backoff for transient failures, and safe storage cleanup.
"""

from __future__ import annotations

import argparse
import hashlib
import logging
import re
import signal
import threading
import traceback
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from pydantic import ValidationError as PydanticValidationError
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.ai.providers import get_provider
from app.ai.providers.errors import (
    ProviderBudgetExceededError,
    ProviderError,
    ProviderInsufficientCreditsError,
    ProviderRateLimitError,
    ProviderTimeoutError,
)
from app.ai.workflows import CandidateEvaluationWorkflow, CandidateProfileExtractionWorkflow
from app.core.config import settings
from app.core.database import SessionLocal
from app.models import (
    Candidate,
    Job,
    JobApplication,
    JobProfile,
    Resume,
    ScreeningBatchItem,
)
from app.services.candidate_service import CandidateService
from app.services.errors import UploadValidationError
from app.services.errors import ValidationError as ServiceValidationError
from app.services.job_application_service import JobApplicationService
from app.services.job_profile_requirements import get_effective_job_requirements
from app.services.resume_details_service import derive_screening_payloads
from app.services.screening_batch_service import ScreeningBatchService
from app.services.storage_service import LocalFileSystemStorage, StorageProvider
from app.services.text_extraction_service import extract_document_text

logger = logging.getLogger("app.worker")
_SAFE_DIAGNOSTIC_FIELD = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,63}$")


def _screening_error_details(error: Exception) -> tuple[str, str, bool]:
    """Return safe UI details and retry policy without exposing provider payloads."""
    if isinstance(error, ProviderBudgetExceededError):
        return (
            "AI_BUDGET_EXCEEDED",
            "Screening paused because the approved OpenRouter test budget would be exceeded. "
            "No request was sent for this step; raise the cap and retry.",
            False,
        )
    if isinstance(error, ProviderRateLimitError):
        return "AI_PROVIDER_RATE_LIMIT", error.safe_message, error.retryable
    if isinstance(error, ProviderTimeoutError):
        return "AI_PROVIDER_TIMEOUT", error.safe_message, error.retryable
    if isinstance(error, ProviderInsufficientCreditsError):
        return "AI_PROVIDER_CREDITS", error.safe_message, error.retryable
    if isinstance(error, ProviderError):
        return f"AI_{error.error_code.upper()}", error.safe_message, error.retryable
    if isinstance(error, ServiceValidationError):
        if getattr(error, "code", None) == "invalid_ai_output":
            return (
                "AI_OUTPUT_INVALID",
                "OpenRouter replied, but its screening result did not match the required format. "
                "No score was saved. Review the setup and retry.",
                False,
            )
        return (
            "SCREENING_VALIDATION_FAILED",
            "Screening stopped because a required check failed. "
            "Review the job criteria or CV, then retry.",
            False,
        )
    return (
        "SCREENING_INTERNAL_ERROR",
        "Screening stopped because of an unexpected system error. "
        "The technical trace is available in the screening logs.",
        False,
    )


def _safe_exception_diagnostics(error: Exception) -> dict[str, object]:
    """Build diagnostics without serializing exception messages or payload values."""
    validation_errors: list[dict[str, object]] = []
    exception_frames: list[dict[str, object]] = []
    pending: list[BaseException] = [error]
    seen: set[int] = set()

    while pending and len(seen) < 5:
        current = pending.pop(0)
        if id(current) in seen:
            continue
        seen.add(id(current))

        if isinstance(current, PydanticValidationError):
            for detail in current.errors(
                include_input=False,
                include_context=False,
                include_url=False,
            )[:20]:
                location = []
                for part in detail.get("loc", ())[:12]:
                    if isinstance(part, int) and not isinstance(part, bool) and 0 <= part <= 10000:
                        location.append(part)
                    elif isinstance(part, str) and _SAFE_DIAGNOSTIC_FIELD.fullmatch(part):
                        location.append(part)
                    else:
                        location.append("[REDACTED]")
                error_type = detail.get("type")
                validation_errors.append(
                    {
                        "location": location,
                        "type": error_type
                        if isinstance(error_type, str)
                        and _SAFE_DIAGNOSTIC_FIELD.fullmatch(error_type)
                        else "[REDACTED]",
                    }
                )

        if current.__traceback__ is not None:
            for frame in traceback.extract_tb(current.__traceback__)[-20:]:
                exception_frames.append(
                    {
                        "file": Path(frame.filename).name,
                        "function": frame.name,
                        "line": frame.lineno,
                    }
                )

        cause = current.__cause__ or current.__context__
        if cause is not None:
            pending.append(cause)

    return {
        "validation_errors": validation_errors[:20],
        "exception_frames": exception_frames[-30:],
    }


class ScreeningWorker:
    """Worker instance processing queued screening batch items."""

    def __init__(
        self,
        *,
        storage: StorageProvider | None = None,
        lease_seconds: int = 300,
        initial_retry_delay_seconds: int = 30,
        session_factory: Any | None = None,
    ) -> None:
        self.storage = storage or LocalFileSystemStorage(settings.storage_root_dir)
        self.lease_seconds = lease_seconds
        self.initial_retry_delay_seconds = initial_retry_delay_seconds
        self.session_factory = session_factory or SessionLocal
        self.should_stop = False
        self.stop_event = threading.Event()
        self._prefer_github_analysis = True

    def request_shutdown(self, signum=None, frame=None) -> None:
        logger.info("Worker shutdown signal received. Finishing active item and stopping...")
        self.should_stop = True
        self.stop_event.set()

    def claim_next_item(self, db: Session) -> tuple[uuid.UUID, str] | None:
        """Atomically claim one eligible queued item in a short committed transaction."""
        now = datetime.now(UTC)
        stmt = (
            select(ScreeningBatchItem)
            .where(
                ScreeningBatchItem.status == "queued",
                ScreeningBatchItem.next_attempt_at <= now,
            )
            .order_by(ScreeningBatchItem.created_at.asc())
            .with_for_update(skip_locked=True)
            .limit(1)
        )
        item = db.execute(stmt).scalars().first()
        if item is None:
            return None

        claim_token = str(uuid.uuid4())
        item.status = "running"
        item.stage = "claimed"
        item.claim_token = claim_token
        item.lease_expires_at = now + timedelta(seconds=self.lease_seconds)
        item.attempts += 1
        item.updated_at = now

        batch = item.batch
        if batch.status != "running":
            batch.status = "running"

        db.commit()
        return item.id, claim_token

    def recover_stale_leases(self, db: Session) -> int:
        """Recover expired claims whose workers crashed or stalled."""
        now = datetime.now(UTC)
        stmt = (
            select(ScreeningBatchItem)
            .where(
                ScreeningBatchItem.status == "running",
                ScreeningBatchItem.lease_expires_at < now,
            )
            .with_for_update(skip_locked=True)
        )
        stale_items = db.execute(stmt).scalars().all()
        recovered = 0
        for item in stale_items:
            if item.attempts < item.max_attempts:
                item.status = "queued"
                item.stage = "queued"
                item.claim_token = None
                item.lease_expires_at = None
                item.next_attempt_at = now
            else:
                item.status = "failed"
                item.stage = "failed"
                item.error_code = "LEASE_EXPIRED"
                item.error_message = "Worker lease expired and max retry attempts were exceeded."
                item.claim_token = None
                item.lease_expires_at = None

            recovered += 1

        if recovered > 0:
            db.commit()
            logger.warning("Recovered %d stale screening batch items.", recovered)
        return recovered

    @staticmethod
    def _processing_item_query(item_id: uuid.UUID):
        """Read an active item without holding a row lock for the whole item.

        The item row must stay unlocked while it is being processed: progress stages are
        published from a second session (see _publish_item_stage) and that write would wait
        forever behind a SELECT ... FOR UPDATE held by the processing transaction. That was
        the production deadlock: the stage update blocked on the item row, the item never
        finished, and the lease expired.

        Mutual exclusion now comes from two places instead of the row lock: the claim token
        checked before any state is finalized, and the lease that _publish_item_stage
        refreshes on every stage, so recovery never sees live work as stale.
        """
        return (
            select(ScreeningBatchItem)
            .where(ScreeningBatchItem.id == item_id)
            .execution_options(populate_existing=True)
        )

    def process_item(
        self,
        db: Session,
        item_id: uuid.UUID,
        claim_token: str,
    ) -> bool:
        """Process a single claimed item end-to-end with failure isolation."""
        item = db.scalar(self._processing_item_query(item_id))
        if item is None or item.claim_token != claim_token or item.status != "running":
            logger.warning("Claim lost or item reclaimed by another worker: %s", item_id)
            return False

        processing_stage = "load_job_context"
        self._publish_item_stage(db, item_id, claim_token, processing_stage)
        try:
            batch = item.batch
            org_id = batch.organization_id
            job_id = batch.job_id
            job = db.get(Job, job_id)
        except Exception as exc:
            self._log_item_failure(item, processing_stage, exc)
            raise
        if job is None or job.organization_id != org_id:
            self._record_permanent_failure(
                item_id, claim_token, "JOB_NOT_FOUND", "Associated job does not exist.", db=db
            )
            return False
        item_source = getattr(item, "source", "manual_upload")
        pinned_profile_id = getattr(item, "job_profile_id", None)
        approved_profile = db.get(JobProfile, pinned_profile_id) if pinned_profile_id else None
        if approved_profile is None and item_source == "manual_upload":
            approved_profile = next((p for p in job.profiles if p.status == "approved"), None)

        valid_profile_statuses = (
            {"approved", "superseded"} if item_source == "public_application" else {"approved"}
        )
        if (
            approved_profile is None
            or getattr(approved_profile, "job_id", job.id) != job.id
            or approved_profile.status not in valid_profile_statuses
        ):
            self._record_permanent_failure(
                item_id,
                claim_token,
                "JOB_PROFILE_MISSING",
                "Job has no approved JobProfile.",
                db=db,
            )
            return False

        if settings.a5_prerank_enabled:
            from app.services.advisory_preranking_service import rank_worker_cohort

            rank_worker_cohort(
                db, job=job, batch=batch, approved_profile=approved_profile, storage=self.storage
            )

        # Public applications already own a private Resume file; manual batches own a batch copy.
        if item_source == "public_application":
            app = db.get(JobApplication, item.application_id) if item.application_id else None
            resume_record = db.get(Resume, item.resume_id) if item.resume_id else None
            candidate_record = db.get(Candidate, item.candidate_id) if item.candidate_id else None
            if (
                app is None
                or resume_record is None
                or candidate_record is None
                or app.organization_id != org_id
                or app.job_id != job.id
                or candidate_record.organization_id != org_id
                or app.resume_id != resume_record.id
                or app.candidate_id != candidate_record.id
                or resume_record.candidate_id != candidate_record.id
            ):
                self._record_permanent_failure(
                    item_id,
                    claim_token,
                    "APPLICATION_CONTEXT_INVALID",
                    "Public application screening context is invalid.",
                    db=db,
                )
                return False
            if resume_record.file_uri != item.storage_key:
                self._record_permanent_failure(
                    item_id,
                    claim_token,
                    "RESUME_STORAGE_MISMATCH",
                    "Stored resume reference does not match the application.",
                    db=db,
                )
                return False

        # Read stored file
        processing_stage = "storage_read"
        self._publish_item_stage(db, item_id, claim_token, processing_stage)
        try:
            raw_bytes = self.storage.read(
                file_uri=item.storage_key,
                organization_id=org_id,
                file_id=item.resume_id if item_source == "public_application" else item.id,
            )
        except Exception as exc:
            self._log_item_failure(item, "storage_read", exc)
            self._record_permanent_failure(
                item_id, claim_token, "STORAGE_READ_FAILED", "Failed to read stored CV file.", db=db
            )
            return False
        if (
            item_source == "public_application"
            and hashlib.sha256(raw_bytes).hexdigest() != item.sha256
        ):
            self._record_permanent_failure(
                item_id,
                claim_token,
                "RESUME_CHECKSUM_MISMATCH",
                "Stored resume integrity check failed.",
                db=db,
            )
            return False

        # Extract text and validate format
        processing_stage = "cv_text_extraction"
        self._publish_item_stage(db, item_id, claim_token, processing_stage)
        try:
            extraction = extract_document_text(
                raw_bytes,
                filename=item.filename,
                max_pdf_pages=settings.max_pdf_pages,
                max_docx_uncompressed_bytes=settings.max_docx_uncompressed_bytes,
                max_docx_entries=settings.max_docx_entries,
            )
            text = extraction.text
        except UploadValidationError as exc:
            self._log_item_failure(item, "cv_text_extraction", exc, level=logging.WARNING)
            self._record_permanent_failure(item_id, claim_token, exc.code, str(exc), db=db)
            return False
        except Exception as exc:
            self._log_item_failure(item, "cv_text_extraction", exc, level=logging.WARNING)
            self._record_permanent_failure(
                item_id, claim_token, "CORRUPT", "Document extraction failed.", db=db
            )
            return False

        # Execute candidate profile extraction and evaluation pipeline
        created_resume_uri = None
        processing_stage = "candidate_creation"
        self._publish_item_stage(db, item_id, claim_token, processing_stage)
        try:
            with db.begin_nested():
                # Verify claim token still valid before writing records
                if item.claim_token != claim_token:
                    raise RuntimeError("Claim token preempted during processing.")

                if item_source == "public_application":
                    candidate = db.get(Candidate, item.candidate_id)
                    resume = db.get(Resume, item.resume_id)
                    application = db.get(JobApplication, item.application_id)
                    resume.extracted_text = text
                    resume.extraction_source = extraction.source
                    resume.extraction_confidence = extraction.confidence
                    resume.status = (
                        "needs_manual_review"
                        if extraction.needs_manual_review
                        else "text_extracted"
                    )
                else:
                    candidate_name = self._candidate_name_from_filename(item.filename)
                    candidate = CandidateService().create(
                        db, organization_id=org_id, full_name=candidate_name
                    )
                    processing_stage = "resume_storage"
                    self._publish_item_stage(db, item_id, claim_token, processing_stage)
                    resume_id = uuid.uuid4()
                    extension = Path(item.filename).suffix.lower().lstrip(".")
                    created_resume_uri = self.storage.save(
                        organization_id=org_id,
                        resume_id=resume_id,
                        extension=extension,
                        stream=lambda: raw_bytes,
                    )
                    resume = Resume(
                        id=resume_id,
                        candidate_id=candidate.id,
                        file_uri=created_resume_uri,
                        original_filename=item.filename,
                        content_type={
                            "pdf": "application/pdf",
                            "png": "image/png",
                            "jpg": "image/jpeg",
                            "jpeg": "image/jpeg",
                            "webp": "image/webp",
                        }.get(
                            extension,
                            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                        ),
                        file_size_bytes=len(raw_bytes),
                        checksum=item.sha256,
                        extracted_text=text,
                        extraction_source=extraction.source,
                        extraction_confidence=extraction.confidence,
                        status=(
                            "needs_manual_review"
                            if extraction.needs_manual_review
                            else "text_extracted"
                        ),
                    )
                    db.add(resume)
                    db.flush()

                # 3. Profile extraction
                processing_stage = "candidate_profile_extraction"
                self._publish_item_stage(db, item_id, claim_token, processing_stage)
                screening_requirements, _ = get_effective_job_requirements(job, approved_profile)
                profile_payload, evidence_payload, explanation_payload = derive_screening_payloads(
                    full_name=candidate.full_name,
                    job_title=job.title,
                    resume_text=resume.extracted_text,
                    requirements=screening_requirements,
                )
                profile_extractor = get_provider(
                    settings,
                    structured_payload=profile_payload,
                )
                CandidateProfileExtractionWorkflow(profile_extractor).run(
                    db,
                    resume_id=resume.id,
                    organization_id=org_id,
                    resume_text=resume.extracted_text,
                )

                # Manual upload creates its application here; public applications already have one.
                if item_source == "manual_upload":
                    processing_stage = "application_creation"
                    self._publish_item_stage(db, item_id, claim_token, processing_stage)
                    application = JobApplicationService().create(
                        db,
                        organization_id=org_id,
                        job_id=job.id,
                        candidate_id=candidate.id,
                        resume_id=resume.id,
                    )

                application.advisory_rank = item.advisory_rank
                application.advisory_score = item.advisory_score
                application.advisory_status = item.advisory_status
                application.advisory_message = item.advisory_message

                # Outside the advisory top N, defer only AI evidence evaluation.
                processing_stage = "candidate_evaluation"
                self._publish_item_stage(db, item_id, claim_token, processing_stage)
                if item.advisory_status == "not_evaluated":
                    eval_result = None
                else:
                    eval_result = CandidateEvaluationWorkflow(
                        evidence_provider=get_provider(
                            settings,
                            structured_payload=evidence_payload,
                        ),
                        explanation_provider=get_provider(
                            settings,
                            structured_payload=explanation_payload,
                        ),
                    ).run(
                        db,
                        job_application_id=application.id,
                        organization_id=org_id,
                        job_profile_id=approved_profile.id,
                    )

                # Re-verify the claim against the row itself before finalizing item state.
                # The in-memory token cannot show a preemption; a reload can.
                db.refresh(item)
                if item.claim_token != claim_token:
                    raise RuntimeError("Claim token preempted before commit.")

                # 6. Mark item done
                processing_stage = "batch_finalize"
                self._publish_item_stage(db, item_id, claim_token, processing_stage)
                item.candidate_id = candidate.id
                item.resume_id = resume.id
                item.application_id = application.id
                item.evaluation_id = eval_result.evaluation_id if eval_result else None
                item.status = "done"
                item.stage = "done"
                item.claim_token = None
                item.lease_expires_at = None
                item.error_code = None
                item.error_message = None

                ScreeningBatchService._update_batch_state(batch)

            db.commit()
            logger.info(
                "Successfully processed batch item %s for candidate %s", item_id, candidate.id
            )
            return True

        except Exception as exc:
            failure_context = {
                "batch_id": str(item.batch_id),
                "item_id": str(item.id),
                "attempt_number": item.attempts,
            }
            db.rollback()
            if created_resume_uri:
                self._cleanup_created_resume_file(created_resume_uri, item_id=item_id)

            self._log_item_failure(
                item,
                processing_stage,
                exc,
                context=failure_context,
            )
            if self._caused_by_rate_limit(exc):
                self._record_quota_wait(
                    item_id, claim_token, db=db, processing_stage=processing_stage
                )
            else:
                error_code, error_message, retryable = _screening_error_details(exc)
                if retryable:
                    self._handle_transient_failure(
                        item_id,
                        claim_token,
                        error_code,
                        db=db,
                        processing_stage=processing_stage,
                        error_message=error_message,
                    )
                else:
                    self._record_permanent_failure(
                        item_id,
                        claim_token,
                        error_code,
                        error_message,
                        db=db,
                    )
            return False

    def _cleanup_created_resume_file(self, file_uri: str, *, item_id: uuid.UUID) -> None:
        """Attempt failed-item cleanup without logging storage paths or PII."""
        try:
            self.storage.delete(file_uri=file_uri)
        except Exception as exc:
            logger.warning(
                "Failed to clean up a resume file after screening failure.",
                extra={"item_id": str(item_id), "exception_class": type(exc).__name__},
            )

    def _stage_update_statement(self, item_id: uuid.UUID, claim_token: str, stage: str):
        """Build the guarded stage update used on PostgreSQL.

        One statement does three jobs: it publishes the stage from its own short session so
        the API can show live progress, it refuses to write once the claim is gone or the
        item is no longer running (checked against the row itself, after any lock wait), and
        it pushes the lease forward so a long item is never mistaken for abandoned work.
        """
        now = datetime.now(UTC)
        return (
            update(ScreeningBatchItem)
            .where(
                ScreeningBatchItem.id == item_id,
                ScreeningBatchItem.claim_token == claim_token,
                ScreeningBatchItem.status == "running",
            )
            .values(stage=stage, lease_expires_at=now + timedelta(seconds=self.lease_seconds))
        )

    def _publish_item_stage(
        self,
        db: Session,
        item_id: uuid.UUID,
        claim_token: str,
        stage: str,
    ) -> None:
        """Persist observable work stages for live batch progress."""
        get_bind = getattr(db, "get_bind", None)
        dialect_name = get_bind().dialect.name if callable(get_bind) else None
        if dialect_name != "postgresql":
            item = db.get(ScreeningBatchItem, item_id)
            if item and item.claim_token == claim_token:
                item.stage = stage
                flush = getattr(db, "flush", None)
                if callable(flush):
                    flush()
            return
        with self.session_factory() as stage_db:
            stage_db.execute(self._stage_update_statement(item_id, claim_token, stage))
            stage_db.commit()

    @staticmethod
    def _log_item_failure(
        item: ScreeningBatchItem,
        processing_stage: str,
        error: Exception,
        *,
        level: int = logging.ERROR,
        context: dict[str, object] | None = None,
    ) -> None:
        """Log stage and safe diagnostic metadata while withholding exception messages."""
        context = context or {
            "batch_id": str(item.batch_id),
            "item_id": str(item.id),
            "attempt_number": item.attempts,
        }
        logger.log(
            level,
            "Screening batch item processing failed.",
            extra={
                **context,
                "processing_stage": processing_stage,
                "exception_class": type(error).__name__,
                **_safe_exception_diagnostics(error),
            },
        )

    @staticmethod
    def _caused_by_rate_limit(error: BaseException) -> bool:
        seen: set[int] = set()
        current: BaseException | None = error
        while current is not None and id(current) not in seen:
            if isinstance(current, ProviderRateLimitError):
                return True
            seen.add(id(current))
            current = current.__cause__ or current.__context__
        return False

    def _record_quota_wait(
        self, item_id: uuid.UUID, claim_token: str, *, db: Session, processing_stage: str
    ) -> None:
        """Keep rate-limited work queued indefinitely with bounded retry delay."""
        item = db.get(ScreeningBatchItem, item_id)
        if item is None or item.claim_token != claim_token:
            return
        delay = min(
            300, self.initial_retry_delay_seconds * (2 ** min(max(0, item.attempts - 1), 5))
        )
        item.status = "queued"
        item.stage = "waiting_for_quota"
        item.error_code = "WAITING_FOR_QUOTA"
        item.error_message = "Waiting for provider quota; this file will resume automatically."
        item.claim_token = None
        item.lease_expires_at = None
        item.next_attempt_at = datetime.now(UTC) + timedelta(seconds=delay)
        ScreeningBatchService._update_batch_state(item.batch)
        db.commit()
        logger.info(
            "Screening batch item waiting for provider quota.",
            extra={
                "batch_id": str(item.batch_id),
                "item_id": str(item.id),
                "processing_stage": processing_stage,
                "retry_delay_seconds": delay,
            },
        )

    def _record_permanent_failure(
        self,
        item_id: uuid.UUID,
        claim_token: str,
        error_code: str,
        error_message: str,
        db: Session | None = None,
    ) -> None:
        """Mark an item permanently failed in a short committed transaction."""

        def _apply(session: Session) -> None:
            item = session.get(ScreeningBatchItem, item_id)
            if item and item.claim_token == claim_token:
                item.status = "failed"
                item.stage = "failed"
                item.error_code = error_code
                item.error_message = error_message
                item.claim_token = None
                item.lease_expires_at = None
                ScreeningBatchService._update_batch_state(item.batch)
                session.commit()

        if db is not None:
            _apply(db)
        else:
            with self.session_factory() as session:
                _apply(session)

    def _handle_transient_failure(
        self,
        item_id: uuid.UUID,
        claim_token: str,
        reason: str,
        db: Session | None = None,
        processing_stage: str = "candidate_evaluation",
        error_message: str | None = None,
    ) -> None:
        """Requeue an item with exponential backoff or fail if attempts exhausted."""

        def _apply(session: Session) -> None:
            item = session.get(ScreeningBatchItem, item_id)
            if item and item.claim_token == claim_token:
                if item.attempts < item.max_attempts:
                    delay = self.initial_retry_delay_seconds * (2 ** max(0, item.attempts - 1))
                    item.status = "queued"
                    item.stage = "retry_scheduled"
                    item.error_code = reason if error_message else None
                    item.error_message = error_message
                    item.claim_token = None
                    item.lease_expires_at = None
                    item.next_attempt_at = datetime.now(UTC) + timedelta(seconds=delay)
                    logger.info(
                        "Requeued screening batch item after transient failure.",
                        extra={
                            "batch_id": str(item.batch_id),
                            "item_id": str(item.id),
                            "attempt_number": item.attempts,
                            "processing_stage": processing_stage,
                            "error_code": reason,
                        },
                    )
                else:
                    item.status = "failed"
                    item.stage = "failed"
                    item.error_code = reason if error_message else "MAX_ATTEMPTS_EXCEEDED"
                    item.error_message = error_message or (
                        f"Exceeded maximum attempts ({item.max_attempts}). Last error: {reason}"
                    )
                    item.claim_token = None
                    item.lease_expires_at = None
                    logger.warning(
                        "Screening batch item exhausted maximum attempts.",
                        extra={
                            "batch_id": str(item.batch_id),
                            "item_id": str(item.id),
                            "attempt_number": item.attempts,
                            "processing_stage": processing_stage,
                            "error_code": reason,
                        },
                    )

                ScreeningBatchService._update_batch_state(item.batch)
                session.commit()

        if db is not None:
            _apply(db)
        else:
            with self.session_factory() as session:
                _apply(session)

    def run_once(self) -> bool:
        """Execute one processing cycle: recover leases then process one item."""
        with self.session_factory() as db:
            self.recover_stale_leases(db)
            from app.services.github_evidence_service import GitHubEvidenceService

            GitHubEvidenceService.recover_stale(db)
            analysis_id = (
                GitHubEvidenceService().claim_next(db) if self._prefer_github_analysis else None
            )
            if analysis_id is not None:
                self._prefer_github_analysis = False
                GitHubEvidenceService().process_claimed(db, analysis_id)
                return True
            claimed = self.claim_next_item(db)

        if claimed is not None:
            item_id, claim_token = claimed
            with self.session_factory() as db:
                self.process_item(db, item_id, claim_token)
            self._prefer_github_analysis = True
            return True

        with self.session_factory() as db:
            from app.services.github_evidence_service import GitHubEvidenceService

            analysis_id = GitHubEvidenceService().claim_next(db)
            if analysis_id is None:
                return False
            GitHubEvidenceService().process_claimed(db, analysis_id)
        self._prefer_github_analysis = False
        return True

    def run_loop(self, poll_interval_seconds: float = 2.0) -> None:
        """Run the worker loop continuously until shutdown is requested."""
        logger.info("Screening worker started polling loop.")
        while not self.should_stop and not self.stop_event.is_set():
            try:
                processed = self.run_once()
                if not processed:
                    self.stop_event.wait(timeout=poll_interval_seconds)
            except Exception as exc:
                logger.error("Unhandled error in worker loop: %s", type(exc).__name__)
                self.stop_event.wait(timeout=poll_interval_seconds)

        logger.info("Screening worker loop exited cleanly.")

    @staticmethod
    def _candidate_name_from_filename(filename: str) -> str:
        stem = filename.rsplit(".", 1)[0].replace("_", " ").replace("-", " ").strip()
        words = [word for word in stem.split() if word]
        if not words:
            return "Screened Candidate"
        cleaned = [
            word[:1].upper() + word[1:] if word else word
            for word in words
            if any(char.isalnum() for char in word)
        ]
        if not cleaned:
            return "Screened Candidate"
        return " ".join(cleaned)


def main() -> None:
    """CLI entrypoint for running the worker standalone."""
    parser = argparse.ArgumentParser(description="HERA Screening Batch Worker")
    parser.add_argument("--once", action="store_true", help="Process at most one item and exit.")
    parser.add_argument("--interval", type=float, default=2.0, help="Polling interval in seconds.")
    args = parser.parse_args()

    worker = ScreeningWorker()

    # Register graceful shutdown signals
    signal.signal(signal.SIGINT, worker.request_shutdown)
    if hasattr(signal, "SIGTERM"):
        signal.signal(signal.SIGTERM, worker.request_shutdown)

    if args.once:
        worker.run_once()
    else:
        worker.run_loop(poll_interval_seconds=args.interval)


if __name__ == "__main__":
    main()
