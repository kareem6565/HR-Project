import React, { useEffect, useState } from "react";
import { RefreshCw, CheckCircle2, XCircle, RotateCw, MinusCircle, Clock3, Search } from "lucide-react";
import Modal from "../../components/common/Modal";
import LoadingSpinner from "../../components/common/LoadingSpinner";
import EmptyState from "../../components/common/EmptyState";
import ErrorState from "../../components/common/ErrorState";
import { getAIActivityRuns, getAIActivityStats, getAIProviderRequests, retryRun } from "../../services/aiActivityService";
import { getAIErrorMessage } from "../../utils/aiError";

const isMock = (run) => /fake|mock|test/i.test(`${run.provider} ${run.model}`);
const providerLabel = (run) => run.provider === "rules" ? "Rules Engine" : run.provider;
const stepIcon = (status) => status === "success" ? <CheckCircle2 size={14} />
  : status === "error" || status === "failed" ? <XCircle size={14} />
  : status === "skipped" ? <MinusCircle size={14} /> : <Clock3 size={14} />;

export default function AIActivityList() {
  const [runs, setRuns] = useState([]);
  const [stats, setStats] = useState(null);
  const [providerRequests, setProviderRequests] = useState([]);
  const [providerRequestsError, setProviderRequestsError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retryingId, setRetryingId] = useState(null);
  const [retryError, setRetryError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [traceRun, setTraceRun] = useState(null);

  const load = () => {
    setRefreshing(true);
    setLoading(true);
    setError(false);
    Promise.all([getAIActivityRuns(), getAIActivityStats()])
      .then(([r, s]) => {
        setRuns(r);
        setStats(s);
        setLoading(false);
      })
      .catch(() => {
        setError(true);
        setLoading(false);
      });
    getAIProviderRequests()
      .then((items) => {
        setProviderRequests(items);
        setProviderRequestsError(false);
      })
      .catch(() => setProviderRequestsError(true));
  };

  useEffect(load, []);

  const onRetry = async (id) => {
    setRetryingId(id);
    setRetryError("");
    try {
      await retryRun(id);
      load();
    } catch (requestError) {
      setRetryError(getAIErrorMessage(requestError, "Could not retry this workflow."));
    } finally {
      setRetryingId(null);
    }
  };

  const completedDurations = runs.filter((r) => r.status === "success" && typeof r.totalDurationMs === "number" && r.totalDurationMs > 0).map((r) => r.totalDurationMs);
  const avgRunDuration = completedDurations.length
    ? `${Math.round(completedDurations.reduce((a, b) => a + b, 0) / completedDurations.length)}ms`
    : "Not available";
  const visibleRuns = runs.filter((run) =>
    (statusFilter === "all" || run.status === statusFilter) &&
    `${run.title} ${run.candidateName} ${run.runId} ${run.provider} ${run.model}`.toLowerCase().includes(search.toLowerCase()));

  if (loading && !runs.length) return <LoadingSpinner label="Loading AI activity..." />;
  if (error) return <ErrorState message="Unable to load AI activity. Please try again." onRetry={load} />;

  return (
    <section>
      <header className="page-header">
        <div>
          <p className="page-eyebrow">HERA / Recruitment Workspace</p>
          <h1>AI Activity</h1>
          <p className="page-subtitle">Monitor AI-powered recruitment workflows, execution traces, provider performance, and technical diagnostics. Period: last 24 hours.</p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={load} disabled={refreshing}>
          <RefreshCw size={16} aria-hidden="true" /> {refreshing ? "Refreshing…" : "Refresh"}
        </button>
      </header>

      {stats && (
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-info">
              <span>Total Runs (24h)</span>
              <strong>{stats.totalRuns24h}</strong>
              <span className="dashboard-stat-hint">Across configured AI workflows</span>
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-info">
              <span>Successful</span>
              <strong style={{ color: "#12B76A" }}>{stats.successful}</strong>
              <span className="dashboard-stat-hint">Completed executions</span>
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-info">
              <span>Failed</span>
              <strong style={{ color: "#F04438" }}>{stats.failed}</strong>
              <span className="dashboard-stat-hint">Requires inspection</span>
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-info">
              <span>Avg Run Duration</span>
              <strong>{avgRunDuration}</strong>
              <span className="dashboard-stat-hint">Completed workflow runs with recorded duration</span>
            </div>
          </div>
        </div>
      )}

      <section className="panel provider-requests-panel" aria-labelledby="provider-requests-title">
        <div className="provider-requests-heading">
          <div>
            <p className="eyebrow">REQUEST DIAGNOSTICS</p>
            <h3 id="provider-requests-title">External AI Provider Requests</h3>
            <p className="muted-note">Payload-free trace data. Use the request IDs to match an app error with server logs.</p>
          </div>
        </div>
        {providerRequestsError ? (
          <p className="provider-requests-empty" role="status">Provider request log could not be loaded. Check admin access and the API logs.</p>
        ) : !providerRequests.length ? (
          <p className="provider-requests-empty">No external AI provider requests were recorded during this period. Workflow executions below may still have run locally or via the Rules Engine.</p>
        ) : (
          <div className="provider-requests-scroll" role="region" aria-label="Recent AI provider requests" tabIndex={0}>
            <table className="provider-requests-table">
              <thead><tr><th scope="col">Result</th><th scope="col">Feature</th><th scope="col">Provider / model</th><th scope="col">Time</th><th scope="col">Duration</th><th scope="col">Tokens in / out</th><th scope="col">Request IDs</th></tr></thead>
              <tbody>{providerRequests.map((request) => (
                <tr key={request.id}>
                  <td><span className={`badge badge-${request.status === "success" ? "green" : request.status === "error" ? "red" : "yellow"}`}>{request.status}{request.errorCode ? ` · ${request.errorCode}` : ""}</span>{request.providerStatus ? <small className="provider-request-subline">HTTP {request.providerStatus}</small> : null}</td>
                  <td>{request.feature}</td>
                  <td>{request.provider}<small className="provider-request-subline">{request.model}</small></td>
                  <td>{request.timestamp || "—"}</td>
                  <td>{request.duration}</td>
                  <td>{request.inputTokens ?? "—"} / {request.outputTokens ?? "—"}</td>
                  <td><code className="provider-request-id">App: {request.requestId}</code><code className="provider-request-id">Provider: {request.providerRequestId}</code></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
      {retryError && <p className="hera-note hera-error" role="alert">{retryError}</p>}

      <section aria-label="Workflow execution history">
        <h2 className="ai-activity-section-title">Workflow Execution History</h2>
        <div className="toolbar panel ai-activity-filters">
          <div className="search"><Search size={16} aria-hidden="true" />
            <input placeholder="Search candidate, workflow, run ID, provider…" value={search}
              onChange={(e) => setSearch(e.target.value)} aria-label="Search executions" />
          </div>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by execution status">
            <option value="all">All statuses</option>
            <option value="success">Successful</option>
            <option value="error">Failed</option>
          </select>
          {(search || statusFilter !== "all") && (
            <button type="button" className="btn btn-secondary btn-small" onClick={() => { setSearch(""); setStatusFilter("all"); }}>Clear filters</button>
          )}
        </div>
      {!runs.length ? (
        <EmptyState message="No AI activity in the last 24 hours." />
      ) : !visibleRuns.length ? (
        <EmptyState message={statusFilter === "error" ? "No failed executions match. Nothing needs retry." : "No executions match these filters."} />
      ) : (
        <div className="run-list">
          {visibleRuns.map((run) => (
            <div className="panel run-card" key={run.id}>
              <div className="run-header">
                <div className="run-header-left">
                  <span className={`run-status-icon ${run.status}`}>
                    {run.status === "success" ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
                  </span>
                  <div>
                    <strong>
                      {run.title}{run.candidateName ? ` — ${run.candidateName}` : ""}
                    </strong>
                    {isMock(run) && <span className="badge badge-yellow ai-mock-badge">TEST / MOCK</span>}
                    <p className="muted-note">
                      Job: {run.job || "—"} · Provider: {providerLabel(run)} · Model: {run.model}
                    </p>
                  </div>
                </div>
                <div className="run-header-right">
                  <div>
                    <span className="muted-note">{run.timestamp}</span>
                    <p className="muted-note">Total: {run.totalDuration}</p>
                  </div>
                  <span className={`badge badge-${run.status === "success" ? "green" : "red"}`}>
                    {run.status === "success" ? "success" : "error"}
                  </span>
                  <button type="button" className="btn btn-secondary btn-small" onClick={() => setTraceRun(run)}>View Trace</button>
                  {run.status === "error" && (
                    <button
                      className="btn btn-secondary btn-small"
                      onClick={() => onRetry(run.id)}
                      disabled={retryingId === run.id}
                    >
                      <RotateCw size={14} /> {retryingId === run.id ? "Retrying..." : "Retry"}
                    </button>
                  )}
                </div>
              </div>

              <div className="run-steps">
                {run.steps.map((step, i) => (
                  <React.Fragment key={step.name}>
                    <div className="run-step">
                      <span className={`run-step-icon ${step.status}`}>
                        {stepIcon(step.status)}
                      </span>
                      <span className="run-step-name">{step.name}</span>
                      <span className="run-step-duration">{step.duration}</span>
                    </div>
                    {i < run.steps.length - 1 && <div className="run-step-connector" />}
                  </React.Fragment>
                ))}
              </div>

              <div className="run-meta">
                Run ID: <code>{run.runId}</code> &nbsp;·&nbsp; Schema: <code>{run.schema}</code> &nbsp;·&nbsp;
                Prompt: <code>{run.prompt}</code>
              </div>
            </div>
          ))}
        </div>
      )}
      </section>

      <Modal open={Boolean(traceRun)} title="Execution trace" onClose={() => setTraceRun(null)}>
        {traceRun && (
          <div className="ai-trace-detail">
            <p><strong>{traceRun.title}</strong>{traceRun.candidateName ? ` — ${traceRun.candidateName}` : ""}</p>
            <dl>
              <div><dt>Status</dt><dd>{traceRun.status}</dd></div>
              <div><dt>Provider</dt><dd>{providerLabel(traceRun)}{isMock(traceRun) ? " (TEST / MOCK)" : ""}</dd></div>
              <div><dt>Model</dt><dd>{traceRun.model}</dd></div>
              <div><dt>Started</dt><dd>{traceRun.timestamp || "—"}</dd></div>
              <div><dt>Total duration</dt><dd>{traceRun.totalDuration}</dd></div>
              <div><dt>Run ID</dt><dd><code>{traceRun.runId}</code></dd></div>
              <div><dt>Schema / Prompt</dt><dd>{traceRun.schema} / {traceRun.prompt}</dd></div>
            </dl>
            <h3>Steps</h3>
            <ul>
              {traceRun.steps.map((step) => (
                <li key={step.name}>{stepIcon(step.status)} {step.name} — {step.status} · {step.duration}</li>
              ))}
            </ul>
            {isMock(traceRun) && <p className="muted-note">This execution used a test provider and does not represent a real external AI model request.</p>}
            <p className="muted-note">Payloads and credentials are never shown here.</p>
          </div>
        )}
      </Modal>
    </section>
  );
}
