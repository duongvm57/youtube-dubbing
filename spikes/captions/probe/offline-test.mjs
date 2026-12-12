#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const probeDirectory = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(probeDirectory, "../../..");
const probeSource = readFileSync(join(probeDirectory, "caption-probe.js"), "utf8");
const standardRaw = readFileSync(join(repoRoot, "extension/test/fixtures/captions/standard-10min.json3"), "utf8");
const edgeRaw = readFileSync(join(repoRoot, "extension/test/fixtures/captions/edge-cases.json3"), "utf8");

function executableCandidates(directory, depth, found) {
  if (depth < 0 || !existsSync(directory)) {
    return found;
  }
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    let stats;
    try {
      stats = statSync(path);
    } catch {
      continue;
    }
    if (stats.isDirectory()) {
      executableCandidates(path, depth - 1, found);
    } else if ((entry === "chrome-headless-shell" || entry === "chrome") && stats.isFile()) {
      found.push(path);
    }
  }
  return found;
}

function findChromium() {
  const home = process.env.HOME || "";
  const candidates = [];
  if (process.env.CHROMIUM_BIN) {
    candidates.push(process.env.CHROMIUM_BIN);
  }
  if (home) {
    candidates.push(...executableCandidates(join(home, ".cache/ms-playwright"), 4, []));
  }
  candidates.push(
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
    "/opt/google/chrome/chrome",
  );
  const existing = candidates.filter((path, index) => path && candidates.indexOf(path) === index && existsSync(path));
  existing.sort((left, right) => {
    const leftShell = left.includes("chrome-headless-shell") ? 0 : 1;
    const rightShell = right.includes("chrome-headless-shell") ? 0 : 1;
    return leftShell - rightShell;
  });
  if (!existing[0]) {
    throw new Error("không tìm thấy Chromium; đặt CHROMIUM_BIN hoặc cài Chromium của Playwright");
  }
  return existing[0];
}

function scriptSafe(source) {
  return source.replace(/<\/script/gi, "<\\/script");
}

function harnessHtml() {
  const harnessPrefix = `
class FakeXMLHttpRequest {
  constructor() {
    this.listeners = {};
    this.responseType = "";
    this.status = 0;
    this.responseText = "";
    this.readyState = 0;
  }
  open(method, url) {
    this.method = method;
    this.url = url;
    this.readyState = 1;
  }
  setRequestHeader() {}
  addEventListener(type, listener, options) {
    if (!this.listeners[type]) {
      this.listeners[type] = [];
    }
    this.listeners[type].push({ listener, once: Boolean(options && options.once) });
  }
  removeEventListener(type, listener) {
    this.listeners[type] = (this.listeners[type] || []).filter((entry) => entry.listener !== listener);
  }
  dispatchEvent(type) {
    for (const entry of Array.from(this.listeners[type] || [])) {
      if (entry.once) {
        this.removeEventListener(type, entry.listener);
      }
      entry.listener.call(this, { type });
    }
  }
  send() {
    const scenario = window.__fakeScenario;
    setTimeout(() => {
      this.status = scenario.status;
      this.responseText = scenario.body;
      this.readyState = 4;
      this.dispatchEvent("loadend");
    }, scenario.delayMs);
  }
  abort() {}
}
window.XMLHttpRequest = FakeXMLHttpRequest;
window.__downloadClicks = 0;
const originalAnchorClick = HTMLAnchorElement.prototype.click;
HTMLAnchorElement.prototype.click = function click() {
  if (this.download && typeof this.href === "string" && this.href.startsWith("blob:")) {
    window.__downloadClicks += 1;
    return;
  }
  return originalAnchorClick.apply(this, arguments);
};

function fakeResponse(scenario) {
  return {
    status: scenario.status,
    clone() {
      return {
        text() {
          return Promise.resolve(scenario.body);
        },
      };
    },
    text() {
      return Promise.resolve(scenario.body);
    },
  };
}
window.fetch = function fetch() {
  const scenario = window.__fakeScenario;
  return new Promise((resolve) => {
    setTimeout(() => resolve(fakeResponse(scenario)), scenario.delayMs);
  });
};

function timedtextUrl(scenario) {
  const kind = scenario.kind ? "&kind=" + scenario.kind : "";
  const tlang = scenario.tlang ? "&tlang=" + scenario.tlang : "";
  return "https://youtube.test/api/timedtext?v=fixture&lang=" + scenario.lang + kind + "&fmt=json3" + tlang;
}

function triggerNetwork(scenario) {
  if (scenario.noNetwork) {
    return;
  }
  if (scenario.transport === "fetch") {
    window.fetch(timedtextUrl(scenario));
    return;
  }
  const xhr = new XMLHttpRequest();
  xhr.open("GET", timedtextUrl(scenario));
  xhr.send();
}

function updateFakeCaption(scenario, timeS) {
  const target = document.getElementById("fake-caption-text");
  if (!scenario.seekSimulation || !target) {
    return;
  }
  let activeText = "";
  try {
    const payload = JSON.parse(scenario.body);
    for (const event of payload.events || []) {
      const startS = Number(event.tStartMs) / 1000;
      const endS = startS + Number(event.dDurationMs) / 1000;
      if (timeS >= startS && timeS < endS) {
        activeText = (event.segs || []).map((segment) => segment.utf8 || "").join("");
      }
    }
  } catch {
  }
  target.textContent = scenario.wrongCaption && timeS >= 3 ? "wrong cue" : activeText;
}

function installPlayer(scenario) {
  const previous = document.getElementById("movie_player");
  if (previous) {
    previous.remove();
  }
  const player = document.createElement("div");
  player.id = "movie_player";
  document.body.appendChild(player);
  let currentTime = scenario.currentTime;
  let playing = false;
  let playbackStartedAt = 0;
  let playbackStartTime = currentTime;
  let playbackTimer = null;
  function stopPlayback() {
    playing = false;
    if (playbackTimer) {
      clearInterval(playbackTimer);
      playbackTimer = null;
    }
  }
  updateFakeCaption(scenario, currentTime);
  player.getPlayerResponse = function getPlayerResponse() {
    if (scenario.notReady) return null;
    return {
      videoDetails: { videoId: scenario.videoId || "fixture" },
      playabilityStatus: { status: "OK" },
      captions: {
        playerCaptionsTracklistRenderer: {
          captionTracks: scenario.tracks,
          translationLanguages: [{ languageCode: "vi", languageName: "Vietnamese" }],
        },
      },
    };
  };
  player.getCurrentTime = function getCurrentTime() {
    return currentTime;
  };
  player.getDuration = function getDuration() {
    return 600;
  };
  player.getPlayerState = function getPlayerState() {
    return playing ? 1 : 2;
  };
  player.getPlaybackRate = function getPlaybackRate() {
    return 1;
  };
  player.seekTo = function seekTo(value) {
    if (scenario.videoId === "replacement") scenario.staleSeek = true;
    if (scenario.switchDuringSeek) {
      setTimeout(() => {
        stopPlayback();
        scenario.videoId = "replacement";
      }, 75);
    }
    currentTime = value;
    playbackStartTime = value;
    playbackStartedAt = performance.now();
    updateFakeCaption(scenario, currentTime);
  };
  player.playVideo = function playVideo() {
    if (!scenario.seekSimulation || playing) {
      return;
    }
    playing = true;
    playbackStartedAt = performance.now();
    playbackStartTime = currentTime;
    playbackTimer = setInterval(() => {
      currentTime = playbackStartTime + (performance.now() - playbackStartedAt) / 1000;
      updateFakeCaption(scenario, currentTime);
    }, 25);
  };
  player.pauseVideo = function pauseVideo() {
    if (scenario.videoId === "replacement") scenario.stalePause = true;
    stopPlayback();
  };
  player.loadModule = function loadModule() {};
  player.setOption = function setOption(module, key) {
    if (module === "captions" && key === "track") {
      triggerNetwork(scenario);
    }
  };
}

function tracks() {
  return [{ languageCode: "en", kind: "asr", vssId: ".en" }];
}
`;

  const harnessRun = `
const standardRaw = ${JSON.stringify(standardRaw)};
const edgeRaw = ${JSON.stringify(edgeRaw)};
const baseScenario = {
  lang: "en",
  kind: "asr",
  transport: "xhr",
  status: 200,
  body: standardRaw,
  delayMs: 25,
  currentTime: 0,
  tracks: tracks(),
  noNetwork: false,
  seekSimulation: false,
};

function sparseBody() {
  const source = JSON.parse(standardRaw);
  const events = source.events.slice(0, 2).map((event, index) => ({
    ...event,
    tStartMs: index * 5000,
    dDurationMs: 2000,
  }));
  return JSON.stringify({ ...source, events });
}

function overlapAsrBody() {
  return JSON.stringify({
    wireMagic: "pb3",
    events: [
      { tStartMs: 0, dDurationMs: 2000, segs: [{ utf8: "this is" }] },
      { tStartMs: 1500, dDurationMs: 2000, segs: [{ utf8: "this is a test" }] },
      { tStartMs: 3000, dDurationMs: 2000, segs: [{ utf8: "a test continuing" }] },
      { tStartMs: 5000, dDurationMs: 1000, segs: [{ utf8: "\\n" }] },
    ],
  });
}

async function runOne(caseId, overrides, probeOverrides) {
  const scenario = { ...baseScenario, ...overrides, tracks: overrides.tracks === undefined ? tracks() : overrides.tracks };
  window.__fakeScenario = scenario;
  installPlayer(scenario);
  return window.__captionProbeRun({
    caseId,
    auth: "signed_in",
    download: false,
    measureSeek: false,
    timeoutMs: 1200,
    ...(probeOverrides || {}),
  });
}

(async () => {
  const rows = [];
  rows.push(await runOne("empty0", { body: "", transport: "xhr" }));
  rows.push(await runOne("noTrack", { tracks: [], noNetwork: true }));
  rows.push(await runOne("notReady", { notReady: true, noNetwork: true }));
  rows.push(await runOne("oldVideo", { videoId: "new-video" }));
  rows.push(await runOne("wrongLang", { lang: "fr" }));
  rows.push(await runOne("missingTranslation", {}, { translationLanguage: "vi" }));
  rows.push(await runOne("forbidden", { status: 403, body: "forbidden", transport: "fetch" }));
  rows.push(await runOne("throttled", { status: 429, body: "", transport: "xhr" }));
  rows.push(await runOne("standard195", { transport: "fetch" }, { download: true }));
  rows.push(await runOne(
    "translatedVi",
    { body: edgeRaw, transport: "fetch", tlang: "vi" },
    { translationLanguage: "vi" },
  ));
  rows.push(await runOne("mergeAsr", { body: overlapAsrBody(), transport: "xhr" }));
  rows.push(await runOne(
    "V01",
    { body: sparseBody(), transport: "fetch", seekSimulation: true },
    { measureSeek: true, seekTimeoutMs: 5000 },
  ));
  const dense = JSON.stringify({ events: ["previous", "target", "later"].map((utf8, index) => ({
    tStartMs: index * 3000, dDurationMs: 3000, segs: [{ utf8 }],
  })) });
  rows.push(await runOne("dense", { body: dense, seekSimulation: true }, { measureSeek: true }));
  const serverTransitions = [];
  for (const previousStartS of [0, 1]) {
    const observe = window.__watchCaptionServer();
    const measured = await observe({ video: "fixture", started: 0, ready: 0, minutes: [],
      target: {previousStartS, startS: 3, endS: 6}, payload: {case_id: "dense", sources: {server: {status: "read"}}} });
    serverTransitions.push(measured.sources.server.seek_timestamp_error_ms ?? null);
  }
  rows.push(await runOne("denseMismatch", { body: dense, seekSimulation: true, wrongCaption: true },
    { measureSeek: true, seekTimeoutMs: 3500 }));
  const switched = await runOne("switchDuringSeek",
    { body: sparseBody(), seekSimulation: true, switchDuringSeek: true },
    { measureSeek: true, seekTimeoutMs: 3500 });
  const interrupted = { row: switched.sources.page, staleSeek: !!window.__fakeScenario.staleSeek,
    stalePause: !!window.__fakeScenario.stalePause };
  for (let index = 1; index <= 5; index += 1) {
    rows.push(await runOne("SPA" + index, { transport: index % 2 ? "xhr" : "fetch" }));
  }
  window.__fakeScenario = { ...baseScenario, body: sparseBody(), seekSimulation: true };
  installPlayer(window.__fakeScenario);
  const finish = window.__watchCaptionServer();
  const started = Date.now();
  await new Promise(resolve => setTimeout(resolve, 150));
  const paired = await finish({ video: "fixture", started, ready: started + 100, minutes: [1],
    target: {startS: 5, endS: 7}, payload: {case_id: "V01", sources: {server: {status: "read"}}} });
  const finishLate = window.__watchCaptionServer();
  const late = await finishLate({ video: "fixture", started: started - 5000, ready: started - 2000,
    minutes: [1], target: null, payload: {case_id: "V02", sources: {server: {status: "read"}}} });
  if ("next_minute_cue_ready" in late.sources.server) throw new Error("Missing samples must stay unknown");
  const finishFast = window.__watchCaptionServer({ download: false });
  const fastStarted = Date.now();
  await new Promise(resolve => setTimeout(resolve, 20));
  const fast = await finishFast({ video: "fixture", started: fastStarted, ready: fastStarted + 15,
    minutes: [1], target: null, payload: {case_id: "V03", sources: {server: {status: "read"}}} });
  const finishSkewed = window.__watchCaptionServer({ download: false });
  const skewedStarted = Date.now() + 5000;
  await new Promise(resolve => setTimeout(resolve, 20));
  const skewed = await finishSkewed({ video: "fixture", started: skewedStarted, ready: skewedStarted + 15,
    minutes: [], target: null, payload: {case_id: "V04", sources: {server: {status: "read"}}} });
  const finishSmallSkew = window.__watchCaptionServer({ download: false });
  const smallSkewWatchStarted = Date.now();
  await new Promise(resolve => setTimeout(resolve, 150));
  const smallSkewStarted = smallSkewWatchStarted + 130;
  const smallSkew = await finishSmallSkew({ video: "fixture", started: smallSkewStarted, ready: smallSkewStarted + 100,
    minutes: [1], target: null, payload: {case_id: "V05", sources: {server: {status: "read"}}} });
  const finishNoTrack = window.__watchCaptionServer({ download: false });
  const noTrackFinished = await finishNoTrack({ video: "fixture", started: 0, ready: 0,
    minutes: [1], target: null, payload: {case_id: "V06", sources: {server: {status: "no_track"}}} });
  const finishTrackError = window.__watchCaptionServer({ download: false });
  const trackErrorFinished = await finishTrackError({ video: "fixture", started: 0, ready: 0,
    minutes: [1], target: null, payload: {case_id: "V07", sources: {server: {status: "track_error", error_kind: "403"}}} });
  const payload = { rows, paired, fast, skewed, smallSkew, noTrackFinished, trackErrorFinished, interrupted, serverTransitions, userAgent: navigator.userAgent, downloadClicks: window.__downloadClicks };
  document.getElementById("results").textContent = btoa(JSON.stringify(payload));
})();
`;

  return `<!doctype html>
<html>
<head><meta charset="utf-8"><title>caption probe offline test</title></head>
<body>
<pre id="results"></pre>
<div id="fake-captions"><span id="fake-caption-text" class="ytp-caption-segment"></span></div>
<script>${scriptSafe(harnessPrefix)}</script>
<script>window.__CAPTION_PROBE_AUTO_RUN__ = false;</script>
<script>${scriptSafe(probeSource)}</script>
<script>${scriptSafe(harnessRun)}</script>
</body>
</html>
`;
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function assertBlank(value, message) {
  assert(value === "", message);
}

function validate({ rows, downloadClicks, paired, fast, skewed, smallSkew, noTrackFinished, trackErrorFinished, interrupted, serverTransitions }) {
  assert(Number.isFinite(serverTransitions[0]) && Math.abs(serverTransitions[0]) < 100,
    "Thiếu phép đo server khi hai cue liên tục");
  assert(serverTransitions[1] === null, "Không ghép hai cue khác mốc thời gian");
  assert(!interrupted.staleSeek && !interrupted.stalePause, "Probe đã tua hoặc pause video mới");
  assertBlank(interrupted.row.seek_timestamp_error_ms, "Không lấy timestamp từ video mới");
  assert(interrupted.row.notes.includes("video_changed"), "Thiếu lý do hủy đo");
  const expectedTopKeys = ["case_id", "browser", "browser_version", "auth", "sources"];
  const expectedPageKeys = [
    "status",
    "error_kind",
    "first_cue_latency_ms",
    "next_minute_cue_ready",
    "seek_timestamp_error_ms",
    "text_cue_count",
    "segment_count",
    "notes",
  ];
  assert(Array.isArray(rows), "payload không có rows");
  assert(rows.length === 19, `cần 19 kết quả, nhận ${rows.length}`);
  const dense = rows.find(row => row.case_id === "dense").sources.page;
  assert(Number.isFinite(dense.seek_timestamp_error_ms) && Math.abs(dense.seek_timestamp_error_ms) < 100,
    "Thiếu số đo chuyển cue liên tục");
  assertBlank(rows.find(row => row.case_id === "denseMismatch").sources.page.seek_timestamp_error_ms,
    "Không đo nhầm cue khi chữ không khớp");
  assert(paired.sources.server.next_minute_cue_ready === "yes", "Thiếu playhead nguồn server");
  assert(Math.abs(paired.sources.server.seek_timestamp_error_ms) < 300, "Thiếu phép đo seek nguồn server");
  assert(fast.sources.server.next_minute_cue_ready === "yes",
    `probe nhanh 15ms next_minute_cue_ready=${fast.sources.server.next_minute_cue_ready}`);
  assert(skewed.sources.server.next_minute_cue_ready === "no",
    `clock skew +5000ms next_minute_cue_ready=${skewed.sources.server.next_minute_cue_ready}`);
  assert(smallSkew.sources.server.next_minute_cue_ready === "yes",
    `clock skew +80ms next_minute_cue_ready=${smallSkew.sources.server.next_minute_cue_ready}`);
  assert(noTrackFinished.sources.server.next_minute_cue_ready === undefined,
    "no_track với started=ready=0 không được ghi next_minute_cue_ready");
  assert(trackErrorFinished.sources.server.next_minute_cue_ready === undefined,
    "track_error/403 với started=ready=0 không được ghi next_minute_cue_ready");
  assert(downloadClicks === 5, `download click=${downloadClicks}, kỳ vọng 5`);
  for (const row of rows) {
    assert(row && typeof row === "object", "có kết quả null");
    assert(JSON.stringify(Object.keys(row).sort()) === JSON.stringify([...expectedTopKeys].sort()), `row ${row.case_id} không đúng top-level schema`);
    assert(row.sources && typeof row.sources === "object", `row ${row.case_id} thiếu sources`);
    assert(JSON.stringify(Object.keys(row.sources).sort()) === JSON.stringify(["page"]), `row ${row.case_id} sources khác page-only`);
    const page = row.sources.page;
    assert(page && typeof page === "object", `row ${row.case_id} thiếu sources.page`);
    assert(JSON.stringify(Object.keys(page).sort()) === JSON.stringify([...expectedPageKeys].sort()), `row ${row.case_id} sources.page không đúng schema`);
    assert(!/(https?:\/\/|sig=|signature=|Câu tổng hợp)/.test(page.notes), `row ${row.case_id} notes lọt URL/chữ ký/nội dung`);
  }

  const rowByCase = new Map(rows.map((row) => [row.case_id, row]));
  const byCase = new Map(rows.map((row) => [row.case_id, row.sources.page]));
  const empty = byCase.get("empty0");
  assert(empty.status === "track_error", `empty0 status=${empty.status}`);
  assert(empty.error_kind === "0_byte", `empty0 error_kind=${empty.error_kind}`);
  assertBlank(empty.text_cue_count, "empty0 không được có text_cue_count");

  const noTrack = byCase.get("noTrack");
  assertBlank(byCase.get("notReady").status, "player chưa sẵn sàng không phải no_track");
  for (const id of ["oldVideo", "wrongLang", "missingTranslation"]) {
    assert(byCase.get(id).status === "track_error", `${id} không được dùng response sai track`);
  }
  assert(noTrack.status === "no_track", `noTrack status=${noTrack.status}`);
  assertBlank(noTrack.error_kind, "noTrack không được có error_kind");

  const forbidden = byCase.get("forbidden");
  assert(forbidden.status === "track_error", `forbidden status=${forbidden.status}`);
  assert(forbidden.error_kind === "403", `forbidden error_kind=${forbidden.error_kind}`);

  const throttled = byCase.get("throttled");
  assert(throttled.status === "track_error", `throttled status=${throttled.status}`);
  assert(throttled.error_kind === "429", `throttled error_kind=${throttled.error_kind}`);

  const standardRow = rowByCase.get("standard195");
  const standard = byCase.get("standard195");
  assert(standard.status === "read", `standard195 status=${standard.status}`);
  assert(standard.text_cue_count === 195, `standard195 text_cue_count=${standard.text_cue_count}`);
  assert(standard.segment_count === 195, `standard195 segment_count=${standard.segment_count}`);
  assert(standard.next_minute_cue_ready === "yes", `standard195 next_minute_cue_ready=${standard.next_minute_cue_ready}`);
  assert(typeof standard.first_cue_latency_ms === "number" && standard.first_cue_latency_ms > 0, `standard195 latency=${standard.first_cue_latency_ms}`);
  assert(standardRow.browser === "chrome", `standard195 browser=${standardRow.browser}`);
  assert(standardRow.browser_version !== "", "standard195 thiếu browser_version");

  const translated = byCase.get("translatedVi");
  assert(translated.status === "read", `translatedVi status=${translated.status}`);
  assert(translated.notes.includes("tlang_response=vi"), `translatedVi notes=${translated.notes}`);
  assert(translated.text_cue_count === 3, `translatedVi text_cue_count=${translated.text_cue_count}`);
  assert(translated.segment_count === 1, `translatedVi segment_count=${translated.segment_count}`);

  const merge = byCase.get("mergeAsr");
  assert(merge.status === "read", `mergeAsr status=${merge.status}`);
  assert(merge.text_cue_count === 3, `mergeAsr text_cue_count=${merge.text_cue_count}`);
  assert(merge.segment_count === 1, `mergeAsr segment_count=${merge.segment_count}`);

  const seekSparse = byCase.get("V01");
  assert(seekSparse.status === "read", `seekSparse/V01 status=${seekSparse.status}`);
  assert(typeof seekSparse.seek_timestamp_error_ms === "number", `seekSparse/V01 seek error=${seekSparse.seek_timestamp_error_ms}`);
  assert(Math.abs(seekSparse.seek_timestamp_error_ms) < 300, `seekSparse/V01 seek error=${seekSparse.seek_timestamp_error_ms}`);

  for (let index = 1; index <= 5; index += 1) {
    const row = byCase.get("SPA" + index);
    assert(row.status === "read", `SPA${index} status=${row.status}`);
    assert(row.text_cue_count === 195, `SPA${index} text_cue_count=${row.text_cue_count}`);
  }
}

function exportRequest(argv) {
  if (argv.length === 0) {
    return null;
  }
  if (argv.length === 3 && argv[0] === "--emit-json") {
    return { path: resolve(argv[1]), caseId: argv[2] };
  }
  throw new Error("cú pháp: node spikes/captions/probe/offline-test.mjs [--emit-json <path> <case_id>]");
}

function main() {
  const exportTarget = exportRequest(process.argv.slice(2));
  const chromium = findChromium();
  const tempDirectory = mkdtempSync(join(tmpdir(), "caption-probe-"));
  try {
    mkdirSync(tempDirectory, { recursive: true });
    const htmlPath = join(tempDirectory, "harness.html");
    writeFileSync(htmlPath, harnessHtml());
    const result = spawnSync(
      chromium,
      [
        "--headless",
        "--no-sandbox",
        "--disable-gpu",
        "--disable-dev-shm-usage",
        "--virtual-time-budget=30000",
        "--dump-dom",
        pathToFileURL(htmlPath).href,
      ],
      { encoding: "utf8", maxBuffer: 32 * 1024 * 1024, timeout: 30000 },
    );
    if (result.error) {
      throw result.error;
    }
    if (result.status !== 0) {
      throw new Error(`Chromium exit ${result.status}: ${result.stderr.slice(-1000)}`);
    }
    const match = result.stdout.match(/<pre id="results">([A-Za-z0-9+/=]+)<\/pre>/);
    if (!match) {
      throw new Error(`không thấy kết quả trong DOM: ${result.stdout.slice(-1000)}`);
    }
    const payload = JSON.parse(Buffer.from(match[1], "base64").toString("utf8"));
    validate(payload);
    if (exportTarget) {
      const exported = payload.rows.find((row) => row.case_id === exportTarget.caseId);
      assert(exported, `không có case export ${exportTarget.caseId}`);
      writeFileSync(exportTarget.path, `${JSON.stringify(exported, null, 2)}\n`, "utf8");
    }
    const standard = payload.rows.find((row) => row.case_id === "standard195").sources.page;
    const merge = payload.rows.find((row) => row.case_id === "mergeAsr").sources.page;
    const seekSparse = payload.rows.find((row) => row.case_id === "V01").sources.page;
    console.log(`Chromium: ${chromium}`);
    console.log(`offline probe: 19/19 case pass; standard195 latency=${standard.first_cue_latency_ms}ms, cues=195, segments=195; mergeAsr cues=${merge.text_cue_count}, segments=${merge.segment_count}; seek=${seekSparse.seek_timestamp_error_ms}ms`);
  } finally {
    rmSync(tempDirectory, { recursive: true, force: true });
  }
}

main();
