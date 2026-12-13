import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Search, Plus, ChevronRight, Archive, UserRound, BadgeCheck, Sparkles, BriefcaseBusiness, CalendarDays, UsersRound } from "lucide-react";
import Badge from "../../components/common/Badge";
import Pagination from "../../components/common/Pagination";
import LoadingSpinner from "../../components/common/LoadingSpinner";
import EmptyState from "../../components/common/EmptyState";
import ErrorState from "../../components/common/ErrorState";
import Modal from "../../components/common/Modal";
import { archiveCandidate, getCandidates } from "../../services/candidateService";
import { getApplications } from "../../services/applicationService";
import { CandidateStatus } from "../../types/api";

// Display labels for the org-wide roster's status vocabulary (the Candidate
// model's active/archived status). The filter dropdown uses the same values
// the API returns.
const STATUS_OPTIONS = [
  { value: CandidateStatus.ACTIVE, label: "Active" },
  { value: CandidateStatus.ARCHIVED, label: "Archived" },
];

const PAGE_SIZE = 5;

export default function CandidatesList() {
  const [candidates, setCandidates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  // The topbar global-search entry point lands here with ?search=…; the
  // directory filter below is the same existing search behavior.
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState(() => searchParams.get("search") || "");
  const [status, setStatus] = useState(CandidateStatus.ACTIVE);
  const [sort, setSort] = useState("date");
  const [profileFilter, setProfileFilter] = useState("all");
  const [applicationCounts, setApplicationCounts] = useState({});
  const [page, setPage] = useState(1);
  const [candidateToArchive, setCandidateToArchive] = useState(null);
  const [archiving, setArchiving] = useState(false);
  const [archiveError, setArchiveError] = useState("");
  const [archiveMessage, setArchiveMessage] = useState("");
  const navigate = useNavigate();

  const load = () => {
    setLoading(true);
    setError(false);
    getCandidates()
      .then((data) => {
        setCandidates(data);
        setLoading(false);
      })
      .catch(() => {
        setError(true);
        setLoading(false);
      });
  };

  useEffect(load, []);

  useEffect(() => {
    let active = true;
    getApplications({ page: 1, pageSize: 100 })
      .then((result) => {
        if (!active) return;
        const rows = Array.isArray(result) ? result : result.items || [];
        const counts = {};
        rows.forEach((row) => { if (row.candidateId) counts[row.candidateId] = (counts[row.candidateId] || 0) + 1; });
        setApplicationCounts(counts);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const searchParam = searchParams.get("search");
  useEffect(() => {
    if (searchParam !== null) setSearch(searchParam);
  }, [searchParam]);

  // Reset back to page 1 whenever the filters change so we never land on an
  // empty page after narrowing the results.
  useEffect(() => {
    setPage(1);
  }, [search, status, sort, profileFilter]);

  const filtered = useMemo(() => {
    let list = candidates.filter(
      (c) =>
        `${c.name} ${c.email} ${c.skills.join(" ")}`
          .toLowerCase()
          .includes(search.toLowerCase()) &&
        (status === "all" || c.status === status) &&
        (profileFilter === "all" || (profileFilter === "skills" ? c.skills.length > 0 : c.skills.length === 0))
    );
    return list.sort((a, b) => {
      if (sort === "date") {
        return new Date(b.appliedAt || 0) - new Date(a.appliedAt || 0);
      }
      return a.name.localeCompare(b.name);
    });
  }, [candidates, search, status, sort, profileFilter]);

  const paged = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, page]);

  const confirmArchive = async () => {
    if (!candidateToArchive || archiving) return;
    setArchiving(true);
    setArchiveError("");
    try {
      await archiveCandidate(candidateToArchive.id);
      setCandidates((current) =>
        current.map((candidate) =>
          candidate.id === candidateToArchive.id
            ? { ...candidate, status: CandidateStatus.ARCHIVED }
            : candidate
        )
      );
      setArchiveMessage(`${candidateToArchive.name} was archived. Their hiring history is retained.`);
      setCandidateToArchive(null);
    } catch (err) {
      setArchiveError(
        err?.response?.data?.detail || "Could not archive this candidate. Please try again."
      );
    } finally {
      setArchiving(false);
    }
  };

  if (loading) return <LoadingSpinner label="Loading candidates..." />;
  if (error) return <ErrorState message="Unable to load candidates. Please try again." onRetry={load} />;

  return (
    <section className="candidates-page">
      <header className="page-header">
        <div>
          <p className="page-eyebrow">HERA / Recruitment Workspace</p>
          <h1>Candidates</h1>
          <p className="page-subtitle">A reusable directory of candidate profiles across your workspace.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => navigate("/candidates/screen")}>
          <Plus size={16} aria-hidden="true" /> New screening
        </button>
      </header>

      <section className="stats-grid candidates-stats" aria-label="Candidate summary">
        <div className="stat-card dashboard-stat-card">
          <div className="stat-icon tone-teal" aria-hidden="true"><UsersRound size={19} /></div>
          <div className="stat-info dashboard-stat-info">
            <span className="dashboard-stat-label">Total candidates</span>
            <strong className="dashboard-stat-value">{candidates.length}</strong>
            <span className="dashboard-stat-hint">Across all roles</span>
          </div>
        </div>
        <div className="stat-card dashboard-stat-card">
          <div className="stat-icon tone-teal" aria-hidden="true"><BadgeCheck size={19} /></div>
          <div className="stat-info dashboard-stat-info">
            <span className="dashboard-stat-label">Active profiles</span>
            <strong className="dashboard-stat-value">{candidates.filter((c) => c.status === CandidateStatus.ACTIVE).length}</strong>
            <span className="dashboard-stat-hint">Available records</span>
          </div>
        </div>
        <div className="stat-card dashboard-stat-card">
          <div className="stat-icon tone-teal" aria-hidden="true"><Sparkles size={19} /></div>
          <div className="stat-info dashboard-stat-info">
            <span className="dashboard-stat-label">With skills</span>
            <strong className="dashboard-stat-value">{candidates.filter((c) => c.skills.length > 0).length}</strong>
            <span className="dashboard-stat-hint">Structured profile data</span>
          </div>
        </div>
      </section>

      {archiveMessage && (
        <p className="success-message" role="status">
          {archiveMessage}
        </p>
      )}

      <div className="toolbar panel candidates-toolbar">
        <div className="search">
          <Search size={18} aria-hidden="true" />
          <input
            placeholder="Search by name, email, or skill..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search candidates"
          />
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label="Filter candidates by status"
        >
          <option value="all">All Status</option>
          {STATUS_OPTIONS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
        <select
          value={profileFilter}
          onChange={(e) => setProfileFilter(e.target.value)}
          aria-label="Filter candidates by profile"
        >
          <option value="all">All profiles</option>
          <option value="skills">With skills</option>
          <option value="none">No profile data</option>
        </select>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          aria-label="Sort candidates"
        >
          <option value="date">Newest First</option>
          <option value="name">Name</option>
        </select>
        {(search || status !== CandidateStatus.ACTIVE || profileFilter !== "all") && (
          <button type="button" className="btn btn-secondary btn-small"
            onClick={() => { setSearch(""); setStatus(CandidateStatus.ACTIVE); setProfileFilter("all"); }}>
            Clear all filters
          </button>
        )}
      </div>
      <p className="muted-note candidates-status-note">
        Profile status only: <strong>Active</strong> means the candidate record is available in the directory;
        application stages and HR decisions belong to each job application.
        {filtered.length !== candidates.length && <> Showing {filtered.length} of {candidates.length} candidates.</>}
      </p>

      {!candidates.length ? (
        <EmptyState message="No candidates yet. Start a screening to add candidates from CVs." illustration="/brand/illustrations/candidates.png" />
      ) : (
        <>
          <div className="panel table-panel">
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col"><span className="candidate-heading-label"><UserRound size={14} aria-hidden="true" /> Candidate</span></th>
                    <th scope="col"><span className="candidate-heading-label"><BadgeCheck size={14} aria-hidden="true" /> Profile Status</span></th>
                    <th scope="col"><span className="candidate-heading-label"><BriefcaseBusiness size={14} aria-hidden="true" /> Applications</span></th>
                    <th scope="col"><span className="candidate-heading-label"><Sparkles size={14} aria-hidden="true" /> Profile Skills</span></th>
                    <th scope="col"><span className="candidate-heading-label"><BriefcaseBusiness size={14} aria-hidden="true" /> Experience</span></th>
                    <th scope="col"><span className="candidate-heading-label"><CalendarDays size={14} aria-hidden="true" /> Added</span></th>
                    <th scope="col"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {paged.map((c) => (
                    <tr
                      key={c.id}
                      className="clickable"
                      onClick={() => navigate(`/candidates/${c.id}`)}
                    >
                      <td>
                        <div className="candidate-cell">
                          <div className="mini-avatar" aria-hidden="true">
                            {c.name
                              .split(" ")
                              .map((x) => x[0])
                              .join("")
                              .slice(0, 2)}
                          </div>
                          <div>
                            <Link
                              to={`/candidates/${c.id}`}
                              aria-label={`View candidate profile for ${c.name}`}
                              onClick={(event) => event.stopPropagation()}
                            >
                              <strong>{c.name}</strong>
                            </Link>
                            <span>{c.email || "—"}</span>
                          </div>
                        </div>
                      </td>
                      <td>
                        <Badge status={c.status} />
                      </td>
                      <td>
                        {applicationCounts[c.id] ? (
                          <Link to="/applications" onClick={(event) => event.stopPropagation()}>
                            {applicationCounts[c.id]} application{applicationCounts[c.id] > 1 ? "s" : ""}
                          </Link>
                        ) : <span className="muted-note">None</span>}
                      </td>
                      <td>
                        <div className="skill-preview">
                          {c.skills.length ? (
                            c.skills.slice(0, 3).map((s) => <span key={s}>{s}</span>)
                          ) : (
                            <span className="muted-note">No profile data</span>
                          )}
                          {c.skills.length > 3 && <span>+{c.skills.length - 3}</span>}
                        </div>
                      </td>
                      <td><span className="candidate-data-label"><BriefcaseBusiness size={14} aria-hidden="true" /> {c.experience || "Not extracted"}</span></td>
                      <td><span className="candidate-data-label"><CalendarDays size={14} aria-hidden="true" /> {c.appliedAt ? new Date(c.appliedAt).toLocaleDateString() : "—"}</span></td>
                      <td>
                        <div className="candidate-row-actions">
                          {c.status === CandidateStatus.ACTIVE && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-small candidate-archive-action"
                              aria-label={`Archive ${c.name}`}
                              onClick={(event) => {
                                event.stopPropagation();
                                setArchiveError("");
                                setArchiveMessage("");
                                setCandidateToArchive(c);
                              }}
                            >
                              <Archive size={15} aria-hidden="true" /> Archive
                            </button>
                          )}
                          <button type="button" className="btn btn-secondary btn-small"
                            aria-label={`View profile for ${c.name}`}
                            onClick={(event) => { event.stopPropagation(); navigate(`/candidates/${c.id}`); }}>
                            View Profile
                          </button>
                          <ChevronRight size={17} aria-hidden="true" />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!filtered.length && (
              <EmptyState
                message="No candidates match your search or status filter."
                action={(
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    onClick={() => {
                      setSearch("");
                      setStatus("all");
                      setProfileFilter("all");
                    }}
                  >
                    Clear filters
                  </button>
                )}
              />
            )}
          </div>

          <Pagination total={filtered.length} pageSize={PAGE_SIZE} page={page} onPageChange={setPage} />
        </>
      )}

      <Modal
        open={Boolean(candidateToArchive)}
        title="Archive candidate?"
        onClose={() => {
          if (!archiving) {
            setCandidateToArchive(null);
            setArchiveError("");
          }
        }}
      >
        <p>
          Archive <strong>{candidateToArchive?.name}</strong>? They will leave the active candidate
          list, while applications, CVs, evaluations, and hiring decisions remain available in
          their history.
        </p>
        {archiveError && <p className="form-error" role="alert">{archiveError}</p>}
        <div className="modal-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setCandidateToArchive(null);
              setArchiveError("");
            }}
            disabled={archiving}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={confirmArchive}
            disabled={archiving}
          >
            {archiving ? "Archiving…" : "Archive candidate"}
          </button>
        </div>
      </Modal>
    </section>
  );
}
