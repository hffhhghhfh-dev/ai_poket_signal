/* Сборка одного файла analyzer.html из модулей.
   Ядро попадает дважды: исполняемым скриптом для главного потока и текстом для Worker
   (Blob), чтобы не использовать eval. Никаких внешних сборщиков. */
const fs = require("fs");
const path = require("path");
const root = __dirname;
const coreCalcFiles = [
  "src/e01_util.js",
  "src/e02_indicators.js",
  "src/e03_structure.js",
  "src/e04_models.js",
  "src/e05_decision.js",
  "src/e06_data.js",
  "src/e07_keypool.js",
  "src/e08_analyze.js",
  "src/e10_client.js"
];
const coreTestFiles = ["src/e09_tests.js", "src/e11_client_tests.js"];
const coreFiles = coreCalcFiles.concat(coreTestFiles);
const uiFiles = fs
  .readdirSync(path.join(root, "src/ui"))
  .filter(function (f) { return /\.js$/.test(f); })
  .sort()
  .map(function (f) { return "src/ui/" + f; });
function read(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}
function guard(text) {
  return text.replace(/<\/script/gi, "<\\/script");
}
const core = coreFiles.map(read).join("\n");
const coreRun = coreCalcFiles.map(read).join("\n");
const ui = uiFiles.filter(function (f) { return fs.existsSync(path.join(root, f)); }).map(read).join("\n");
const css = read("src/ui/style.css");
const shell = read("src/ui/shell.html");
const head = read("src/ui/head.html");
const workerEntry = [
  "/* Worker: только расчёты. Никакой сети и никакого доступа к развлечениям. */",
  "self.onmessage = function (ev) {",
  "  var msg = ev.data || {};",
  "  if (msg.type === 'analyze') {",
  "    try {",
  "      var r = analyzeCandles(msg.payload.candles, msg.payload.options);",
  "      self.postMessage({ id: msg.id, type: 'analyze', ok: true, result: r });",
  "    } catch (e) {",
  "      self.postMessage({ id: msg.id, type: 'analyze', ok: false, error: String(e && e.message ? e.message : e) });",
  "    }",
  "  } else if (msg.type === 'ping') {",
  "    self.postMessage({ id: msg.id, type: 'pong' });",
  "  }",
  "};"
].join("\n");
const html = [
  "<!DOCTYPE html>",
  '<html lang="ru">',
  "<head>",
  head.trim(),
  "<style>",
  css.trim(),
  "</style>",
  "</head>",
  "<body>",
  shell.trim(),
  "<script>",
  '"use strict";',
  "(function(root){",
  guard(core),
  "root.APS = { version: APS_VERSION, analyzeCandles: analyzeCandles, createKeyPool: createKeyPool,",
  "  createTwelveClient: createTwelveClient, createPriceStream: createPriceStream, createServerClock: createServerClock,",
  "  planColdAnalysis: planColdAnalysis, scheduleTasks: scheduleTasks, usefulQueue: usefulQueue, hourlyCost: hourlyCost,",
  "  validateCandles: validateCandles, aggregateCandles: aggregateCandles, mergePages: mergePages,",
  "  freshnessInfo: freshnessInfo, closedOnly: closedOnly, dataQualityIndex: dataQualityIndex, coverageDays: coverageDays,",
  "  forexClosed: forexClosed, forexNextOpen: forexNextOpen, isCryptoSymbol: isCryptoSymbol, INTERVALS: INTERVALS,",
  "  POPULAR: POPULAR, FALLBACK_PAIRS: FALLBACK_PAIRS, pipSizeOf: pipSizeOf, inferDigits: inferDigits, fmtPrice: fmtPrice,",
  "  maskKey: maskKey, stripApiKey: stripApiKey, escapeHtml: escapeHtml, csvCell: csvCell, formatOffset: formatOffset,",
  "  utcDayStamp: utcDayStamp, msUntilUtcMidnight: msUntilUtcMidnight, hashString: hashString, fnvHex: fnvHex,",
  "  stableStringify: stableStringify, mulberry32: mulberry32, manifestOf: manifestOf, compareHtf: compareHtf,",
  "  KEY_ROLES: KEY_ROLES, CONTEXT_FOREX: CONTEXT_FOREX, CONTEXT_CRYPTO: CONTEXT_CRYPTO, duplicateKeyError: duplicateKeyError,",
  "  endDateFor: endDateFor, buildTimeSeriesUrl: buildTimeSeriesUrl, sanitizeApiMessage: sanitizeApiMessage,",
  "  tasksFromPlan: tasksFromPlan, sigFig: sigFig, isNum: isNum, wilsonInterval: wilsonInterval,",

  "  runEngineTests: runEngineTests };",
  "var APS = root.APS;",
  guard(ui),
  "})(typeof globalThis !== 'undefined' ? globalThis : this);",
  "<\/script>",
  '<script type="text/plain" id="aps-core-src">',
  guard(coreRun),
  guard(workerEntry),
  "<\/script>",
  "</body>",
  "</html>",
  ""
].join("\n");
const out = path.join(root, "analyzer.html");
fs.writeFileSync(out, html);
const bytes = Buffer.byteLength(html);
console.log("analyzer.html:", (bytes / 1024).toFixed(1) + " KiB", "core:", (Buffer.byteLength(core) / 1024).toFixed(1) + " KiB", "ui:", (Buffer.byteLength(ui) / 1024).toFixed(1) + " KiB");
