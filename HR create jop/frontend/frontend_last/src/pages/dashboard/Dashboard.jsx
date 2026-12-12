import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BriefcaseBusiness,
  CalendarClock,
  ClipboardList,
  Inbox,
  Plus,
  UserRoundCheck,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import StatCard from "../../components/dashboard/StatCard";
import Badge from "../../components/common/Badge";
import ErrorState from "../../components/common/ErrorState";
import LoadingSpinner from "../../components/common/LoadingSpinner";
import useAuth from "../../hooks/useAuth";
import { getDashboardOverview } from "../../services/dashboardService";
import { APPLICATION_STATUS_LABELS } from "../../utils/applicationStatus";

// Redesign Phase 2 dashboard. Every widget is derived from existing
// endpoints via getDashboardOverview (applications, jobs, interviews,
// job profiles). There is no dashboard-specific backend endpoint and no
// fabricated metric: periods are labeled, and empty states say why a
// widget has nothing to show yet.

const RANGE_OPTIONS = [
  { value: 7, label: "Last 7 days" },
  { value: 30, label: "Last 30 days" },
  { value: 90, label: "Last 90 days" },
];

function bucketActivity(dates, rangeDays) {
  const bucketCount = rangeDays === 7 ? 7 : 6;
  const bucketMs = (rangeDays / bucketCount) * 24 * 60 * 60 * 1000;
  const end = Date.now();
  const start = end - rangeDays * 24 * 60 * 60 * 1000;
  const buckets = Array.from({ length: bucketCount }, (_, i) => ({
    label: new Date(start + i * bucketMs).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
    }),
    applications: 0,
  }));
  for (const value of dates) {
    const t = new Date(value).getTime();
    if (!Number.isFinite(t) || t < start || t > end) continue;
    const index = Math.min(bucketCount - 1, Math.floor((t - start) / bucketMs));
    buckets[index].applications += 1;
  }
  return buckets;
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export default function Dashboard() {
  const { user } = useAuth();
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [rangeDays, setRangeDays] = useState(30);

  const load = () => {
    let active = true;
    setLoading(true);
    setError(false);
    getDashboardOverview()
      .then((data) => {
        if (active) setOverview(data);
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  };

  useEffect(load, []);

  const activity = useMemo(
    () => (overview ? bucketActivity(overview.applicationDates, rangeDays) : []),
    [overview, rangeDays],
  );

  if (loading) return <LoadingSpinner label="Loading recruitment overview…" />;
  if (error || !overview) {
    return (
      <ErrorState
        message="Unable to load the recruitment overview. Please try again."
        onRetry={load}
      />
    );
  }

  const { metrics, funnel, applicationsByJob, attention, upcomingInterviews, recentApplications } =
    overview;
  const firstName = (user?.full_name || user?.name || "").split(" ")[0];
  const funnelMax = Math.max(1, ...funnel.map((f) => f.count));
  const attentionItems = [
    attention.pendingReviews > 0 && {
      key: "reviews",
      text: `${attention.pendingReviews} application${attention.pendingReviews === 1 ? "" : "s"} waiting for HR review`,
      owner: "HR team",
      action: "Review now",
      to: "/applications?status=ready_for_review",
    },
    attention.failedScreening > 0 && {
      key: "failed",
      text: `${attention.failedScreening} screening${attention.failedScreening === 1 ? "" : "s"} failed and need attention`,
      owner: "HR team",
      action: "Inspect",
      to: "/applications?status=analysis_failed",
    },
    attention.pendingFeedback > 0 && {
      key: "feedback",
      text: `${attention.pendingFeedback} interview${attention.pendingFeedback === 1 ? "" : "s"} awaiting feedback`,
      owner: "Interviewer",
      action: "Open interviews",
      to: "/interviews",
    },
    ...attention.jobsNeedingProfileApproval.map((job) => ({
      key: `profile-${job.id}`,
      text: `Job profile needs approval: ${job.title}`,
      owner: "You",
      action: "Review profile",
      to: `/jobs/${job.id}`,
    })),
  ].filter(Boolean);

  return (
    <div className="dashboard dashboard-redesign motion-rise">
      <header className="page-header">
        <div>
          <p className="page-eyebrow">HERA / Recruitment Workspace</p>
          <h1>Dashboard</h1>
          <p className="page-subtitle">
            {firstName ? `Welcome back, ${firstName}. ` : ""}
            Your hiring activity, priorities, and next actions in one place.
          </p>
        </div>
        <div className="dashboard-header-actions">
          <label className="dashboard-range">
            <span className="visually-hidden">Activity date range</span>
            <select
              value={rangeDays}
              onChange={(event) => setRangeDays(Number(event.target.value))}
              aria-label="Activity date range"
            >
              {RANGE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <Link className="btn btn-primary" to="/jobs/new">
            <Plus size={16} aria-hidden="true" /> Create job
          </Link>
        </div>
      </header>

      <section className="stats-grid dashboard-stats" aria-label="Recruitment summary">
        <StatCard
          icon={BriefcaseBusiness}
          label="Active jobs"
          value={metrics.activeJobs}
          hint={`${metrics.totalJobs} total in workspace`}
          to="/jobs?status=active"
        />
        <StatCard
          icon={Inbox}
          label="New applications"
          value={metrics.newApplications}
          hint="Received in the last 7 days"
          to="/applications"
        />
        <StatCard
          icon={ClipboardList}
          label="Pending HR reviews"
          value={metrics.pendingReviews}
          hint="Ready for a human decision"
          to="/applications?status=ready_for_review"
        />
        <StatCard
          icon={CalendarClock}
          label="Scheduled interviews"
          value={metrics.scheduledInterviews}
          hint="Confirmed appointments"
          to="/interviews"
        />
      </section>

      {metrics.totalJobs === 0 && metrics.applications === 0 && (
        <section className="dashboard-empty panel" aria-label="No recruitment records">
          <div className="dashboard-empty-mark" aria-hidden="true">
            <BriefcaseBusiness size={20} />
          </div>
          <div>
            <h3>No recruitment records in this workspace yet</h3>
            <p>
              Create a job to start. You can then screen candidates and review applications
              from this organization.
            </p>
            <div className="dashboard-shortcuts">
              <Link className="btn btn-primary" to="/jobs/new">Create a job</Link>
              <Link className="btn btn-secondary" to="/candidates">Review candidates</Link>
              <Link className="btn btn-secondary" to="/applications">Open applications</Link>
            </div>
          </div>
        </section>
      )}

      <div className="dashboard-grid">
        <section className="panel dashboard-panel" aria-labelledby="activity-title">
          <div className="dashboard-panel-heading">
            <div>
              <h2 id="activity-title">Application activity</h2>
              <p>Applications received in the last {rangeDays} days.</p>
            </div>
            <Link to="/applications">
              All applications <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
          {metrics.applications > 0 ? (
            <>
              <div
                className="dashboard-chart"
                role="img"
                aria-label={`Bar chart of applications received in the last ${rangeDays} days`}
                style={{ "--dashboard-chart-height": "220px" }}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={activity} margin={{ top: 8, right: 12, left: -18, bottom: 4 }}>
                    <CartesianGrid stroke="var(--color-border)" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: "var(--color-muted)", fontSize: 12 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fill: "var(--color-muted)", fontSize: 12 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: "var(--dashboard-chart-cursor)" }}
                      contentStyle={{
                        border: "1px solid var(--color-border)",
                        borderRadius: 10,
                        background: "var(--color-surface)",
                        color: "var(--color-text)",
                      }}
                    />
                    <Bar
                      dataKey="applications"
                      name="Applications"
                      fill="var(--dashboard-chart-bar)"
                      radius={[5, 5, 0, 0]}
                      maxBarSize={44}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <table className="sr-only">
                <caption>Applications received by period</caption>
                <thead>
                  <tr><th scope="col">Period starting</th><th scope="col">Applications</th></tr>
                </thead>
                <tbody>
                  {activity.map((bucket) => (
                    <tr key={bucket.label}>
                      <th scope="row">{bucket.label}</th>
                      <td>{bucket.applications}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : (
            <p className="dashboard-panel-empty">
              No applications yet. When candidates apply, their activity will appear here.
            </p>
          )}
        </section>

        <section className="panel dashboard-panel" aria-labelledby="funnel-title">
          <div className="dashboard-panel-heading">
            <div>
              <h2 id="funnel-title">Hiring pipeline</h2>
              <p>{metrics.applications} applications in the current workspace.</p>
            </div>
          </div>
          {metrics.applications > 0 ? (
            <ul className="dashboard-funnel">
              {funnel.map((stage) => (
                <li key={stage.stage}>
                  <span className="dashboard-funnel-label">{stage.stage}</span>
                  <span className="dashboard-funnel-track" aria-hidden="true">
                    <span style={{ width: `${(stage.count / funnelMax) * 100}%` }} />
                  </span>
                  <strong>{stage.count}</strong>
                </li>
              ))}
            </ul>
          ) : (
            <p className="dashboard-panel-empty">
              Pipeline stages will appear once applications exist. AI screening supports
              review; HR makes every decision.
            </p>
          )}
          {applicationsByJob.length > 0 && (
            <div className="dashboard-by-job">
              <h3>Applications by job</h3>
              <ul>
                {applicationsByJob.slice(0, 4).map((item) => (
                  <li key={item.job}>
                    <span>{item.job}</span>
                    <strong>{item.applications}</strong>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section className="panel dashboard-panel" aria-labelledby="attention-title">
          <div className="dashboard-panel-heading">
            <div>
              <h2 id="attention-title">Needs your attention</h2>
              <p>Items waiting on a human action.</p>
            </div>
          </div>
          {attentionItems.length > 0 ? (
            <ul className="dashboard-attention">
              {attentionItems.map((item) => (
                <li key={item.key}>
                  <span className="dashboard-attention-text">{item.text}</span>
                  <span className="dashboard-attention-owner">{item.owner}</span>
                  <Link className="dashboard-attention-action" to={item.to}>
                    {item.action}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="dashboard-panel-empty">
              <UserRoundCheck size={16} aria-hidden="true" /> Nothing is waiting on you right
              now.
            </p>
          )}
        </section>

        <section className="panel dashboard-panel" aria-labelledby="upcoming-title">
          <div className="dashboard-panel-heading">
            <div>
              <h2 id="upcoming-title">Upcoming interviews</h2>
              <p>Next scheduled appointments.</p>
            </div>
            <Link to="/interviews">
              All interviews <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
          {upcomingInterviews.length > 0 ? (
            <ul className="dashboard-upcoming">
              {upcomingInterviews.map((interview) => (
                <li key={interview.id}>
                  <span className="dashboard-upcoming-avatar" aria-hidden="true">
                    {(interview.candidateName || "?").slice(0, 1).toUpperCase()}
                  </span>
                  <span className="dashboard-upcoming-copy">
                    <strong>{interview.candidateName}</strong>
                    <span>
                      {interview.job}
                      {interview.date ? ` · ${formatDate(interview.date)}` : ""}
                      {interview.time ? `, ${interview.time}` : ""}
                    </span>
                  </span>
                  <Badge status={interview.status} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="dashboard-panel-empty">
              {overview.interviewsAvailable
                ? "No interviews are scheduled yet."
                : "Interview data could not be loaded right now."}
            </p>
          )}
        </section>
      </div>

      {recentApplications.length > 0 && (
        <section className="panel dashboard-panel" aria-labelledby="recent-title">
          <div className="dashboard-panel-heading">
            <div>
              <h2 id="recent-title">Recent recruitment activity</h2>
              <p>Latest applications received.</p>
            </div>
            <Link to="/applications">
              Review applications <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
          <ul className="dashboard-recent">
            {recentApplications.map((application) => (
              <li key={application.id}>
                <span className="dashboard-recent-copy">
                  <strong>{application.candidateName}</strong>
                  <span>
                    applied to {application.job} · {formatDate(application.appliedAt)}
                  </span>
                </span>
                <span className="dashboard-recent-status">
                  {APPLICATION_STATUS_LABELS[application.status] || application.status}
                </span>
                <Link to={`/applications/${application.id}/review`}>Open review</Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
