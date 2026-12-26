export type TaskComplexity = "lookup" | "single_edit" | "multi_file" | "full_audit";
export type ModelTier = "fast" | "balanced" | "deep";
export type QuotaPolicyId = "hard_cap" | "soft_queue" | "rollover_pool" | "task_credits";

export interface QuotaSnapshot {
  weeklyRemainingPct: number; // 0..100
  weeklyResetHours: number; // > 0
  burstRemainingPct: number; // 5h window 0..100
  burstWindowHours: number; // default 5
}

export interface PlannedTask {
  id: string;
  title: string;
  complexity: TaskComplexity;
  estimatedHours: number;
  priority: "high" | "medium" | "low";
  done: boolean;
}

export interface RoutedTask extends PlannedTask {
  recommendedTier: ModelTier;
  estimatedWeeklyCostPct: number;
  estimatedBurstCostPct: number;
  rationale: string;
}

export interface BurnDownProjection {
  hourlyBurnTargetPct: number;
  safeBurstChunkPct: number;
  plannedWeeklyCostPct: number;
  projectedRemainingPct: number;
  wastedIfIdlePct: number;
  overBudgetPct: number;
  burstCyclesAvailable: number;
  status: "underutilized" | "balanced" | "tight" | "exceeds";
  routedTasks: RoutedTask[];
}

export interface QuotaPolicyOption {
  id: QuotaPolicyId;
  name: string;
  tagline: string;
  hardLockout: boolean;
  expiryWasteRisk: "high" | "medium" | "low";
  predictabilityScore: number; // 1..100
  effectiveYieldPct: number;
  tradeoff: string;
}

const TASK_PROFILE: Record<
  TaskComplexity,
  { tier: ModelTier; weeklyCost: number; burstCost: number; rationale: string; label: string }
> = {
  lookup: {
    tier: "fast",
    weeklyCost: 1.5,
    burstCost: 6,
    label: "Quick lookup / Q&A",
    rationale: "Keep deep quota intact; fast tier handles static reads and small questions cleanly.",
  },
  single_edit: {
    tier: "balanced",
    weeklyCost: 4.5,
    burstCost: 14,
    label: "Focused single-file fix",
    rationale: "Balanced tier delivers tight diffs and unit checks without draining weekly headroom.",
  },
  multi_file: {
    tier: "deep",
    weeklyCost: 12,
    burstCost: 34,
    label: "Multi-file feature build",
    rationale: "Deep reasoning pays off on cross-module contracts, state machines, and edge cases.",
  },
  full_audit: {
    tier: "deep",
    weeklyCost: 22,
    burstCost: 58,
    label: "End-to-end audit + hardening",
    rationale: "Justifies peak model budget: architecture sweep, bug fixes, tests, and build verification.",
  },
};

export function getTaskLabel(complexity: TaskComplexity): string {
  return TASK_PROFILE[complexity].label;
}

export function routeTask(task: PlannedTask): RoutedTask {
  const profile = TASK_PROFILE[task.complexity];
  const hoursFactor = Math.max(0.5, Math.min(2.5, task.estimatedHours / 2));
  const estimatedWeeklyCostPct = round1(profile.weeklyCost * hoursFactor);
  const estimatedBurstCostPct = round1(Math.min(100, profile.burstCost * Math.min(1.5, hoursFactor)));

  return {
    ...task,
    recommendedTier: profile.tier,
    estimatedWeeklyCostPct,
    estimatedBurstCostPct,
    rationale: profile.rationale,
  };
}

export function computeBurnDown(
  snapshot: QuotaSnapshot,
  tasks: PlannedTask[]
): BurnDownProjection {
  const weeklyRemainingPct = clamp(snapshot.weeklyRemainingPct, 0, 100);
  const weeklyResetHours = Math.max(0.25, snapshot.weeklyResetHours);
  const burstWindowHours = Math.max(1, snapshot.burstWindowHours);

  const burstCyclesAvailable = Math.max(1, Math.ceil(weeklyResetHours / burstWindowHours));
  const hourlyBurnTargetPct = round2(weeklyRemainingPct / weeklyResetHours);
  const safeBurstChunkPct = round1(Math.min(snapshot.burstRemainingPct, weeklyRemainingPct / burstCyclesAvailable));

  const routedTasks = tasks.map(routeTask);
  const plannedWeeklyCostPct = round1(
    routedTasks
      .filter((t) => !t.done)
      .reduce((sum, task) => sum + task.estimatedWeeklyCostPct, 0)
  );

  const rawRemaining = round1(weeklyRemainingPct - plannedWeeklyCostPct);
  const projectedRemainingPct = Math.max(0, rawRemaining);
  const overBudgetPct = rawRemaining < 0 ? round1(Math.abs(rawRemaining)) : 0;
  const wastedIfIdlePct = round1(projectedRemainingPct);

  let status: BurnDownProjection["status"] = "balanced";
  if (overBudgetPct > 0) status = "exceeds";
  else if (projectedRemainingPct > 35) status = "underutilized";
  else if (projectedRemainingPct < 8) status = "tight";

  return {
    hourlyBurnTargetPct,
    safeBurstChunkPct,
    plannedWeeklyCostPct,
    projectedRemainingPct,
    wastedIfIdlePct,
    overBudgetPct,
    burstCyclesAvailable,
    status,
    routedTasks,
  };
}

export function evaluateQuotaPolicies(snapshot: QuotaSnapshot): QuotaPolicyOption[] {
  const unused = clamp(snapshot.weeklyRemainingPct, 0, 100);
  const urgentDecay = snapshot.weeklyResetHours < 24 ? 1.0 : 0.65;

  return [
    {
      id: "hard_cap",
      name: "Dual Hard Cap (Status Quo)",
      tagline: "Separate 5h + weekly reset timers with strict lockout",
      hardLockout: true,
      expiryWasteRisk: "high",
      predictabilityScore: 42,
      effectiveYieldPct: round1(100 - unused * 0.45 * urgentDecay),
      tradeoff: "Simple to enforce, but encourages dead-zone stalls and expiring unused capacity.",
    },
    {
      id: "soft_queue",
      name: "Soft Throttle + Priority Queue",
      tagline: "Never blocks outright; downgrades excess jobs to async fast tier",
      hardLockout: false,
      expiryWasteRisk: "medium",
      predictabilityScore: 76,
      effectiveYieldPct: round1(100 - unused * 0.2 * urgentDecay),
      tradeoff: "Maintains continuous momentum while shifting heavy runs off peak burst windows.",
    },
    {
      id: "rollover_pool",
      name: "30% Rollover Pool",
      tagline: "Carries up to 30% unused weekly allocation into next cycle",
      hardLockout: false,
      expiryWasteRisk: "low",
      predictabilityScore: 88,
      effectiveYieldPct: round1(Math.min(100, 100 - Math.max(0, unused - 30) * 0.25)),
      tradeoff: "Eliminates end-of-week panic sprints while bounding worst-case supplier liability.",
    },
    {
      id: "task_credits",
      name: "Task-Outcome Credit Meter",
      tagline: "Charges per verified build/task tier with pre-flight cost preview",
      hardLockout: false,
      expiryWasteRisk: "low",
      predictabilityScore: 93,
      effectiveYieldPct: round1(Math.min(100, 96 - unused * 0.08)),
      tradeoff: "Best UX transparency; requires calibrated cost telemetry per model class.",
    },
  ];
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
