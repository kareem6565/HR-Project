import React from "react";
import { Link } from "react-router-dom";
import useCountUp from "../../hooks/useCountUp";

// Metric card. When `to` is given the whole card links to the matching
// filtered view (redesign Phase 2); `hint` explains the period/scope so
// a number is never shown without its definition.
export default function StatCard({ icon: Icon, label, value, tone = "teal", style, to, hint, delta, spark }) {
  const sparkPoints = Array.isArray(spark) && spark.length > 1
    ? spark.map((v, i) => `${(i / (spark.length - 1)) * 100},${26 - (v / Math.max(1, ...spark)) * 22}`).join(" ")
    : null;
  const numeric = typeof value === "number" && Number.isFinite(value);
  const display = useCountUp(value);
  const content = (
    <>
      <div className={`stat-icon tone-${tone}`} aria-hidden="true">
        <Icon size={19} />
      </div>
      <div className="stat-info dashboard-stat-info">
        <span className="dashboard-stat-label">{label}</span>
        <strong
          className="dashboard-stat-value"
          aria-label={numeric ? String(value) : undefined}
        >
          {display}
        </strong>
        {hint ? <span className="dashboard-stat-hint">{hint}</span> : null}
      </div>
      {delta ? <span className="dashboard-stat-delta">{delta}</span> : null}
      {sparkPoints ? (
        <svg className="dashboard-stat-spark" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true">
          <polyline points={sparkPoints} fill="none" strokeWidth="2" />
        </svg>
      ) : null}
    </>
  );
  if (to) {
    return (
      <Link
        to={to}
        className="stat-card dashboard-stat-card motion-card stat-card-link"
        style={style}
        aria-label={`${label}: ${value}. View`}
      >
        {content}
      </Link>
    );
  }
  return (
    <div className="stat-card dashboard-stat-card motion-card" style={style}>
      {content}
    </div>
  );
}
