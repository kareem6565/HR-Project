import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Login from "./Login";
import { AuthContext } from "../../context/AuthContext";

function renderLogin({ login = vi.fn(), status = "unauthenticated", user = null, from } = {}) {
  const entry = from ? { pathname: "/login", state: { from } } : "/login";
  render(
    <AuthContext.Provider value={{ login, status, user }}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/dashboard" element={<div data-testid="dashboard" />} />
          <Route path="/jobs" element={<div data-testid="jobs" />} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
  return login;
}

function fill(email, password) {
  fireEvent.change(screen.getByLabelText(/email/i), { target: { value: email } });
  fireEvent.change(screen.getByLabelText(/password/i), { target: { value: password } });
  fireEvent.click(screen.getByRole("button", { name: /sign in/i }));
}

afterEach(() => vi.restoreAllMocks());

describe("Login page", () => {
  it("is a real form and never redirects to a PHP URL", () => {
    const replace = vi.fn();
    const original = window.location;
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...original, replace, assign: vi.fn() },
    });
    try {
      renderLogin();
      expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/password/i)).toBeInTheDocument();
      expect(replace).not.toHaveBeenCalled();
      expect(document.body.innerHTML).not.toMatch(/\.php/i);
      expect(document.body.textContent).not.toMatch(/smart hr|shared hr portal/i);
    } finally {
      Object.defineProperty(window, "location", { configurable: true, value: original });
    }
  });

  it("signs in and goes to /dashboard by default", async () => {
    const login = vi.fn().mockResolvedValue({ id: "u1" });
    renderLogin({ login });
    fill("hr@example.com", "secret-pass");
    await waitFor(() => expect(screen.getByTestId("dashboard")).toBeInTheDocument());
    expect(login).toHaveBeenCalledWith({ email: "hr@example.com", password: "secret-pass" });
  });

  it("returns to the page the user came from", async () => {
    const login = vi.fn().mockResolvedValue({ id: "u1" });
    renderLogin({ login, from: { pathname: "/jobs", search: "" } });
    fill("hr@example.com", "secret-pass");
    await waitFor(() => expect(screen.getByTestId("jobs")).toBeInTheDocument());
  });

  it("shows a clear inline error on 401 and stays on the form", async () => {
    const login = vi.fn().mockRejectedValue({ response: { status: 401 } });
    renderLogin({ login });
    fill("hr@example.com", "wrong");
    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid email or password.");
    expect(screen.queryByTestId("dashboard")).not.toBeInTheDocument();
  });

  it("explains a lockout on 429", async () => {
    const login = vi
      .fn()
      .mockRejectedValue({ response: { status: 429, headers: { "retry-after": "600" } } });
    renderLogin({ login });
    fill("hr@example.com", "wrong");
    expect(await screen.findByRole("alert")).toHaveTextContent(/too many failed attempts.*10 minutes/i);
  });

  it("skips the form when already signed in", () => {
    renderLogin({ status: "authenticated", user: { id: "u1", role: "recruiter" } });
    expect(screen.getByTestId("dashboard")).toBeInTheDocument();
  });
});
