import React from "react";
import { Link, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  BriefcaseBusiness,
  FileUp,
  Radar,
  Users,
  ClipboardList,
  CalendarClock,
  Star,
  BarChart3,
  Sparkles,
  Settings,
  CreditCard,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import BrandIcon from "../common/BrandIcon";
import { motion } from "motion/react";
import { BRAND } from "../../config/brand";
import { isNavItemActive, visibleNavGroups } from "../../config/navigation";
import useAuth from "../../hooks/useAuth";

const ICONS = {
  LayoutDashboard,
  BriefcaseBusiness,
  FileUp,
  Radar,
  Users,
  ClipboardList,
  CalendarClock,
  Star,
  BarChart3,
  Sparkles,
  Settings,
  CreditCard,
};

export function formatRole(role) {
  const labels = {
    admin: "Administrator",
    administrator: "Administrator",
    recruiter: "Recruiter",
    hr_manager: "HR Manager",
    hr_operations: "HR Operations",
    hiring_manager: "Hiring Manager",
  };
  const normalized = String(role || "User").trim().toLowerCase();
  return (
    labels[normalized] ||
    normalized.replace(/[_-]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase())
  );
}

export function initialsFor(user) {
  const source = user?.full_name || user?.name || user?.email || "";
  const parts = source.replace(/@.*$/, "").split(/[\s._-]+/).filter(Boolean);
  if (parts.length === 0) return "HR";
  return parts.slice(0, 2).map((part) => part[0].toUpperCase()).join("");
}

export default function Sidebar({ isOpen = false, isCollapsed = false, onToggleCollapse }) {
  const { user, roles } = useAuth();
  const { pathname } = useLocation();
  const groups = visibleNavGroups(roles || (user?.role ? [user.role] : []));
  const displayName = user?.full_name || user?.name || formatRole(user?.role);

  return (
    <aside
      id="hera-primary-navigation"
      className={`sidebar${isOpen ? " is-open" : ""}${isCollapsed ? " is-collapsed" : ""}`}
      aria-label="Sidebar navigation"
    >
      <div className="brand">
        <div className="brand-icon">
          <BrandIcon size={20} />
        </div>
        <div className="brand-copy">
          <strong>{BRAND.name}</strong>
          <span>{BRAND.tagline}</span>
        </div>
      </div>

      <nav aria-label="Main navigation">
        {groups.map((group) => (
          <div key={group.id} className="nav-section" role="group" aria-label={group.label}>
            <div className="nav-section-title" aria-hidden="true">
              {group.label}
            </div>
            {group.items.map((item) => {
              const Icon = ICONS[item.icon];
              const active = isNavItemActive(item, pathname);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  title={item.label}
                  aria-label={item.label}
                  aria-current={active ? "page" : undefined}
                  className={`nav-link ${active ? "active" : ""}`}
                >
                  {active && (
                    <motion.span
                      className="nav-active-pill"
                      layoutId="sidebar-active-pill"
                      transition={{ type: "spring", stiffness: 400, damping: 32 }}
                      aria-hidden="true"
                    />
                  )}
                  {Icon ? <Icon size={18} aria-hidden="true" /> : null}
                  <span className="nav-link-label">{item.label}</span>
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="sidebar-bottom">
        <div className="sidebar-workspace">
          <div className="nav-section-title" aria-hidden="true">
            Workspace
          </div>
          <div
            className="sidebar-user"
            aria-label={`Signed in as ${displayName}, ${formatRole(user?.role)}`}
          >
            <span className="sidebar-user-avatar" aria-hidden="true">
              {initialsFor(user)}
            </span>
            <span className="sidebar-user-copy">
              <strong>{displayName}</strong>
              <span>{formatRole(user?.role)}</span>
            </span>
          </div>
        </div>
        {onToggleCollapse ? (
          <button
            type="button"
            className="sidebar-collapse-toggle"
            onClick={onToggleCollapse}
            aria-expanded={!isCollapsed}
            aria-controls="hera-primary-navigation"
            aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {isCollapsed ? (
              <PanelLeftOpen size={17} aria-hidden="true" />
            ) : (
              <PanelLeftClose size={17} aria-hidden="true" />
            )}
            <span className="nav-link-label">Collapse</span>
          </button>
        ) : null}
        <div className="powered">{BRAND.powered}</div>
      </div>
    </aside>
  );
}
