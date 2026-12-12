import apiClient from "./apiClient";
import { getApplications } from "./applicationService";
import { getInterviews } from "./interviewService";
import { listJobProfiles } from "./jobProfileService";

// Dashboard service — every number is computed from the real backend data the
// app already fetches (jobs + applications). There are no dash- specific
// backend endpoints.

async function loadData() {
  const [apps, jobsRes] = await Promise.all([getApplications(), apiClient.get("/jobs")]);
  return {
    apps,
    jobs: Array.isArray(jobsRes.data) ? jobsRes.data : [],
  };
}

export async function getDashboardStats() {
  const { apps, jobs } = await loadData();
  const advanced = apps.filter((a) => a.status === "advanced").length;
  return {
    candidatesWithApplications: new Set(apps.map((a) => a.candidateId).filter(Boolean)).size,
    activeJobs: jobs.filter((j) => j.status === "active").length,
    totalJobs: jobs.length,
    applications: apps.length,
    shortlisted:
      apps.filter((a) => a.status === "advanced" || a.status === "ready_for_review").length,
    // The deepest forward state the backend tracks is `advanced` (no hired).
    advancedApplications: advanced,
  };
}

export async function getApplicationsByJob() {
  const { apps } = await loadData();
  const byJob = {};
  for (const a of apps) byJob[a.job] = (byJob[a.job] || 0) + 1;
  return Object.entries(byJob).map(([job, applications]) => ({ job, applications }));
}

export async function getCandidateStatusBreakdown() {
  const { apps } = await loadData();
  const counts = {};
  for (const a of apps) counts[a.status] = (counts[a.status] || 0) + 1;
  return Object.entries(counts).map(([name, value]) => ({ name, value }));
}

// The funnel is derived from the application status vocabulary. Stages are
// cumulative through the backend's pipeline.
export async function getHiringFunnel() {
  const { apps } = await loadData();
  const sums = {
    "Applied": 0,
    "Analysis": 0,
    "Ready for Review": 0,
    "Hold": 0,
    "Advanced": 0,
    "Rejected": 0,
  };
  for (const a of apps) {
    if (a.status === "created") sums["Applied"] += 1;
    else if (["analysis_pending", "analyzing", "analysis_failed"].includes(a.status)) sums["Analysis"] += 1;
    else if (a.status === "ready_for_review") sums["Ready for Review"] += 1;
    else if (a.status === "hold") sums["Hold"] += 1;
    else if (a.status === "advanced") sums["Advanced"] += 1;
    else if (a.status === "rejected") sums["Rejected"] += 1;
  }
  return Object.entries(sums).map(([stage, count]) => ({ stage, count }));
}

// ---------------------------------------------------------------------------
// Redesign Phase 2: one overview payload for the dashboard, composed only
// from existing endpoints (GET /job-applications, GET /jobs,
// GET /interviews, GET /jobs/{id}/profiles). No dashboard-specific backend
// endpoint exists; every metric below is derived from those responses and
// labeled with the period it covers. Interviews/profile checks are
// best-effort: if they fail, the rest of the dashboard still renders and
// the affected widget shows its empty state instead of invented numbers.

const DAY_MS = 24 * 60 * 60 * 1000;

function funnelFrom(apps) {
  const stages = [
    { stage: "Applied", statuses: ["created"] },
    { stage: "Screening", statuses: ["analysis_pending", "analyzing", "analysis_failed"] },
    { stage: "HR Review", statuses: ["ready_for_review"] },
    { stage: "Advanced", statuses: ["advanced"] },
    { stage: "Hold", statuses: ["hold"] },
    { stage: "Rejected", statuses: ["rejected"] },
  ];
  return stages.map(({ stage, statuses }) => ({
    stage,
    count: apps.filter((a) => statuses.includes(a.status)).length,
  }));
}

export async function getDashboardOverview(now = new Date()) {
  const [{ apps, jobs }, interviewsResult] = await Promise.all([
    loadData(),
    getInterviews().then(
      (rows) => ({ rows, ok: true }),
      () => ({ rows: [], ok: false }),
    ),
  ]);
  const interviews = interviewsResult.rows;

  const weekAgo = now.getTime() - 7 * DAY_MS;
  const newApplications = apps.filter((a) => {
    const t = a.appliedAt ? new Date(a.appliedAt).getTime() : NaN;
    return Number.isFinite(t) && t >= weekAgo;
  }).length;

  const scheduled = interviews
    .filter((i) => i.status === "Scheduled")
    .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  const upcomingInterviews = scheduled
    .filter((i) => !i.date || new Date(`${i.date}T23:59:59`) >= now)
    .slice(0, 4);
  const pendingFeedback = interviews.filter(
    (i) => i.status === "Completed" && !i.feedback,
  ).length;

  // Jobs whose current profile is not approved yet need HR attention.
  // Only draft jobs can be blocked on approval, so only they are checked.
  const draftJobs = jobs.filter((j) => j.status === "draft");
  const profileChecks = await Promise.all(
    draftJobs.map(async (job) => {
      try {
        const profiles = await listJobProfiles(job.id);
        const current = profiles.find((p) => p.is_current) || profiles[0];
        return current && current.status !== "approved"
          ? { id: job.id, title: job.title }
          : null;
      } catch {
        return null;
      }
    }),
  );
  const jobsNeedingProfileApproval = profileChecks.filter(Boolean);

  const byJob = {};
  for (const a of apps) byJob[a.job] = (byJob[a.job] || 0) + 1;

  const recentApplications = [...apps]
    .sort((a, b) => new Date(b.appliedAt || 0) - new Date(a.appliedAt || 0))
    .slice(0, 5)
    .map((a) => ({
      id: a.id,
      candidateName: a.candidateName,
      job: a.job,
      status: a.status,
      appliedAt: a.appliedAt,
    }));

  return {
    metrics: {
      activeJobs: jobs.filter((j) => j.status === "active").length,
      totalJobs: jobs.length,
      applications: apps.length,
      newApplications,
      pendingReviews: apps.filter((a) => a.status === "ready_for_review").length,
      scheduledInterviews: scheduled.length,
      advancedApplications: apps.filter((a) => a.status === "advanced").length,
      candidatesWithApplications: new Set(apps.map((a) => a.candidateId).filter(Boolean)).size,
    },
    funnel: funnelFrom(apps),
    applicationsByJob: Object.entries(byJob)
      .map(([job, applications]) => ({ job, applications }))
      .sort((a, b) => b.applications - a.applications),
    // Raw application timestamps; the page buckets them for the selected
    // range so the range control never needs another request.
    applicationDates: apps.map((a) => a.appliedAt).filter(Boolean),
    attention: {
      pendingReviews: apps.filter((a) => a.status === "ready_for_review").length,
      failedScreening: apps.filter(
        (a) => a.status === "analysis_failed" || a.screeningStatus === "failed",
      ).length,
      pendingFeedback,
      jobsNeedingProfileApproval,
    },
    upcomingInterviews,
    interviewsAvailable: interviewsResult.ok,
    recentApplications,
  };
}
