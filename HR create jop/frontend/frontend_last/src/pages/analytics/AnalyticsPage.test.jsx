import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AnalyticsPage from "./AnalyticsPage";
import { getAnalyticsSnapshot } from "../../services/analyticsService";
import { getJobDistributionAnalytics } from "../../services/jobDistributionService";

vi.mock("../../services/analyticsService", () => ({
  getAnalyticsSnapshot: vi.fn(),
}));
vi.mock("../../services/jobDistributionService", () => ({ getJobDistributionAnalytics: vi.fn() }));
vi.mock("../../services/jobService", () => ({
  getJobs: vi.fn(async () => [
    { id: "job-1", title: "Backend Engineer", department: "Engineering", applicants: 3 },
    { id: "job-2", title: "Designer", department: "Design", applicants: 1 },
  ]),
}));
vi.mock("../../services/dashboardService", () => ({
  getDashboardOverview: vi.fn(async () => ({
    recentApplications: [
      { id: "app-1", candidateName: "Mariam Hassan", job: "Data Analyst", appliedAt: "2026-12-12T10:00:00Z", status: "advanced" },
    ],
  })),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const snapshot = (range = "30d", count = 2) => ({
  range,
  metrics: [
    { key: "applications", label: `Applications · last ${range === "30d" ? 30 : 90} days`, value: count, deltaLabel: "created in selected period" },
  ],
  statusBreakdown: [
    { stage: "Created", count: 1, percent: 50 },
    { stage: "Advanced", count: 1, percent: 50 },
  ],
  applicationTrend: [{ label: "Oct 1", applications: count }],
});

describe("Analytics page", () => {
  it("shows campaign and source analytics alongside period-scoped hiring analysis", async () => {
    getAnalyticsSnapshot.mockResolvedValue(snapshot());
    getJobDistributionAnalytics.mockResolvedValue({
      campaigns: [{ distribution_id: "campaign-1", campaign_name: "Designer hiring", job_title: "Product Designer", channel: "linkedin", status: "shared", views: 12, applications: 3, conversion_percent: 25 }],
      sources: [{ source: "linkedin", medium: "social", applications: 3 }],
    });

    render(<MemoryRouter><AnalyticsPage /></MemoryRouter>);

    expect(await screen.findByRole("heading", { name: "Recruitment Analytics" })).toBeTruthy();
    expect(screen.getByText("HERA · AI-ASSISTED, HR-LED")).toBeTruthy();
    expect(screen.getByText("Applications Trend")).toBeTruthy();
    expect(screen.getByText("Recent recruitment activity")).toBeTruthy();
    expect(screen.getByText("Mariam Hassan")).toBeTruthy();
    expect(screen.getByText(/Recruitment Funnel/)).toBeTruthy();
    expect(screen.getByText("Department Performance")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Export Report/ })).toBeTruthy();
    expect(screen.getByText(/not stage-to-stage conversion rates/i)).toBeTruthy();
    expect(screen.getByText("Designer hiring")).toBeTruthy();
    expect(screen.getByText("12")).toBeTruthy();
    expect(screen.getByText("linkedin · social")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Last 30 days" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("reloads real analytics for the selected period", async () => {
    getAnalyticsSnapshot.mockImplementation(async (range) => snapshot(range));
    getJobDistributionAnalytics.mockResolvedValue({ campaigns: [], sources: [] });

    render(<MemoryRouter><AnalyticsPage /></MemoryRouter>);
    await screen.findByRole("heading", { name: "Recruitment Analytics" });
    fireEvent.click(screen.getByRole("button", { name: "Last 90 days" }));

    expect(await screen.findByText("Applications · last 90 days")).toBeTruthy();
    expect(getAnalyticsSnapshot).toHaveBeenLastCalledWith("90d");
    expect(getJobDistributionAnalytics).toHaveBeenLastCalledWith(90);
    expect(screen.getByRole("button", { name: "Last 90 days" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("explains when the selected period contains no applications", async () => {
    getAnalyticsSnapshot.mockResolvedValue({
      range: "30d",
      metrics: [],
      statusBreakdown: [{ stage: "Created", count: 0, percent: 0 }],
      applicationTrend: [],
    });
    getJobDistributionAnalytics.mockResolvedValue({ campaigns: [], sources: [] });

    render(<MemoryRouter><AnalyticsPage /></MemoryRouter>);

    expect(await screen.findByText("No application records were created in the last 30 days.")).toBeTruthy();
    expect(screen.getByText(/Status counts will appear when applications are created in this period/i)).toBeTruthy();
  });
});
