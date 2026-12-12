import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import JobsList from "./JobsList";
import { getJobs, updateJob } from "../../services/jobService";

vi.mock("../../services/jobService", () => ({
  getJobs: vi.fn(),
  deleteJob: vi.fn(),
  updateJob: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const jobs = [
  {
    id: "job-1",
    title: "Backend Engineer",
    department: "Engineering",
    location: "Cairo",
    type: "Full-time",
    workMode: "hybrid",
    status: "active",
    publicationStatus: "published",
    applicants: 12,
    createdAt: "2026-12-01T00:00:00Z",
  },
  {
    id: "job-2",
    title: "Product Designer",
    department: "Design",
    location: "Remote",
    type: "Contract",
    status: "draft",
    publicationStatus: "unpublished",
    applicants: 3,
    createdAt: "2026-12-10T00:00:00Z",
  },
];

describe("Jobs list (redesign Phase 2)", () => {
  it("filters by status tab and search without another request", async () => {
    getJobs.mockResolvedValue(jobs);
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <JobsList />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Backend Engineer")).toBeInTheDocument();
    expect(screen.getByText("Product Designer")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /Draft/ }));
    expect(screen.queryByText("Backend Engineer")).not.toBeInTheDocument();
    expect(screen.getByText("Product Designer")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /All/ }));
    await user.type(screen.getByLabelText("Search jobs"), "cairo");
    expect(screen.getByText("Backend Engineer")).toBeInTheDocument();
    expect(screen.queryByText("Product Designer")).not.toBeInTheDocument();
    expect(getJobs).toHaveBeenCalledOnce();
  });

  it("activates a draft job from the row action menu via the existing update endpoint", async () => {
    getJobs.mockResolvedValue(jobs);
    updateJob.mockResolvedValue({ ...jobs[1], status: "active" });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <JobsList />
      </MemoryRouter>,
    );

    await screen.findByText("Product Designer");
    await user.click(screen.getByRole("button", { name: "Actions for Product Designer" }));
    await user.click(screen.getByRole("menuitem", { name: /Activate job/ }));
    expect(updateJob).toHaveBeenCalledWith("job-2", { status: "active" });
  });

  it("honors the dashboard deep link status filter", async () => {
    getJobs.mockResolvedValue(jobs);
    render(
      <MemoryRouter initialEntries={["/jobs?status=active"]}>
        <JobsList />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Backend Engineer")).toBeInTheDocument();
    expect(screen.queryByText("Product Designer")).not.toBeInTheDocument();
  });
});
