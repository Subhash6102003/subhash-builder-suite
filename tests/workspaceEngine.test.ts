import assert from "node:assert/strict";
import test from "node:test";
import {
  summarizeWorkspace,
  validateWorkspaceReport,
} from "../src/engines/workspaceEngine.js";

test("validateWorkspaceReport accepts valid JSON and rejects malformed input", () => {
  const bad = validateWorkspaceReport({ foo: "bar" });
  assert.equal(bad.report, null);
  assert.match(bad.error ?? "", /projects/);

  const good = validateWorkspaceReport({
    generatedAt: "2026-12-27T00:00:00Z",
    projects: [
      {
        name: "alpha-web",
        normalizedGroup: "alpha",
        stack: ["React", "Vite"],
        status: "ship-ready",
        readinessScore: 85,
        fileCount: 20,
        hasGit: true,
        hasTestScript: true,
      },
      {
        name: "alpha-site",
        normalizedGroup: "alpha",
        stack: ["Static HTML"],
        status: "prototype",
        readinessScore: 20,
        fileCount: 3,
        hasGit: false,
        hasTestScript: false,
      },
    ],
  });
  assert.equal(good.error, null);
  assert.ok(good.report);
  const summary = summarizeWorkspace(good.report.projects);
  assert.equal(summary.total, 2);
  assert.equal(summary.shipReady, 1);
  assert.equal(summary.withGit, 1);
  assert.equal(summary.duplicateGroups.length, 1);
  assert.deepEqual(summary.duplicateGroups[0], ["alpha-web", "alpha-site"]);
});
