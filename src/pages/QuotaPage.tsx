import { Plus, Trash2 } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { INITIAL_QUOTA_SNAPSHOT, INITIAL_QUOTA_TASKS } from "../data/seedData";
import {
  computeBurnDown,
  evaluateQuotaPolicies,
  getTaskLabel,
  type PlannedTask,
  type QuotaSnapshot,
  type TaskComplexity,
} from "../engines/quotaEngine";
import { readStoredJson, writeStoredJson } from "../lib/storage";

const SNAPSHOT_KEY = "sbs_quota_snapshot_v1";
const TASKS_KEY = "sbs_quota_tasks_v1";

export function QuotaPage() {
  const [snapshot, setSnapshot] = useState<QuotaSnapshot>(() =>
    readStoredJson(SNAPSHOT_KEY, INITIAL_QUOTA_SNAPSHOT)
  );
  const [tasks, setTasks] = useState<PlannedTask[]>(() =>
    readStoredJson(TASKS_KEY, INITIAL_QUOTA_TASKS)
  );
  const [title, setTitle] = useState("");
  const [complexity, setComplexity] = useState<TaskComplexity>("multi_file");
  const [hours, setHours] = useState(2);
  const [formError, setFormError] = useState<string | null>(null);

  const projection = useMemo(() => computeBurnDown(snapshot, tasks), [snapshot, tasks]);
  const policies = useMemo(() => evaluateQuotaPolicies(snapshot), [snapshot]);

  const updateSnapshot = (patch: Partial<QuotaSnapshot>) => {
    setSnapshot((prev) => {
      const next = { ...prev, ...patch };
      writeStoredJson(SNAPSHOT_KEY, next);
      return next;
    });
  };

  const addTask = (event: FormEvent) => {
    event.preventDefault();
    const clean = title.trim();
    if (!clean) {
      setFormError("Enter a concrete build task before adding it.");
      return;
    }
    setFormError(null);
    const created: PlannedTask = {
      id: `qt-${Date.now()}`,
      title: clean,
      complexity,
      estimatedHours: Math.max(0.5, Math.min(8, Number(hours) || 1)),
      priority: complexity === "full_audit" ? "high" : "medium",
      done: false,
    };
    setTasks((prev) => {
      const next = [created, ...prev];
      writeStoredJson(TASKS_KEY, next);
      return next;
    });
    setTitle("");
  };

  const toggleTask = (id: string) => {
    setTasks((prev) => {
      const next = prev.map((t) => (t.id === id ? { ...t, done: !t.done } : t));
      writeStoredJson(TASKS_KEY, next);
      return next;
    });
  };

  const removeTask = (id: string) => {
    setTasks((prev) => {
      const next = prev.filter((t) => t.id !== id);
      writeStoredJson(TASKS_KEY, next);
      return next;
    });
  };

  const utilizationPct =
    snapshot.weeklyRemainingPct === 0
      ? 100
      : Math.min(100, Math.round((projection.plannedWeeklyCostPct / snapshot.weeklyRemainingPct) * 100));

  return (
    <div className="stack-v">
      <header className="page-head">
        <div>
          <p className="eyebrow">Module 02 · Limit UX Redesign</p>
          <h1 className="page-title">AI Quota Burn-Down OS</h1>
          <p className="page-lead">
            Replaces opaque dual 5h + weekly hard caps with expiring-budget pacing, task-tier routing, and transparent policy alternatives.
            Seeded with the real snapshot: 92% weekly left, 16h 50m to reset, 100% 5h burst window.
          </p>
        </div>
        <span
          className={
            projection.status === "exceeds"
              ? "tag tag-err"
              : projection.status === "underutilized"
                ? "tag tag-warn"
                : "tag tag-ok"
          }
        >
          Status: {projection.status}
        </span>
      </header>

      <section className="kpi-strip" aria-label="Quota pacing KPIs">
        <article className="kpi-card">
          <p className="kpi-label">Hourly Burn Target</p>
          <p className="kpi-value">{projection.hourlyBurnTargetPct}%/h</p>
          <p className="kpi-note tabular">Across {projection.burstCyclesAvailable} burst windows</p>
        </article>
        <article className="kpi-card">
          <p className="kpi-label">Safe 5h Chunk</p>
          <p className="kpi-value">{projection.safeBurstChunkPct}%</p>
          <p className="kpi-note">Avoids hitting burst ceiling early</p>
        </article>
        <article className="kpi-card">
          <p className="kpi-label">Planned Consumption</p>
          <p className="kpi-value">{projection.plannedWeeklyCostPct}%</p>
          <p className="kpi-note tabular">
            {projection.overBudgetPct > 0
              ? `Over by ${projection.overBudgetPct}%`
              : `${projection.projectedRemainingPct}% unallocated`}
          </p>
        </article>
        <article className="kpi-card">
          <p className="kpi-label">Idle Expiry Risk</p>
          <p className="kpi-value">{projection.wastedIfIdlePct}%</p>
          <p className="kpi-note">Lost at reset under no-rollover</p>
        </article>
      </section>

      <div className="grid-asym">
        <section className="sheet stack-v" aria-label="Burn-down planner">
          <div className="section-head">
            <div>
              <h2 className="section-title">Active Build Queue &amp; Tier Router</h2>
              <p className="section-sub">
                Match task complexity to the right model tier before spending weekly headroom.
              </p>
            </div>
            <span className="mono tabular" style={{ fontSize: 12 }}>{utilizationPct}% allocated</span>
          </div>

          <div className="meter" aria-label="Weekly allocation coverage">
            <div
              className={`meter-fill ${projection.status === "exceeds" ? "err" : projection.status === "underutilized" ? "warn" : "ok"}`}
              style={{ width: `${utilizationPct}%` }}
            />
          </div>

          <form onSubmit={addTask} className="form-grid" style={{ alignItems: "end" }}>
            <label className="field" style={{ gridColumn: "1 / -1" }}>
              <span className="field-label">New task to schedule before reset</span>
              <input
                className="input"
                placeholder="e.g., Add integration tests for checkout webhook retry flow"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-label">Complexity tier</span>
              <select
                className="select"
                value={complexity}
                onChange={(e) => setComplexity(e.target.value as TaskComplexity)}
              >
                <option value="lookup">Quick lookup / Q&amp;A</option>
                <option value="single_edit">Focused single-file fix</option>
                <option value="multi_file">Multi-file feature build</option>
                <option value="full_audit">End-to-end audit + hardening</option>
              </select>
            </label>
            <div style={{ display: "flex", gap: 8, alignItems: "end" }}>
              <label className="field" style={{ flex: 1 }}>
                <span className="field-label">Est. hours</span>
                <input
                  type="number"
                  step={0.5}
                  min={0.5}
                  max={8}
                  className="input tabular"
                  value={hours}
                  onChange={(e) => setHours(Number(e.target.value))}
                />
              </label>
              <button type="submit" className="btn btn-primary">
                <Plus size={14} aria-hidden="true" />
                Add
              </button>
            </div>
          </form>

          {formError && <p style={{ margin: 0, fontSize: 12, color: "var(--err)" }}>{formError}</p>}

          {projection.routedTasks.length === 0 ? (
            <div className="empty-state">No planned tasks yet. Add tasks to allocate remaining quota.</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Done</th>
                    <th>Task</th>
                    <th>Recommended Tier</th>
                    <th>Weekly Est.</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {projection.routedTasks.map((task) => (
                    <tr key={task.id} style={{ opacity: task.done ? 0.6 : 1 }}>
                      <td>
                        <input
                          type="checkbox"
                          checked={task.done}
                          aria-label={`Mark ${task.title} complete`}
                          onChange={() => toggleTask(task.id)}
                        />
                      </td>
                      <td>
                        <strong style={{ textDecoration: task.done ? "line-through" : "none" }}>
                          {task.title}
                        </strong>
                        <div style={{ fontSize: 11, color: "var(--ink-muted)" }}>
                          {getTaskLabel(task.complexity)} · {task.estimatedHours}h · {task.rationale}
                        </div>
                      </td>
                      <td>
                        <span
                          className={
                            task.recommendedTier === "deep"
                              ? "tag tag-accent"
                              : task.recommendedTier === "balanced"
                                ? "tag tag-ok"
                                : "tag"
                          }
                        >
                          {task.recommendedTier}
                        </span>
                      </td>
                      <td className="mono tabular">{task.estimatedWeeklyCostPct}%</td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-sm"
                          aria-label={`Delete ${task.title}`}
                          onClick={() => removeTask(task.id)}
                        >
                          <Trash2 size={13} aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <aside className="sheet stack-v" aria-label="Window sliders">
          <h2 className="section-title">Current Window State</h2>
          <label className="field">
            <span className="field-label">
              <span>Weekly Remaining</span>
              <span className="mono tabular">{snapshot.weeklyRemainingPct}%</span>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={snapshot.weeklyRemainingPct}
              onChange={(e) => updateSnapshot({ weeklyRemainingPct: Number(e.target.value) })}
            />
          </label>
          <label className="field">
            <span className="field-label">
              <span>Hours Until Weekly Reset</span>
              <span className="mono tabular">{snapshot.weeklyResetHours.toFixed(1)}h</span>
            </span>
            <input
              type="range"
              min={1}
              max={168}
              step={0.5}
              value={snapshot.weeklyResetHours}
              onChange={(e) => updateSnapshot({ weeklyResetHours: Number(e.target.value) })}
            />
          </label>
          <label className="field">
            <span className="field-label">
              <span>5h Burst Window Left</span>
              <span className="mono tabular">{snapshot.burstRemainingPct}%</span>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={snapshot.burstRemainingPct}
              onChange={(e) => updateSnapshot({ burstRemainingPct: Number(e.target.value) })}
            />
          </label>

          <div className="callout">
            Use this calculator to pace work intentionally inside your existing plan allocation — never by bypassing limits.
          </div>
        </aside>
      </div>

      <section className="sheet" aria-label="Limit policy redesign comparison">
        <div className="section-head">
          <div>
            <h2 className="section-title">Metering Policy Alternatives</h2>
            <p className="section-sub">
              Product design comparison: replacing hard-cap dual timers with higher-clarity user systems.
            </p>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Policy Model</th>
                <th>Hard Lockout</th>
                <th>Waste Risk</th>
                <th>Predictability</th>
                <th>Est. Yield</th>
                <th>Tradeoff</th>
              </tr>
            </thead>
            <tbody>
              {policies.map((p) => (
                <tr key={p.id}>
                  <td>
                    <strong>{p.name}</strong>
                    <div style={{ fontSize: 11, color: "var(--ink-muted)" }}>{p.tagline}</div>
                  </td>
                  <td>
                    <span className={p.hardLockout ? "tag tag-err" : "tag tag-ok"}>
                      {p.hardLockout ? "Yes" : "No"}
                    </span>
                  </td>
                  <td>
                    <span
                      className={
                        p.expiryWasteRisk === "high"
                          ? "tag tag-err"
                          : p.expiryWasteRisk === "medium"
                            ? "tag tag-warn"
                            : "tag tag-ok"
                      }
                    >
                      {p.expiryWasteRisk}
                    </span>
                  </td>
                  <td className="mono tabular">{p.predictabilityScore}/100</td>
                  <td className="mono tabular">{p.effectiveYieldPct}%</td>
                  <td>{p.tradeoff}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
