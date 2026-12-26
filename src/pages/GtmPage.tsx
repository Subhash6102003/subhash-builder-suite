import { Copy, Download, Plus, Trash2, X } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { INITIAL_GTM_ACCOUNTS, INITIAL_GTM_SEQUENCE } from "../data/seedData";
import {
  compileSequenceStep,
  exportAccountsCsv,
  scoreIcp,
  summarizeGtmPipeline,
  type FundingStage,
  type GtmAccount,
  type PipelineStage,
  type SequenceStep,
} from "../engines/gtmEngine";
import { downloadTextFile, readStoredJson, writeStoredJson } from "../lib/storage";

const ACCOUNTS_KEY = "sbs_gtm_accounts_v1";
const SEQUENCE_KEY = "sbs_gtm_sequence_v1";
const PIPELINE_STAGES: PipelineStage[] = ["New", "Queued", "Sent", "Replied", "Booked", "Closed"];
const FUNDING_STAGES: FundingStage[] = ["Bootstrapped", "Pre-Seed", "Seed", "Series A", "Series B+"];

const BLANK_ACCOUNT: Omit<GtmAccount, "id"> = {
  company: "",
  domain: "",
  founderName: "",
  roleTitle: "Founder & CEO",
  stage: "Seed",
  arrBandUsdK: 600,
  hiringVelocity: 6,
  signalScore: 7,
  techFitScore: 7,
  signalSummary: "",
  pipelineStage: "New",
  notes: "",
  lastTouchDate: new Date().toISOString().slice(0, 10),
};

export function GtmPage() {
  const [accounts, setAccounts] = useState<GtmAccount[]>(() =>
    readStoredJson(ACCOUNTS_KEY, INITIAL_GTM_ACCOUNTS)
  );
  const [sequence, setSequence] = useState<SequenceStep[]>(() =>
    readStoredJson(SEQUENCE_KEY, INITIAL_GTM_SEQUENCE)
  );
  const [selectedId, setSelectedId] = useState<string>(INITIAL_GTM_ACCOUNTS[0].id);
  const [activeStepId, setActiveStepId] = useState<string>(INITIAL_GTM_SEQUENCE[0].id);
  const [stageFilter, setStageFilter] = useState<"ALL" | PipelineStage>("ALL");
  const [modalOpen, setModalOpen] = useState(false);
  const [draft, setDraft] = useState(BLANK_ACCOUNT);
  const [formError, setFormError] = useState<string | null>(null);
  const [copyNotice, setCopyNotice] = useState<string | null>(null);

  const metrics = useMemo(() => summarizeGtmPipeline(accounts), [accounts]);

  const filtered = useMemo(
    () =>
      [...accounts]
        .filter((a) => stageFilter === "ALL" || a.pipelineStage === stageFilter)
        .sort((a, b) => scoreIcp(b).total - scoreIcp(a).total),
    [accounts, stageFilter]
  );

  const selectedAccount = accounts.find((a) => a.id === selectedId) ?? filtered[0] ?? accounts[0] ?? null;
  const activeStep = sequence.find((s) => s.id === activeStepId) ?? sequence[0];

  const compiled = useMemo(
    () => (selectedAccount && activeStep ? compileSequenceStep(activeStep, selectedAccount) : null),
    [selectedAccount, activeStep]
  );

  const updateStage = (id: string, pipelineStage: PipelineStage) => {
    setAccounts((prev) => {
      const next = prev.map((a) =>
        a.id === id ? { ...a, pipelineStage, lastTouchDate: new Date().toISOString().slice(0, 10) } : a
      );
      writeStoredJson(ACCOUNTS_KEY, next);
      return next;
    });
  };

  const deleteAccount = (id: string) => {
    setAccounts((prev) => {
      const next = prev.filter((a) => a.id !== id);
      writeStoredJson(ACCOUNTS_KEY, next);
      return next;
    });
  };

  const updateStep = (patch: Partial<SequenceStep>) => {
    if (!activeStep) return;
    setSequence((prev) => {
      const next = prev.map((s) => (s.id === activeStep.id ? { ...s, ...patch } : s));
      writeStoredJson(SEQUENCE_KEY, next);
      return next;
    });
  };

  const handleAddAccount = (event: FormEvent) => {
    event.preventDefault();
    if (!draft.company.trim() || !draft.founderName.trim() || !draft.signalSummary.trim()) {
      setFormError("Company, founder name, and trigger signal are required.");
      return;
    }
    const created: GtmAccount = {
      ...draft,
      id: `gtm-${Date.now()}`,
      company: draft.company.trim(),
      domain: draft.domain.trim() || "example.com",
      founderName: draft.founderName.trim(),
      signalSummary: draft.signalSummary.trim(),
    };
    setAccounts((prev) => {
      const next = [created, ...prev];
      writeStoredJson(ACCOUNTS_KEY, next);
      return next;
    });
    setSelectedId(created.id);
    setDraft(BLANK_ACCOUNT);
    setFormError(null);
    setModalOpen(false);
  };

  const copyCompiled = async () => {
    if (!compiled) return;
    const text = `Subject: ${compiled.subject}\n\n${compiled.body}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopyNotice("Copied compiled message to clipboard.");
    } catch {
      setCopyNotice("Clipboard permission unavailable — select and copy text directly from preview.");
    }
  };

  return (
    <div className="stack-v">
      <header className="page-head">
        <div>
          <p className="eyebrow">Module 03 · Outbound Pipeline &amp; Sequence Compiler</p>
          <h1 className="page-title">Founder GTM Outreach Workbench</h1>
          <p className="page-lead">
            Weighted ICP scoring, live <span className="mono">{"{{token}}"}</span> sequence interpolation, missing-field warnings, and spam-phrase hygiene checks.
          </p>
        </div>
        <div className="row-actions">
          <button
            type="button"
            className="btn"
            disabled={accounts.length === 0}
            onClick={() =>
              downloadTextFile("gtm-accounts.csv", exportAccountsCsv(accounts), "text/csv;charset=utf-8")
            }
          >
            <Download size={14} aria-hidden="true" />
            Export CSV
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setModalOpen(true)}>
            <Plus size={14} aria-hidden="true" />
            Add Account
          </button>
        </div>
      </header>

      <section className="kpi-strip" aria-label="Pipeline metrics">
        <article className="kpi-card">
          <p className="kpi-label">Target Accounts</p>
          <p className="kpi-value">{metrics.total}</p>
          <p className="kpi-note tabular">{metrics.highFitCount} Tier-A fit</p>
        </article>
        <article className="kpi-card">
          <p className="kpi-label">Avg ICP Score</p>
          <p className="kpi-value">{metrics.avgIcpScore}</p>
          <p className="kpi-note">Weighted out of 100</p>
        </article>
        <article className="kpi-card">
          <p className="kpi-label">Sent or Beyond</p>
          <p className="kpi-value">{metrics.sentOrBeyond}</p>
          <p className="kpi-note tabular">Replied/Booked: {metrics.repliedOrBooked}</p>
        </article>
        <article className="kpi-card">
          <p className="kpi-label">Reply Rate</p>
          <p className="kpi-value">{metrics.replyRatePct}%</p>
          <p className="kpi-note">Replied + Booked / Sent+</p>
        </article>
      </section>

      <div className="grid-asym">
        <section className="stack-v" aria-label="Accounts pipeline">
          <div className="toolbar">
            <select
              className="select"
              style={{ width: "auto" }}
              aria-label="Filter by pipeline stage"
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value as "ALL" | PipelineStage)}
            >
              <option value="ALL">All stages ({accounts.length})</option>
              {PIPELINE_STAGES.map((stage) => (
                <option key={stage} value={stage}>
                  {stage} ({metrics.stageCounts[stage]})
                </option>
              ))}
            </select>
          </div>

          {filtered.length === 0 ? (
            <div className="empty-state">No accounts in this stage. Add one or switch filter.</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Account</th>
                    <th>Contact</th>
                    <th>ICP</th>
                    <th>Stage</th>
                    <th>Remove</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((acc) => {
                    const icp = scoreIcp(acc);
                    const isSelected = selectedAccount?.id === acc.id;
                    return (
                      <tr
                        key={acc.id}
                        className={`is-clickable ${isSelected ? "is-selected" : ""}`}
                        onClick={() => setSelectedId(acc.id)}
                      >
                        <td>
                          <strong>{acc.company}</strong>
                          <div style={{ fontSize: 11, color: "var(--ink-muted)" }}>
                            {acc.stage} · {acc.domain}
                          </div>
                        </td>
                        <td>
                          {acc.founderName}
                          <div style={{ fontSize: 11, color: "var(--ink-muted)" }}>{acc.roleTitle}</div>
                        </td>
                        <td>
                          <span className={icp.tier === "A" ? "tag tag-ok" : icp.tier === "B" ? "tag tag-accent" : "tag"}>
                            {icp.tier} · {icp.total}
                          </span>
                        </td>
                        <td onClick={(e) => e.stopPropagation()}>
                          <select
                            className="select"
                            aria-label={`Pipeline stage for ${acc.company}`}
                            value={acc.pipelineStage}
                            onChange={(e) => updateStage(acc.id, e.target.value as PipelineStage)}
                          >
                            {PIPELINE_STAGES.map((stage) => (
                              <option key={stage} value={stage}>
                                {stage}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            aria-label={`Delete ${acc.company}`}
                            onClick={() => deleteAccount(acc.id)}
                          >
                            <Trash2 size={13} aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <aside className="sheet stack-v" aria-label="Sequence compiler and preview">
          <div className="section-head">
            <h2 className="section-title">Sequence Compiler</h2>
            <div className="row-actions">
              {sequence.map((step) => (
                <button
                  key={step.id}
                  type="button"
                  className={step.id === activeStep?.id ? "btn btn-primary btn-sm" : "btn btn-sm"}
                  onClick={() => setActiveStepId(step.id)}
                >
                  Day {step.dayOffset}
                </button>
              ))}
            </div>
          </div>

          {activeStep && (
            <div className="stack-v" style={{ gap: 10 }}>
              <label className="field">
                <span className="field-label">Subject template</span>
                <input
                  className="input mono"
                  style={{ fontSize: 12 }}
                  value={activeStep.subject}
                  onChange={(e) => updateStep({ subject: e.target.value })}
                />
              </label>
              <label className="field">
                <span className="field-label">
                  <span>Body template</span>
                  <span className="mono" style={{ fontSize: 11, fontWeight: 400 }}>
                    {"{{firstName}}, {{company}}, {{signalSummary}}"}
                  </span>
                </span>
                <textarea
                  className="textarea mono"
                  style={{ fontSize: 12 }}
                  value={activeStep.body}
                  onChange={(e) => updateStep({ body: e.target.value })}
                />
              </label>
            </div>
          )}

          {compiled && selectedAccount && (
            <div className="stack-v" style={{ gap: 10, paddingTop: 10, borderTop: "1px solid var(--border)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <strong style={{ fontSize: 13 }}>Preview for {selectedAccount.company}</strong>
                <button type="button" className="btn btn-sm" onClick={() => void copyCompiled()}>
                  <Copy size={13} aria-hidden="true" />
                  Copy
                </button>
              </div>
              <div className="row-actions">
                <span className={compiled.withinWordLimit ? "tag tag-ok" : "tag tag-warn"}>
                  {compiled.wordCount} / {activeStep?.recommendedMaxWords} words
                </span>
                {compiled.missingTokens.length > 0 && (
                  <span className="tag tag-err">
                    Missing: {compiled.missingTokens.join(", ")}
                  </span>
                )}
                {compiled.flaggedPhrases.length > 0 && (
                  <span className="tag tag-warn">
                    Fluff: {compiled.flaggedPhrases.join(", ")}
                  </span>
                )}
              </div>
              <div className="callout" style={{ whiteSpace: "pre-wrap" }}>
                <strong>Subject:</strong> {compiled.subject}
                {"\n\n"}
                {compiled.body}
              </div>
              {copyNotice && <div style={{ fontSize: 12, color: "var(--ink-muted)" }}>{copyNotice}</div>}
            </div>
          )}
        </aside>
      </div>

      {modalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="add-gtm-title">
          <form className="modal-card stack-v" onSubmit={handleAddAccount}>
            <div className="section-head" style={{ marginBottom: 0 }}>
              <h2 className="section-title" id="add-gtm-title">Add Target Account</h2>
              <button type="button" className="btn btn-sm" onClick={() => setModalOpen(false)} aria-label="Close modal">
                <X size={14} aria-hidden="true" />
              </button>
            </div>
            <div className="form-grid">
              <label className="field">
                <span className="field-label">Company *</span>
                <input
                  className="input"
                  value={draft.company}
                  onChange={(e) => setDraft({ ...draft, company: e.target.value })}
                />
              </label>
              <label className="field">
                <span className="field-label">Domain</span>
                <input
                  className="input"
                  placeholder="company.io"
                  value={draft.domain}
                  onChange={(e) => setDraft({ ...draft, domain: e.target.value })}
                />
              </label>
              <label className="field">
                <span className="field-label">Founder / Contact *</span>
                <input
                  className="input"
                  value={draft.founderName}
                  onChange={(e) => setDraft({ ...draft, founderName: e.target.value })}
                />
              </label>
              <label className="field">
                <span className="field-label">Funding Stage</span>
                <select
                  className="select"
                  value={draft.stage}
                  onChange={(e) => setDraft({ ...draft, stage: e.target.value as FundingStage })}
                >
                  {FUNDING_STAGES.map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Signal Score (0–10)</span>
                <input
                  type="number"
                  min={0}
                  max={10}
                  className="input tabular"
                  value={draft.signalScore}
                  onChange={(e) => setDraft({ ...draft, signalScore: Number(e.target.value) })}
                />
              </label>
              <label className="field">
                <span className="field-label">Tech Fit (0–10)</span>
                <input
                  type="number"
                  min={0}
                  max={10}
                  className="input tabular"
                  value={draft.techFitScore}
                  onChange={(e) => setDraft({ ...draft, techFitScore: Number(e.target.value) })}
                />
              </label>
              <label className="field" style={{ gridColumn: "1 / -1" }}>
                <span className="field-label">Trigger Signal *</span>
                <input
                  className="input"
                  placeholder="e.g., hiring first ops lead after Series A"
                  value={draft.signalSummary}
                  onChange={(e) => setDraft({ ...draft, signalSummary: e.target.value })}
                />
              </label>
            </div>
            {formError && <p style={{ margin: 0, fontSize: 12, color: "var(--err)" }}>{formError}</p>}
            <div className="row-actions" style={{ justifyContent: "flex-end" }}>
              <button type="button" className="btn" onClick={() => setModalOpen(false)}>Cancel</button>
              <button type="submit" className="btn btn-primary">Save Account</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
