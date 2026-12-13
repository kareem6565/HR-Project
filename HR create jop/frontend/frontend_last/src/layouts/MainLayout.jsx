import React, { useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import Sidebar from "../components/layout/Sidebar";
import Navbar from "../components/layout/Navbar";
import HERAChatbot from "../components/chatbot/HERAChatbot";
import { MotionConfig, motion, useReducedMotion } from "motion/react";

function takeWorkspaceEntryMotion(pathname) {
  if (pathname !== "/dashboard") return "";
  try {
    const entryMotion = sessionStorage.getItem("hera-workspace-entry-motion");
    if (entryMotion === "recruitment") sessionStorage.removeItem("hera-workspace-entry-motion");
    return entryMotion === "recruitment" ? entryMotion : "";
  } catch (_) {
    return "";
  }
}

const SIDEBAR_COLLAPSED_KEY = "hera-sidebar-collapsed";

function initialSidebarCollapsed() {
  try {
    return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "true";
  } catch {
    return false;
  }
}

export default function MainLayout() {
  const reduceMotion = useReducedMotion();
  const { pathname } = useLocation();
  const [isNavigationOpen, setIsNavigationOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(initialSidebarCollapsed);

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(isSidebarCollapsed));
    } catch {
      // Collapse still applies for this session when storage is unavailable.
    }
  }, [isSidebarCollapsed]);
  const [workspaceEntryMotion, setWorkspaceEntryMotion] = useState(() => takeWorkspaceEntryMotion(pathname));

  useEffect(() => {
    setIsNavigationOpen(false);
    if (pathname !== "/dashboard") setWorkspaceEntryMotion("");
  }, [pathname]);

  useEffect(() => {
    if (!isNavigationOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") setIsNavigationOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isNavigationOpen]);

  // Keep the AI chatbot out of the primary screening and candidate review workflow
  // to avoid distracting or obstructing human decision-making and resume processing.
  const isPrimaryScreeningOrReview =
    pathname.startsWith("/candidates/screen") ||
    pathname.includes("/review") ||
    pathname.startsWith("/matching-results");
  const isSchedulingPage = pathname === "/interviews/schedule";

  return (
    <MotionConfig reducedMotion="user">
    <div className={`app-shell${isSidebarCollapsed ? " sidebar-collapsed" : ""}`}>
      <a href="#main-content" className="skip-to-content">
        Skip to main content
      </a>
      <button
        className={`mobile-nav-backdrop ${isNavigationOpen ? "is-visible" : ""}`}
        type="button"
        aria-label="Close navigation menu"
        tabIndex={isNavigationOpen ? 0 : -1}
        onClick={() => setIsNavigationOpen(false)}
      />
      <Sidebar
        isOpen={isNavigationOpen}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed((collapsed) => !collapsed)}
      />
      <div className="main">
        <Navbar
          pathname={pathname}
          isNavigationOpen={isNavigationOpen}
          onMenuToggle={() => setIsNavigationOpen((open) => !open)}
        />
        <main className="page-content" id="main-content" tabIndex={-1}>
          <motion.div
            key={pathname}
            className={`page-transition${workspaceEntryMotion ? ` page-transition--workspace-${workspaceEntryMotion}` : ""}`}
            initial={reduceMotion ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: "spring", stiffness: 260, damping: 30 }}
          >
            <Outlet />
          </motion.div>
        </main>
        {isSchedulingPage && <HERAChatbot inline />}
      </div>
      {!isPrimaryScreeningOrReview && !isSchedulingPage && <HERAChatbot />}
    </div>
    </MotionConfig>
  );
}
