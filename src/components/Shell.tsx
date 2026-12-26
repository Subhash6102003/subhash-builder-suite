import {
  Activity,
  CalendarClock,
  FolderKanban,
  LayoutDashboard,
  Send,
} from "lucide-react";
import type { ReactNode } from "react";
import { BUILDER_PROFILE } from "../data/seedData";
import type { RoutePath } from "../lib/router";

interface NavItem {
  path: RoutePath;
  label: string;
  keyHint: string;
  icon: typeof LayoutDashboard;
}

const NAV_ITEMS: NavItem[] = [
  { path: "/", label: "Overview", keyHint: "01", icon: LayoutDashboard },
  { path: "/scheduling", label: "Scheduling Ops", keyHint: "02", icon: CalendarClock },
  { path: "/quota", label: "Quota Burn-Down", keyHint: "03", icon: Activity },
  { path: "/gtm", label: "Founder GTM", keyHint: "04", icon: Send },
  { path: "/workspace", label: "Workspace Index", keyHint: "05", icon: FolderKanban },
];

interface ShellProps {
  currentPath: RoutePath;
  onNavigate: (path: RoutePath) => void;
  children: ReactNode;
}

export function Shell({ currentPath, onNavigate, children }: ShellProps) {
  return (
    <div className="shell">
      <aside className="rail" aria-label="Workspace navigation">
        <div>
          <div className="brand">
            <img src="./favicon.svg" alt="" className="brand-mark" width="28" height="28" />
            <div>
              <p className="brand-title">Builder Suite</p>
              <p className="brand-sub">{BUILDER_PROFILE.name}</p>
            </div>
          </div>

          <nav aria-label="Primary modules">
            <ul className="nav-list">
              {NAV_ITEMS.map(({ path, label, keyHint, icon: Icon }) => (
                <li key={path}>
                  <button
                    type="button"
                    className="nav-btn"
                    aria-current={currentPath === path ? "page" : undefined}
                    onClick={() => onNavigate(path)}
                  >
                    <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
                    <span>{label}</span>
                    <span className="nav-meta">{keyHint}</span>
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        <footer className="rail-footer">
          <div>Local-first state · Zero external keys required.</div>
          <div className="rail-links">
            <a href={BUILDER_PROFILE.github} target="_blank" rel="noreferrer">
              GitHub
            </a>
            <a href={BUILDER_PROFILE.linkedin} target="_blank" rel="noreferrer">
              LinkedIn
            </a>
            <a href={`mailto:${BUILDER_PROFILE.email}`}>Email</a>
          </div>
        </footer>
      </aside>

      <main className="stage" id="main-content">
        <div className="page-enter" key={currentPath}>
          {children}
        </div>
      </main>
    </div>
  );
}
