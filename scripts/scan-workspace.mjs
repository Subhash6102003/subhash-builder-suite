import fs from "node:fs";
import path from "node:path";

const IGNORED_DIRS = new Set([
  "node_modules",
  ".git",
  ".next",
  ".test-dist",
  "dist",
  "build",
  ".agents",
  ".postman",
  "postman",
]);

function detectStack(dir, pkg) {
  const tags = [];
  const deps = {
    ...(pkg?.dependencies ?? {}),
    ...(pkg?.devDependencies ?? {}),
  };

  if (deps.react) tags.push("React");
  if (deps.next) tags.push("Next.js");
  if (deps.vite) tags.push("Vite");
  if (deps.typescript || fs.existsSync(path.join(dir, "tsconfig.json"))) tags.push("TypeScript");
  if (deps.express || deps.fastify) tags.push("Node API");
  if (deps.gsap) tags.push("GSAP");
  if (deps["tailwindcss"]) tags.push("Tailwind");
  if (fs.existsSync(path.join(dir, "Cargo.toml"))) tags.push("Rust");
  if (fs.existsSync(path.join(dir, "pyproject.toml")) || fs.existsSync(path.join(dir, "requirements.txt"))) {
    tags.push("Python");
  }
  if (fs.existsSync(path.join(dir, "build.gradle")) || fs.existsSync(path.join(dir, "build.gradle.kts"))) {
    tags.push("Android/Kotlin");
  }

  if (tags.length === 0) {
    const entries = safeReadDir(dir);
    if (entries.some((e) => e.name.endsWith(".html"))) tags.push("Static HTML");
    else if (entries.some((e) => e.name.endsWith(".md"))) tags.push("Docs/Notes");
    else if (entries.length === 0) tags.push("Empty");
    else tags.push("Misc");
  }
  return tags;
}

function safeReadDir(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

function safeReadJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function countShallowFiles(dir, maxDepth = 2, depth = 0) {
  if (depth > maxDepth) return 0;
  let total = 0;
  for (const entry of safeReadDir(dir)) {
    if (IGNORED_DIRS.has(entry.name)) continue;
    if (entry.isDirectory()) {
      total += countShallowFiles(path.join(dir, entry.name), maxDepth, depth + 1);
    } else if (entry.isFile()) {
      total += 1;
    }
  }
  return total;
}

function latestMtimeMs(dir) {
  let latest = 0;
  try {
    latest = fs.statSync(dir).mtimeMs;
  } catch {
    return 0;
  }
  for (const entry of safeReadDir(dir)) {
    if (IGNORED_DIRS.has(entry.name)) continue;
    try {
      const m = fs.statSync(path.join(dir, entry.name)).mtimeMs;
      if (m > latest) latest = m;
    } catch {
      // Ignore unreadable entries.
    }
  }
  return latest;
}

function computeReadiness(flags, fileCount) {
  if (fileCount === 0) return 0;
  let score = 0;
  if (flags.hasGit) score += 20;
  if (flags.hasReadme) score += 15;
  if (flags.hasPackageJson || flags.hasBuildConfig) score += 15;
  if (flags.hasBuildScript) score += 20;
  if (flags.hasTestScript) score += 20;
  if (flags.hasGitignore) score += 10;
  return Math.min(100, score);
}

function classifyStatus(score, fileCount, daysSinceTouch) {
  if (fileCount === 0) return "empty";
  if (score >= 75) return "ship-ready";
  if (daysSinceTouch > 90 && score < 50) return "stale";
  if (score >= 45) return "in-progress";
  return "prototype";
}

function parseArgs(argv) {
  let target = "..";
  let out = "public/workspace-index.local.json";
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--out" && argv[i + 1]) {
      out = argv[i + 1];
      i += 1;
    } else if (!arg.startsWith("-")) {
      target = arg;
    }
  }
  return { target, out };
}

const { target, out } = parseArgs(process.argv.slice(2));
const resolvedTarget = path.resolve(target);
const nowMs = Date.now();

if (!fs.existsSync(resolvedTarget) || !fs.statSync(resolvedTarget).isDirectory()) {
  console.error(`Target directory does not exist: ${target}`);
  process.exit(1);
}

const entries = safeReadDir(resolvedTarget)
  .filter((e) => e.isDirectory() && !e.name.startsWith(".") && !IGNORED_DIRS.has(e.name))
  .sort((a, b) => a.name.localeCompare(b.name));

const projects = entries.map((entry) => {
  const dir = path.join(resolvedTarget, entry.name);
  const pkgPath = path.join(dir, "package.json");
  const pkg = fs.existsSync(pkgPath) ? safeReadJson(pkgPath) : null;
  const scripts = pkg?.scripts && typeof pkg.scripts === "object" ? Object.keys(pkg.scripts) : [];
  const fileCount = countShallowFiles(dir, 2);
  const mtimeMs = latestMtimeMs(dir);
  const daysSinceTouch = Math.max(0, Math.round((nowMs - mtimeMs) / 86_400_000));

  const flags = {
    hasGit: fs.existsSync(path.join(dir, ".git")),
    hasPackageJson: Boolean(pkg),
    hasBuildConfig:
      fs.existsSync(path.join(dir, "Cargo.toml")) ||
      fs.existsSync(path.join(dir, "pyproject.toml")) ||
      fs.existsSync(path.join(dir, "build.gradle")) ||
      fs.existsSync(path.join(dir, "build.gradle.kts")),
    hasReadme: fs.existsSync(path.join(dir, "README.md")) || fs.existsSync(path.join(dir, "readme.md")),
    hasGitignore: fs.existsSync(path.join(dir, ".gitignore")),
    hasBuildScript: scripts.some((s) => s === "build" || s.startsWith("build:")),
    hasTestScript: scripts.some((s) => s === "test" || s.startsWith("test:")),
  };

  const stack = detectStack(dir, pkg);
  const readinessScore = computeReadiness(flags, fileCount);
  const status = classifyStatus(readinessScore, fileCount, daysSinceTouch);
  const normalizedKey = entry.name.toLowerCase().replace(/[-_\s.]+/g, "").replace(/(web|site|v\d+|new|old)$/g, "");

  return {
    id: entry.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    name: entry.name,
    normalizedGroup: normalizedKey || entry.name.toLowerCase(),
    stack,
    status,
    readinessScore,
    fileCount,
    scripts,
    lastModified: mtimeMs > 0 ? new Date(mtimeMs).toISOString().slice(0, 10) : "unknown",
    daysSinceTouch,
    ...flags,
  };
});

// Deliberately omit absolute local filesystem paths and file contents for privacy.
const report = {
  generatedAt: new Date(nowMs).toISOString(),
  projectCount: projects.length,
  projects,
};

const outPath = path.resolve(out);
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(report, null, 2) + "\n", "utf8");
console.log(`Scanned ${projects.length} directories -> ${path.relative(process.cwd(), outPath)}`);
