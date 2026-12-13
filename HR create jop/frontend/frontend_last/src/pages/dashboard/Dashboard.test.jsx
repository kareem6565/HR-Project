import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Dashboard from "./Dashboard";
import { AuthContext } from "../../context/AuthContext";
import { getDashboardOverview } from "../../services/dashboardService";

vi.mock("../../services/dashboardService", () => ({
  getDashboardOverview: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function overview(overrides = {}) {
  return {
    metrics: {
      activeJobs: 3,
      totalJobs: 5,
      applications: 16,
      newApplications: 6,
      pendingReviews: 3,
      scheduledInterviews: 2,
      advancedApplications: 2,
      candidatesWithApplications: 12,
    },
    funnel: [
      { stage: "Applied", count: 4 },
      { stage: "Screening", count: 5 },
      { stage: "HR Review", count: 3 },
      { stage: "Advanced", count: 2 },
      { stage: "Hold", count: 1 },
      { stage: "Rejected", count: 1 },
    ],
    applicationsByJob: [{ job: "Product Designer", applications: 8 }],
    applicationDates: [new Date().toISOString()],
    attention: {
      pendingReviews: 3,
      failedScreening: 1,
      pendingFeedback: 1,
      jobsNeedingProfileApproval: [{ id: "job-9", title: "Data Analyst" }],
    },
    upcomingInterviews: [
      {
        id: "int-1",
        candidateName: "Mariam Hassan",
        job: "Product Designer",
        date: "2026-12-20",
        time: "10:30 AM",
        status: "Scheduled",
      },
    ],
    interviewsAvailable: true,
    recentApplications: [
      {
        id: "app-1",
        candidateName: "Mariam Hassan",
        job: "Product Designer",
        status: "ready_for_review",
        appliedAt: new Date().toISOString(),
      },
    ],
    ...overrides,
  };
}

function renderDashboard() {
  return render(
    <AuthContext.Provider
      value={{ user: { full_name: "Sarah Recruiter", role: "recruiter" }, roles: ["recruiter"] }}
    >
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

describe("Recruitment dashboard (redesign Phase 2)", () => {
  it("shows labeled metrics that link to the matching filtered views", async () => {
    getDashboardOverview.mockResolvedValue(overview());
    renderDashboard();

    expect(await screen.findByRole("heading", { name: /Welcome back|Dashboard/ })).toBeTruthy();
    expect(screen.getByText(/Welcome back, Sarah/)).toBeTruthy();
    expect(screen.getByRole("link", { name: /Active jobs: 3/ })).toHaveAttribute(
      "href",
      "/jobs?status=active",
    );
    expect(screen.getByRole("link", { name: /Pending HR reviews: 3/ })).toHaveAttribute(
      "href",
      "/applications?status=ready_for_review",
    );
    expect(screen.getByText("Received in the last 7 days")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Create job/i })).toHaveAttribute("href", "/jobs/new");
    expect(getDashboardOverview).toHaveBeenCalledOnce();
  });

  it("shows pipeline, attention items, and upcoming interviews from real data (trend and recent activity live in Analytics)", async () => {
    getDashboardOverview.mockResolvedValue(overview());
    renderDashboard();

    expect(await screen.findByText("Hiring Pipeline")).toBeTruthy();
    expect(screen.getByText("HR Review")).toBeTruthy();
    expect(screen.getByText(/3 applications waiting for HR review/)).toBeTruthy();
    expect(screen.getByText(/1 screening failed/)).toBeTruthy();
    expect(screen.getByText(/Job profile needs approval: Data Analyst/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Review profile" })).toHaveAttribute(
      "href",
      "/jobs/job-9",
    );
    expect(screen.getAllByText("Mariam Hassan").length).toBeGreaterThan(0);
    expect(screen.queryByText("Applications Trend")).toBeNull();
    expect(screen.queryByText("Recent recruitment activity")).toBeNull();
    // No invented hiring outcome vocabulary.
    expect(screen.queryByText("Hired")).toBeNull();
  });

  it("shows a useful empty state when there are no applications", async () => {
    getDashboardOverview.mockResolvedValue(
      overview({
        metrics: {
          activeJobs: 1,
          totalJobs: 1,
          applications: 0,
          newApplications: 0,
          pendingReviews: 0,
          scheduledInterviews: 0,
          advancedApplications: 0,
          candidatesWithApplications: 0,
        },
        funnel: [],
        applicationsByJob: [],
        applicationDates: [],
        attention: {
          pendingReviews: 0,
          failedScreening: 0,
          pendingFeedback: 0,
          jobsNeedingProfileApproval: [],
        },
        upcomingInterviews: [],
        recentApplications: [],
      }),
    );
    renderDashboard();

    expect(await screen.findByText(/Pipeline stages will appear once applications exist/)).toBeTruthy();
    expect(screen.getByText(/Nothing is waiting on you/)).toBeTruthy();
    expect(screen.getByText("No interviews are scheduled yet.")).toBeTruthy();
  });

  it("shows next actions when the workspace has no records", async () => {
    getDashboardOverview.mockResolvedValue(
      overview({
        metrics: {
          activeJobs: 0,
          totalJobs: 0,
          applications: 0,
          newApplications: 0,
          pendingReviews: 0,
          scheduledInterviews: 0,
          advancedApplications: 0,
          candidatesWithApplications: 0,
        },
        funnel: [],
        applicationsByJob: [],
        applicationDates: [],
        attention: {
          pendingReviews: 0,
          failedScreening: 0,
          pendingFeedback: 0,
          jobsNeedingProfileApproval: [],
        },
        upcomingInterviews: [],
        recentApplications: [],
      }),
    );
    renderDashboard();

    expect(await screen.findByText("No recruitment records in this workspace yet")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Create a job" })).toHaveAttribute("href", "/jobs/new");
    expect(screen.getByRole("link", { name: "Review candidates" })).toHaveAttribute(
      "href",
      "/candidates",
    );
    expect(screen.getByRole("link", { name: "Open applications" })).toHaveAttribute(
      "href",
      "/applications",
    );
  });
});
