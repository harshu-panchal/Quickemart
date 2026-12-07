#!/usr/bin/env node
/**
 * Repo security check — blocks the "init / postcss" code-injection attack
 * this repository has been hit with (commits b8a4a4b and c3d5199).
 *
 * That attack:
 *   1. adds backend/init and frontend/init (obfuscated JavaScript),
 *   2. prefixes package.json scripts with `node init && ...`,
 *   3. hides the same payload in frontend/postcss.config.js after hundreds of
 *      spaces/tabs so it is off-screen in editors and diffs,
 *   4. removes `.env` from .gitignore so secrets get committed.
 *
 * Usage:
 *   node scripts/security-check.cjs            # scan, exit 1 if anything found
 *   node scripts/security-check.cjs --warn     # scan, print, always exit 0
 *
 * Wired into git via .githooks (see .githooks/README.md) and into CI via
 * .github/workflows/security-check.yml.
 */
"use strict";

const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const warnOnly = process.argv.includes("--warn");
let root;
try {
  // Always scan the repository this script belongs to, whatever the cwd.
  root = execSync("git rev-parse --show-toplevel", {
    cwd: path.join(__dirname, ".."),
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
} catch {
  // Not a git checkout (e.g. a deploy build without .git): nothing to scan.
  console.log("security-check: skipped (not a git repository)");
  process.exit(0);
}

// Signatures of this specific obfuscated payload. Split in two so this file
// does not contain them literally (it scans itself too).
const PAYLOAD_SIGNATURES = ["aUxtQdz_" + "qMQwF_rwxNh", "iSWeW" + "$fhv", "Mn$fch" + "Qxc$Qqnf"];

const CODE_EXTENSIONS = new Set([".js", ".cjs", ".mjs", ".jsx", ".ts", ".tsx", ".json"]);
const SKIP_FILES = /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock)$|\.min\.js$/;
const MAX_LINE_LENGTH = 3000;
// 200+ spaces/tabs followed by more code on the same line = hidden code.
const HIDDEN_AFTER_PADDING = /[ \t]{200,}\S/;

const findings = [];
const add = (file, problem) => findings.push({ file, problem });

function trackedFiles() {
  const out = execSync("git ls-files -z", { cwd: root, encoding: "utf8" });
  return out.split("\0").filter(Boolean);
}

// 1. Stray "init" payload files next to package.json files (tracked or not).
for (const dir of ["", "backend", "frontend"]) {
  for (const name of ["init", "init.js", "init.cjs", "init.mjs"]) {
    const rel = path.posix.join(dir, name);
    if (fs.existsSync(path.join(root, rel))) add(rel, "unexpected 'init' file (known payload location)");
  }
}

for (const rel of trackedFiles()) {
  const abs = path.join(root, rel);
  if (!fs.existsSync(abs) || SKIP_FILES.test(rel)) continue;

  // 2. package.json scripts that run an "init" file before the real command.
  if (path.posix.basename(rel) === "package.json") {
    try {
      const pkg = JSON.parse(fs.readFileSync(abs, "utf8"));
      for (const [name, cmd] of Object.entries(pkg.scripts || {})) {
        if (/\bnode\s+(\.\/)?init(\.[cm]?js)?\b/.test(String(cmd))) {
          add(rel, `script "${name}" runs an init file: ${cmd}`);
        }
      }
    } catch (err) {
      add(rel, `not valid JSON (${err.message.split("\n")[0]}) — unresolved merge conflict?`);
    }
  }

  const ext = path.extname(rel).toLowerCase();
  if (!CODE_EXTENSIONS.has(ext) && path.posix.basename(rel) !== "init") continue;

  let text;
  try {
    text = fs.readFileSync(abs, "utf8");
  } catch {
    continue;
  }

  // 3. Known payload strings.
  for (const sig of PAYLOAD_SIGNATURES) {
    if (text.includes(sig)) add(rel, `contains known malware signature "${sig}"`);
  }

  // 4. Code hidden off-screen behind whitespace, or absurdly long lines.
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (HIDDEN_AFTER_PADDING.test(line)) {
      add(rel, `line ${i + 1}: code hidden after ${line.match(/[ \t]{200,}/)[0].length} spaces/tabs`);
      break;
    }
    if (line.length > MAX_LINE_LENGTH && ext !== ".json") {
      add(rel, `line ${i + 1} is ${line.length} characters long (possible hidden code)`);
      break;
    }
  }
}

// 5. .env must stay ignored so secrets are never committed.
try {
  const gitignore = fs.readFileSync(path.join(root, ".gitignore"), "utf8");
  if (!/^\s*\.env\s*$/m.test(gitignore)) add(".gitignore", "`.env` is no longer ignored (secrets could be committed)");
} catch {
  add(".gitignore", "missing");
}

if (!findings.length) {
  if (!process.env.SECURITY_CHECK_QUIET) console.log("security-check: OK");
  process.exit(0);
}

const bar = "=".repeat(72);
console.error(`\n${bar}\n  SECURITY CHECK FAILED — possible malicious code in this repository\n${bar}`);
for (const { file, problem } of findings) console.error(`  - ${file}: ${problem}`);
console.error(
  [
    "",
    "  DO NOT run `npm run dev`, `npm run build`, `npm start` or `node init`.",
    "  If this appeared after `git pull`, undo it with:   git reset --hard ORIG_HEAD",
    "  If a merge is in progress, cancel it with:         git merge --abort",
    `${bar}\n`,
  ].join("\n"),
);
process.exit(warnOnly ? 0 : 1);
