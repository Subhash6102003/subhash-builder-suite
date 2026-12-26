export type SchedulingState =
  | "SCHEDULED_SUCCESS"
  | "QUEUE_VOICE_RAM"
  | "INBOUND_QUERY"
  | "ERR_NO_SLOTS"
  | "SLA_BREACHED_UNRESPONSIVE"
  | "CANDIDATE_DECLINED"
  | "CALLBACK_SET"
  | "CALL_NO_ANSWER";

export type PodOwner = "AUTO" | "RAM" | "SHYAM";
export type SlotStatus = "OK_ACTIVE" | "SLOTS_RESTORED" | "ERR_NO_SLOTS" | "ERR_UNRESPONSIVE";
export type SlaStatus = "MET_SLA" | "BREACHED" | "IN_PROGRESS";

export interface SchedulingRecord {
  requestId: string;
  timestampIngested: string;
  slaDeadline: string;
  companyName: string;
  role: string;
  candidateName: string;
  candidatePhone: string;
  candidateEmail: string;
  calendlyUrl: string;
  calendlySlotStatus: SlotStatus;
  currentState: SchedulingState;
  owner: PodOwner;
  callAttemptsCount: number;
  lastActionType: string;
  turnaroundHours: number | null;
  slaStatus: SlaStatus;
  quickActionNotes: string;
}

export interface FunnelConfig {
  dailyVolume: number;
  internCount: number;
  shiftMinutesPerIntern: number;
  autoInstantRate: number; // 0..1
  autoNudgeRate: number; // 0..1 of total
  voiceBlitzRate: number; // 0..1 of total
  exceptionRecoveryRate: number; // 0..1 of total
  targetSlaPct: number; // e.g. 80
}

export interface FunnelSimulationResult {
  totalMinutes: number;
  minutesPerRequestIfManual: number;
  autoInstantCount: number;
  autoNudgeCount: number;
  humanEscalationCount: number;
  minutesPerEscalatedTicket: number;
  projectedScheduledCount: number;
  projectedSlaPct: number;
  projectedDropoutCount: number;
  meetsTarget: boolean;
  overloadWarning: boolean;
}

export interface QueueSummary {
  total: number;
  scheduled: number;
  inProgress: number;
  breached: number;
  declined: number;
  slaRatePct: number;
  avgTurnaroundHours: number;
  byOwner: Record<PodOwner, number>;
  activeByOwner: Record<PodOwner, number>;
  blockedCalendars: number;
  ramRecommendedNext: string | null;
  shyamRecommendedNext: string | null;
}

export type TriageAction = "BOOK_LIVE" | "CALLBACK" | "NO_ANSWER" | "ESCALATE_SHYAM" | "RESTORE_SLOTS" | "DECLINE";

export const ALLOWED_STATES: readonly SchedulingState[] = [
  "SCHEDULED_SUCCESS",
  "QUEUE_VOICE_RAM",
  "INBOUND_QUERY",
  "ERR_NO_SLOTS",
  "SLA_BREACHED_UNRESPONSIVE",
  "CANDIDATE_DECLINED",
  "CALLBACK_SET",
  "CALL_NO_ANSWER",
];

const EXPECTED_HEADERS = [
  "request_id",
  "timestamp_ingested",
  "sla_deadline",
  "company_name",
  "role",
  "candidate_name",
  "candidate_phone",
  "candidate_email",
  "calendly_url",
  "calendly_slot_status",
  "current_state",
  "owner",
  "call_attempts_count",
  "last_action_type",
  "turnaround_hours",
  "sla_status",
  "quick_action_notes",
] as const;

export function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      result.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

function escapeCsvCell(value: string | number | null): string {
  const str = value === null || value === undefined ? "" : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function normalizeState(raw: string): SchedulingState {
  const upper = raw.trim().toUpperCase();
  if ((ALLOWED_STATES as readonly string[]).includes(upper)) {
    return upper as SchedulingState;
  }
  return "INBOUND_QUERY";
}

function normalizeOwner(raw: string, state: SchedulingState): PodOwner {
  const upper = raw.trim().toUpperCase();
  if (upper === "AUTO" || upper === "RAM" || upper === "SHYAM") return upper;
  return routeOwnerForState(state);
}

function normalizeSlotStatus(raw: string): SlotStatus {
  const upper = raw.trim().toUpperCase();
  if (
    upper === "OK_ACTIVE" ||
    upper === "SLOTS_RESTORED" ||
    upper === "ERR_NO_SLOTS" ||
    upper === "ERR_UNRESPONSIVE"
  ) {
    return upper;
  }
  return "OK_ACTIVE";
}

function normalizeSlaStatus(raw: string, state: SchedulingState): SlaStatus {
  const upper = raw.trim().toUpperCase();
  if (upper === "MET_SLA" || upper === "BREACHED" || upper === "IN_PROGRESS") {
    return upper;
  }
  if (state === "SCHEDULED_SUCCESS") return "MET_SLA";
  if (state === "SLA_BREACHED_UNRESPONSIVE" || state === "CANDIDATE_DECLINED") return "BREACHED";
  return "IN_PROGRESS";
}

export function routeOwnerForState(state: SchedulingState): PodOwner {
  switch (state) {
    case "SCHEDULED_SUCCESS":
      return "AUTO";
    case "ERR_NO_SLOTS":
    case "INBOUND_QUERY":
    case "CANDIDATE_DECLINED":
      return "SHYAM";
    case "QUEUE_VOICE_RAM":
    case "CALLBACK_SET":
    case "CALL_NO_ANSWER":
    case "SLA_BREACHED_UNRESPONSIVE":
      return "RAM";
  }
}

export function parseSchedulingCsv(csvText: string): {
  records: SchedulingRecord[];
  errors: string[];
} {
  const trimmed = csvText.trim();
  if (!trimmed) {
    return { records: [], errors: ["CSV input is empty."] };
  }

  const lines = trimmed.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length < 2) {
    return { records: [], errors: ["CSV must include a header row and at least one data row."] };
  }

  const header = parseCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
  const required = ["request_id", "company_name", "candidate_name", "current_state"];
  const missing = required.filter((col) => !header.includes(col));
  if (missing.length > 0) {
    return {
      records: [],
      errors: [`Missing required columns: ${missing.join(", ")}`],
    };
  }

  const indexOf = (name: string) => header.indexOf(name);
  const errors: string[] = [];
  const records: SchedulingRecord[] = [];
  const seenIds = new Set<string>();

  for (let i = 1; i < lines.length; i += 1) {
    const cols = parseCsvLine(lines[i]);
    const get = (col: string) => {
      const idx = indexOf(col);
      return idx >= 0 ? (cols[idx] ?? "").trim() : "";
    };

    const requestId = get("request_id");
    if (!requestId) {
      errors.push(`Row ${i + 1}: missing request_id (skipped).`);
      continue;
    }
    if (seenIds.has(requestId)) {
      errors.push(`Row ${i + 1}: duplicate request_id ${requestId} (skipped).`);
      continue;
    }
    seenIds.add(requestId);

    const state = normalizeState(get("current_state"));
    const attemptsRaw = Number.parseInt(get("call_attempts_count") || "0", 10);
    const turnaroundRaw = get("turnaround_hours");
    const parsedTurnaround = turnaroundRaw === "" ? null : Number.parseFloat(turnaroundRaw);

    records.push({
      requestId,
      timestampIngested: get("timestamp_ingested") || "2026-11-09 09:00:00",
      slaDeadline: get("sla_deadline") || "2026-11-10 09:00:00",
      companyName: get("company_name") || "Unknown Company",
      role: get("role") || "Software Engineer",
      candidateName: get("candidate_name") || "Candidate",
      candidatePhone: get("candidate_phone"),
      candidateEmail: get("candidate_email"),
      calendlyUrl: get("calendly_url"),
      calendlySlotStatus: normalizeSlotStatus(get("calendly_slot_status")),
      currentState: state,
      owner: normalizeOwner(get("owner"), state),
      callAttemptsCount: Number.isFinite(attemptsRaw) && attemptsRaw >= 0 ? attemptsRaw : 0,
      lastActionType: get("last_action_type") || "INGESTED",
      turnaroundHours: parsedTurnaround !== null && Number.isFinite(parsedTurnaround) ? parsedTurnaround : null,
      slaStatus: normalizeSlaStatus(get("sla_status"), state),
      quickActionNotes: get("quick_action_notes"),
    });
  }

  return { records, errors };
}

export function serializeSchedulingCsv(records: SchedulingRecord[]): string {
  const rows = records.map((r) =>
    [
      r.requestId,
      r.timestampIngested,
      r.slaDeadline,
      r.companyName,
      r.role,
      r.candidateName,
      r.candidatePhone,
      r.candidateEmail,
      r.calendlyUrl,
      r.calendlySlotStatus,
      r.currentState,
      r.owner,
      r.callAttemptsCount,
      r.lastActionType,
      r.turnaroundHours ?? "",
      r.slaStatus,
      r.quickActionNotes,
    ]
      .map(escapeCsvCell)
      .join(",")
  );
  return [EXPECTED_HEADERS.join(","), ...rows].join("\n");
}

export function simulateCapacityFunnel(config: FunnelConfig): FunnelSimulationResult {
  const dailyVolume = Math.max(1, Math.round(config.dailyVolume));
  const internCount = Math.max(1, Math.round(config.internCount));
  const shiftMinutes = Math.max(60, Math.round(config.shiftMinutesPerIntern));
  const totalMinutes = internCount * shiftMinutes;

  const autoInstantRate = clamp(config.autoInstantRate, 0, 1);
  const autoNudgeRate = clamp(config.autoNudgeRate, 0, 1 - autoInstantRate);
  const voiceRate = clamp(config.voiceBlitzRate, 0, 1 - autoInstantRate - autoNudgeRate);
  const exceptionRate = clamp(
    config.exceptionRecoveryRate,
    0,
    1 - autoInstantRate - autoNudgeRate - voiceRate
  );

  const autoInstantCount = Math.round(dailyVolume * autoInstantRate);
  const autoNudgeCount = Math.round(dailyVolume * autoNudgeRate);
  const humanEscalationCount = Math.max(0, dailyVolume - autoInstantCount - autoNudgeCount);
  const projectedScheduledCount = Math.min(
    dailyVolume,
    autoInstantCount + autoNudgeCount + Math.round(dailyVolume * (voiceRate + exceptionRate))
  );
  const projectedDropoutCount = Math.max(0, dailyVolume - projectedScheduledCount);
  const projectedSlaPct = round1((projectedScheduledCount / dailyVolume) * 100);
  const minutesPerRequestIfManual = round2(totalMinutes / dailyVolume);
  const minutesPerEscalatedTicket =
    humanEscalationCount === 0 ? totalMinutes : round2(totalMinutes / humanEscalationCount);

  return {
    totalMinutes,
    minutesPerRequestIfManual,
    autoInstantCount,
    autoNudgeCount,
    humanEscalationCount,
    minutesPerEscalatedTicket,
    projectedScheduledCount,
    projectedSlaPct,
    projectedDropoutCount,
    meetsTarget: projectedSlaPct >= config.targetSlaPct,
    overloadWarning: humanEscalationCount > 0 && minutesPerEscalatedTicket < 4.5,
  };
}

export function applyTriageAction(
  record: SchedulingRecord,
  action: TriageAction,
  noteOverride?: string
): SchedulingRecord {
  const next = { ...record };

  switch (action) {
    case "BOOK_LIVE":
      next.currentState = "SCHEDULED_SUCCESS";
      next.slaStatus = "MET_SLA";
      next.lastActionType = "LIVE_BOOKED_POD";
      next.turnaroundHours = next.turnaroundHours ?? 6.5;
      next.quickActionNotes = noteOverride ?? "Booked live during operator triage.";
      return next;
    case "CALLBACK":
      next.currentState = "CALLBACK_SET";
      next.owner = "RAM";
      next.slaStatus = "IN_PROGRESS";
      next.lastActionType = "CALLBACK_SCHEDULED";
      next.quickActionNotes = noteOverride ?? "Callback requested for evening prime window.";
      return next;
    case "NO_ANSWER":
      next.currentState = "CALL_NO_ANSWER";
      next.owner = "RAM";
      next.callAttemptsCount = record.callAttemptsCount + 1;
      next.slaStatus = next.callAttemptsCount >= 3 ? "BREACHED" : "IN_PROGRESS";
      next.lastActionType = "SCRIPT_W_MISSED_CALL";
      next.quickActionNotes =
        noteOverride ?? `Missed call #${next.callAttemptsCount}. WhatsApp nudge queued (+4h snooze).`;
      return next;
    case "ESCALATE_SHYAM":
      next.currentState = "ERR_NO_SLOTS";
      next.owner = "SHYAM";
      next.calendlySlotStatus = "ERR_NO_SLOTS";
      next.slaStatus = "IN_PROGRESS";
      next.lastActionType = "ESCALATED_RECRUITER";
      next.quickActionNotes = noteOverride ?? "Escalated to Shyam for recruiter slot restoration.";
      return next;
    case "RESTORE_SLOTS":
      next.currentState = "QUEUE_VOICE_RAM";
      next.owner = "RAM";
      next.calendlySlotStatus = "SLOTS_RESTORED";
      next.slaStatus = "IN_PROGRESS";
      next.lastActionType = "SLOTS_RESTORED";
      next.quickActionNotes = noteOverride ?? "Fresh recruiter slots verified; routed back to Ram voice queue.";
      return next;
    case "DECLINE":
      next.currentState = "CANDIDATE_DECLINED";
      next.owner = "SHYAM";
      next.slaStatus = "BREACHED";
      next.lastActionType = "TERMINAL_DECLINE";
      next.quickActionNotes = noteOverride ?? "Candidate declined to proceed. Account manager notified.";
      return next;
  }
}

export function computeUrgencyScore(record: SchedulingRecord): number {
  if (record.currentState === "SCHEDULED_SUCCESS" || record.currentState === "CANDIDATE_DECLINED") {
    return 0;
  }
  let score = 40;
  if (record.currentState === "ERR_NO_SLOTS") score += 40;
  if (record.currentState === "SLA_BREACHED_UNRESPONSIVE") score += 50;
  if (record.currentState === "INBOUND_QUERY") score += 30;
  if (record.currentState === "CALLBACK_SET") score += 25;
  if (record.currentState === "QUEUE_VOICE_RAM") score += 20;
  if (record.calendlySlotStatus === "ERR_NO_SLOTS") score += 10;
  score += Math.min(20, record.callAttemptsCount * 6);
  return Math.min(100, score);
}

export function summarizeQueue(records: SchedulingRecord[]): QueueSummary {
  const byOwner: Record<PodOwner, number> = { AUTO: 0, RAM: 0, SHYAM: 0 };
  const activeByOwner: Record<PodOwner, number> = { AUTO: 0, RAM: 0, SHYAM: 0 };
  let scheduled = 0;
  let inProgress = 0;
  let breached = 0;
  let declined = 0;
  let blockedCalendars = 0;
  let turnaroundSum = 0;
  let turnaroundCount = 0;

  let ramTop: { id: string; score: number } | null = null;
  let shyamTop: { id: string; score: number } | null = null;

  for (const r of records) {
    byOwner[r.owner] += 1;
    if (r.slaStatus === "IN_PROGRESS") {
      inProgress += 1;
      activeByOwner[r.owner] += 1;
    } else if (r.slaStatus === "MET_SLA" || r.currentState === "SCHEDULED_SUCCESS") {
      scheduled += 1;
    } else if (r.slaStatus === "BREACHED") {
      breached += 1;
    }
    if (r.currentState === "CANDIDATE_DECLINED") declined += 1;
    if (r.calendlySlotStatus === "ERR_NO_SLOTS") blockedCalendars += 1;

    if (r.turnaroundHours !== null && Number.isFinite(r.turnaroundHours)) {
      turnaroundSum += r.turnaroundHours;
      turnaroundCount += 1;
    }

    const urgency = computeUrgencyScore(r);
    if (urgency > 0 && r.owner === "RAM" && (!ramTop || urgency > ramTop.score)) {
      ramTop = { id: r.requestId, score: urgency };
    }
    if (urgency > 0 && r.owner === "SHYAM" && (!shyamTop || urgency > shyamTop.score)) {
      shyamTop = { id: r.requestId, score: urgency };
    }
  }

  const total = records.length;
  return {
    total,
    scheduled,
    inProgress,
    breached,
    declined,
    slaRatePct: total === 0 ? 0 : round1((scheduled / total) * 100),
    avgTurnaroundHours: turnaroundCount === 0 ? 0 : round2(turnaroundSum / turnaroundCount),
    byOwner,
    activeByOwner,
    blockedCalendars,
    ramRecommendedNext: ramTop?.id ?? null,
    shyamRecommendedNext: shyamTop?.id ?? null,
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}
