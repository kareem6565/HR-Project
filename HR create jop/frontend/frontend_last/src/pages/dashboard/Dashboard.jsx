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
import { motion, useReducedMotion } from "motion/react";
import StatCard from "../../components/dashboard/StatCard";
import Badge from "../../components/common/Badge";
import ErrorState from "../../components/common/ErrorState";
import LoadingSpinner from "../../components/common/LoadingSpinner";
import useAuth from "../../hooks/useAuth";
import { getDashboardOverview } from "../../services/dashboardService";

// Redesign Phase 2 dashboard. Every widget is derived from existing
// endpoints via getDashboardOverview (applications, jobs, interviews,
// job profiles). There is no dashboard-specific backend endpoint and no
// fabricated metric: periods are labeled, and empty states say why a
// widget has nothing to show yet.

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
  const rangeDays = 30;
  const reduceMotion = useReducedMotion();
  const rise = (delay = 0) =>
    reduceMotion
      ? {}
      : {
          initial: { opacity: 0, y: 18 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.55, delay, ease: [0.22, 1, 0.36, 1] },
        };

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

  const { metrics, funnel, applicationsByJob, attention, upcomingInterviews } =
    overview;
  const firstName = (user?.full_name || user?.name || "").split(" ")[0];
  const nowMs = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;
  const appsLast30 = overview.applicationDates.filter((d) => nowMs - new Date(d).getTime() <= 30 * dayMs).length;
  const appsPrior30 = overview.applicationDates.filter((d) => {
    const age = nowMs - new Date(d).getTime();
    return age > 30 * dayMs && age <= 60 * dayMs;
  }).length;
  const insightsDelta = appsPrior30 > 0
    ? `${appsLast30 >= appsPrior30 ? "+" : ""}${Math.round(((appsLast30 - appsPrior30) / appsPrior30) * 100)}%`
    : appsLast30 > 0 ? `${appsLast30} new` : "—";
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
    <div className="dashboard dashboard-redesign dashboard-organic">
      <motion.header className="page-header dashboard-hero" {...rise(0)}>
        <span className="dashboard-hero-orb dashboard-hero-orb-a" aria-hidden="true" />
        <span className="dashboard-hero-orb dashboard-hero-orb-b" aria-hidden="true" />
        <div>
          <p className="page-eyebrow">HERA / Recruitment Workspace</p>
          <h1>{firstName ? `Welcome back, ${firstName}!` : "Dashboard"}</h1>
          <p className="page-subtitle">
            Here&rsquo;s what&rsquo;s happening with your recruitment today.
          </p>
        </div>
        <div className="dashboard-header-actions">
          <Link className="btn btn-primary" to="/jobs/new">
            <Plus size={16} aria-hidden="true" /> Create job
          </Link>
        </div>
      </motion.header>

      <motion.section className="stats-grid dashboard-stats" aria-label="Recruitment summary" {...rise(0.08)}>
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
          spark={activity.map((b) => b.applications)}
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
      </motion.section>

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
        <motion.section className="panel dashboard-panel dashboard-panel-organic" aria-labelledby="funnel-title" {...rise(0.21000000000000002)}>
          <div className="dashboard-panel-heading">
            <div>
              <h2 id="funnel-title">Hiring Pipeline</h2>
              <p>{metrics.applications} applications in the current workspace.</p>
            </div>
          </div>
          {metrics.applications > 0 ? (
            <div className="dashboard-funnel-wrap">
              <div className="dashboard-funnel-shape" aria-hidden="true">
                {funnel.map((stage, i) => (
                  <motion.span
                    key={stage.stage}
                    className={`dashboard-funnel-band band-${i}`}
                    style={{ width: `${100 - i * 11}%` }}
                    initial={reduceMotion ? false : { opacity: 0, scaleX: 0.6 }}
                    animate={{ opacity: 1, scaleX: 1 }}
                    transition={{ duration: 0.7, delay: 0.2 + i * 0.09, ease: [0.22, 1, 0.36, 1] }}
                  >
                    {stage.count}
                  </motion.span>
                ))}
              </div>
              <ul className="dashboard-funnel">
                {funnel.map((stage, i) => (
                  <li key={stage.stage}>
                    <span className={`dashboard-funnel-dot band-${i}`} aria-hidden="true" />
                    <span className="dashboard-funnel-label">{stage.stage}</span>
                    <strong>
                      {stage.count}
                      {metrics.applications > 0
                        ? ` (${Math.round((stage.count / metrics.applications) * 100)}%)`
                        : ""}
                    </strong>
                  </li>
                ))}
              </ul>
            </div>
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
        </motion.section>

        <motion.section className="panel dashboard-panel dashboard-panel-organic" aria-labelledby="attention-title" {...rise(0.28)}>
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
        </motion.section>

        <motion.section className="panel dashboard-panel dashboard-panel-organic" aria-labelledby="upcoming-title" {...rise(0.35000000000000003)}>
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
        </motion.section>

        <motion.section className="panel dashboard-panel dashboard-insights" aria-labelledby="insights-title" {...rise(0.42)}>
          <p className="dashboard-insights-kicker">✦ HERA Insights</p>
          <h2 id="insights-title">Your hiring performance this month</h2>
          <strong className="dashboard-insights-value">{insightsDelta}</strong>
          <p className="dashboard-insights-note">
            Applications in the last 30 days vs the 30 days before
            {appsPrior30 === 0 && appsLast30 > 0 ? " (no applications in the prior period)" : ""}.
          </p>
          <span className="dashboard-insights-bars" aria-hidden="true">
            {activity.map((bucket, i) => (
              <motion.span
                key={bucket.label}
                initial={reduceMotion ? false : { height: 6 }}
                animate={{ height: 10 + (bucket.applications / Math.max(1, ...activity.map((b) => b.applications))) * 44 }}
                transition={{ duration: 0.8, delay: 0.4 + i * 0.08, ease: [0.22, 1, 0.36, 1] }}
              />
            ))}
          </span>
          <Link className="btn dashboard-insights-cta" to="/analytics">
            View Analytics <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </motion.section>
      </div>

    </div>
  );
}
