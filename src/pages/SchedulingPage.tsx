import { Download, RotateCcw, Search, Upload } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import {
  applyTriageAction,
  computeUrgencyScore,
  parseSchedulingCsv,
  serializeSchedulingCsv,
  simulateCapacityFunnel,
  summarizeQueue,
  type FunnelConfig,
  type PodOwner,
  type SchedulingRecord,
  type TriageAction,
} from "../engines/schedulingEngine";
import { downloadTextFile, readStoredJson, writeStoredJson } from "../lib/storage";

const STORAGE_KEY = "sbs_scheduling_records_v1";

const DEFAULT_FUNNEL: FunnelConfig = {
  dailyVolume: 500,
  internCount: 2,
  shiftMinutesPerIntern: 480,
  autoInstantRate: 0.45,
  autoNudgeRate: 0.2,
  voiceBlitzRate: 0.15,
  exceptionRecoveryRate: 0.05,
  targetSlaPct: 80,
};

function statusTagClass(state: SchedulingRecord["currentState"]): string {
  if (state === "SCHEDULED_SUCCESS") return "tag tag-ok";
  if (state === "ERR_NO_SLOTS" || state === "SLA_BREACHED_UNRESPONSIVE" || state === "CANDIDATE_DECLINED") {
    return "tag tag-err";
  }
  if (state === "CALLBACK_SET" || state === "INBOUND_QUERY") return "tag tag-warn";
  return "tag tag-accent";
}

export function SchedulingPage() {
  const [records, setRecords] = useState<SchedulingRecord[]>(() =>
    readStoredJson<SchedulingRecord[]>(STORAGE_KEY, [])
  );
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [csvWarnings, setCsvWarnings] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [ownerFilter, setOwnerFilter] = useState<"ALL" | PodOwner>("ALL");
  const [slaFilter, setSlaFilter] = useState<"ACTIVE" | "ALL" | "MET_SLA" | "BREACHED">("ACTIVE");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [funnel, setFunnel] = useState<FunnelConfig>(DEFAULT_FUNNEL);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const searchRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const loadSampleDataset = async (force = false) => {
    if (!force && records.length > 0) return;
    setLoading(true);
    setLoadError(null);
    setCsvWarnings([]);
    try {
      const response = await fetch("./data/sample-scheduling-500.csv");
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} loading sample dataset.`);
      }
      const text = await response.text();
      const parsed = parseSchedulingCsv(text);
      if (parsed.records.length === 0) {
        throw new Error(parsed.errors[0] ?? "Sample CSV contained no valid rows.");
      }
      setRecords(parsed.records);
      setCsvWarnings(parsed.errors);
      writeStoredJson(STORAGE_KEY, parsed.records);
      const firstActive = parsed.records.find((r) => r.slaStatus === "IN_PROGRESS");
      setSelectedId(firstActive?.requestId ?? parsed.records[0].requestId);
      setStatusNotice(`Loaded ${parsed.records.length} requests from sample-scheduling-500.csv.`);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to load scheduling CSV.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (records.length === 0) {
      void loadSampleDataset(true);
    } else if (!selectedId) {
      setSelectedId(records.find((r) => r.slaStatus === "IN_PROGRESS")?.requestId ?? records[0]?.requestId ?? null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const summary = useMemo(() => summarizeQueue(records), [records]);
  const sim = useMemo(() => simulateCapacityFunnel(funnel), [funnel]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...records]
      .filter((r) => {
        if (ownerFilter !== "ALL" && r.owner !== ownerFilter) return false;
        if (slaFilter === "ACTIVE" && r.slaStatus !== "IN_PROGRESS") return false;
        if (slaFilter === "MET_SLA" && r.slaStatus !== "MET_SLA") return false;
        if (slaFilter === "BREACHED" && r.slaStatus !== "BREACHED") return false;
        if (!q) return true;
        return (
          r.requestId.toLowerCase().includes(q) ||
          r.companyName.toLowerCase().includes(q) ||
          r.candidateName.toLowerCase().includes(q) ||
          r.role.toLowerCase().includes(q) ||
          r.currentState.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => computeUrgencyScore(b) - computeUrgencyScore(a));
  }, [records, search, ownerFilter, slaFilter]);

  const visibleRows = filtered.slice(0, 60);
  const selectedRecord = useMemo(
    () => records.find((r) => r.requestId === selectedId) ?? visibleRows[0] ?? null,
    [records, selectedId, visibleRows]
  );

  const performTriage = (recordId: string, action: TriageAction) => {
    setRecords((prev) => {
      const next = prev.map((r) => (r.requestId === recordId ? applyTriageAction(r, action) : r));
      writeStoredJson(STORAGE_KEY, next);
      return next;
    });
    setStatusNotice(`Applied ${action} to ${recordId}.`);
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT";
      if (event.key === "/" && !typing) {
        event.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (typing || visibleRows.length === 0) return;

      const idx = visibleRows.findIndex((r) => r.requestId === selectedRecord?.requestId);
      if (event.key === "j") {
        event.preventDefault();
        const next = visibleRows[Math.min(visibleRows.length - 1, idx + 1)];
        if (next) setSelectedId(next.requestId);
      } else if (event.key === "k") {
        event.preventDefault();
        const prev = visibleRows[Math.max(0, idx - 1)];
        if (prev) setSelectedId(prev.requestId);
      } else if (selectedRecord && event.key === "b") {
        performTriage(selectedRecord.requestId, "BOOK_LIVE");
      } else if (selectedRecord && event.key === "e") {
        performTriage(selectedRecord.requestId, "ESCALATE_SHYAM");
      } else if (selectedRecord && event.key === "c") {
        performTriage(selectedRecord.requestId, "CALLBACK");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [visibleRows, selectedRecord]);

  const handleImportCsv = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseSchedulingCsv(text);
      if (parsed.records.length === 0) {
        setLoadError(parsed.errors.join(" ") || "No valid records found in uploaded CSV.");
        return;
      }
      setLoadError(null);
      setCsvWarnings(parsed.errors);
      setRecords(parsed.records);
      writeStoredJson(STORAGE_KEY, parsed.records);
      setSelectedId(parsed.records[0].requestId);
      setStatusNotice(`Imported ${parsed.records.length} rows from ${file.name}.`);
    } catch {
      setLoadError("Could not read the selected CSV file.");
    }
  };

  const handleExportCsv = () => {
    const csv = serializeSchedulingCsv(filtered);
    downloadTextFile("scheduling-queue-export.csv", csv, "text/csv;charset=utf-8");
    setStatusNotice(`Exported ${filtered.length} filtered rows.`);
  };

  return (
    <div className="stack-v">
      <header className="page-head">
        <div>
          <p className="eyebrow">Module 01 · Deterministic Dispatch Operations</p>
          <h1 className="page-title">Weekday Scheduling &amp; Ops Command</h1>
          <p className="page-lead">
            Automated omnichannel intake paired with functional pod triage (Ram for voice conversion, Shyam for slot exceptions).
            Use <span className="kbd">j</span>/<span className="kbd">k</span> to step, <span className="kbd">b</span> to book,{" "}
            <span className="kbd">e</span> to escalate, <span className="kbd">c</span> callback, <span className="kbd">/</span> search.
          </p>
        </div>
        <div className="row-actions">
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            hidden
            onChange={handleImportCsv}
          />
          <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
            <Upload size={14} aria-hidden="true" />
            Import CSV
          </button>
          <button type="button" className="btn" onClick={handleExportCsv} disabled={filtered.length === 0}>
            <Download size={14} aria-hidden="true" />
            Export Filtered
          </button>
          <button type="button" className="btn" onClick={() => void loadSampleDataset(true)}>
            <RotateCcw size={14} aria-hidden="true" />
            Reset 500 Sample
          </button>
        </div>
      </header>

      {loadError && (
        <div className="callout callout-err" role="alert">
          <strong>Dataset error:</strong> {loadError}{" "}
          <button type="button" className="btn btn-sm" onClick={() => void loadSampleDataset(true)}>
            Retry
          </button>
        </div>
      )}

      {csvWarnings.length > 0 && (
        <div className="callout callout-warn" role="status">
          <strong>CSV validation warnings ({csvWarnings.length}):</strong>{" "}
          {csvWarnings.slice(0, 3).join(" · ")}
        </div>
      )}

      {statusNotice && !loadError && (
        <div className="callout" role="status">
          {statusNotice}
        </div>
      )}

      <section className="kpi-strip" aria-label="Queue metrics">
        <article className="kpi-card">
          <p className="kpi-label">24h SLA Conversion</p>
          <p className="kpi-value">{summary.slaRatePct}%</p>
          <p className="kpi-note tabular">{summary.scheduled} / {summary.total} scheduled</p>
        </article>
        <article className="kpi-card">
          <p className="kpi-label">Active Escalations</p>
          <p className="kpi-value">{summary.inProgress}</p>
          <p className="kpi-note tabular">Ram {summary.activeByOwner.RAM} · Shyam {summary.activeByOwner.SHYAM}</p>
        </article>
        <article className="kpi-card">
          <p className="kpi-label">Blocked Calendars</p>
          <p className="kpi-value">{summary.blockedCalendars}</p>
          <p className="kpi-note tabular">Breached total: {summary.breached}</p>
        </article>
        <article className="kpi-card">
          <p className="kpi-label">Avg Turnaround</p>
          <p className="kpi-value">{summary.avgTurnaroundHours}h</p>
          <p className="kpi-note">Across booked rows</p>
        </article>
      </section>

      <section className="sheet" aria-label="Capacity physics simulator">
        <div className="section-head">
          <div>
            <h2 className="section-title">Capacity Physics Simulator</h2>
            <p className="section-sub">
              Model when manual execution collapses versus automated dispatch + exception routing.
            </p>
          </div>
          <span className={sim.meetsTarget ? "tag tag-ok" : "tag tag-err"}>
            Projected SLA {sim.projectedSlaPct}% ({sim.meetsTarget ? "Meets target" : "Below 80%"})
          </span>
        </div>

        <div className="grid-asym">
          <div className="form-grid">
            <label className="field">
              <span className="field-label">
                <span>Daily Volume</span>
                <span className="mono tabular">{funnel.dailyVolume}</span>
              </span>
              <input
                type="range"
                min={100}
                max={1200}
                step={50}
                value={funnel.dailyVolume}
                onChange={(e) => setFunnel({ ...funnel, dailyVolume: Number(e.target.value) })}
              />
            </label>
            <label className="field">
              <span className="field-label">
                <span>Ops Interns</span>
                <span className="mono tabular">{funnel.internCount}</span>
              </span>
              <input
                type="range"
                min={1}
                max={8}
                step={1}
                value={funnel.internCount}
                onChange={(e) => setFunnel({ ...funnel, internCount: Number(e.target.value) })}
              />
            </label>
            <label className="field">
              <span className="field-label">
                <span>Auto Instant Blast</span>
                <span className="mono tabular">{Math.round(funnel.autoInstantRate * 100)}%</span>
              </span>
              <input
                type="range"
                min={0.1}
                max={0.7}
                step={0.05}
                value={funnel.autoInstantRate}
                onChange={(e) => setFunnel({ ...funnel, autoInstantRate: Number(e.target.value) })}
              />
            </label>
            <label className="field">
              <span className="field-label">
                <span>Auto Smart Nudge</span>
                <span className="mono tabular">{Math.round(funnel.autoNudgeRate * 100)}%</span>
              </span>
              <input
                type="range"
                min={0.05}
                max={0.4}
                step={0.05}
                value={funnel.autoNudgeRate}
                onChange={(e) => setFunnel({ ...funnel, autoNudgeRate: Number(e.target.value) })}
              />
            </label>
          </div>

          <div className="stack-v" style={{ gap: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
              <span>100% Manual capacity</span>
              <strong className="mono tabular">{sim.minutesPerRequestIfManual} min/req</strong>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
              <span>Escalated tickets to pods</span>
              <strong className="mono tabular">{sim.humanEscalationCount} tickets</strong>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
              <span>Focused time per escalation</span>
              <strong
                className="mono tabular"
                style={{ color: sim.overloadWarning ? "var(--err)" : "var(--ok)" }}
              >
                {sim.minutesPerEscalatedTicket} min/ticket
              </strong>
            </div>
            <div className="meter" aria-label="Projected SLA progress">
              <div
                className={`meter-fill ${sim.meetsTarget ? "ok" : "err"}`}
                style={{ width: `${Math.min(100, sim.projectedSlaPct)}%` }}
              />
            </div>
            {sim.overloadWarning && (
              <p style={{ margin: 0, fontSize: 12, color: "var(--err)" }}>
                Overload warning: under 4.5 min per escalated ticket. Add automation or intern capacity.
              </p>
            )}
          </div>
        </div>
      </section>

      <div className="grid-asym">
        <section aria-label="Dispatch queue">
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
                ref={searchRef}
                className="input"
                style={{ paddingLeft: 30 }}
                placeholder="Search ID, company, candidate, role (/)"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select
              className="select"
              style={{ width: "auto" }}
              aria-label="Filter by pod owner"
              value={ownerFilter}
              onChange={(e) => setOwnerFilter(e.target.value as "ALL" | PodOwner)}
            >
              <option value="ALL">All pods</option>
              <option value="RAM">Ram (Voice)</option>
              <option value="SHYAM">Shyam (Exceptions)</option>
              <option value="AUTO">Auto</option>
            </select>
            <select
              className="select"
              style={{ width: "auto" }}
              aria-label="Filter by SLA status"
              value={slaFilter}
              onChange={(e) =>
                setSlaFilter(e.target.value as "ACTIVE" | "ALL" | "MET_SLA" | "BREACHED")
              }
            >
              <option value="ACTIVE">Active queue ({summary.inProgress})</option>
              <option value="BREACHED">Breached ({summary.breached})</option>
              <option value="MET_SLA">Met SLA ({summary.scheduled})</option>
              <option value="ALL">All rows ({summary.total})</option>
            </select>
          </div>

          {loading ? (
            <div className="sheet stack-v">
              <div className="skeleton" style={{ width: "70%" }} />
              <div className="skeleton" />
              <div className="skeleton" />
              <div className="skeleton" style={{ width: "85%" }} />
            </div>
          ) : visibleRows.length === 0 ? (
            <div className="empty-state">
              <p style={{ margin: "0 0 10px" }}>No requests match the current filter.</p>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setSearch("");
                  setOwnerFilter("ALL");
                  setSlaFilter("ALL");
                }}
              >
                Clear filters
              </button>
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Candidate / Role</th>
                    <th>Company</th>
                    <th>State</th>
                    <th>Owner</th>
                    <th>Urg.</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map((row) => {
                    const isSelected = selectedRecord?.requestId === row.requestId;
                    return (
                      <tr
                        key={row.requestId}
                        className={`is-clickable ${isSelected ? "is-selected" : ""}`}
                        onClick={() => setSelectedId(row.requestId)}
                      >
                        <td className="mono tabular">{row.requestId}</td>
                        <td>
                          <strong>{row.candidateName}</strong>
                          <div style={{ fontSize: 11, color: "var(--ink-muted)" }}>{row.role}</div>
                        </td>
                        <td>{row.companyName}</td>
                        <td>
                          <span className={statusTagClass(row.currentState)}>{row.currentState}</span>
                        </td>
                        <td className="mono">{row.owner}</td>
                        <td className="mono tabular">{computeUrgencyScore(row)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {filtered.length > 60 && (
            <p style={{ fontSize: 12, color: "var(--ink-muted)", marginTop: 8 }}>
              Showing top 60 of {filtered.length} matching rows sorted by urgency. Export CSV for full filtered set.
            </p>
          )}
        </section>

        <aside className="sheet stack-v" aria-label="Selected ticket triage panel">
          {!selectedRecord ? (
            <div className="empty-state">Select a ticket to execute its state transition.</div>
          ) : (
            <>
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <span className="mono" style={{ fontWeight: 600 }}>{selectedRecord.requestId}</span>
                  <span className={statusTagClass(selectedRecord.currentState)}>
                    {selectedRecord.currentState}
                  </span>
                </div>
                <h2 className="section-title" style={{ marginTop: 8 }}>{selectedRecord.candidateName}</h2>
                <p className="section-sub">
                  {selectedRecord.role} · {selectedRecord.companyName}
                </p>
              </div>

              <div className="stack-v" style={{ gap: 6, fontSize: 12 }}>
                <div><strong>Owner:</strong> <span className="mono">{selectedRecord.owner}</span></div>
                <div><strong>Calendar:</strong> <span className="mono">{selectedRecord.calendlySlotStatus}</span></div>
                <div><strong>Call Attempts:</strong> <span className="mono tabular">{selectedRecord.callAttemptsCount}</span></div>
                <div><strong>Last Action:</strong> <span className="mono">{selectedRecord.lastActionType}</span></div>
                <div className="callout">{selectedRecord.quickActionNotes || "No operator notes logged."}</div>
              </div>

              <div className="row-actions">
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => performTriage(selectedRecord.requestId, "BOOK_LIVE")}
                >
                  Book Live (b)
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => performTriage(selectedRecord.requestId, "CALLBACK")}
                >
                  Callback (c)
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => performTriage(selectedRecord.requestId, "NO_ANSWER")}
                >
                  No Answer
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => performTriage(selectedRecord.requestId, "ESCALATE_SHYAM")}
                >
                  Escalate (e)
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => performTriage(selectedRecord.requestId, "RESTORE_SLOTS")}
                >
                  Restore Slots
                </button>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => performTriage(selectedRecord.requestId, "DECLINE")}
                >
                  Decline
                </button>
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
