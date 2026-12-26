import { RotateCcw, Search, Upload } from "lucide-react";
import { useMemo, useRef, useState, type ChangeEvent } from "react";
import { SAMPLE_WORKSPACE_REPORT } from "../data/seedData";
import {
  summarizeWorkspace,
  validateWorkspaceReport,
  type ProjectStatus,
  type WorkspaceIndexReport,
} from "../engines/workspaceEngine";

function statusClass(status: ProjectStatus): string {
  if (status === "ship-ready") return "tag tag-ok";
  if (status === "in-progress") return "tag tag-accent";
  if (status === "stale" || status === "empty") return "tag tag-err";
  return "tag tag-warn";
}

export function WorkspacePage() {
  const [report, setReport] = useState<WorkspaceIndexReport>(SAMPLE_WORKSPACE_REPORT);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | ProjectStatus>("ALL");
  const [stackFilter, setStackFilter] = useState("ALL");
  const fileRef = useRef<HTMLInputElement>(null);

  const summary = useMemo(() => summarizeWorkspace(report.projects), [report]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...report.projects]
      .filter((p) => {
        if (statusFilter !== "ALL" && p.status !== statusFilter) return false;
        if (stackFilter !== "ALL" && !p.stack.includes(stackFilter)) return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.stack.some((s) => s.toLowerCase().includes(q)) ||
          p.scripts.some((s) => s.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => b.readinessScore - a.readinessScore || a.name.localeCompare(b.name));
  }, [report, search, statusFilter, stackFilter]);

  const handleUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const parsedJson = JSON.parse(await file.text()) as unknown;
      const result = validateWorkspaceReport(parsedJson);
      if (result.error || !result.report) {
        setError(result.error ?? "Invalid report schema.");
        return;
      }
      setError(null);
      setReport(result.report);
    } catch {
      setError("Could not parse JSON file. Run `npm run scan -- <folder>` to generate a valid snapshot.");
    }
  };

  return (
    <div className="stack-v">
      <header className="page-head">
        <div>
          <p className="eyebrow">Module 04 · Local Multi-Repo Command Center</p>
          <h1 className="page-title">Workspace Index &amp; Ship-Readiness</h1>
          <p className="page-lead">
            Scan any folder locally with <span className="mono">npm run scan -- ..</span> to generate a privacy-safe JSON snapshot
            (no absolute paths or file contents), then load it below to spot ship-ready apps, missing tests, empty folders, and duplicates.
          </p>
        </div>
        <div className="row-actions">
          <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={handleUpload} />
          <button type="button" className="btn btn-primary" onClick={() => fileRef.current?.click()}>
            <Upload size={14} aria-hidden="true" />
            Load Snapshot JSON
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setReport(SAMPLE_WORKSPACE_REPORT);
              setError(null);
            }}
          >
            <RotateCcw size={14} aria-hidden="true" />
            Sample Snapshot
          </button>
        </div>
      </header>

      {error && (
        <div className="callout callout-err" role="alert">
          <strong>Import failed:</strong> {error}
        </div>
      )}

      <section className="kpi-strip" aria-label="Workspace readiness metrics">
        <article className="kpi-card">
          <p className="kpi-label">Indexed Projects</p>
          <p className="kpi-value">{summary.total}</p>
          <p className="kpi-note tabular">{summary.shipReady} ship-ready</p>
        </article>
        <article className="kpi-card">
          <p className="kpi-label">Avg Readiness</p>
          <p className="kpi-value">{summary.avgReadiness}</p>
          <p className="kpi-note">Out of 100 points</p>
        </article>
        <article className="kpi-card">
          <p className="kpi-label">Git / Test Coverage</p>
          <p className="kpi-value">
            {summary.withGit}/{summary.withTests}
          </p>
          <p className="kpi-note">Repos with git / test scripts</p>
        </article>
        <article className="kpi-card">
          <p className="kpi-label">Cleanup Candidates</p>
          <p className="kpi-value">{summary.empty + summary.stale}</p>
          <p className="kpi-note tabular">{summary.duplicateGroups.length} duplicate group(s)</p>
        </article>
      </section>

      {summary.duplicateGroups.length > 0 && (
        <div className="callout callout-warn">
          <strong>Potential sibling/duplicate folders:</strong>{" "}
          {summary.duplicateGroups.map((g) => g.join(" / ")).join(" · ")}
        </div>
      )}

      <section className="stack-v" aria-label="Projects table">
        <div className="toolbar">
          <div className="toolbar-search" style={{ position: "relative" }}>
            <Search
              size={14}
              style={{
                position: "absolute",
                left: 10,
                top: "50%",
                transform: "translateY(-50%)",
                color: "var(--ink-muted)",
              }}
              aria-hidden="true"
            />
            <input
              className="input"
              style={{ paddingLeft: 30 }}
              placeholder="Search folder, stack, or script..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            className="select"
            style={{ width: "auto" }}
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "ALL" | ProjectStatus)}
          >
            <option value="ALL">All statuses</option>
            <option value="ship-ready">Ship-ready ({summary.shipReady})</option>
            <option value="in-progress">In progress ({summary.inProgress})</option>
            <option value="prototype">Prototype ({summary.prototypes})</option>
            <option value="stale">Stale ({summary.stale})</option>
            <option value="empty">Empty ({summary.empty})</option>
          </select>
          <select
            className="select"
            style={{ width: "auto" }}
            aria-label="Filter by stack"
            value={stackFilter}
            onChange={(e) => setStackFilter(e.target.value)}
          >
            <option value="ALL">All stacks</option>
            {summary.topStacks.map((st) => (
              <option key={st.name} value={st.name}>
                {st.name} ({st.count})
              </option>
            ))}
          </select>
        </div>

        {filtered.length === 0 ? (
          <div className="empty-state">No indexed directories match your current filters.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Directory</th>
                  <th>Stack</th>
                  <th>Status</th>
                  <th>Readiness</th>
                  <th>Checks</th>
                  <th>Files</th>
                  <th>Updated</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <strong>{p.name}</strong>
                      {p.scripts.length > 0 && (
                        <div className="mono" style={{ fontSize: 11, color: "var(--ink-muted)" }}>
                          {p.scripts.slice(0, 4).join(", ")}
                        </div>
                      )}
                    </td>
                    <td>
                      <div className="row-actions" style={{ gap: 4 }}>
                        {p.stack.map((tag) => (
                          <span key={tag} className="tag">
                            {tag}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td>
                      <span className={statusClass(p.status)}>{p.status}</span>
                    </td>
                    <td style={{ minWidth: 110 }}>
                      <div className="mono tabular" style={{ fontSize: 12, marginBottom: 4 }}>
                        {p.readinessScore}/100
                      </div>
                      <div className="meter" style={{ height: 6 }}>
                        <div
                          className={`meter-fill ${p.readinessScore >= 75 ? "ok" : p.readinessScore >= 45 ? "warn" : "err"}`}
                          style={{ width: `${p.readinessScore}%` }}
                        />
                      </div>
                    </td>
                    <td className="mono" style={{ fontSize: 11, whiteSpace: "nowrap" }}>
                      {p.hasGit ? "GIT" : "—"} · {p.hasBuildScript ? "BLD" : "—"} ·{" "}
                      {p.hasTestScript ? "TST" : "—"} · {p.hasReadme ? "DOC" : "—"}
                    </td>
                    <td className="mono tabular">{p.fileCount}</td>
                    <td className="mono tabular" style={{ whiteSpace: "nowrap" }}>{p.lastModified}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
