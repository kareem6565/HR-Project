import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChevronDown, CreditCard, LogOut, Menu, Moon, Search, Settings, Sun, X } from "lucide-react";
import useAuth from "../../hooks/useAuth";
import { useTheme } from "../../context/ThemeContext";
import { getTitleForPath } from "../../config/routes";
import { formatRole, initialsFor } from "./Sidebar";

// Compact topbar for the redesign shell: breadcrumb, global candidate
// search entry point, theme toggle, and the workspace/account menu.
//
// Global search note: the backend has no cross-entity search endpoint.
// The entry point therefore routes to the existing Candidates directory
// with its existing `search` filter pre-filled (candidateService sends
// it to GET /candidates?search=...). It does not simulate results.
export default function Navbar({ pathname, isNavigationOpen = false, onMenuToggle }) {
  const { user, roles, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  const matchedTitle = getTitleForPath(pathname);
  const roleList = roles || (user?.role ? [user.role] : []);
  const isAdmin = roleList.some((role) => role === "admin" || role === "administrator");
  const canSeeBilling = roleList.some((role) =>
    ["admin", "administrator", "recruiter"].includes(role),
  );
  const displayName = user?.full_name || user?.name || formatRole(user?.role);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onPointerDown = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) setMenuOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  const handleLogout = () => logout(() => window.location.replace("/login"));

  const handleSearch = (event) => {
    event.preventDefault();
    const trimmed = query.trim();
    navigate(trimmed ? `/candidates?search=${encodeURIComponent(trimmed)}` : "/candidates");
  };

  return (
    <header className="topbar">
      <button
        className="mobile-menu-toggle"
        type="button"
        aria-label={isNavigationOpen ? "Close navigation menu" : "Open navigation menu"}
        aria-controls="hera-primary-navigation"
        aria-expanded={isNavigationOpen}
        onClick={onMenuToggle}
      >
        {isNavigationOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
      </button>

      <nav className="topbar-breadcrumb" aria-label="Breadcrumb">
        <Link to="/dashboard">Workspace</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{matchedTitle}</span>
      </nav>
      {/* Page title stays available to assistive tech and existing tests;
          visible page headings are owned by each page (Phase 2+). */}
      <h1 className="visually-hidden">{matchedTitle}</h1>

      <div className="top-actions">
        <form className="topbar-search" role="search" onSubmit={handleSearch}>
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search candidates…"
            aria-label="Search candidates"
          />
        </form>

        <button
          className="theme-toggle"
          type="button"
          aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
          aria-pressed={theme === "dark"}
          title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
        >
          {theme === "dark" ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
          <span className="theme-toggle-label">{theme === "dark" ? "Dark" : "Light"}</span>
        </button>

        {user && (
          <div className="account-menu" ref={menuRef}>
            <button
              type="button"
              className="user-profile-chip"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label={`Signed in as ${formatRole(user.role)}`}
              onClick={() => setMenuOpen((open) => !open)}
            >
              <span className="user-profile-avatar" aria-hidden="true">
                {initialsFor(user)}
              </span>
              <span className="user-profile-role">{formatRole(user.role)}</span>
              <ChevronDown size={15} aria-hidden="true" />
            </button>
            {menuOpen && (
              <div className="account-menu-dropdown" role="menu" aria-label="Account">
                <div className="account-menu-identity">
                  <strong>{displayName}</strong>
                  {user.email ? <span>{user.email}</span> : null}
                  <span>{formatRole(user.role)}</span>
                </div>
                {isAdmin && (
                  <Link role="menuitem" to="/settings" onClick={() => setMenuOpen(false)}>
                    <Settings size={16} aria-hidden="true" /> Settings
                  </Link>
                )}
                {canSeeBilling && (
                  <Link role="menuitem" to="/billing" onClick={() => setMenuOpen(false)}>
                    <CreditCard size={16} aria-hidden="true" /> Billing
                  </Link>
                )}
                <button type="button" role="menuitem" onClick={handleLogout}>
                  <LogOut size={16} aria-hidden="true" /> Sign out
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
