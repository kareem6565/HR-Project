from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.v1.deps import RequestContext, get_request_context
from app.api.v1.schemas.sourcing import (
    OutreachDraftResponse,
    SourcingCandidateOut,
    SourcingSearchRequest,
    SourcingSearchResponse,
)
from app.core.config import settings
from app.core.database import get_db
from app.models import Job, Organization, SourcingCandidate, SourcingSearch, User
from app.services.sourcing_outreach_service import (
    build_ai_personalized_draft,
    build_template_draft,
)
from app.services.sourcing_service import (
    SourcingSearchService,
    get_sourcing_provider,
)

router = APIRouter()

_JOB_QUERY_SKILL_LIMIT = 5
_JOB_QUERY_MAX_LENGTH = 200


def _job_search_query(job: Job) -> str:
    """Build a short keyword query from the job's structured fields.

    The sourcing actor expects short search keywords; sending the full job
    description (previously up to 2000 characters) makes LinkedIn return no
    matches. Use the job title plus the first few required skills instead.
    """
    parts = [job.title.strip()]
    for skill in (job.required_skills or [])[:_JOB_QUERY_SKILL_LIMIT]:
        skill_text = str(skill).strip()
        if skill_text:
            parts.append(skill_text)
    return " ".join(parts)[:_JOB_QUERY_MAX_LENGTH].strip()


def _sourcing_ready() -> bool:
    return bool(
        settings.apify_sourcing_enabled
        and settings.apify_api_token
        and settings.apify_sourcing_actor_id
    )


@router.post(
    "/sourcing/searches",
    response_model=SourcingSearchResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def start_sourcing_search(
    body: SourcingSearchRequest,
    ctx: RequestContext = Depends(get_request_context),
    db: Session = Depends(get_db),
):
    if not _sourcing_ready():
        raise HTTPException(status_code=503, detail="LinkedIn sourcing is not enabled.")

    query_text = body.query_text.strip()
    job = None
    if body.job_id is not None:
        job = db.scalar(
            select(Job).where(Job.id == body.job_id, Job.organization_id == ctx.organization_id)
        )
        if job is None:
            raise HTTPException(status_code=404, detail="Job was not found.")
        if not query_text:
            query_text = _job_search_query(job)

    active_count = db.scalar(
        select(func.count(SourcingSearch.id)).where(
            SourcingSearch.organization_id == ctx.organization_id,
            SourcingSearch.status.in_(("queued", "running")),
        )
    )
    if active_count >= 3:
        raise HTTPException(
            status_code=429,
            detail="This organization already has three sourcing searches in progress.",
        )

    provider = get_sourcing_provider()
    search = SourcingSearch(
        organization_id=ctx.organization_id,
        requested_by_user_id=ctx.user_id,
        job_id=job.id if job else None,
        query_text=query_text,
        provider=provider.name,
        actor_id=settings.apify_sourcing_actor_id,
        status="queued",
    )
    db.add(search)
    db.commit()
    db.refresh(search)
    await provider.start(search)
    db.commit()
    db.refresh(search)
    return SourcingSearchService.response_payload(search)


@router.get("/sourcing/searches/{search_id}", response_model=SourcingSearchResponse)
async def get_sourcing_search(
    search_id: uuid.UUID,
    ctx: RequestContext = Depends(get_request_context),
    db: Session = Depends(get_db),
):
    if not _sourcing_ready():
        raise HTTPException(status_code=503, detail="LinkedIn sourcing is not enabled.")
    search = SourcingSearchService.get_by_id(
        db, search_id=search_id, organization_id=ctx.organization_id
    )
    if search is None:
        raise HTTPException(status_code=404, detail="Sourcing search was not found.")
    await get_sourcing_provider().refresh(search, db)
    db.commit()
    db.refresh(search)
    return SourcingSearchService.response_payload(search)


@router.post(
    "/sourcing/candidates/{candidate_id}/enrich",
    response_model=SourcingCandidateOut,
)
async def enrich_sourcing_candidate(
    candidate_id: uuid.UUID,
    ctx: RequestContext = Depends(get_request_context),
    db: Session = Depends(get_db),
):
    """On-demand detail + email enrichment for one candidate (HR-triggered)."""
    if not _sourcing_ready():
        raise HTTPException(status_code=503, detail="LinkedIn sourcing is not enabled.")
    candidate = db.scalar(
        select(SourcingCandidate)
        .join(SourcingSearch, SourcingCandidate.search_id == SourcingSearch.id)
        .where(
            SourcingCandidate.id == candidate_id,
            SourcingSearch.organization_id == ctx.organization_id,
        )
    )
    if candidate is None:
        raise HTTPException(status_code=404, detail="Sourced candidate was not found.")
    if not candidate.profile_url:
        raise HTTPException(
            status_code=422, detail="This candidate has no profile URL to enrich from."
        )
    await get_sourcing_provider().enrich(candidate)
    db.commit()
    db.refresh(candidate)
    return _candidate_out(candidate)


def _candidate_out(candidate: SourcingCandidate) -> SourcingCandidateOut:
    return SourcingCandidateOut(
        id=candidate.id,
        full_name=candidate.full_name,
        headline=candidate.headline,
        location=candidate.location,
        current_title=candidate.current_title,
        current_company=candidate.current_company,
        profile_url=candidate.profile_url,
        email=candidate.email,
        phone=candidate.phone,
        fit_score=candidate.fit_score,
        status=candidate.status,
    )


def _draft_for_candidate(
    db: Session,
    *,
    candidate_id: uuid.UUID,
    organization_id: uuid.UUID,
    user_id: uuid.UUID,
    personalize: bool,
) -> OutreachDraftResponse:
    candidate = db.scalar(
        select(SourcingCandidate)
        .join(SourcingSearch, SourcingCandidate.search_id == SourcingSearch.id)
        .where(
            SourcingCandidate.id == candidate_id,
            SourcingSearch.organization_id == organization_id,
        )
    )
    if candidate is None:
        raise HTTPException(status_code=404, detail="Sourced candidate was not found.")
    search = db.get(SourcingSearch, candidate.search_id)
    job = db.get(Job, search.job_id) if search and search.job_id else None
    organization = db.get(Organization, organization_id)
    sender = db.get(User, user_id)
    builder = build_ai_personalized_draft if personalize else build_template_draft
    draft = builder(
        candidate=candidate,
        job=job,
        organization_name=organization.name if organization else "our company",
        sender_name=(sender.full_name if sender and sender.full_name else "Hiring team"),
    )
    return OutreachDraftResponse(
        candidate_id=candidate.id,
        to=candidate.email,
        subject=draft["subject"],
        body=draft["body"],
        personalized=draft["personalized"],
    )


@router.post(
    "/sourcing/candidates/{candidate_id}/outreach-draft",
    response_model=OutreachDraftResponse,
)
def outreach_draft(
    candidate_id: uuid.UUID,
    ctx: RequestContext = Depends(get_request_context),
    db: Session = Depends(get_db),
):
    """Template-based outreach draft for one candidate (default)."""
    if not _sourcing_ready():
        raise HTTPException(status_code=503, detail="LinkedIn sourcing is not enabled.")
    return _draft_for_candidate(
        db,
        candidate_id=candidate_id,
        organization_id=ctx.organization_id,
        user_id=ctx.user_id,
        personalize=False,
    )


@router.post(
    "/sourcing/candidates/{candidate_id}/outreach-draft/personalize",
    response_model=OutreachDraftResponse,
)
def outreach_draft_personalize(
    candidate_id: uuid.UUID,
    ctx: RequestContext = Depends(get_request_context),
    db: Session = Depends(get_db),
):
    """AI-personalized outreach draft for one candidate, on HR's request only."""
    if not _sourcing_ready():
        raise HTTPException(status_code=503, detail="LinkedIn sourcing is not enabled.")
    return _draft_for_candidate(
        db,
        candidate_id=candidate_id,
        organization_id=ctx.organization_id,
        user_id=ctx.user_id,
        personalize=True,
    )
