import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Ban,
  BriefcaseBusiness,
  Eye,
  LayoutGrid,
  Lightbulb,
  List,
  MapPin,
  Sparkles,
  MoreHorizontal,
  Pencil,
  Plus,
  Rocket,
  Search,
  Trash2,
  UsersRound,
} from "lucide-react";
import Badge from "../../components/common/Badge";
import LoadingSpinner from "../../components/common/LoadingSpinner";
import EmptyState from "../../components/common/EmptyState";
import ErrorState from "../../components/common/ErrorState";
import Modal from "../../components/common/Modal";
import Pagination from "../../components/common/Pagination";
import { getJobs, deleteJob, updateJob } from "../../services/jobService";
import { motion, useReducedMotion } from "motion/react";

// Redesign Phase 2 jobs workspace. Search, status tabs, department
// filter, sorting, and pagination operate on the existing GET /jobs
// response (the backend list endpoint takes no filter parameters), so
// nothing here invents an API. Row actions reuse the existing update
// and delete endpoints; delete stays a deliberate confirmation.

const PAGE_SIZE = 10;
const STATUS_TABS = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "draft", label: "Draft" },
  { value: "closed", label: "Closed" },
];

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export default function JobsList() {
  const reduceMotion = useReducedMotion();
  const rise = (delay = 0) =>
    reduceMotion ? {} : { initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.55, delay, ease: [0.22, 1, 0.36, 1] } };
  const [viewMode, setViewMode] = useState("list");
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [jobToDelete, setJobToDelete] = useState(null);
  const [deleteError, setDeleteError] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState("");
  const [openMenuId, setOpenMenuId] = useState(null);
  const menuRef = useRef(null);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [search, setSearch] = useState("");
  const [statusTab, setStatusTab] = useState(() => {
    const fromUrl = searchParams.get("status");
    return STATUS_TABS.some((tab) => tab.value === fromUrl) ? fromUrl : "all";
  });
  const [department, setDepartment] = useState("all");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);

  const load = () => {
    setLoading(true);
    setError(false);
    getJobs()
      .then((data) => {
        setJobs(data);
        setLoading(false);
      })
      .catch(() => {
        setError(true);
        setLoading(false);
      });
  };

  useEffect(load, []);

  useEffect(() => {
    if (!openMenuId) return undefined;
    const onPointerDown = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) setOpenMenuId(null);
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape") setOpenMenuId(null);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openMenuId]);

  const departments = useMemo(
    () => [...new Set(jobs.map((job) => job.department).filter(Boolean))].sort(),
    [jobs],
  );

  const statusCounts = useMemo(() => {
    const counts = { all: jobs.length, active: 0, draft: 0, closed: 0 };
    for (const job of jobs) {
      const status = String(job.status || "").toLowerCase();
      if (status in counts) counts[status] += 1;
    }
    return counts;
  }, [jobs]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const rows = jobs.filter((job) => {
      if (statusTab !== "all" && String(job.status || "").toLowerCase() !== statusTab) return false;
      if (department !== "all" && job.department !== department) return false;
      if (
        term &&
        ![job.title, job.department, job.location]
          .filter(Boolean)
          .some((value) => value.toLowerCase().includes(term))
      ) {
        return false;
      }
      return true;
    });
    const sorted = [...rows];
    if (sort === "title") sorted.sort((a, b) => a.title.localeCompare(b.title));
    else if (sort === "applicants") sorted.sort((a, b) => (b.applicants || 0) - (a.applicants || 0));
    else sorted.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    return sorted;
  }, [jobs, search, statusTab, department, sort]);

  const pageRows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const hasFilters = search.trim() || statusTab !== "all" || department !== "all";

  const resetPage = (apply) => (event) => {
    apply(event);
    setPage(1);
  };

  const changeStatus = async (job) => {
    setOpenMenuId(null);
    setActionError("");
    const next = job.status === "active" ? "closed" : "active";
    try {
      const updated = await updateJob(job.id, { status: next });
      setJobs((current) =>
        current.map((row) => (row.id === job.id ? { ...row, ...updated } : row)),
      );
    } catch (err) {
      setActionError(
        err?.response?.data?.detail || "Vacancy status could not be updated. Please try again.",
      );
    }
  };

  const confirmDelete = async () => {
    if (!jobToDelete) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteJob(jobToDelete.id);
      setJobToDelete(null);
      load();
    } catch (err) {
      setDeleteError(err?.response?.data?.detail || err?.message || "Unable to delete this job.");
    } finally {
      setDeleting(false);
    }
  };

  if (loading) return <LoadingSpinner label="Loading jobs..." />;
  if (error) return <ErrorState message="Unable to load jobs. Please try again." onRetry={load} />;

  return (
    <section className="jobs-page" aria-label="Jobs">
      <motion.header className="page-header jobs-hero" {...rise(0)}>
        <span className="dashboard-hero-orb dashboard-hero-orb-a" aria-hidden="true" />
        <span className="dashboard-hero-orb dashboard-hero-orb-b" aria-hidden="true" />
        <span className="jobs-hero-icon" aria-hidden="true"><BriefcaseBusiness size={30} /></span>
        <div className="jobs-hero-copy">
          <p className="page-eyebrow">HERA · Recruitment Workspace</p>
          <h1>Jobs</h1>
          <p className="page-subtitle">
            Create, approve, publish, and manage recruitment roles.
          </p>
        </div>
        <button type="button" className="btn btn-primary jobs-hero-create" onClick={() => navigate("/jobs/new")}>
          <Sparkles size={16} aria-hidden="true" /> Create Job
        </button>
      </motion.header>


      <div className="jobs-metrics" aria-label="Job summary">
        <div className="jobs-metric"><strong>{jobs.length}</strong><span>Total jobs</span></div>
        <div className="jobs-metric"><strong>{statusCounts.active}</strong><span>Active jobs</span></div>
        <div className="jobs-metric"><strong>{jobs.filter((j) => (j.publicationStatus || "unpublished") !== "published").length}</strong><span>Unpublished</span></div>
        <div className="jobs-metric"><strong>{jobs.reduce((sum, j) => sum + (j.applicants || 0), 0)}</strong><span>Total applicants</span></div>
      </div>

      {actionError && (
        <p className="form-error" role="alert">
          {actionError}
        </p>
      )}

      <div className="jobs-toolbar panel">
        <div className="jobs-status-tabs" role="tablist" aria-label="Filter jobs by status">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={statusTab === tab.value}
              className={statusTab === tab.value ? "is-active" : ""}
              onClick={resetPage(() => setStatusTab(tab.value))}
            >
              {statusTab === tab.value && (
                <motion.span className="tab-active-pill" layoutId="jobs-tab-pill" transition={{ type: "spring", stiffness: 400, damping: 32 }} aria-hidden="true" />
              )}
              <span className="tab-label">{tab.label}</span> <span className="tab-count">{statusCounts[tab.value]}</span>
            </button>
          ))}
        </div>
        <div className="jobs-toolbar-controls">
          <label className="jobs-search">
            <Search size={15} aria-hidden="true" />
            <span className="visually-hidden">Search jobs</span>
            <input
              type="search"
              value={search}
              onChange={resetPage((event) => setSearch(event.target.value))}
              placeholder="Search jobs, departments, locations…"
              aria-label="Search jobs"
            />
          </label>
          <label>
            <span className="visually-hidden">Department</span>
            <select
              value={department}
              onChange={resetPage((event) => setDepartment(event.target.value))}
              aria-label="Filter by department"
            >
              <option value="all">All departments</option>
              {departments.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="visually-hidden">Sort jobs</span>
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value)}
              aria-label="Sort jobs"
            >
              <option value="newest">Newest first</option>
              <option value="title">Title A–Z</option>
              <option value="applicants">Most applicants</option>
            </select>
          </label>
          <span className="jobs-view-toggle" role="group" aria-label="View mode">
            <button type="button" aria-pressed={viewMode === "grid"} aria-label="Grid view" className={viewMode === "grid" ? "is-active" : ""} onClick={() => setViewMode("grid")}>
              <LayoutGrid size={16} aria-hidden="true" />
            </button>
            <button type="button" aria-pressed={viewMode === "list"} aria-label="List view" className={viewMode === "list" ? "is-active" : ""} onClick={() => setViewMode("list")}>
              <List size={16} aria-hidden="true" />
            </button>
          </span>
          {hasFilters ? (
            <button type="button" className="btn btn-secondary btn-small" onClick={() => { setSearch(""); setStatusTab("all"); setDepartment("all"); setPage(1); }}>
              Clear filters
            </button>
          ) : null}
        </div>
      </div>

      {!jobs.length ? (
        <div className="panel jobs-empty-panel">
          <EmptyState
            message="No jobs yet. Create your first role to start building the hiring pipeline."
            illustration="/brand/illustrations/jobs.png"
          />
          <button type="button" className="btn btn-primary" onClick={() => navigate("/jobs/new")}>
            <Plus size={16} aria-hidden="true" /> Create job
          </button>
        </div>
      ) : !filtered.length ? (
        <div className="panel jobs-empty-panel">
          <EmptyState message="No jobs match the current search and filters." />
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setSearch("");
              setStatusTab("all");
              setDepartment("all");
              setPage(1);
            }}
          >
            Clear filters
          </button>
        </div>
      ) : viewMode === "grid" ? (
        <motion.div className="jobs-grid-view" {...rise(0.05)}>
          {pageRows.map((job, i) => (
            <motion.article
              key={job.id}
              className={`panel jobs-card motif-${String(job.department || "general").toLowerCase().replace(/[^a-z]+/g, "-")}`}
              {...(reduceMotion ? {} : { initial: { opacity: 0, y: 16 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.5, delay: i * 0.06, ease: [0.22, 1, 0.36, 1] } })}
            >
              <div className="jobs-card-head">
                <span className="jobs-title-icon" aria-hidden="true">{(job.title || "?").slice(0, 1).toUpperCase()}</span>
                <Badge status={job.status} />
              </div>
              <h3>{job.title}</h3>
              <p className="jobs-card-meta">
                {[job.department, job.type, job.workMode].filter(Boolean).join(" · ") || "—"}
              </p>
              {job.location && <p className="jobs-card-meta"><MapPin size={13} aria-hidden="true" /> {job.location}</p>}
              <div className="jobs-card-foot">
                <span className="jobs-applicant-total"><UsersRound size={14} aria-hidden="true" /> {job.applicants ?? 0} applicants</span>
                <span className={`pill public-status public-status-${job.publicationStatus || "unpublished"}`}>{job.publicationStatus || "unpublished"}</span>
              </div>
              <button type="button" className="btn btn-secondary jobs-card-open" onClick={() => navigate(`/jobs/${job.id}`)}>
                <Eye size={14} aria-hidden="true" /> View job
              </button>
            </motion.article>
          ))}
          <div className="jobs-table-footer jobs-grid-footer">
            <span>Showing {pageRows.length} of {filtered.length} job{filtered.length === 1 ? "" : "s"}{hasFilters ? " (filtered)" : ""}</span>
            <Pagination total={filtered.length} pageSize={PAGE_SIZE} page={page} onPageChange={setPage} />
          </div>
        </motion.div>
      ) : (
        <div className="panel table-panel jobs-table-panel">
          <div className="table-wrap">
            <table className="jobs-table">
              <thead>
                <tr>
                  <th scope="col">Job</th>
                  <th scope="col">Department</th>
                  <th scope="col">Location</th>
                  <th scope="col">Type</th>
                  <th scope="col">Applicants</th>
                  <th scope="col">Status</th>
                  <th scope="col">Publication</th>
                  <th scope="col">Created</th>
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((job) => (
                  <tr
                    key={job.id}
                    className="clickable"
                    tabIndex={0}
                    role="link"
                    aria-label={`View job ${job.title}`}
                    onClick={() => navigate(`/jobs/${job.id}`)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        navigate(`/jobs/${job.id}`);
                      }
                    }}
                  >
                    <td>
                      <div className="jobs-title-cell">
                        <span className="jobs-title-icon" aria-hidden="true">
                          {(job.title || "?").slice(0, 1).toUpperCase()}
                        </span>
                        <span>
                          <strong>{job.title}</strong>
                          {job.experience ? <small>{job.experience}</small> : null}
                        </span>
                      </div>
                    </td>
                    <td>{job.department || "—"}</td>
                    <td>{job.location || "—"}</td>
                    <td>
                      {job.type || "—"}
                      {job.workMode ? <small className="jobs-cell-sub">{job.workMode}</small> : null}
                    </td>
                    <td>
                      <span className="jobs-applicant-total">
                        <UsersRound size={14} aria-hidden="true" /> {job.applicants ?? 0}
                      </span>
                    </td>
                    <td>
                      <Badge status={job.status} />
                    </td>
                    <td>
                      <span className={`pill public-status public-status-${job.publicationStatus || "unpublished"}`}>
                        {job.publicationStatus || "unpublished"}
                      </span>
                    </td>
                    <td>{formatDate(job.createdAt)}</td>
                    <td>
                      <div
                        className="jobs-row-menu"
                        ref={openMenuId === job.id ? menuRef : null}
                        onClick={(event) => event.stopPropagation()}
                        onKeyDown={(event) => event.stopPropagation()}
                      >
                        <button
                          type="button"
                          className="icon-btn"
                          aria-haspopup="menu"
                          aria-expanded={openMenuId === job.id}
                          aria-label={`Actions for ${job.title}`}
                          onClick={() => setOpenMenuId(openMenuId === job.id ? null : job.id)}
                        >
                          <MoreHorizontal size={17} aria-hidden="true" />
                        </button>
                        {openMenuId === job.id && (
                          <div className="jobs-row-menu-dropdown" role="menu">
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => navigate(`/jobs/${job.id}`)}
                            >
                              <Eye size={15} aria-hidden="true" /> View job
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => navigate(`/jobs/${job.id}/edit`)}
                            >
                              <Pencil size={15} aria-hidden="true" /> Edit job
                            </button>
                            <button type="button" role="menuitem" onClick={() => changeStatus(job)}>
                              {job.status === "active" ? (
                                <>
                                  <Ban size={15} aria-hidden="true" /> Close job
                                </>
                              ) : (
                                <>
                                  <Rocket size={15} aria-hidden="true" /> Activate job
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              className="is-danger"
                              aria-label={`Delete ${job.title}`}
                              onClick={() => {
                                setOpenMenuId(null);
                                setJobToDelete(job);
                                setDeleteError(null);
                              }}
                            >
                              <Trash2 size={15} aria-hidden="true" /> Delete job
                            </button>
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="jobs-table-footer">
            <span>
              Showing {pageRows.length} of {filtered.length} job{filtered.length === 1 ? "" : "s"}
              {hasFilters ? " (filtered)" : ""}
            </span>
            <Pagination total={filtered.length} pageSize={PAGE_SIZE} page={page} onPageChange={setPage} />
          </div>
        </div>
      )}

      <motion.aside className="jobs-pro-tip" {...rise(0.16)}>
        <span className="jobs-pro-tip-icon" aria-hidden="true"><Lightbulb size={19} /></span>
        <div>
          <strong>Pro Tip</strong>
          <p>
            Start from a LinkedIn import, an existing description, or let HERA draft the role with AI —
            then approve the job profile before activating, so screening scores stay evidence-based.
          </p>
        </div>
        <button type="button" className="jobs-pro-tip-link" onClick={() => navigate("/jobs/new")}>
          Create a job →
        </button>
      </motion.aside>

      <Modal
        open={!!jobToDelete}
        onClose={() => {
          if (!deleting) {
            setJobToDelete(null);
            setDeleteError(null);
          }
        }}
        title={`Delete Job: ${jobToDelete?.title || ""}`}
      >
        <p>
          Are you sure you want to delete <strong>{jobToDelete?.title}</strong>? This action cannot
          be undone.
        </p>
        {deleteError && (
          <p className="form-error" role="alert" style={{ marginTop: 12 }}>
            {deleteError}
          </p>
        )}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setJobToDelete(null);
              setDeleteError(null);
            }}
            disabled={deleting}
          >
            Cancel
          </button>
          <button type="button" className="btn btn-danger" onClick={confirmDelete} disabled={deleting}>
            {deleting ? "Deleting…" : "Delete Job"}
          </button>
        </div>
      </Modal>
    </section>
  );
}
