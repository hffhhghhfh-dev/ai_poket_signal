const fs = require("fs");
const path = require("path");
const dir = __dirname;
const files = [
  "e01_util.js",
  "e02_indicators.js",
  "e03_structure.js",
  "e04_models.js",
  "e05_decision.js",
  "e06_data.js",
  "e07_keypool.js",
  "e08_analyze.js",
  "e09_tests.js",
  "e10_client.js",
  "e11_client_tests.js"
];
const body = files.map((f) => fs.readFileSync(path.join(dir, f), "utf8")).join("\n");
const wrapped = `(function(root){\n"use strict";\n${body}\nroot.APS = { version: APS_VERSION, runEngineTests: runEngineTests, analyzeCandles: analyzeCandles };\n})(typeof globalThis !== "undefined" ? globalThis : this);\n`;
const out = path.join(dir, "_bundle_test.js");
fs.writeFileSync(out, wrapped);
require(out);
(async () => {
  const report = await globalThis.APS.runEngineTests();
  const failed = report.results.filter((r) => !r.ok);
  console.log("PASSED", report.passed, "/", report.total);
  for (const f of failed) console.log("FAIL", f.name, f.detail);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => {
  console.log("HARNESS ERROR", e && e.stack ? e.stack : e);
  process.exit(2);
});
