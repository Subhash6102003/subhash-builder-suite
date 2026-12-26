import { ArrowRight, ExternalLink } from "lucide-react";
import { BUILDER_PROFILE } from "../data/seedData";
import type { RoutePath } from "../lib/router";

interface HomePageProps {
  onNavigate: (path: RoutePath) => void;
}

const MODULES: { num: string; title: string; desc: string; meta: string; path: RoutePath }[] = [
  {
    num: "01",
    title: "Weekday Scheduling & Ops Command",
    desc: "500-request dispatch queue backed by capacity-physics simulation, pod routing (AUTO / Ram / Shyam), urgency ranking, keyboard triage, and CSV import/export.",
    meta: "FSM + CSV",
    path: "/scheduling",
  },
  {
    num: "02",
    title: "AI Quota Burn-Down OS",
    desc: "Redesigns opaque dual 5h + weekly caps into an expiring-quota pacing planner, task-tier model router, and side-by-side policy comparison.",
    meta: "92% / 16h 50m",
    path: "/quota",
  },
  {
    num: "03",
    title: "Founder GTM Outreach Workbench",
    desc: "Account pipeline with weighted ICP scoring, multi-step sequence builder, live {{token}} compiler, spam-phrase audit, and CSV export.",
    meta: "Pipeline + Copy",
    path: "/gtm",
  },
  {
    num: "04",
    title: "Workspace Index & Ship-Readiness",
    desc: "Pairs a zero-dependency Node CLI scanner (npm run scan) with an interactive dashboard tracking git status, stacks, tests, and duplicate folders.",
    meta: "CLI + JSON",
    path: "/workspace",
  },
];

export function HomePage({ onNavigate }: HomePageProps) {
  return (
    <div className="stack-v">
      <header className="page-head">
        <div>
          <p className="eyebrow">Operations &amp; Product Workbench Suite</p>
          <h1 className="page-title">{BUILDER_PROFILE.name}</h1>
          <p className="page-lead">{BUILDER_PROFILE.summary}</p>
        </div>
        <div className="row-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onNavigate("/scheduling")}
          >
            Open Scheduling Ops
            <ArrowRight size={15} aria-hidden="true" />
          </button>
          <a
            className="btn"
            href={BUILDER_PROFILE.github}
            target="_blank"
            rel="noreferrer"
          >
            GitHub
            <ExternalLink size={14} aria-hidden="true" />
          </a>
        </div>
      </header>

      <section aria-label="Interactive modules">
        <div className="section-head">
          <div>
            <h2 className="section-title">Live Workbenches</h2>
            <p className="section-sub">
              Every module runs real client-side deterministic engines persisted in localStorage with tested business logic.
            </p>
          </div>
          <span className="tag tag-accent">4 interactive apps · 0 external API keys</span>
        </div>

        <div className="module-list">
          {MODULES.map((mod) => (
            <button
              key={mod.path}
              type="button"
              className="module-row"
              onClick={() => onNavigate(mod.path)}
            >
              <span className="module-num tabular">{mod.num}</span>
              <div>
                <p className="module-title">{mod.title}</p>
                <p className="module-desc">{mod.desc}</p>
              </div>
              <div className="row-actions">
                <span className="tag">{mod.meta}</span>
                <ArrowRight size={16} color="var(--ink-muted)" aria-hidden="true" />
              </div>
            </button>
          ))}
        </div>
      </section>

      <div className="grid-asym">
        <section className="sheet" aria-label="Flagship engineering work">
          <div className="section-head">
            <h2 className="section-title">Shipped Systems &amp; Case Studies</h2>
            <span className="tag">Verified repos</span>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Project</th>
                  <th>Focus</th>
                  <th>Stack</th>
                  <th>Outcome</th>
                </tr>
              </thead>
              <tbody>
                {BUILDER_PROFILE.flagshipProjects.map((project) => (
                  <tr key={project.title}>
                    <td>
                      {project.repoUrl ? (
                        <a href={project.repoUrl} target="_blank" rel="noreferrer">
                          <strong>{project.title}</strong>
                        </a>
                      ) : (
                        <strong>{project.title}</strong>
                      )}
                    </td>
                    <td>
                      <span className="tag">{project.category}</span>
                    </td>
                    <td className="mono" style={{ fontSize: 12 }}>
                      {project.stack}
                    </td>
                    <td>{project.impact}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <aside className="sheet" aria-label="Experience timeline">
          <div className="section-head">
            <h2 className="section-title">Experience</h2>
            <span className="tag">{BUILDER_PROFILE.location}</span>
          </div>
          <div className="stack-v" style={{ gap: 12 }}>
            {BUILDER_PROFILE.experience.map((item) => (
              <article
                key={`${item.org}-${item.period}`}
                style={{
                  paddingBottom: 12,
                  borderBottom: "1px solid var(--border)",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <strong style={{ fontSize: 13 }}>{item.role}</strong>
                  <span className="mono tabular" style={{ fontSize: 11, color: "var(--ink-muted)", whiteSpace: "nowrap" }}>
                    {item.period}
                  </span>
                </div>
                <div style={{ fontSize: 12, color: "var(--accent)", fontWeight: 500, marginTop: 2 }}>
                  {item.org}
                </div>
                <p style={{ fontSize: 12, color: "var(--ink-secondary)", margin: "4px 0 0" }}>
                  {item.detail}
                </p>
              </article>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
