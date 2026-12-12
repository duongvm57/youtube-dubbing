import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const spikeRoot = path.dirname(fileURLToPath(import.meta.url));
const JOB_DURATION_MS = 62000;
const FORCED_STOP_AFTER_MS = 35000;

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.length > 0;
}

function checkLifecycleResults(data) {
  const errors = [];
  const fail = (message) => errors.push(message);

  if (!isObject(data)) return ["lifecycle artifact không phải object"];
  if (!data.browser) fail("thiếu phiên bản browser");
  if (data.experiment?.name !== "mv3-service-worker-restart-during-server-job") fail("thiếu hoặc sai experiment.name");
  if (data.experiment?.requiredIterations !== 3) fail("experiment.requiredIterations không phải 3");
  if (data.experiment?.jobDurationMs !== JOB_DURATION_MS) fail("experiment.jobDurationMs không phải 62000");
  if (data.experiment?.forcedStopAfterMs !== FORCED_STOP_AFTER_MS) fail("experiment.forcedStopAfterMs không phải 35000");
  if (!Array.isArray(data.requests) || data.requests.length === 0) fail("log request phía server rỗng hoặc thiếu");

  let serverHost = null;
  try {
    const serverUrl = new URL(data.serverUrl);
    serverHost = serverUrl.host;
    if (serverUrl.hostname !== "127.0.0.1") fail(`serverUrl hostname "${serverUrl.hostname}", mong đợi 127.0.0.1`);
  } catch {
    fail("serverUrl không parse được");
  }

  const iterations = Array.isArray(data.lifecycle?.iterations) ? data.lifecycle.iterations : [];
  if (iterations.length !== 3) fail(`lifecycle có ${iterations.length}/3 iteration`);

  const requests = Array.isArray(data.requests) ? data.requests : [];
  const jobPosts = requests.filter((request) => request.method === "POST" && request.path === "/v1/jobs/start");
  if (jobPosts.length !== 3) fail(`log server có ${jobPosts.length}/3 POST /v1/jobs/start`);

  iterations.forEach((iteration, index) => {
    const tag = `lifecycle iteration ${index}`;
    const expectedJobId = `job-${index + 1}`;
    if (iteration.jobId !== expectedJobId) fail(`${tag}: jobId "${iteration.jobId}", mong đợi "${expectedJobId}"`);
    if (iteration.jobDurationMs !== JOB_DURATION_MS) fail(`${tag}: jobDurationMs ${iteration.jobDurationMs}, mong đợi ${JOB_DURATION_MS}`);
    if (iteration.start?.status !== 202) fail(`${tag}: start status ${iteration.start?.status}, mong đợi 202`);
    if (iteration.start?.body?.jobId !== expectedJobId) fail(`${tag}: start body jobId "${iteration.start?.body?.jobId}", mong đợi "${expectedJobId}"`);
    if (iteration.start?.body?.state !== "running") fail(`${tag}: start state "${iteration.start?.body?.state}", mong đợi running`);

    const forcedStop = iteration.forcedStop;
    if (forcedStop?.found !== true) fail(`${tag}: không tìm thấy service worker target để ép dừng`);
    if (forcedStop?.targetGoneAfterClose !== true) fail(`${tag}: CDP sau close vẫn còn target hoặc thiếu xác nhận target biến mất`);
    const targetId = forcedStop?.targetId;
    const beforeWorkers = forcedStop?.cdp?.before?.response?.extensionServiceWorkers;
    if (forcedStop?.cdp?.before?.method !== "Target.getTargets") fail(`${tag}: thiếu response Target.getTargets trước close`);
    if (!Array.isArray(beforeWorkers) || !beforeWorkers.some((target) => target.targetId === targetId)) {
      fail(`${tag}: Target.getTargets trước close không chứa target ${targetId}`);
    }
    if (forcedStop?.cdp?.close?.method !== "Target.closeTarget") fail(`${tag}: thiếu method Target.closeTarget`);
    if (forcedStop?.cdp?.close?.params?.targetId !== targetId) fail(`${tag}: Target.closeTarget không nhắm đúng targetId`);
    if (forcedStop?.cdp?.close?.response === null || forcedStop?.cdp?.close?.response === undefined) {
      fail(`${tag}: thiếu response Target.closeTarget`);
    }
    if (forcedStop?.cdp?.close?.response?.success !== true) fail(`${tag}: response Target.closeTarget không báo success true`);
    const afterPolls = forcedStop?.cdp?.afterPolls;
    if (!Array.isArray(afterPolls) || afterPolls.length === 0) {
      fail(`${tag}: thiếu response Target.getTargets sau close`);
    } else {
      const lastAfter = afterPolls[afterPolls.length - 1];
      if (lastAfter.method !== "Target.getTargets") fail(`${tag}: response sau close cuối không phải Target.getTargets`);
      const workers = lastAfter.response?.extensionServiceWorkers;
      if (!Array.isArray(workers) || workers.some((target) => target.targetId === targetId)) {
        fail(`${tag}: Target.getTargets sau close vẫn còn target ${targetId}`);
      }
    }

    const early = iteration.earlyStatus;
    if (iteration.forcedStopAfterMs !== FORCED_STOP_AFTER_MS) fail(`${tag}: forcedStopAfterMs ${iteration.forcedStopAfterMs}, mong đợi ${FORCED_STOP_AFTER_MS}`);
    if (!Number.isFinite(iteration.earlyPollElapsedMs) || iteration.earlyPollElapsedMs <= FORCED_STOP_AFTER_MS || iteration.earlyPollElapsedMs >= JOB_DURATION_MS) {
      fail(`${tag}: earlyPollElapsedMs ${iteration.earlyPollElapsedMs}, mong đợi hữu hạn trong (${FORCED_STOP_AFTER_MS}, ${JOB_DURATION_MS})`);
    }
    if (early?.status !== 200) fail(`${tag}: early status HTTP ${early?.status}, mong đợi 200`);
    if (early?.body?.jobId !== expectedJobId) fail(`${tag}: early đọc jobId "${early?.body?.jobId}", mong đợi "${expectedJobId}"`);
    if (early?.body?.state !== "running") fail(`${tag}: early state "${early?.body?.state}", mong đợi running`);
    if (typeof early?.body?.elapsedMs !== "number" || early.body.elapsedMs >= JOB_DURATION_MS || early.body.elapsedMs < 30000) {
      fail(`${tag}: early elapsedMs ${early?.body?.elapsedMs}, mong đợi trong [30000, ${JOB_DURATION_MS})`);
    }
    const startBootId = iteration.start?.bootId;
    const earlyBootId = early?.bootId;
    if (!isNonEmptyString(startBootId)) fail(`${tag}: start.bootId không phải chuỗi không trống`);
    if (!isNonEmptyString(earlyBootId)) fail(`${tag}: earlyStatus.bootId không phải chuỗi không trống`);
    if (isNonEmptyString(startBootId) && isNonEmptyString(earlyBootId) && startBootId === earlyBootId) {
      fail(`${tag}: bootId gốc early trùng bootId gốc lúc start`);
    }
    if (iteration.bootAtStart !== startBootId) fail(`${tag}: bootAtStart không khớp start.bootId`);
    if (iteration.bootAtEarlyStatus !== earlyBootId) fail(`${tag}: bootAtEarlyStatus không khớp earlyStatus.bootId`);
    const expectedBootChangedAtEarly = isNonEmptyString(startBootId) && isNonEmptyString(earlyBootId) && startBootId !== earlyBootId;
    if (iteration.bootChangedAtEarly !== expectedBootChangedAtEarly) fail(`${tag}: bootChangedAtEarly không khớp bootId gốc`);
    if (iteration.bootChangedAtEarly !== true) fail(`${tag}: bootChangedAtEarly không phải true`);

    const finalStatus = iteration.finalStatus;
    if (finalStatus?.status !== 200) fail(`${tag}: final status HTTP ${finalStatus?.status}, mong đợi 200`);
    if (finalStatus?.body?.jobId !== expectedJobId) fail(`${tag}: final đọc jobId "${finalStatus?.body?.jobId}", mong đợi "${expectedJobId}"`);
    if (finalStatus?.body?.state !== "complete") fail(`${tag}: final state "${finalStatus?.body?.state}", mong đợi complete`);
    if (typeof finalStatus?.body?.elapsedMs !== "number" || finalStatus.body.elapsedMs < JOB_DURATION_MS) {
      fail(`${tag}: final elapsedMs ${finalStatus?.body?.elapsedMs}, mong đợi >= ${JOB_DURATION_MS}`);
    }
    const finalBootId = finalStatus?.bootId;
    if (!isNonEmptyString(finalBootId)) fail(`${tag}: finalStatus.bootId không phải chuỗi không trống`);
    if (iteration.bootAtFinalStatus !== finalBootId) fail(`${tag}: bootAtFinalStatus không khớp finalStatus.bootId`);
    if (iteration.bootAtStatus !== finalBootId) fail(`${tag}: bootAtStatus không khớp finalStatus.bootId`);
    const expectedBootChanged = isNonEmptyString(startBootId) && isNonEmptyString(finalBootId) && startBootId !== finalBootId;
    if (iteration.bootChanged !== expectedBootChanged) fail(`${tag}: bootChanged không khớp bootId start và final`);

    const post = jobPosts.find((request) => request.query?.iteration === String(index));
    if (!post) {
      fail(`${tag}: log server thiếu POST start cho iteration ${index}`);
    } else {
      if (post.host !== serverHost) fail(`${tag}: POST start Host "${post.host}", mong đợi "${serverHost}"`);
      if (post.status !== 202) fail(`${tag}: POST start server status ${post.status}, mong đợi 202`);
      if (post.authorization !== "valid") fail(`${tag}: POST start authorization "${post.authorization}", mong đợi valid`);
      if (!String(post.origin ?? "").startsWith("chrome-extension://")) fail(`${tag}: POST start Origin "${post.origin}" không phải chrome-extension`);
      if (post.responseBody?.jobId !== expectedJobId) fail(`${tag}: responseBody POST start jobId "${post.responseBody?.jobId}", mong đợi "${expectedJobId}"`);
    }

    const statusGets = requests
      .filter((request) => request.method === "GET" && request.path === "/v1/jobs/status" && request.query?.jobId === expectedJobId)
      .sort((a, b) => a.tMs - b.tMs);
    if (statusGets.length < 2) fail(`${tag}: log server có ${statusGets.length} GET status cho ${expectedJobId}, mong đợi ít nhất 2`);
    for (const get of statusGets) {
      if (get.host !== serverHost) fail(`${tag}: GET status seq ${get.seq} Host "${get.host}", mong đợi "${serverHost}"`);
      if (get.authorization !== "valid") fail(`${tag}: GET status seq ${get.seq} authorization "${get.authorization}", mong đợi valid`);
      if (!String(get.origin ?? "").startsWith("chrome-extension://")) fail(`${tag}: GET status seq ${get.seq} Origin "${get.origin}" không phải chrome-extension`);
      if (get.status !== 200) fail(`${tag}: GET status seq ${get.seq} server status ${get.status}, mong đợi 200`);
    }
    const earlyMatch = statusGets.find((request) =>
      request.responseBody?.state === "running" &&
      request.responseBody?.jobId === expectedJobId &&
      request.responseBody?.elapsedMs === early?.body?.elapsedMs &&
      request.responseBody?.elapsedMs < JOB_DURATION_MS
    );
    if (!earlyMatch) fail(`${tag}: log server không có response running khớp elapsedMs client ${early?.body?.elapsedMs}`);
    const finalMatch = statusGets.find((request) =>
      request.responseBody?.state === "complete" &&
      request.responseBody?.jobId === expectedJobId &&
      request.responseBody?.elapsedMs === finalStatus?.body?.elapsedMs &&
      request.responseBody?.elapsedMs >= JOB_DURATION_MS &&
      earlyMatch && request.tMs > earlyMatch.tMs
    );
    if (!finalMatch) fail(`${tag}: log server không có response complete sau running khớp elapsedMs client ${finalStatus?.body?.elapsedMs}`);
  });

  return errors;
}

function clone(data) {
  return JSON.parse(JSON.stringify(data));
}

function firstIteration(data) {
  return data.lifecycle.iterations[0];
}

function firstRunningGet(data) {
  const first = firstIteration(data);
  return data.requests.find((request) =>
    request.method === "GET" &&
    request.path === "/v1/jobs/status" &&
    request.query?.jobId === first.jobId &&
    request.responseBody?.state === "running"
  );
}

function runSelfTest(data) {
  const mutations = [
    ["early đã complete", (d) => { firstIteration(d).earlyStatus.body.state = "complete"; }],
    ["early boot trùng boot start", (d) => { const it = firstIteration(d); it.earlyStatus.bootId = it.bootAtStart; it.bootAtEarlyStatus = it.bootAtStart; it.bootChangedAtEarly = false; }],
    ["riêng earlyStatus.bootId bằng start.bootId", (d) => { const it = firstIteration(d); it.earlyStatus.bootId = it.start.bootId; }],
    ["riêng xóa earlyStatus.bootId", (d) => { delete firstIteration(d).earlyStatus.bootId; }],
    ["riêng start.bootId bằng earlyStatus.bootId", (d) => { const it = firstIteration(d); it.start.bootId = it.earlyStatus.bootId; }],
    ["riêng earlyPollElapsedMs âm", (d) => { firstIteration(d).earlyPollElapsedMs = -1; }],
    ["early sai jobId", (d) => { firstIteration(d).earlyStatus.body.jobId = "job-99"; }],
    ["thiếu response closeTarget", (d) => { delete firstIteration(d).forcedStop.cdp.close.response; }],
    ["closeTarget báo thất bại", (d) => { firstIteration(d).forcedStop.cdp.close.response.success = false; }],
    ["target vẫn còn sau close", (d) => {
      const stop = firstIteration(d).forcedStop;
      const target = stop.cdp.before.response.extensionServiceWorkers.find((item) => item.targetId === stop.targetId);
      stop.targetGoneAfterClose = false;
      stop.cdp.afterPolls.at(-1).response.extensionServiceWorkers.push(target);
    }],
    ["final không complete", (d) => { firstIteration(d).finalStatus.body.state = "running"; }],
    ["server thiếu running tương ứng", (d) => { const get = firstRunningGet(d); get.responseBody.elapsedMs += 1; }],
    ["Host status không phải loopback", (d) => { const get = firstRunningGet(d); get.host = "example.invalid"; }],
    ["thiếu log start job", (d) => { d.requests = d.requests.filter((request) => !(request.method === "POST" && request.path === "/v1/jobs/start" && request.query?.iteration === "0")); }],
    ["final elapsed quá ngắn", (d) => { firstIteration(d).finalStatus.body.elapsedMs = 30000; }],
  ];
  const failures = [];
  const baseline = checkLifecycleResults(clone(data));
  if (baseline.length !== 0) failures.push(`artifact gốc đã có ${baseline.length} lỗi, selftest vô nghĩa`);
  for (const [name, mutate] of mutations) {
    const copy = clone(data);
    mutate(copy);
    const errors = checkLifecycleResults(copy);
    if (errors.length === 0) failures.push(`selftest "${name}": không phát hiện được lỗi`);
  }
  return { failures, mutationCount: mutations.length };
}

const args = process.argv.slice(2);
const selftest = args.includes("--selftest");
const resultsPath = args.find((arg) => !arg.startsWith("--")) ?? path.join(spikeRoot, "lifecycle-results.json");
const data = JSON.parse(fs.readFileSync(resultsPath, "utf8"));

if (selftest) {
  const { failures, mutationCount } = runSelfTest(data);
  if (failures.length === 0) {
    console.log(`lifecycle selftest qua: cả ${mutationCount} bản lỗi trong bộ nhớ đều bị phát hiện`);
  } else {
    for (const failure of failures) console.error("selftest FAIL:", failure);
    process.exit(1);
  }
} else {
  const errors = checkLifecycleResults(data);
  if (errors.length === 0) {
    console.log("lifecycle-results.json hợp lệ: boot khác đọc running trước khi complete, CDP và log server tương ứng đều khớp");
  } else {
    for (const error of errors) console.error("FAIL:", error);
    console.error(`${errors.length} lỗi`);
    process.exit(1);
  }
}
