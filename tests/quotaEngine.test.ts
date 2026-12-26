import assert from "node:assert/strict";
import test from "node:test";
import {
  computeBurnDown,
  evaluateQuotaPolicies,
  routeTask,
} from "../src/engines/quotaEngine.js";

test("routeTask selects appropriate tier and bounds cost", () => {
  const quick = routeTask({
    id: "1",
    title: "Check config",
    complexity: "lookup",
    estimatedHours: 1,
    priority: "low",
    done: false,
  });
  assert.equal(quick.recommendedTier, "fast");
  assert.ok(quick.estimatedWeeklyCostPct < 3);

  const audit = routeTask({
    id: "2",
    title: "Audit repo",
    complexity: "full_audit",
    estimatedHours: 4,
    priority: "high",
    done: false,
  });
  assert.equal(audit.recommendedTier, "deep");
  assert.ok(audit.estimatedWeeklyCostPct > quick.estimatedWeeklyCostPct);
});

test("computeBurnDown detects over-budget and excludes completed tasks", () => {
  const base = {
    weeklyRemainingPct: 92,
    weeklyResetHours: 16.83,
    burstRemainingPct: 100,
    burstWindowHours: 5,
  };
  const proj = computeBurnDown(base, [
    { id: "a", title: "Done item", complexity: "full_audit", estimatedHours: 3, priority: "high", done: true },
    { id: "b", title: "Active item", complexity: "multi_file", estimatedHours: 2, priority: "high", done: false },
  ]);
  assert.equal(proj.plannedWeeklyCostPct, 12);
  assert.equal(proj.projectedRemainingPct, 80);
  assert.equal(proj.status, "underutilized");
  assert.equal(proj.burstCyclesAvailable, 4);

  const tight = computeBurnDown(
    { ...base, weeklyRemainingPct: 10 },
    [{ id: "c", title: "Too big", complexity: "full_audit", estimatedHours: 2, priority: "high", done: false }]
  );
  assert.equal(tight.status, "exceeds");
  assert.equal(tight.overBudgetPct, 12);
});

test("evaluateQuotaPolicies returns 4 ranked models with hard cap lowest predictability", () => {
  const policies = evaluateQuotaPolicies({
    weeklyRemainingPct: 92,
    weeklyResetHours: 16.83,
    burstRemainingPct: 100,
    burstWindowHours: 5,
  });
  assert.equal(policies.length, 4);
  const hard = policies.find((p) => p.id === "hard_cap");
  const credits = policies.find((p) => p.id === "task_credits");
  assert.ok(hard && credits);
  assert.equal(hard.hardLockout, true);
  assert.ok(credits.predictabilityScore > hard.predictabilityScore);
});
