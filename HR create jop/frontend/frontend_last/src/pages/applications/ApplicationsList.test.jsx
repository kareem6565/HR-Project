import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import ApplicationsList from "./ApplicationsList";
import { getApplications } from "../../services/applicationService";
import { APPLICATION_STATUS_GROUPS, APPLICATION_STATUS_LABELS } from "../../utils/applicationStatus";

vi.mock("../../services/applicationService", () => ({ getApplications: vi.fn(), getApplicationJobs: vi.fn().mockResolvedValue([]) }));

const pageResult = (items) => ({ items, page: 1, pageSize: 20, total: items.length, pages: items.length ? 1 : 0 });

function LocationProbe() {
  const location = useLocation();
  return <p>Current route: {location.pathname}</p>;
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Applications score formatting", () => {
  it("formats decimal and exponent scores and rejects malformed or out-of-range values", async () => {
    getApplications.mockResolvedValue(pageResult([
      { id: "app-1", candidateName: "Ada", job: "Engineer", appliedAt: "2026-10-01", score: "81.579", screeningStatus: "completed" },
      { id: "app-2", candidateName: "Grace", job: "Analyst", appliedAt: "2026-10-02", score: "8.1579e1", screeningStatus: "completed" },
      { id: "app-3", candidateName: "Katherine", job: "Designer", appliedAt: "2026-10-03", score: "101", screeningStatus: "completed" },
    ]));

    render(<MemoryRouter><ApplicationsList /></MemoryRouter>);

    expect(await screen.findAllByText("81.6%")).toHaveLength(2);
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  });

  it("separates processing, HR decision, and other filters while preserving API status filtering", async () => {
    const user = userEvent.setup();
    getApplications.mockResolvedValue(pageResult([
      {
        id: "app-1",
        candidateName: "Ada Lovelace",
        job: "Engineer",
        appliedAt: "2026-10-01",
        score: "81.579",
        group: "must_review",
        status: "ready_for_review",
        pipelineStage: "review",
      },
    ]));

    render(<MemoryRouter><ApplicationsList /></MemoryRouter>);

    expect(screen.getByRole("group", { name: "Processing status" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "HR decision status" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Other status" })).toBeInTheDocument();
    // Pipeline board is the default view; table detail is one tab away.
    expect(await screen.findByRole("button", { name: "Open review for Ada Lovelace" })).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Table" }));
    expect(await screen.findByText("Must Review")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "AI review" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "HR decision" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Pipeline stage" })).toBeInTheDocument();
    expect(screen.getByText("HR review")).toBeInTheDocument();

    const decisionGroup = screen.getByRole("group", { name: "HR decision status" });
    expect(within(decisionGroup).getByRole("button", { name: "Advanced" })).toHaveAttribute("aria-pressed", "false");

    for (const status of APPLICATION_STATUS_GROUPS.flatMap((group) => group.statuses)) {
      const statusButton = screen.getByRole("button", { name: APPLICATION_STATUS_LABELS[status] });
      await user.click(statusButton);
      await waitFor(() =>
        expect(getApplications).toHaveBeenLastCalledWith(
          expect.objectContaining({ status, page: 1, page_size: 20 })
        )
      );
      expect(statusButton).toHaveAttribute("aria-pressed", "true");
    }

    await user.click(screen.getByRole("button", { name: "All" }));
    await waitFor(() => expect(getApplications).toHaveBeenLastCalledWith(expect.not.objectContaining({ status: expect.anything() })));
  });

  it("distinguishes no applications from an empty status filter and offers supported next actions", async () => {
    getApplications.mockResolvedValue(pageResult([]));
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ApplicationsList />
        <LocationProbe />
      </MemoryRouter>
    );

    expect(await screen.findByText("No applications yet.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Start screening" }));
    expect(screen.getByText("Current route: /candidates/screen")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Advanced" }));
    expect(await screen.findByText("No applications match these filters.")).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Reset filters" })[0]);
    await waitFor(() => expect(getApplications).toHaveBeenLastCalledWith(expect.not.objectContaining({ status: expect.anything() })));
  });

  it("sends dashboard filters to the server and resets them", async () => {
    getApplications.mockResolvedValue(pageResult([]));
    const user = userEvent.setup();
    render(<MemoryRouter><ApplicationsList /></MemoryRouter>);
    await user.type(screen.getByRole("searchbox", { name: "Search candidates or jobs" }), "Ada");
    await waitFor(() => expect(getApplications).toHaveBeenLastCalledWith(expect.objectContaining({ search: "Ada", page: 1, page_size: 20 })));

    const moreFilters = screen.getByRole("button", { name: /More filters/ });
    moreFilters.focus();
    await user.keyboard("{Enter}");
    expect(moreFilters).toHaveAttribute("aria-expanded", "true");
    await user.selectOptions(screen.getByLabelText("CV processing"), "failed");
    await waitFor(() => expect(getApplications).toHaveBeenLastCalledWith(expect.objectContaining({ search: "Ada", processing_status: "failed" })));
    await user.click(screen.getAllByRole("button", { name: "Reset filters" })[0]);
    await waitFor(() => expect(getApplications).toHaveBeenLastCalledWith(expect.not.objectContaining({ search: expect.anything(), processing_status: expect.anything() })));
  });

  it("filters applications by the selected pipeline stage", async () => {
    getApplications.mockResolvedValue(pageResult([]));
    const user = userEvent.setup();
    render(<MemoryRouter><ApplicationsList /></MemoryRouter>);
    await user.click(screen.getByRole("button", { name: /More filters/ }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Filter by pipeline stage" }), "interview");
    await waitFor(() => expect(getApplications).toHaveBeenLastCalledWith(expect.objectContaining({ pipeline_stage: "interview" })));
  });
});
