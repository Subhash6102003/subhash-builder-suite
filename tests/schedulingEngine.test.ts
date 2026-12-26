import assert from "node:assert/strict";
import test from "node:test";
import {
  applyTriageAction,
  computeUrgencyScore,
  parseCsvLine,
  parseSchedulingCsv,
  serializeSchedulingCsv,
  simulateCapacityFunnel,
  summarizeQueue,
} from "../src/engines/schedulingEngine.js";

test("parseCsvLine handles quoted commas and escaped quotes", () => {
  const cols = parseCsvLine('WKD-1,"Razorpay, Inc","Note ""urgent""",SCHEDULED_SUCCESS');
  assert.deepEqual(cols, ["WKD-1", "Razorpay, Inc", 'Note "urgent"', "SCHEDULED_SUCCESS"]);
});

test("parseSchedulingCsv reports missing columns and skips duplicates", () => {
  const bad = parseSchedulingCsv("id,name\n1,Aarav");
  assert.equal(bad.records.length, 0);
  assert.match(bad.errors[0], /Missing required columns/);

  const csv = [
    "request_id,company_name,candidate_name,current_state,owner,sla_status,turnaround_hours",
    "WKD-1,Razorpay,Aditi,SCHEDULED_SUCCESS,AUTO,MET_SLA,1.2",
    "WKD-1,Razorpay,Duplicate,QUEUE_VOICE_RAM,RAM,IN_PROGRESS,",
    "WKD-2,Swiggy,Rohan,ERR_NO_SLOTS,SHYAM,IN_PROGRESS,",
  ].join("\n");
  const parsed = parseSchedulingCsv(csv);
  assert.equal(parsed.records.length, 2);
  assert.equal(parsed.errors.length, 1);
  assert.match(parsed.errors[0], /duplicate request_id WKD-1/);

  const serialized = serializeSchedulingCsv(parsed.records);
  assert.equal(serialized.split("\n").length, 3);
});

test("simulateCapacityFunnel reproduces Zomato-grade 500-request math", () => {
  const result = simulateCapacityFunnel({
    dailyVolume: 500,
    internCount: 2,
    shiftMinutesPerIntern: 480,
    autoInstantRate: 0.45,
    autoNudgeRate: 0.2,
    voiceBlitzRate: 0.15,
    exceptionRecoveryRate: 0.05,
    targetSlaPct: 80,
  });
  assert.equal(result.totalMinutes, 960);
  assert.equal(result.minutesPerRequestIfManual, 1.92);
  assert.equal(result.humanEscalationCount, 175);
  assert.equal(result.projectedScheduledCount, 425);
  assert.equal(result.projectedSlaPct, 85);
  assert.equal(result.meetsTarget, true);
  assert.equal(result.overloadWarning, false);
});

test("applyTriageAction and summarizeQueue transition state deterministically", () => {
  const parsed = parseSchedulingCsv(
    [
      "request_id,company_name,candidate_name,current_state,owner,calendly_slot_status,call_attempts_count,sla_status,turnaround_hours",
      "WKD-10,CRED,Arjun,ERR_NO_SLOTS,SHYAM,ERR_NO_SLOTS,0,IN_PROGRESS,",
      "WKD-11,Groww,Neha,QUEUE_VOICE_RAM,RAM,OK_ACTIVE,1,IN_PROGRESS,",
    ].join("\n")
  );
  const restored = applyTriageAction(parsed.records[0], "RESTORE_SLOTS");
  assert.equal(restored.owner, "RAM");
  assert.equal(restored.currentState, "QUEUE_VOICE_RAM");
  assert.equal(restored.calendlySlotStatus, "SLOTS_RESTORED");

  const booked = applyTriageAction(parsed.records[1], "BOOK_LIVE");
  assert.equal(booked.currentState, "SCHEDULED_SUCCESS");
  assert.equal(booked.slaStatus, "MET_SLA");
  assert.equal(computeUrgencyScore(booked), 0);

  const summary = summarizeQueue([restored, booked]);
  assert.equal(summary.scheduled, 1);
  assert.equal(summary.inProgress, 1);
  assert.equal(summary.slaRatePct, 50);
  assert.equal(summary.ramRecommendedNext, "WKD-10");
});
