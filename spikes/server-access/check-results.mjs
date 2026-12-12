// Kiểm results.json offline, không cần browser hay mạng.
// Dùng: node check-results.mjs [đường-dẫn-results.json]
//       node check-results.mjs --selftest
// Exit 0 khi artifact hợp lệ, exit 1 khi có lỗi hoặc selftest thất bại.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const spikeRoot = path.dirname(fileURLToPath(import.meta.url));
const VARIANTS = ["none", "host-loopback", "optional-ungranted", "optional-granted"];
const CONTEXTS = ["service_worker", "content_script", "iframe", "page"];
const SCENARIOS = [
  "health-get-noauth",
  "ok-get-auth",
  "wrong-get-auth",
  "ratelimit-get-auth",
  "error-get-auth",
  "ok-post-json-auth",
  "ok-put-json-auth",
  "ok-delete-auth",
];
const EXTENSION_CONTEXTS = new Set(["service_worker", "iframe"]);
const EXPECTED_STATUS = {
  "health-get-noauth": 200,
  "ok-get-auth": 200,
  "wrong-get-auth": 401,
  "ratelimit-get-auth": 429,
  "error-get-auth": 500,
  "ok-post-json-auth": 200,
  "ok-put-json-auth": 200,
  "ok-delete-auth": 200,
};
const PATHS = ["A", "B", "C"];
const KINDS = ["clip", "bg"];

function checkResults(data) {
  const errors = [];
  const fail = (message) => errors.push(message);

  if (!data || typeof data !== "object") return ["results.json không phải object"];
  if (!data.browser) fail("thiếu phiên bản browser");
  if (!Array.isArray(data.requests) || data.requests.length === 0) fail("log request phía server rỗng hoặc thiếu");

  // --- ma trận: đủ series variant × context × scenario ---
  const rows = Array.isArray(data.matrixSummary) ? data.matrixSummary : [];
  for (const variant of VARIANTS) {
    for (const context of CONTEXTS) {
      for (const scenario of SCENARIOS) {
        const row = rows.find((r) => r.variant === variant && r.context === context && r.scenario === scenario);
        if (!row) fail(`ma trận thiếu mẫu ${variant}/${context}/${scenario}`);
      }
    }
  }

  for (const row of rows) {
    const tag = `${row.variant}/${row.context}/${row.scenario}`;
    if (EXTENSION_CONTEXTS.has(row.context)) {
      const expected = EXPECTED_STATUS[row.scenario];
      if (row.clientStatus !== expected) fail(`${tag}: clientStatus ${row.clientStatus}, mong đợi ${expected}`);
      if (row.clientOk !== true) fail(`${tag}: clientOk không phải true`);
      if (row.error) fail(`${tag}: có lỗi client không mong đợi: ${row.error}`);
      if (!row.serverReached) fail(`${tag}: server không nhận được request`);
      if (row.scenario === "ok-get-auth" && row.xDurationS !== "0.125") fail(`${tag}: X-Duration-S "${row.xDurationS}", mong đợi "0.125"`);
      if (row.scenario === "ratelimit-get-auth" && row.retryAfter !== "17") fail(`${tag}: Retry-After "${row.retryAfter}", mong đợi "17"`);
      const needsPreflight = row.scenario !== "health-get-noauth";
      if (row.variant === "host-loopback") {
        if (row.preflightCount !== 0) fail(`${tag}: host-loopback có ${row.preflightCount} preflight, mong đợi 0`);
        if (needsPreflight && row.secFetchSite !== "none") fail(`${tag}: Sec-Fetch-Site "${row.secFetchSite}", mong đợi "none"`);
      } else if (needsPreflight) {
        if (row.preflightCount !== 1) fail(`${tag}: có ${row.preflightCount} preflight, mong đợi 1`);
        if (row.secFetchSite !== "cross-site") fail(`${tag}: Sec-Fetch-Site "${row.secFetchSite}", mong đợi "cross-site"`);
        if (row.origin && !String(row.origin).startsWith("chrome-extension://")) fail(`${tag}: Origin "${row.origin}" không phải chrome-extension`);
      }
      if (row.scenario === "health-get-noauth" && row.preflightCount !== 0) fail(`${tag}: GET đơn giản có preflight`);
    } else {
      if (row.clientOk !== false) fail(`${tag}: ${row.context} đáng lẽ phải thất bại nhưng clientOk=${row.clientOk}`);
      if (!row.error || !String(row.error).includes("Failed to fetch")) fail(`${tag}: lỗi client "${row.error}", mong đợi Failed to fetch`);
    }
  }

  // --- playback: đủ series path × kind × iteration ---
  const measurements = data.playbackSummary?.measurements ?? [];
  for (const pathName of PATHS) {
    for (const kind of KINDS) {
      const series = measurements.filter((m) => m.path === pathName && m.kind === kind);
      if (series.length !== 5) {
        fail(`playback thiếu series ${pathName}:${kind}, có ${series.length}/5 mẫu`);
        continue;
      }
      for (const m of series) {
        const tag = `playback ${pathName}:${kind} iteration ${m.iteration}`;
        if (m.error) fail(`${tag}: có lỗi ${m.error}`);
        if (typeof m.startupMs !== "number") fail(`${tag}: thiếu startupMs`);
        if (m.getCount !== 1) fail(`${tag}: GET count ${m.getCount}, mong đợi 1`);
        const expectedPreflight = pathName === "C" ? 0 : 1;
        if (m.preflightCount !== expectedPreflight) fail(`${tag}: preflight count ${m.preflightCount}, mong đợi ${expectedPreflight}`);
        const expectedDuration = kind === "clip" ? 2.267 : 30;
        if (typeof m.mediaDurationS !== "number" || Math.abs(m.mediaDurationS - expectedDuration) > 0.01) {
          fail(`${tag}: duration ${m.mediaDurationS}, mong đợi ~${expectedDuration}`);
        }
        if (pathName === "C") {
          if (m.authorization !== "absent") fail(`${tag}: đường C không được mang Authorization`);
        } else {
          if (m.contextState !== "running") fail(`${tag}: AudioContext state "${m.contextState}", mong đợi running`);
          if (m.authorization !== "valid") fail(`${tag}: authorization "${m.authorization}", mong đợi valid`);
        }
      }
    }
  }

  // --- lifecycle: đủ 3 lần, job đúng id, boot đổi, complete ---
  const iterations = data.lifecycle?.iterations ?? [];
  if (iterations.length !== 3) fail(`lifecycle có ${iterations.length}/3 iteration`);
  const seenJobIds = new Set();
  iterations.forEach((iteration, index) => {
    const expectedJobId = `job-${index + 1}`;
    if (iteration.jobId !== expectedJobId) fail(`lifecycle iteration ${index}: jobId "${iteration.jobId}", mong đợi "${expectedJobId}"`);
    if (seenJobIds.has(iteration.jobId)) fail(`lifecycle iteration ${index}: jobId trùng "${iteration.jobId}"`);
    seenJobIds.add(iteration.jobId);
    if (iteration.bootChanged !== true) fail(`lifecycle iteration ${index}: boot không đổi sau restart`);
    if (!iteration.bootAtStart || !iteration.bootAtStatus) fail(`lifecycle iteration ${index}: thiếu bootId`);
    if (iteration.bootAtStart && iteration.bootAtStatus && iteration.bootAtStart === iteration.bootAtStatus) {
      fail(`lifecycle iteration ${index}: bootAtStart trùng bootAtStatus`);
    }
    if (iteration.finalStatus?.body?.state !== "complete") fail(`lifecycle iteration ${index}: trạng thái cuối "${iteration.finalStatus?.body?.state}", mong đợi complete`);
    if (typeof iteration.finalStatus?.body?.elapsedMs !== "number" || iteration.finalStatus.body.elapsedMs < 62000) {
      fail(`lifecycle iteration ${index}: elapsedMs ${iteration.finalStatus?.body?.elapsedMs}, mong đợi >= 62000`);
    }
    if (iteration.forcedStop?.found !== true) fail(`lifecycle iteration ${index}: không tìm thấy target để ép dừng worker`);
  });

  // --- log server: job posts hiện diện ---
  if (Array.isArray(data.requests)) {
    const jobPosts = data.requests.filter((r) => r.method === "POST" && r.path === "/v1/jobs/start");
    if (jobPosts.length !== 3) fail(`log server có ${jobPosts.length}/3 POST /v1/jobs/start`);
    const badEntry = data.requests.find((r) => typeof r.status !== "number" || typeof r.tMs !== "number");
    if (badEntry) fail(`log server có entry thiếu status hoặc tMs (seq ${badEntry.seq})`);
  }

  return errors;
}

function clone(data) {
  return JSON.parse(JSON.stringify(data));
}

function runSelfTest(data) {
  const mutations = [
    ["boot không đổi", (d) => { d.lifecycle.iterations[0].bootAtStatus = d.lifecycle.iterations[0].bootAtStart; d.lifecycle.iterations[0].bootChanged = false; }],
    ["job sai id", (d) => { d.lifecycle.iterations[1].jobId = "job-1"; }],
    ["job không complete", (d) => { d.lifecycle.iterations[2].finalStatus.body.state = "running"; }],
    ["thiếu mẫu ma trận", (d) => { d.matrixSummary = d.matrixSummary.filter((r) => !(r.variant === "none" && r.context === "service_worker" && r.scenario === "ok-get-auth")); }],
    ["sai mã HTTP đáp", (d) => { const row = d.matrixSummary.find((r) => r.variant === "none" && r.context === "service_worker" && r.scenario === "wrong-get-auth"); row.clientStatus = 200; }],
    ["thiếu header expose", (d) => { const row = d.matrixSummary.find((r) => r.variant === "none" && r.context === "service_worker" && r.scenario === "ratelimit-get-auth"); row.retryAfter = null; }],
    ["sai số preflight", (d) => { const row = d.matrixSummary.find((r) => r.variant === "none" && r.context === "iframe" && r.scenario === "ok-get-auth"); row.preflightCount = 0; }],
    ["content script thành công sai", (d) => { const row = d.matrixSummary.find((r) => r.variant === "none" && r.context === "content_script" && r.scenario === "ok-get-auth"); row.clientOk = true; row.error = null; }],
    ["thiếu series playback", (d) => { d.playbackSummary.measurements = d.playbackSummary.measurements.filter((m) => !(m.path === "B" && m.kind === "bg" && m.iteration === 3)); }],
    ["đường C có preflight", (d) => { const m = d.playbackSummary.measurements.find((x) => x.path === "C" && x.kind === "clip" && x.iteration === 0); m.preflightCount = 1; }],
    ["thiếu log job server", (d) => { d.requests = d.requests.filter((r) => !(r.method === "POST" && r.path === "/v1/jobs/start")); }],
    ["elapsed job quá ngắn", (d) => { d.lifecycle.iterations[0].finalStatus.body.elapsedMs = 30000; }],
  ];
  const failures = [];
  const baseline = checkResults(clone(data));
  if (baseline.length !== 0) failures.push(`artifact gốc đã có ${baseline.length} lỗi, selftest vô nghĩa`);
  for (const [name, mutate] of mutations) {
    const copy = clone(data);
    mutate(copy);
    const errors = checkResults(copy);
    if (errors.length === 0) failures.push(`selftest "${name}": không phát hiện được lỗi`);
  }
  return { failures, mutationCount: mutations.length };
}

const args = process.argv.slice(2);
const selftest = args.includes("--selftest");
const resultsPath = args.find((a) => !a.startsWith("--")) ?? path.join(spikeRoot, "results.json");
const data = JSON.parse(fs.readFileSync(resultsPath, "utf8"));

if (selftest) {
  const { failures, mutationCount } = runSelfTest(data);
  if (failures.length === 0) {
    console.log(`selftest qua: cả ${mutationCount} bản lỗi trong bộ nhớ đều bị phát hiện`);
  } else {
    for (const failure of failures) console.error("selftest FAIL:", failure);
    process.exit(1);
  }
} else {
  const errors = checkResults(data);
  if (errors.length === 0) {
    console.log(`results.json hợp lệ: ma trận, playback và lifecycle đều khớp kỳ vọng`);
  } else {
    for (const error of errors) console.error("FAIL:", error);
    console.error(`${errors.length} lỗi`);
    process.exit(1);
  }
}
