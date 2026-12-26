export type PipelineStage = "New" | "Queued" | "Sent" | "Replied" | "Booked" | "Closed";
export type FundingStage = "Bootstrapped" | "Pre-Seed" | "Seed" | "Series A" | "Series B+";

export interface GtmAccount {
  id: string;
  company: string;
  domain: string;
  founderName: string;
  roleTitle: string;
  stage: FundingStage;
  arrBandUsdK: number; // annual revenue proxy in $K
  hiringVelocity: number; // 0..10
  signalScore: number; // 0..10 (recent launch, job post, news)
  techFitScore: number; // 0..10
  signalSummary: string;
  pipelineStage: PipelineStage;
  notes: string;
  lastTouchDate: string;
}

export interface SequenceStep {
  id: string;
  dayOffset: number;
  label: string;
  subject: string;
  body: string;
  recommendedMaxWords: number;
}

export interface CompiledMessage {
  stepId: string;
  subject: string;
  body: string;
  wordCount: number;
  missingTokens: string[];
  flaggedPhrases: string[];
  withinWordLimit: boolean;
}

export interface GtmMetrics {
  total: number;
  avgIcpScore: number;
  highFitCount: number;
  sentOrBeyond: number;
  repliedOrBooked: number;
  replyRatePct: number;
  stageCounts: Record<PipelineStage, number>;
}

const SPAM_PHRASES = [
  "synergy",
  "circle back",
  "hope this finds you well",
  "revolutionary",
  "game-changer",
  "10x your business",
  "quick 15 minutes",
];

const STAGE_WEIGHT: Record<FundingStage, number> = {
  Bootstrapped: 6,
  "Pre-Seed": 7,
  Seed: 10,
  "Series A": 9,
  "Series B+": 7,
};

export function scoreIcp(account: GtmAccount): {
  total: number;
  tier: "A" | "B" | "C";
  breakdown: { stage: number; arr: number; hiring: number; signal: number; techFit: number };
} {
  const stage = STAGE_WEIGHT[account.stage] * 1.5; // max 15
  const arr = Math.min(20, Math.max(4, Math.round((account.arrBandUsdK / 1500) * 20)));
  const hiring = clamp(account.hiringVelocity, 0, 10) * 2; // max 20
  const signal = clamp(account.signalScore, 0, 10) * 2.5; // max 25
  const techFit = clamp(account.techFitScore, 0, 10) * 2; // max 20
  const total = Math.round(stage + arr + hiring + signal + techFit);

  return {
    total,
    tier: total >= 78 ? "A" : total >= 58 ? "B" : "C",
    breakdown: { stage: Math.round(stage), arr, hiring, signal: Math.round(signal), techFit },
  };
}

export function compileSequenceStep(step: SequenceStep, account: GtmAccount): CompiledMessage {
  const tokens: Record<string, string> = {
    firstName: account.founderName.trim().split(/\s+/)[0] ?? "",
    founderName: account.founderName.trim(),
    company: account.company.trim(),
    domain: account.domain.trim(),
    roleTitle: account.roleTitle.trim(),
    stage: account.stage,
    signalSummary: account.signalSummary.trim(),
  };

  const missingSet = new Set<string>();
  const interpolate = (input: string) =>
    input.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key: string) => {
      const value = tokens[key];
      if (!value) {
        missingSet.add(key);
        return `{{${key}}}`;
      }
      return value;
    });

  const subject = interpolate(step.subject);
  const body = interpolate(step.body);
  const wordCount = body.trim().length === 0 ? 0 : body.trim().split(/\s+/).length;
  const lowerBody = body.toLowerCase();
  const flaggedPhrases = SPAM_PHRASES.filter((phrase) => lowerBody.includes(phrase));

  return {
    stepId: step.id,
    subject,
    body,
    wordCount,
    missingTokens: Array.from(missingSet),
    flaggedPhrases,
    withinWordLimit: wordCount <= step.recommendedMaxWords,
  };
}

export function summarizeGtmPipeline(accounts: GtmAccount[]): GtmMetrics {
  const stageCounts: Record<PipelineStage, number> = {
    New: 0,
    Queued: 0,
    Sent: 0,
    Replied: 0,
    Booked: 0,
    Closed: 0,
  };

  let icpSum = 0;
  let highFitCount = 0;

  for (const acc of accounts) {
    stageCounts[acc.pipelineStage] += 1;
    const score = scoreIcp(acc);
    icpSum += score.total;
    if (score.tier === "A") highFitCount += 1;
  }

  const sentOrBeyond =
    stageCounts.Sent + stageCounts.Replied + stageCounts.Booked + stageCounts.Closed;
  const repliedOrBooked = stageCounts.Replied + stageCounts.Booked;

  return {
    total: accounts.length,
    avgIcpScore: accounts.length === 0 ? 0 : Math.round(icpSum / accounts.length),
    highFitCount,
    sentOrBeyond,
    repliedOrBooked,
    replyRatePct: sentOrBeyond === 0 ? 0 : Math.round((repliedOrBooked / sentOrBeyond) * 1000) / 10,
    stageCounts,
  };
}

export function exportAccountsCsv(accounts: GtmAccount[]): string {
  const header = [
    "id",
    "company",
    "domain",
    "founderName",
    "roleTitle",
    "stage",
    "arrBandUsdK",
    "hiringVelocity",
    "signalScore",
    "techFitScore",
    "icpScore",
    "pipelineStage",
    "signalSummary",
    "lastTouchDate",
  ];
  const esc = (v: string | number) => {
    const s = String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = accounts.map((a) =>
    [
      a.id,
      a.company,
      a.domain,
      a.founderName,
      a.roleTitle,
      a.stage,
      a.arrBandUsdK,
      a.hiringVelocity,
      a.signalScore,
      a.techFitScore,
      scoreIcp(a).total,
      a.pipelineStage,
      a.signalSummary,
      a.lastTouchDate,
    ]
      .map(esc)
      .join(",")
  );
  return [header.join(","), ...lines].join("\n");
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}
