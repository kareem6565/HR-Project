import React, { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Activity, BriefcaseBusiness, CalendarDays, CheckCircle2, ChevronDown, ClipboardList, Gauge, Link2, RotateCcw, Search, SlidersHorizontal, Sparkles, UserRound } from "lucide-react";
import DataTable from "../../components/common/DataTable";
import { motion } from "motion/react";
import Pagination from "../../components/common/Pagination";
import LoadingSpinner from "../../components/common/LoadingSpinner";
import ErrorState from "../../components/common/ErrorState";
import { getApplicationJobs, getApplications } from "../../services/applicationService";
import { formatScore } from "../../utils/score";
import { APPLICATION_STATUS_GROUPS, APPLICATION_STATUS_LABELS } from "../../utils/applicationStatus";

const AI_REVIEW_LABELS = { must_review: "Must Review", consider: "Consider", lower_priority: "Lower Priority" };
const SOURCES = ["LinkedIn", "WUZZUF", "Facebook", "Referral", "Direct"];
const SCREENING_LABELS = { not_started: "Pending", queued: "Queued", processing: "Processing", completed: "Completed", failed: "Failed" };
const DECISION_LABELS = { pending_review: "Pending review", advanced: "Advanced", hold: "Hold", rejected: "Rejected" };
const PIPELINE_STAGE_LABELS = { screening: "Screening", review: "HR review", interview: "Interview", offer: "Offer", hired: "Hired", rejected: "Rejected", withdrawn: "Withdrawn", archived: "Archived" };
const PIPELINE_STAGES = Object.entries(PIPELINE_STAGE_LABELS);
const PAGE_SIZE = 20;
// Pipeline board columns map onto the backend application status
// vocabulary; cards are the current page of the same filtered query.
// Kanban columns are actual hiring stages (pipeline_stage), never AI
// processing states or HR decisions.
const PIPELINE_COLUMNS = [
  { label: "Screening", stages: ["screening"] },
  { label: "HR Review", stages: ["review"] },
  { label: "Interview", stages: ["interview"] },
  { label: "Offer", stages: ["offer"] },
  { label: "Hired", stages: ["hired"] },
  { label: "Closed", stages: ["rejected", "withdrawn", "archived"] },
];

export default function ApplicationsList() {
  const [applications, setApplications] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  // Dashboard metric/attention links land here pre-filtered (?status=…),
  // reusing the same status filter the page already sends to the backend.
  const [searchParams] = useSearchParams();
  const [filter, setFilter] = useState(() => searchParams.get("status") || "all");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [jobId, setJobId] = useState("");
  const [source, setSource] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [processingStatus, setProcessingStatus] = useState("");
  const [decisionStatus, setDecisionStatus] = useState("");
  const [pipelineStage, setPipelineStage] = useState("");
  const [sort, setSort] = useState("created_at:desc");
  const [advancedFiltersOpen, setAdvancedFiltersOpen] = useState(false);
  const [view, setView] = useState("pipeline");
  const [attention, setAttention] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    let alive = true;
    getApplicationJobs().then((rows) => { if (alive) setJobs(rows); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => { setSearch(searchInput.trim()); setPage(1); }, 250);
    return () => window.clearTimeout(timeout);
  }, [searchInput]);

  const params = useMemo(() => {
    const [sortBy, sortOrder] = sort.split(":");
    return {
      ...(filter !== "all" ? { status: filter } : {}),
      ...(jobId ? { job_id: jobId } : {}),
      ...(source ? { source } : {}),
      ...(dateFrom ? { date_from: dateFrom } : {}),
      ...(dateTo ? { date_to: dateTo } : {}),
      ...(processingStatus ? { processing_status: processingStatus } : {}),
      ...(decisionStatus ? { decision_status: decisionStatus } : {}),
      ...(pipelineStage ? { pipeline_stage: pipelineStage } : {}),
      ...(search ? { search } : {}),
      sort_by: sortBy,
      sort_order: sortOrder,
      page,
      page_size: PAGE_SIZE,
    };
  }, [filter, jobId, source, dateFrom, dateTo, processingStatus, decisionStatus, pipelineStage, search, sort, page]);

  const load = () => {
    setLoading(true);
    setError(false);
    getApplications(params)
      .then((result) => {
        setApplications(result.items || []);
        setTotal(result.total || 0);
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  };
  useEffect(load, [params]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let alive = true;
    Promise.all([
      getApplications({ status: "ready_for_review", page: 1, page_size: 1 }),
      getApplications({ status: "analysis_failed", page: 1, page_size: 1 }),
      getApplications({ decision_status: "pending_review", page: 1, page_size: 1 }),
    ]).then(([ready, failed, pending]) => {
      if (alive) setAttention({ ready: ready.total || 0, failed: failed.total || 0, pending: pending.total || 0 });
    }).catch(() => {});
    return () => { alive = false; };
  }, []);

  const resetFilters = () => {
    setFilter("all"); setSearchInput(""); setSearch(""); setJobId(""); setSource("");
    setDateFrom(""); setDateTo(""); setProcessingStatus(""); setDecisionStatus("");
    setPipelineStage("");
    setSort("created_at:desc"); setPage(1); setAdvancedFiltersOpen(false);
  };

  const activeFilterCount = [
    filter !== "all", Boolean(search), Boolean(jobId), Boolean(source), Boolean(dateFrom), Boolean(dateTo),
    Boolean(processingStatus), Boolean(decisionStatus), Boolean(pipelineStage), sort !== "created_at:desc",
  ].filter(Boolean).length;

  const columns = [
    { key: "candidateName", header: <span className="applications-column-heading"><UserRound size={14} aria-hidden="true" /> Candidate</span>, render: (row) => <div className="application-candidate-cell"><span className="application-candidate-avatar" aria-hidden="true">{row.candidateName?.trim()?.slice(0, 1)?.toUpperCase() || "?"}</span><span><strong>{row.candidateName}</strong><small>{row.email || "Email unavailable"}{row.phone ? ` · ${row.phone}` : ""}</small></span></div> },
    { key: "job", header: <span className="applications-column-heading"><BriefcaseBusiness size={14} aria-hidden="true" /> Job</span>, render: (row) => <span className="application-job-cell">{row.job || "—"}</span> },
    { key: "appliedAt", header: <span className="applications-column-heading"><CalendarDays size={14} aria-hidden="true" /> Applied</span>, render: (row) => <span className="application-date-cell">{row.appliedAt ? new Date(row.appliedAt).toLocaleDateString() : "—"}</span> },
    { key: "source", header: <span className="applications-column-heading"><Link2 size={14} aria-hidden="true" /> Reported source</span>, render: (row) => <div className="application-source-cell"><strong>{row.source || "Unspecified"}</strong>{row.sourceMedium && <small>{row.sourceMedium}{row.sourceCampaign ? ` · ${row.sourceCampaign}` : ""}</small>}</div> },
    { key: "screeningStatus", header: <span className="applications-column-heading"><Activity size={14} aria-hidden="true" /> CV screening</span>, render: (row) => <span className={`application-status-pill is-${row.screeningStatus || "pending"}`}><span className="application-status-dot" />{SCREENING_LABELS[row.screeningStatus] || "Pending"}</span> },
    { key: "score", header: <span className="applications-column-heading"><Gauge size={14} aria-hidden="true" /> Screening result</span>, render: (row) => {
      if (row.advisoryStatus === "not_evaluated") return <span title={row.advisoryMessage || "LLM evaluation not run; ranking is advisory only"}>LLM not run · rank #{row.advisoryRank}</span>;
      if (row.screeningStatus !== "completed" || row.score == null) return "—";
      const evidence = Array.isArray(row.evidence) ? row.evidence : [];
      const matched = evidence.filter((entry) => entry.evidence_type === "matched").length;
      const partial = evidence.filter((entry) => entry.evidence_type === "partial").length;
      const missing = evidence.filter((entry) => entry.evidence_type === "missing").length;
      const scorePercent = Math.max(0, Math.min(100, Number(row.score) || 0));
      return <div className="application-score-cell"><div className="application-score-topline"><strong>{formatScore(row.score)}</strong><span>{matched} matched</span></div><div className="application-score-track" aria-label={`Screening score ${formatScore(row.score)}`}><span style={{ width: `${scorePercent}%` }} /></div><small>{partial} partial · {missing} missing</small></div>;
    } },
    { key: "decisionStatus", header: <span className="applications-column-heading"><CheckCircle2 size={14} aria-hidden="true" /> HR decision</span>, render: (row) => <span className={`application-decision-pill is-${row.decisionStatus || "pending"}`}>{DECISION_LABELS[row.decisionStatus] || "Pending review"}</span> },
    { key: "pipelineStage", header: <span className="applications-column-heading">Pipeline stage</span>, render: (row) => <span className={`pipeline-stage-badge is-${row.pipelineStage || "screening"}`}>{PIPELINE_STAGE_LABELS[row.pipelineStage] || "Screening"}</span> },
    { key: "group", header: <span className="applications-column-heading"><Sparkles size={14} aria-hidden="true" /> AI review</span>, render: (row) => row.group ? <span className={`application-review-pill is-${row.group}`}>{AI_REVIEW_LABELS[row.group] || row.group}</span> : "—" },
  ];

  return (
    <section className="applications-page">
      <header className="page-header">
        <div>
          <p className="page-eyebrow">HERA / Recruitment Workspace</p>
          <h1>Applications</h1>
          <p className="page-subtitle">Track each candidate's progress and keep hiring decisions connected to a specific job.</p>
        </div>
        <div className="applications-total-chip"><strong>{total}</strong><span>{total === 1 ? "application" : "applications"}</span></div>
      </header>

      {attention && (attention.ready > 0 || attention.failed > 0 || attention.pending > 0) && (
        <section className="applications-attention" aria-label="Needs your attention">
          <h2>Needs your attention</h2>
          <div className="applications-attention-grid">
            {attention.ready > 0 && (
              <button type="button" onClick={() => { setFilter("ready_for_review"); setPage(1); }}>
                <strong>{attention.ready}</strong><span>Ready for HR review</span>
              </button>
            )}
            {attention.failed > 0 && (
              <button type="button" onClick={() => { setFilter("analysis_failed"); setPage(1); }}>
                <strong>{attention.failed}</strong><span>Analysis failed</span>
              </button>
            )}
            {attention.pending > 0 && (
              <button type="button" onClick={() => { setDecisionStatus("pending_review"); setAdvancedFiltersOpen(true); setPage(1); }}>
                <strong>{attention.pending}</strong><span>Waiting for HR decision</span>
              </button>
            )}
          </div>
        </section>
      )}

      <div className="application-dashboard-filters panel" aria-label="Application filters">
        <div className="application-filter-groups">
          {APPLICATION_STATUS_GROUPS.map((group, groupIndex) => (
            <div className="application-filter-group" role="group" aria-label={group.label} key={group.id}>
              <span className="application-filter-group-label">{group.label}</span>
              <div className="application-filter-options">
                {groupIndex === 0 && (
                  <button
                    type="button"
                    className={`filter-tab ${filter === "all" ? "active" : ""}`}
                    aria-pressed={filter === "all"}
                    onClick={() => { setFilter("all"); setPage(1); }}
                  >
                    All
                  </button>
                )}
                {group.statuses.map((status) => (
                  <button
                    type="button"
                    className={`filter-tab ${filter === status ? "active" : ""}`}
                    aria-pressed={filter === status}
                    key={status}
                    onClick={() => { setFilter(status); setPage(1); }}
                  >
                    {APPLICATION_STATUS_LABELS[status]}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <p className="application-filter-note">
          Processing status, HR decision, and hiring stage are separate: AI processing never changes the stage, and only HR records Advance, Hold, or Reject.
        </p>
        <div className="application-filter-primary-row">
          <label className="application-filter-search">
            <span><Search size={14} aria-hidden="true" /> Search</span>
            <input type="search" aria-label="Search candidates or jobs" value={searchInput} onChange={(event) => { setSearchInput(event.target.value); setPage(1); }} placeholder="Candidate name, email, or job" />
          </label>
          <label>
            <span>Job</span>
            <select value={jobId} onChange={(event) => { setJobId(event.target.value); setPage(1); }}>
              <option value="">All jobs</option>{jobs.map((job) => <option key={job.id} value={job.id}>{job.title}</option>)}
            </select>
          </label>
          <div className="application-filter-actions">
            <button
              type="button"
              className={`application-more-toggle ${activeFilterCount ? "has-active-filters" : ""}`}
              aria-expanded={advancedFiltersOpen}
              aria-controls="application-advanced-filters"
              onClick={() => setAdvancedFiltersOpen((open) => !open)}
            >
              <SlidersHorizontal size={15} aria-hidden="true" /> More filters
              {activeFilterCount > 0 && <span className="application-active-count">{activeFilterCount}</span>}
              <ChevronDown className={advancedFiltersOpen ? "is-open" : ""} size={15} aria-hidden="true" />
            </button>
            <button type="button" className="application-reset-button" aria-label="Reset filters" onClick={resetFilters} disabled={activeFilterCount === 0}>
              <RotateCcw size={14} aria-hidden="true" /> Reset
            </button>
          </div>
        </div>

        {advancedFiltersOpen && <div className="application-filter-advanced" id="application-advanced-filters" aria-label="Additional application filters">
          <label><span>Reported source</span><input list="hera-application-sources" value={source} onChange={(event) => { setSource(event.target.value); setPage(1); }} placeholder="All sources" /><datalist id="hera-application-sources">{SOURCES.map((item) => <option key={item} value={item} />)}<option value="Other" /><option value="unspecified" /></datalist><small className="muted-note">Attribution is unverified.</small></label>
          <label><span>Applied from</span><input type="date" value={dateFrom} onChange={(event) => { setDateFrom(event.target.value); setPage(1); }} /></label>
          <label><span>Applied to</span><input type="date" value={dateTo} onChange={(event) => { setDateTo(event.target.value); setPage(1); }} /></label>
          <label><span>CV processing</span><select value={processingStatus} onChange={(event) => { setProcessingStatus(event.target.value); setPage(1); }}><option value="">All processing states</option>{Object.entries(SCREENING_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
          <label><span>HR decision</span><select value={decisionStatus} onChange={(event) => { setDecisionStatus(event.target.value); setPage(1); }}><option value="">All decisions</option>{Object.entries(DECISION_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
          <label><span>Pipeline stage</span><select aria-label="Filter by pipeline stage" value={pipelineStage} onChange={(event) => { setPipelineStage(event.target.value); setPage(1); }}><option value="">All pipeline stages</option>{PIPELINE_STAGES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
          <label><span>Sort by</span><select value={sort} onChange={(event) => { setSort(event.target.value); setPage(1); }}><option value="created_at:desc">Newest applications</option><option value="created_at:asc">Oldest applications</option><option value="score:desc">Highest screening score</option><option value="score:asc">Lowest screening score</option></select></label>
        </div>}
      </div>

      <div className="job-workspace-tabs applications-view-tabs" role="tablist" aria-label="Applications view">
        <button type="button" role="tab" aria-selected={view === "pipeline"} className={view === "pipeline" ? "is-active" : ""} onClick={() => setView("pipeline")}>{view === "pipeline" && <motion.span className="tab-active-pill" layoutId="applications-view-pill" transition={{ type: "spring", stiffness: 400, damping: 32 }} aria-hidden="true" />}<span className="tab-label">Pipeline</span></button>
        <button type="button" role="tab" aria-selected={view === "table"} className={view === "table" ? "is-active" : ""} onClick={() => setView("table")}>{view === "table" && <motion.span className="tab-active-pill" layoutId="applications-view-pill" transition={{ type: "spring", stiffness: 400, damping: 32 }} aria-hidden="true" />}<span className="tab-label">Table</span></button>
      </div>

      {loading ? <LoadingSpinner label="Loading applications..." /> : error ? <ErrorState message="Unable to load applications. Please try again." onRetry={load} /> : view === "pipeline" ? <>
        {applications.length === 0 ? (
          <div className="panel jobs-empty-panel">
            <p>{total === 0 && filter === "all" && !search && !jobId && !source && !dateFrom && !dateTo && !processingStatus && !decisionStatus && !pipelineStage ? "No applications yet." : "No applications match these filters."}</p>
            {total === 0 && filter === "all" && !search && !jobId && !source && !dateFrom && !dateTo && !processingStatus && !decisionStatus && !pipelineStage
              ? <button type="button" className="btn btn-secondary btn-small" onClick={() => navigate("/candidates/screen")}>Start screening</button>
              : <button type="button" className="btn btn-secondary btn-small" onClick={resetFilters}>Reset filters</button>}
          </div>
        ) : (
          <>
            <div className="applications-pipeline" aria-label="Application pipeline board">
              {PIPELINE_COLUMNS.map((column) => {
                const cards = applications.filter((row) => column.stages.includes(row.pipelineStage || "screening"));
                return (
                  <section key={column.label} className="applications-pipeline-column" aria-label={`${column.label} applications`}>
                    <header>
                      <h3>{column.label}</h3>
                      <span>{cards.length}</span>
                    </header>
                    {cards.length === 0 ? (
                      <p className="applications-pipeline-empty">No applications</p>
                    ) : cards.map((row) => (
                      <article key={row.id} className="applications-pipeline-card">
                        <span className="application-candidate-avatar" aria-hidden="true">{row.candidateName?.trim()?.slice(0, 1)?.toUpperCase() || "?"}</span>
                        <strong>{row.candidateName}</strong>
                        <span className="applications-pipeline-job">{row.job || "—"}</span>
                        <span className="applications-pipeline-meta">
                          {row.appliedAt ? new Date(row.appliedAt).toLocaleDateString() : ""}
                        </span>
                        <span className="applications-pipeline-badges">
                          <span className={`application-status-pill is-${row.screeningStatus || "pending"}`}>AI: {SCREENING_LABELS[row.screeningStatus] || "Pending"}</span>
                          {row.decisionStatus && row.decisionStatus !== "pending_review" && (
                            <span className={`application-decision-pill is-${row.decisionStatus}`}>{DECISION_LABELS[row.decisionStatus]}</span>
                          )}
                          {row.group && <span className={`application-review-pill is-${row.group}`}>{AI_REVIEW_LABELS[row.group] || row.group}</span>}
                        </span>
                        <div className="applications-pipeline-card-footer">
                          <span>{row.screeningStatus === "completed" && row.score != null ? formatScore(row.score) : "Not scored"}</span>
                          <button type="button" onClick={() => navigate(`/applications/${row.id}/review`)} aria-label={`Open review for ${row.candidateName}`}>Open</button>
                        </div>
                      </article>
                    ))}
                  </section>
                );
              })}
            </div>
            <p className="muted-note">Board shows the current page of results ({applications.length} of {total}). Use Table view for full screening and decision detail.</p>
          </>
        )}
        <Pagination total={total} pageSize={PAGE_SIZE} page={page} onPageChange={setPage} />
      </> : <>
        <DataTable columns={columns} data={applications} onRowClick={(row) => navigate(`/applications/${row.id}/review`)} header={<div className="applications-table-heading"><div><span className="applications-table-heading-icon"><ClipboardList size={17} aria-hidden="true" /></span><span><strong>Application pipeline</strong><small>Candidate progress, screening, and decisions</small></span></div><span className="applications-table-count">Showing {applications.length} of {total}</span></div>} emptyLabel={total === 0 && filter === "all" && !search && !jobId && !source && !dateFrom && !dateTo && !processingStatus && !decisionStatus && !pipelineStage ? "No applications yet." : "No applications match these filters."} emptyAction={total === 0 && filter === "all" && !search && !jobId && !source && !dateFrom && !dateTo && !processingStatus && !decisionStatus && !pipelineStage ? <button type="button" className="btn btn-secondary btn-small" onClick={() => navigate("/candidates/screen")}>Start screening</button> : <button type="button" className="btn btn-secondary btn-small" onClick={resetFilters}>Reset filters</button>} />
        <Pagination total={total} pageSize={PAGE_SIZE} page={page} onPageChange={setPage} />
      </>}
    </section>
  );
}
