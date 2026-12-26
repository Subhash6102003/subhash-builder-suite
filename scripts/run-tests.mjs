import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const distDir = path.resolve(".test-dist");
fs.rmSync(distDir, { recursive: true, force: true });

const tscBin = path.resolve(
  "node_modules",
  ".bin",
  process.platform === "win32" ? "tsc.cmd" : "tsc"
);

const compile = spawnSync(tscBin, ["-p", "tsconfig.test.json"], {
  stdio: "inherit",
  shell: process.platform === "win32",
});
if (compile.status !== 0) {
  process.exit(compile.status ?? 1);
}

const testsDir = path.join(distDir, "tests");
const testFiles = fs
  .readdirSync(testsDir)
  .filter((name) => name.endsWith(".test.js"))
  .sort()
  .map((name) => path.join(testsDir, name));

if (testFiles.length === 0) {
  console.error("No compiled test files found in .test-dist/tests");
  process.exit(1);
}

const run = spawnSync(process.execPath, ["--test", ...testFiles], {
  stdio: "inherit",
});
process.exit(run.status ?? 1);
