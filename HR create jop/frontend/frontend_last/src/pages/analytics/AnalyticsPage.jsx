import React, { useEffect, useState } from "react";
import { CalendarDays, Download, Filter, Target, TrendingUp, UserRoundCheck, Users } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "motion/react";
import HeraAssistantMark from "../../components/common/HeraAssistantMark";
import LoadingSpinner from "../../components/common/LoadingSpinner";
import ErrorState from "../../components/common/ErrorState";
import { getAnalyticsSnapshot } from "../../services/analyticsService";
import { getJobDistributionAnalytics } from "../../services/jobDistributionService";
import { getDashboardOverview } from "../../services/dashboardService";
import { getJobs } from "../../services/jobService";
import StatCard from "../../components/dashboard/StatCard";
import { APPLICATION_STATUS_LABELS } from "../../utils/applicationStatus";

const DATE_RANGES = [
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
];

export default function AnalyticsPage() {
  const [range, setRange] = useState("30d");
  const [retryCount, setRetryCount] = useState(0);
  const [snapshot, setSnapshot] = useState(null);
  const [distribution, setDistribution] = useState(null);
  const [recentApplications, setRecentApplications] = useState([]);
  const [departments, setDepartments] = useState([]);
  const reduceMotion = useReducedMotion();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    const rangeDays = range === "30d" ? 30 : 90;
    Promise.all([getAnalyticsSnapshot(range), getJobDistributionAnalytics(rangeDays), getDashboardOverview().catch(() => null), getJobs().catch(() => [])])
      .then(([nextSnapshot, nextDistribution, overview, jobs]) => {
        if (!active) return;
        setSnapshot(nextSnapshot);
        setDistribution(nextDistribution);
        setRecentApplications(overview?.recentApplications || []);
        const byDept = new Map();
        for (const job of Array.isArray(jobs) ? jobs : []) {
          const dept = job.department || "Unspecified";
          byDept.set(dept, (byDept.get(dept) || 0) + (job.applicants || 0));
        }
        setDepartments([...byDept.entries()].map(([name, applications]) => ({ name, applications })).sort((a, b) => b.applications - a.applications));
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setError(true);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [range, retryCount]);

  if (loading) return <LoadingSpinner label="Loading analytics..." />;
  if (error) {
    return <ErrorState message="Unable to load analytics. Please try again." onRetry={() => setRetryCount((count) => count + 1)} />;
  }

  const totalApplications = snapshot.statusBreakdown.reduce((sum, row) => sum + row.count, 0);
  const advancedCount = snapshot.statusBreakdown.find((row) => row.stage === "Advanced")?.count || 0;
  const advancedRate = totalApplications ? Math.round((advancedCount / totalApplications) * 100) : 0;
  const sourceRows = distribution?.sources || [];
  const sourceTotal = sourceRows.reduce((sum, row) => sum + row.applications, 0);
  const sourceColors = ["#17453d", "#7ba488", "#cdbd93", "#e3cf9e", "#93b29c", "#b9b09a"];
  let sourceCursor = 0;
  const sourceGradient = sourceTotal
    ? sourceRows.map((row, i) => {
        const start = (sourceCursor / sourceTotal) * 100;
        sourceCursor += row.applications;
        const end = (sourceCursor / sourceTotal) * 100;
        return `${sourceColors[i % sourceColors.length]} ${start}% ${end}%`;
      }).join(", ")
    : "";
  const deptMax = Math.max(1, ...departments.map((d) => d.applications));
  const deptTotal = departments.reduce((sum, d) => sum + d.applications, 0);
  const exportReport = () => {
    const lines = [
      ["HERA Recruitment Analytics", periodLabel],
      [],
      ["Metric", "Value"],
      ...snapshot.metrics.map((m) => [m.label, m.value]),
      [],
      ["Status", "Count", "Percent"],
      ...snapshot.statusBreakdown.map((r) => [r.stage, r.count, `${r.percent}%`]),
      [],
      ["Week starting", "Applications"],
      ...snapshot.applicationTrend.map((r) => [r.label, r.applications]),
    ];
    const csv = lines.map((row) => row.map((cell) => `"${String(cell ?? "").replaceAll('"', '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `hera-analytics-${range}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };
  const periodLabel = range === "30d" ? "last 30 days" : "last 90 days";

  return (
    <section className="analytics-page" aria-labelledby="analytics-title">
      <motion.header className="page-header analytics-heading analytics-hero" {...(reduceMotion ? {} : { initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.55, ease: [0.22, 1, 0.36, 1] } })}>
        <div className="analytics-heading-copy">
          <p className="page-eyebrow">HERA · Analytics</p>
          <h1 id="analytics-title">Recruitment Analytics</h1>
          <p className="analytics-kicker">
            <HeraAssistantMark size={25} />
            <span>HERA · AI-ASSISTED, HR-LED</span>
          </p>
          <p className="page-subtitle">Track performance, measure results, and make data-driven hiring decisions.</p>
        </div>
        <fieldset className="analytics-range">
          <legend><CalendarDays size={14} aria-hidden="true" /> Application creation period</legend>
          <div className="analytics-range-options">
            {DATE_RANGES.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={range === option.value}
                onClick={() => setRange(option.value)}
              >
                Last {option.label}
              </button>
            ))}
          </div>
        </fieldset>
        <button type="button" className="btn btn-primary analytics-export" onClick={exportReport}>
          <Download size={15} aria-hidden="true" /> Export Report
        </button>
      </motion.header>

      <p className="analytics-scope-note">
        Metrics include applications created in the {periodLabel}. Status and score describe their current recorded values.
      </p>

      <motion.section className="stats-grid analytics-stats" aria-label={`Hiring metrics for the ${periodLabel}`} {...(reduceMotion ? {} : { initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.55, delay: 0.08, ease: [0.22, 1, 0.36, 1] } })}>
        {snapshot.metrics.map((metric) => (
          <StatCard
            key={metric.key}
            icon={metric.key === "candidates" ? Users : metric.key === "advanced_applications" ? UserRoundCheck : TrendingUp}
            label={metric.label}
            value={metric.value}
            hint={metric.deltaLabel}
            spark={metric.key === "applications" ? snapshot.applicationTrend.map((r) => r.applications) : undefined}
          />
        ))}
        <StatCard
          icon={Target}
          label="Advanced rate"
          value={`${advancedRate}%`}
          hint="Share of in-period applications now Advanced"
        />
      </motion.section>

      <div className="analytics-analysis-grid">
        <section className="panel analytics-panel" aria-labelledby="trend-title">
          <div className="analytics-panel-heading">
            <div>
              <h3 id="trend-title">Applications Trend</h3>
              <p>New applications grouped into seven-day intervals during the selected period.</p>
            </div>
            <span className="analytics-range-badge">{range === "30d" ? "30 days" : "90 days"}</span>
          </div>
          {totalApplications > 0 ? (
            <div className="analytics-trend-chart" role="img" aria-label={`Trend chart of applications created by week in the ${periodLabel}`}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={snapshot.applicationTrend} margin={{ top: 12, right: 12, left: -16, bottom: 2 }}>
                  <CartesianGrid stroke="var(--hera-border)" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: "var(--hera-muted)", fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} width={36} tick={{ fill: "var(--hera-muted)", fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip />
                  <defs>
                    <linearGradient id="analyticsTrendGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#2c7a5b" stopOpacity="0.35" />
                      <stop offset="100%" stopColor="#153d37" stopOpacity="0.02" />
                    </linearGradient>
                  </defs>
                  <Area type="monotone" dataKey="applications" name="Applications created" stroke="#153d37" strokeWidth={2.5} fill="url(#analyticsTrendGradient)" dot={{ r: 3.5, fill: "#153d37", strokeWidth: 0 }} activeDot={{ r: 5 }} animationDuration={reduceMotion ? 0 : 1100} animationEasing="ease-out" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="analytics-empty">No application records were created in the {periodLabel}.</p>
          )}
        </section>

        <section className="panel analytics-panel" aria-labelledby="status-title">
          <div className="analytics-panel-heading">
            <div>
              <h3 id="status-title"><Filter size={16} aria-hidden="true" /> Recruitment Funnel</h3>
              <p>Each application is counted once by its current status.</p>
            </div>
          </div>
          {totalApplications > 0 ? (
            <div className="dashboard-funnel-wrap">
              <div className="dashboard-funnel-shape" aria-hidden="true">
                {snapshot.statusBreakdown.map((row, i) => (
                  <motion.span
                    key={row.stage}
                    className={`dashboard-funnel-band band-${Math.min(i, 5)}`}
                    style={{ width: `${100 - i * 9}%` }}
                    initial={reduceMotion ? false : { opacity: 0, scaleX: 0.6 }}
                    animate={{ opacity: 1, scaleX: 1 }}
                    transition={{ duration: 0.7, delay: 0.2 + i * 0.09, ease: [0.22, 1, 0.36, 1] }}
                  >
                    {row.count}
                  </motion.span>
                ))}
              </div>
              <ul className="dashboard-funnel">
                {snapshot.statusBreakdown.map((row, i) => (
                  <li key={row.stage}>
                    <span className={`dashboard-funnel-dot band-${Math.min(i, 5)}`} aria-hidden="true" />
                    <span className="dashboard-funnel-label">{row.stage}</span>
                    <strong>{row.count} ({row.percent}%)</strong>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="analytics-empty">Status counts will appear when applications are created in this period.</p>
          )}
          <p className="analytics-denominator-note">
            Percentages are shares of the {totalApplications} in-period applications, not stage-to-stage conversion rates.
          </p>
        </section>

        <section className="panel analytics-sources" aria-labelledby="sources-title">
          <div className="analytics-panel-heading">
            <div>
              <h3 id="sources-title">Recruitment distribution</h3>
              <p>Tracked HERA page visits and submitted applications · {periodLabel}.</p>
            </div>
            <span className="analytics-unavailable-badge is-available">UTM tracking</span>
          </div>
          {distribution?.campaigns?.length ? <div className="analytics-campaign-table-wrap">
            <table className="analytics-campaign-table">
              <thead><tr><th>Campaign</th><th>Channel</th><th>Page visits</th><th>Applications</th><th>Visit to application</th></tr></thead>
              <tbody>{distribution.campaigns.map((campaign) => <tr key={campaign.distribution_id}>
                <td><strong>{campaign.campaign_name}</strong><small>{campaign.job_title} · {campaign.status === "shared" ? "Marked shared" : "Draft"}</small></td>
                <td>{campaign.channel}</td>
                <td>{campaign.views}</td>
                <td>{campaign.applications}</td>
                <td>{campaign.conversion_percent === null ? "—" : `${campaign.conversion_percent}%`}</td>
              </tr>)}</tbody>
            </table>
          </div> : <p className="analytics-source-note">No tracked campaign visits were recorded in the {periodLabel}.</p>}
          {sourceTotal > 0 && (
            <div className="analytics-sources-donut-wrap">
              <div
                className="analytics-sources-donut"
                role="img"
                aria-label={`Applications by source: ${sourceRows.map((r) => `${r.source} ${Math.round((r.applications / sourceTotal) * 100)}%`).join(", ")}`}
                style={{ background: `conic-gradient(${sourceGradient})` }}
              >
                <span>
                  <strong>{Math.round(((sourceRows[0]?.applications || 0) / sourceTotal) * 100)}%</strong>
                  <small>{sourceRows[0]?.source}</small>
                </span>
              </div>
              <ul className="analytics-sources-legend">
                {sourceRows.map((row, i) => (
                  <li key={`${row.source}-${row.medium || "none"}`}>
                    <span className="dashboard-funnel-dot" style={{ background: sourceColors[i % sourceColors.length] }} aria-hidden="true" />
                    <span>{row.source}{row.medium ? ` · ${row.medium}` : ""}</span>
                    <strong>{Math.round((row.applications / sourceTotal) * 100)}%</strong>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="analytics-source-breakdown">
            <h4>Top Hiring Sources</h4>
            {!sourceTotal && <p className="analytics-source-note">No source-tagged applications were recorded in the {periodLabel}.</p>}
          </div>
          <p className="analytics-source-note">Visits count tracked page requests, not unique people. Applications are counted only after submission through HERA.</p>
        </section>

        <section className="panel analytics-panel" aria-labelledby="dept-title">
          <div className="analytics-panel-heading">
            <div>
              <h3 id="dept-title">Department Performance</h3>
              <p>Applications per department across all jobs in the workspace.</p>
            </div>
          </div>
          {departments.length > 0 ? (
            <ul className="analytics-dept-bars">
              {departments.map((dept, i) => (
                <li key={dept.name}>
                  <span className="analytics-dept-name">{dept.name}</span>
                  <span className="analytics-dept-track" aria-hidden="true">
                    <motion.span
                      initial={reduceMotion ? false : { width: 0 }}
                      animate={{ width: `${(dept.applications / deptMax) * 100}%` }}
                      transition={{ duration: 0.85, delay: 0.2 + i * 0.08, ease: [0.22, 1, 0.36, 1] }}
                    />
                  </span>
                  <strong>{dept.applications}{deptTotal ? ` · ${Math.round((dept.applications / deptTotal) * 100)}%` : ""}</strong>
                </li>
              ))}
            </ul>
          ) : (
            <p className="analytics-empty">Department data will appear once jobs exist.</p>
          )}
        </section>

        <motion.section
          className="panel analytics-panel analytics-recent"
          aria-labelledby="recent-activity-title"
          {...(reduceMotion ? {} : { initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.55, delay: 0.15, ease: [0.22, 1, 0.36, 1] } })}
        >
          <div className="analytics-panel-heading">
            <div>
              <h3 id="recent-activity-title">Recent recruitment activity</h3>
              <p>Latest applications received across the workspace.</p>
            </div>
            <Link to="/applications">Review applications</Link>
          </div>
          {recentApplications.length > 0 ? (
            <ul className="dashboard-recent">
              {recentApplications.map((application) => (
                <li key={application.id}>
                  <span className="dashboard-recent-copy">
                    <strong>{application.candidateName}</strong>
                    <span>
                      applied to {application.job}
                      {application.appliedAt ? ` · ${new Date(application.appliedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}` : ""}
                    </span>
                  </span>
                  <span className="dashboard-recent-status">
                    {APPLICATION_STATUS_LABELS[application.status] || application.status}
                  </span>
                  <Link to={`/applications/${application.id}/review`}>Open review</Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="analytics-empty">No applications have been received yet.</p>
          )}
        </motion.section>
      </div>
    </section>
  );
}
