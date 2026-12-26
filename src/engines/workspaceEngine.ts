export type ProjectStatus = "ship-ready" | "in-progress" | "prototype" | "stale" | "empty";

export interface IndexedProject {
  id: string;
  name: string;
  normalizedGroup: string;
  stack: string[];
  status: ProjectStatus;
  readinessScore: number;
  fileCount: number;
  scripts: string[];
  lastModified: string;
  daysSinceTouch: number;
  hasGit: boolean;
  hasPackageJson: boolean;
  hasBuildConfig: boolean;
  hasReadme: boolean;
  hasGitignore: boolean;
  hasBuildScript: boolean;
  hasTestScript: boolean;
}

export interface WorkspaceIndexReport {
  generatedAt: string;
  projectCount: number;
  projects: IndexedProject[];
}

export interface WorkspaceSummary {
  total: number;
  shipReady: number;
  inProgress: number;
  prototypes: number;
  stale: number;
  empty: number;
  withGit: number;
  withTests: number;
  avgReadiness: number;
  duplicateGroups: string[][];
  topStacks: { name: string; count: number }[];
}

export function validateWorkspaceReport(input: unknown): {
  report: WorkspaceIndexReport | null;
  error: string | null;
} {
  if (!input || typeof input !== "object") {
    return { report: null, error: "JSON payload must be an object." };
  }
  const candidate = input as Record<string, unknown>;
  if (!Array.isArray(candidate.projects)) {
    return { report: null, error: "Missing 'projects' array in report JSON." };
  }

  const projects: IndexedProject[] = [];
  for (let i = 0; i < candidate.projects.length; i += 1) {
    const raw = candidate.projects[i] as Record<string, unknown>;
    if (!raw || typeof raw.name !== "string") {
      return { report: null, error: `Invalid project entry at index ${i}: missing string name.` };
    }
    const status = normalizeStatus(raw.status);
    projects.push({
      id: typeof raw.id === "string" ? raw.id : raw.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      name: raw.name,
      normalizedGroup: typeof raw.normalizedGroup === "string" ? raw.normalizedGroup : raw.name.toLowerCase(),
      stack: Array.isArray(raw.stack) ? raw.stack.filter((s): s is string => typeof s === "string") : ["Misc"],
      status,
      readinessScore:
        typeof raw.readinessScore === "number" && Number.isFinite(raw.readinessScore)
          ? Math.max(0, Math.min(100, Math.round(raw.readinessScore)))
          : 0,
      fileCount: typeof raw.fileCount === "number" ? Math.max(0, Math.round(raw.fileCount)) : 0,
      scripts: Array.isArray(raw.scripts) ? raw.scripts.filter((s): s is string => typeof s === "string") : [],
      lastModified: typeof raw.lastModified === "string" ? raw.lastModified : "unknown",
      daysSinceTouch: typeof raw.daysSinceTouch === "number" ? Math.max(0, Math.round(raw.daysSinceTouch)) : 0,
      hasGit: Boolean(raw.hasGit),
      hasPackageJson: Boolean(raw.hasPackageJson),
      hasBuildConfig: Boolean(raw.hasBuildConfig),
      hasReadme: Boolean(raw.hasReadme),
      hasGitignore: Boolean(raw.hasGitignore),
      hasBuildScript: Boolean(raw.hasBuildScript),
      hasTestScript: Boolean(raw.hasTestScript),
    });
  }

  return {
    report: {
      generatedAt: typeof candidate.generatedAt === "string" ? candidate.generatedAt : new Date().toISOString(),
      projectCount: projects.length,
      projects,
    },
    error: null,
  };
}

function normalizeStatus(raw: unknown): ProjectStatus {
  if (
    raw === "ship-ready" ||
    raw === "in-progress" ||
    raw === "prototype" ||
    raw === "stale" ||
    raw === "empty"
  ) {
    return raw;
  }
  return "prototype";
}

export function summarizeWorkspace(projects: IndexedProject[]): WorkspaceSummary {
  const stackCounts = new Map<string, number>();
  const groups = new Map<string, string[]>();
  let shipReady = 0;
  let inProgress = 0;
  let prototypes = 0;
  let stale = 0;
  let empty = 0;
  let withGit = 0;
  let withTests = 0;
  let scoreSum = 0;

  for (const p of projects) {
    if (p.status === "ship-ready") shipReady += 1;
    else if (p.status === "in-progress") inProgress += 1;
    else if (p.status === "prototype") prototypes += 1;
    else if (p.status === "stale") stale += 1;
    else empty += 1;

    if (p.hasGit) withGit += 1;
    if (p.hasTestScript) withTests += 1;
    scoreSum += p.readinessScore;

    for (const tag of p.stack) {
      stackCounts.set(tag, (stackCounts.get(tag) ?? 0) + 1);
    }

    const groupList = groups.get(p.normalizedGroup) ?? [];
    groupList.push(p.name);
    groups.set(p.normalizedGroup, groupList);
  }

  const duplicateGroups = Array.from(groups.values()).filter((list) => list.length > 1);
  const topStacks = Array.from(stackCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 6)
    .map(([name, count]) => ({ name, count }));

  return {
    total: projects.length,
    shipReady,
    inProgress,
    prototypes,
    stale,
    empty,
    withGit,
    withTests,
    avgReadiness: projects.length === 0 ? 0 : Math.round(scoreSum / projects.length),
    duplicateGroups,
    topStacks,
  };
}
