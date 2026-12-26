import assert from "node:assert/strict";
import test from "node:test";
import {
  compileSequenceStep,
  exportAccountsCsv,
  scoreIcp,
  summarizeGtmPipeline,
  type GtmAccount,
} from "../src/engines/gtmEngine.js";

const sampleAccount: GtmAccount = {
  id: "a1",
  company: "NovaPay",
  domain: "novapay.io",
  founderName: "Aditi Sharma",
  roleTitle: "CEO",
  stage: "Seed",
  arrBandUsdK: 1200,
  hiringVelocity: 9,
  signalScore: 9,
  techFitScore: 9,
  signalSummary: "launched automated payouts API",
  pipelineStage: "Replied",
  notes: "",
  lastTouchDate: "2026-12-26",
};

test("scoreIcp ranks strong Seed account as Tier A", () => {
  const scored = scoreIcp(sampleAccount);
  assert.equal(scored.tier, "A");
  assert.ok(scored.total >= 80 && scored.total <= 100);
});

test("compileSequenceStep catches missing tokens and flagged spam phrases", () => {
  const compiled = compileSequenceStep(
    {
      id: "s1",
      dayOffset: 0,
      label: "Test",
      subject: "{{company}} — {{unknownToken}}",
      body: "Hi {{firstName}}, hope this finds you well with revolutionary synergy.",
      recommendedMaxWords: 8,
    },
    sampleAccount
  );
  assert.deepEqual(compiled.missingTokens, ["unknownToken"]);
  assert.equal(compiled.withinWordLimit, false);
  assert.ok(compiled.flaggedPhrases.includes("synergy"));
  assert.ok(compiled.flaggedPhrases.includes("hope this finds you well"));
  assert.match(compiled.body, /^Hi Aditi,/);
});

test("summarizeGtmPipeline and exportAccountsCsv compute accurate metrics", () => {
  const metrics = summarizeGtmPipeline([
    sampleAccount,
    { ...sampleAccount, id: "a2", pipelineStage: "Sent", signalScore: 2, hiringVelocity: 2, techFitScore: 2 },
  ]);
  assert.equal(metrics.total, 2);
  assert.equal(metrics.sentOrBeyond, 2);
  assert.equal(metrics.repliedOrBooked, 1);
  assert.equal(metrics.replyRatePct, 50);

  const csv = exportAccountsCsv([sampleAccount]);
  assert.match(csv, /NovaPay/);
  assert.match(csv, /icpScore/);
});
