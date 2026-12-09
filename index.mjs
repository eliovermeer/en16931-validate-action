import fs from "node:fs";
import path from "node:path";

const filesInput = process.env.INPUT_FILES || "sample-invoices/*.xml";
const mode = process.env.INPUT_MODE || "auto";
const locale = ["de", "fr", "en"].includes((process.env.INPUT_LOCALE || "").toLowerCase())
  ? process.env.INPUT_LOCALE.toLowerCase()
  : "en";
const failOnError = (process.env["INPUT_FAIL-ON-ERROR"] || process.env.INPUT_FAIL_ON_ERROR || "true").toLowerCase() === "true";
const maxFiles = Math.max(1, Math.min(20, Number.parseInt(process.env["INPUT_MAX-FILES"] || process.env.INPUT_MAX_FILES || "10", 10) || 10));
const apiUrl = process.env["INPUT_API-URL"] || process.env.INPUT_API_URL || "https://facturnorm.com/api/validate";

function globToRegex(pattern) {
  const norm = pattern.replace(/\\/g, "/").replace(/^\.\//, "");
  let rx = "^";
  for (let i = 0; i < norm.length; i += 1) {
    const ch = norm[i];
    if (ch === "*" && norm[i + 1] === "*") {
      if (norm[i + 2] === "/") {
        rx += "(?:.*/)?";
        i += 2;
      } else {
        rx += ".*";
        i += 1;
      }
    } else if (ch === "*") {
      rx += "[^/]*";
    } else if (ch === "?") {
      rx += "[^/]";
    } else if ("\\.^$+{}()|[]".includes(ch)) {
      rx += "\\" + ch;
    } else {
      rx += ch;
    }
  }
  return new RegExp(rx + "$");
}

function walkFiles(dir, root, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === ".git" || entry.name === "node_modules") continue;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(abs, root, out);
    } else if (entry.isFile()) {
      out.push(path.relative(root, abs).replace(/\\/g, "/"));
    }
  }
  return out;
}

function expandFiles(rawPatterns) {
  const cwd = process.cwd();
  const patterns = rawPatterns
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);
  const allRel = walkFiles(cwd, cwd);
  const selected = new Set();

  for (const pat of patterns) {
    const clean = pat.replace(/\\/g, "/").replace(/^\.\//, "");
    if (!clean.includes("*") && !clean.includes("?")) {
      if (fs.existsSync(path.resolve(cwd, clean))) selected.add(clean);
      continue;
    }
    const rx = globToRegex(clean);
    for (const rel of allRel) {
      if (rx.test(rel)) selected.add(rel);
    }
  }
  return Array.from(selected).sort().slice(0, maxFiles);
}

function extractFindings(report) {
  const list = [];
  if (Array.isArray(report.actionableFindings)) {
    for (const f of report.actionableFindings) {
      if (f && (f.severity === "fatal" || f.severity === "error" || !f.severity)) {
        list.push({
          ruleId: f.ruleId || f.id || "SCHEMA",
          message: f.message || "Validation error",
          slug: f.guideSlug || null,
        });
      }
    }
  }
  if (list.length === 0 && Array.isArray(report.layers)) {
    for (const layer of report.layers) {
      for (const issue of layer.messages || layer.errors || layer.issues || []) {
        if (issue.severity && issue.severity !== "error" && issue.severity !== "fatal") continue;
        const rawMsg = issue.text || issue.message || String(issue);
        list.push({
          ruleId: issue.ruleId || issue.id || layer.layer || layer.name || "CHECK",
          message: rawMsg.split("<stacktrace>")[0].trim(),
          slug: issue.guideSlug || null,
        });
      }
    }
  }
  return list;
}

function appendOutput(key, val) {
  const outPath = process.env.GITHUB_OUTPUT;
  if (outPath) {
    fs.appendFileSync(outPath, `${key}=${String(val)}\n`);
  }
}

const files = expandFiles(filesInput);
if (files.length === 0) {
  console.log(`::warning::No invoice files matched pattern: ${filesInput}`);
  appendOutput("total", 0);
  appendOutput("passed", 0);
  appendOutput("failed", 0);
  appendOutput("status", "pass");
  process.exit(0);
}

let passed = 0;
let failed = 0;
const rows = [];

for (const relPath of files) {
  const bytes = fs.readFileSync(path.resolve(process.cwd(), relPath));
  const form = new FormData();
  form.append("file", new Blob([bytes]), path.basename(relPath));
  form.append("mode", mode);
  form.append("locale", locale);

  let report;
  try {
    const res = await fetch(apiUrl, { method: "POST", body: form });
    const text = await res.text();
    try {
      report = JSON.parse(text);
    } catch {
      throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);
    }
    if (!res.ok) {
      throw new Error(report.error || `HTTP ${res.status}`);
    }
  } catch (err) {
    failed += 1;
    console.log(`::error file=${relPath}::FacturNorm API request failed: ${err.message}`);
    rows.push(`| \`${relPath}\` | Error | - | ${err.message} |`);
    continue;
  }

  const errorCount = Number(report.errorCount || 0);
  const warningCount = Number(report.warningCount || 0);
  const standard = report.standard || report.profile || "EN 16931";

  if (errorCount === 0) {
    passed += 1;
    console.log(`PASS ${relPath} [${standard}] (errors=0, warnings=${warningCount})`);
    rows.push(`| \`${relPath}\` | Pass | ${standard} | 0 errors (${warningCount} warnings) |`);
  } else {
    failed += 1;
    const findings = extractFindings(report);
    for (const f of findings.slice(0, 10)) {
      const guide = f.slug ? ` (Fix: https://facturnorm.com/${locale}/errors/${f.slug})` : "";
      console.log(`::error file=${relPath}::${f.ruleId} - ${f.message}${guide}`);
    }
    console.log(`FAIL ${relPath} [${standard}] (errors=${errorCount}, warnings=${warningCount})`);
    rows.push(`| \`${relPath}\` | Fail | ${standard} | ${errorCount} errors |`);
  }
}

const overallStatus = failed > 0 ? "fail" : "pass";
appendOutput("total", files.length);
appendOutput("passed", passed);
appendOutput("failed", failed);
appendOutput("status", overallStatus);

const summaryPath = process.env.GITHUB_STEP_SUMMARY;
if (summaryPath) {
  const md = [
    "### FacturNorm EN 16931 Validation Summary",
    "",
    "| File | Verdict | Profile | Details |",
    "| :--- | :---: | :--- | :--- |",
    ...rows,
    "",
    `Validated on EU servers (zero file retention) via [facturnorm.com](https://facturnorm.com/${locale}/developers).`,
    "",
  ].join("\n");
  fs.appendFileSync(summaryPath, md);
}

if (failOnError && failed > 0) {
  process.exit(1);
}
