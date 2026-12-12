// HERA redesign (Phase 1) — grouped application navigation.
//
// Every item maps to a route that already exists in App.jsx; no new
// destinations are invented here. Role gates mirror the ProtectedRoute
// rules in App.jsx:
//   - /settings and /ai-activity: admin / administrator only
//   - /billing: admin / administrator / recruiter
// Matching Results (/matching-results) intentionally has no nav item in
// the redesign: matching lives inside the Job Workspace (Phase 2/3).
// The route itself stays registered and reachable, so no working
// feature is removed.
//
// `activeWhen` decides the highlighted item for nested routes. It is a
// list of path prefixes; a trailing "!" means "exact match only" and a
// leading "-" excludes a prefix (Screening lives under /candidates but
// must not also light up Candidates).

export const NAV_GROUPS = [
  {
    id: "workspace",
    label: "Workspace",
    items: [
      { to: "/dashboard", label: "Dashboard", icon: "LayoutDashboard", activeWhen: ["/dashboard!"] },
      { to: "/jobs", label: "Jobs", icon: "BriefcaseBusiness", activeWhen: ["/jobs"] },
      {
        to: "/candidates",
        label: "Candidates",
        icon: "Users",
        activeWhen: ["/candidates", "-/candidates/screen"],
      },
      { to: "/applications", label: "Applications", icon: "ClipboardList", activeWhen: ["/applications"] },
    ],
  },
  {
    id: "recruitment",
    label: "Recruitment",
    items: [
      { to: "/candidates/screen", label: "Screening", icon: "FileUp", activeWhen: ["/candidates/screen"] },
      {
        to: "/interviews",
        label: "Interviews",
        icon: "CalendarClock",
        activeWhen: ["/interviews", "/interview-questions"],
      },
      { to: "/talent-pool", label: "Talent Pool", icon: "Star", activeWhen: ["/talent-pool"] },
      { to: "/sourcing", label: "Sourcing", icon: "Radar", activeWhen: ["/sourcing"] },
    ],
  },
  {
    id: "insights",
    label: "Insights",
    items: [
      { to: "/analytics", label: "Analytics", icon: "BarChart3", activeWhen: ["/analytics"] },
      {
        to: "/ai-activity",
        label: "AI Activity",
        icon: "Sparkles",
        roles: ["admin", "administrator"],
        activeWhen: ["/ai-activity"],
      },
    ],
  },
  {
    id: "administration",
    label: "Administration",
    items: [
      {
        to: "/settings",
        label: "Settings",
        icon: "Settings",
        roles: ["admin", "administrator"],
        activeWhen: ["/settings"],
      },
      {
        to: "/billing",
        label: "Billing",
        icon: "CreditCard",
        roles: ["admin", "administrator", "recruiter"],
        activeWhen: ["/billing"],
      },
    ],
  },
];

function matchesRule(pathname, rule) {
  if (rule.endsWith("!")) return pathname === rule.slice(0, -1);
  return pathname === rule || pathname.startsWith(`${rule}/`);
}

export function isNavItemActive(item, pathname) {
  const rules = item.activeWhen || [item.to];
  const excluded = rules
    .filter((rule) => rule.startsWith("-"))
    .some((rule) => matchesRule(pathname, rule.slice(1)));
  if (excluded) return false;
  return rules
    .filter((rule) => !rule.startsWith("-"))
    .some((rule) => matchesRule(pathname, rule));
}

// Groups with role-gated items removed; empty groups are dropped so a
// recruiter never sees an empty "Administration" heading.
export function visibleNavGroups(roles = []) {
  return NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter(
      (item) => !item.roles || item.roles.some((role) => roles.includes(role)),
    ),
  })).filter((group) => group.items.length > 0);
}
