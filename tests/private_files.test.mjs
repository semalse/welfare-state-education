// Репозиторий публичный: локальные файлы и исходные данные не должны попасть в Git.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const PRIVATE_FILES = [
  "CLAUDE.md", "PROJECT_STATE.md",
  "docs/catalog_v1.csv", "docs/CATALOG.md", "docs/DATA_ISSUES.md", "docs/REGISTRY_REVIEW.md",
  "docs/DATA_PASSPORT.md", "docs/catalog_extended.csv",
  "scripts/build_catalog.py", "scripts/build_catalog_extended.py",
  "docs/DATA_RECHECK.md",
  "docs/indicators_without_source.md",
  "docs/indicator_sources.csv",
  "docs/glow_without_replacement.csv",
  "docs/glow_replacements.csv",
  "docs/education_candidates.csv",
  "docs/extra_names.csv",
  "scripts/trace_sources.py",
  "scripts/scan_education.py",
  "scripts/replace_glow.py",
  "scripts/paper_indicators.py",
  "scripts/inspect_data.py",
  "scripts/build_extra_names.py",
  "scripts/build_key_indicators.py",
  "scripts/check_author_data.py",
  // Снятая страница Analyses: файлы лежат только в docs/_local и scripts/_local
  "docs/ANALYSIS_CANDIDATES.md",
  "scripts/build_analyses.mjs",
  "tests/analyses.test.mjs",
  "tests/analyses_reference.py",
];

// Без учёта регистра: Windows не различает буквы, а Git различает.
const isPrivate = (path) => {
  const low = path.toLowerCase();
  if (PRIVATE_FILES.some((file) => file.toLowerCase() === low)) return true;
  if (low.startsWith(".claude/") || low.startsWith("scripts/_local/") || low.startsWith("docs/_local/")) return true;
  return /(^|\/)data\//.test(low) && !low.startsWith("web/data/");
};

test("правило ловит локальные файлы и папки data вне web", () => {
  for (const path of [...PRIVATE_FILES, "claude.md", ".claude/launch.json", "scripts/_local/indicator_warnings.py", "docs/_local/extra_names.csv", "data/raw/a.csv", "docs/data/a.csv", "Data/a.csv"]) {
    assert.ok(isPrivate(path), path);
  }
  for (const path of ["web/data/indicators.json", "web/data/values/a.json", "docs/SPEC.md", "scripts/build_web_data.py"]) {
    assert.ok(!isPrivate(path), path);
  }
});

test("в Git нет локальных файлов и исходных данных", () => {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const tracked = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" }).split("\0").filter(Boolean);
  assert.ok(tracked.includes("web/index.html"), "git ls-files вернул не тот репозиторий");
  assert.deepEqual(tracked.filter(isPrivate), []);
});
