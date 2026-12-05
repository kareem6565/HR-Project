import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
          <Route path="/landing" element={<div data-testid="landing" />} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
  return login;
}

function fill(email, password) {
  fireEvent.change(screen.getByLabelText("البريد الإلكتروني"), { target: { value: email } });
  fireEvent.change(screen.getByLabelText("كلمة المرور"), { target: { value: password } });
  fireEvent.click(screen.getByRole("button", { name: "تسجيل الدخول" }));
}

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.dir = "ltr";
  document.documentElement.lang = "en";
});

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
      expect(screen.getByLabelText("البريد الإلكتروني")).toBeInTheDocument();
      expect(screen.getByLabelText("كلمة المرور")).toBeInTheDocument();
      expect(replace).not.toHaveBeenCalled();
      expect(document.body.innerHTML).not.toMatch(/\.php/i);
      expect(document.body.textContent).not.toMatch(/smart hr|shared hr portal/i);
    } finally {
      Object.defineProperty(window, "location", { configurable: true, value: original });
    }
  });

  it("renders the Arabic RTL layout by default", () => {
    renderLogin();
    expect(document.documentElement.dir).toBe("rtl");
    expect(screen.getByRole("heading", { name: "أهلًا بعودتك" })).toBeInTheDocument();
    expect(screen.getByText("التوظيف الأذكى يبدأ مع HERA")).toBeInTheDocument();
  });

  it("ships no dead buttons for forgot-password or employee-code login", () => {
    renderLogin();
    expect(screen.queryByText(/نسيت كلمة المرور/)).not.toBeInTheDocument();
    expect(screen.queryByText(/كود الموظف/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /الدخول بكود/ })).not.toBeInTheDocument();
    // language toggle + password visibility + submit, nothing else
    expect(screen.getAllByRole("button")).toHaveLength(3);
  });

  it("switches to English and back", () => {
    renderLogin();
    fireEvent.click(screen.getByRole("button", { name: /English/ }));
    expect(document.documentElement.dir).toBe("ltr");
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /العربية/ }));
    expect(document.documentElement.dir).toBe("rtl");
    expect(screen.getByLabelText("البريد الإلكتروني")).toBeInTheDocument();
  });

  it("toggles password visibility", () => {
    renderLogin();
    const password = screen.getByLabelText("كلمة المرور");
    expect(password).toHaveAttribute("type", "password");
    fireEvent.click(screen.getByRole("button", { name: "إظهار كلمة المرور" }));
    expect(screen.getByLabelText("كلمة المرور")).toHaveAttribute("type", "text");
    fireEvent.click(screen.getByRole("button", { name: "إخفاء كلمة المرور" }));
    expect(screen.getByLabelText("كلمة المرور")).toHaveAttribute("type", "password");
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
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
    );
    expect(screen.queryByTestId("dashboard")).not.toBeInTheDocument();
  });

  it("explains a lockout on 429", async () => {
    const login = vi
      .fn()
      .mockRejectedValue({ response: { status: 429, headers: { "retry-after": "600" } } });
    renderLogin({ login });
    fill("hr@example.com", "wrong");
    expect(await screen.findByRole("alert")).toHaveTextContent(/محاولات فاشلة كثيرة.*10 دقيقة/);
  });

  it("skips the form when already signed in", () => {
    renderLogin({ status: "authenticated", user: { id: "u1", role: "recruiter" } });
    expect(screen.getByTestId("dashboard")).toBeInTheDocument();
  });
});
