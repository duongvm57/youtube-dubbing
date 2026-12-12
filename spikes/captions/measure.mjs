import { spawn } from "node:child_process";
import { access, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";

const moduleDirectory = dirname(fileURLToPath(import.meta.url));
const probePath = join(moduleDirectory, "probe", "caption-probe.js");
const serverProbePath = join(moduleDirectory, "server_probe.py");
const serverProcessTimeoutMs = 125000;
const pageProbeTimeoutMs = 35000;
const translationProbeTimeoutMs = 15000;
const evaluateTimeoutMs = 8000;
const finishWatchTimeoutMs = 20000;
const sourceFields = [
  "status",
  "error_kind",
  "first_cue_latency_ms",
  "next_minute_cue_ready",
  "seek_timestamp_error_ms",
  "text_cue_count",
  "segment_count",
  "notes",
];

function readPlayerSnapshot() {
  const player = document.getElementById("movie_player") || document.querySelector(".html5-video-player");
  if (!player || typeof player.getPlayerResponse !== "function") {
    return { videoId: "", playabilityStatus: "", playabilityReason: "", tracks: [], translationLanguages: [] };
  }
  const response = player.getPlayerResponse();
  const renderer = response?.captions?.playerCaptionsTracklistRenderer;
  const tracks = Array.isArray(renderer?.captionTracks)
    ? renderer.captionTracks.map((track) => ({
      languageCode: typeof track?.languageCode === "string" ? track.languageCode : "",
      kind: typeof track?.kind === "string" ? track.kind : "",
      isTranslatable: track?.isTranslatable !== false,
    }))
    : [];
  const translationLanguages = Array.isArray(renderer?.translationLanguages)
    ? renderer.translationLanguages.map((language) => (
      typeof language?.languageCode === "string" ? language.languageCode : ""
    )).filter(Boolean)
    : [];
  return {
    videoId: typeof response?.videoDetails?.videoId === "string" ? response.videoDetails.videoId : "",
    playabilityStatus: typeof response?.playabilityStatus?.status === "string" ? response.playabilityStatus.status : "",
    playabilityReason: typeof response?.playabilityStatus?.reason === "string" ? response.playabilityStatus.reason : "",
    tracks,
    translationLanguages,
  };
}

function runCaptionProbe(config) {
  if (typeof window.__captionProbeRun !== "function") {
    throw new Error("caption_probe_missing");
  }
  return window.__captionProbeRun(config);
}

function startCaptionServerWatch(options) {
  if (typeof window.__startCaptionServerWatch !== "function") {
    throw new Error("caption_server_watch_missing");
  }
  return window.__startCaptionServerWatch(options);
}

function finishCaptionServerWatch(timing) {
  if (typeof window.__finishCaptionServerWatch !== "function") {
    throw new Error("caption_server_finish_missing");
  }
  return window.__finishCaptionServerWatch(timing);
}

function cancelCaptionServerWatch() {
  if (typeof window.__cancelCaptionServerWatch !== "function") {
    return false;
  }
  return window.__cancelCaptionServerWatch();
}

function validateInputs(page, directory, config) {
  if (!page || typeof page.evaluate !== "function") {
    throw new TypeError("measure cần một Playwright Page");
  }
  if (typeof directory !== "string" || !isAbsolute(directory)) {
    throw new TypeError("directory phải là đường dẫn tuyệt đối");
  }
  if (!config || typeof config !== "object" || Array.isArray(config)) {
    throw new TypeError("config phải là object");
  }
  for (const field of ["caseId", "videoId", "browser", "browserVersion", "auth"]) {
    if (typeof config[field] !== "string" || !config[field].trim()) {
      throw new TypeError(`config.${field} phải là string không rỗng`);
    }
  }
  if (!/^[A-Za-z0-9_-]{11}$/.test(config.videoId)) {
    throw new TypeError("config.videoId không phải YouTube video id hợp lệ");
  }
  if (!["chrome", "edge"].includes(config.browser)) {
    throw new TypeError("config.browser phải là chrome hoặc edge");
  }
  if (!["signed_in", "signed_out"].includes(config.auth)) {
    throw new TypeError("config.auth phải là signed_in hoặc signed_out");
  }
  if (!Array.isArray(config.tags) || config.tags.some((tag) => typeof tag !== "string")) {
    throw new TypeError("config.tags phải là mảng string");
  }
}

async function withTimeout(promise, timeoutMs, label) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label}_timeout`)), timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function evaluateWithTimeout(page, fn, arg, timeoutMs, label) {
  return withTimeout(page.evaluate(fn, arg), timeoutMs, label);
}

function appendNote(source, note) {
  if (!note) {
    return;
  }
  source.notes = [source.notes, note].filter(Boolean).join(";");
}

function normalizeSource(source, label) {
  if (!source || typeof source !== "object" || Array.isArray(source)) {
    throw new Error(`${label}_missing`);
  }
  const normalized = {};
  for (const field of sourceFields) {
    normalized[field] = source[field] ?? "";
  }
  if (!normalized.status) {
    normalized.status = "track_error";
    normalized.error_kind = "other";
    appendNote(normalized, "measure_incomplete");
  }
  if (normalized.status === "track_error" && !normalized.error_kind) {
    normalized.error_kind = "other";
  }
  if (normalized.status !== "track_error") {
    normalized.error_kind = "";
  }
  if (!["read", "no_track", "track_error"].includes(normalized.status)) {
    throw new Error(`${label}_status_invalid`);
  }
  return normalized;
}

function casePayload(config, sources) {
  return {
    case_id: config.caseId,
    browser: config.browser,
    browser_version: config.browserVersion,
    auth: config.auth,
    sources,
  };
}

function primaryLanguage(languageCode) {
  return String(languageCode || "").toLowerCase().split("-")[0];
}

function kindOf(track) {
  return track && track.kind === "asr" ? "asr" : "manual";
}

function chooseTrack(tracks, tags) {
  const tagSet = new Set(tags);
  const usable = tracks.filter((track) => track && track.languageCode);
  if (!usable.length) {
    return null;
  }
  const wantedKind = tagSet.has("asr") ? "asr" : tagSet.has("manual") ? "manual" : "";
  const matchingKind = wantedKind ? usable.filter((track) => kindOf(track) === wantedKind) : usable;
  const candidates = matchingKind.length ? matchingKind : usable;
  if (tagSet.has("has_vi")) {
    const vietnamese = candidates.find((track) => primaryLanguage(track.languageCode) === "vi");
    if (vietnamese) {
      return vietnamese;
    }
  }
  return candidates[0];
}

function fallbackTrack(tags) {
  const tagSet = new Set(tags);
  const languageTag = tagSet.size
    ? tags.map((tag) => tag.match(/^lang[-_]([A-Za-z0-9-]+)$/)?.[1]).find(Boolean)
    : "";
  return {
    languageCode: languageTag || (tagSet.has("has_vi") ? "vi" : "en"),
    kind: tagSet.has("asr") ? "asr" : "",
    isTranslatable: false,
    fallback: true,
  };
}

function blockedBy(source) {
  if (!source) {
    return "";
  }
  if (source.error_kind === "403" || source.error_kind === "429") {
    return source.error_kind;
  }
  const notes = typeof source.notes === "string" ? source.notes : "";
  if (notes.includes("blocked=bot") || notes.includes("block=bot")) {
    return "bot";
  }
  return "";
}

export function fatalAccessBlock(source) {
  if (!source) {
    return "";
  }
  if (source.error_kind === "429") {
    return "429";
  }
  const notes = typeof source.notes === "string" ? source.notes : "";
  if (notes.includes("blocked=bot") || notes.includes("block=bot")) {
    return "bot";
  }
  return "";
}

export function accessBlockedError(sourceName, source) {
  const blocked = fatalAccessBlock(source);
  if (!blocked) {
    return null;
  }
  const reason = blocked === "bot" ? "bot-check" : blocked;
  const error = new Error(`access_blocked: nguồn ${sourceName} bị chặn (${reason}); dừng toàn bộ phiên đo`);
  error.code = "access_blocked";
  error.source = sourceName;
  error.blockedBy = blocked;
  return error;
}

function translationOutcome(source) {
  if (!source || !source.status) {
    return "track_error:incomplete";
  }
  if (source.status === "track_error") {
    return `track_error:${blockedBy(source) === "bot" ? "bot" : source.error_kind || "other"}`;
  }
  return source.status;
}

function translationAvailability(track, snapshot) {
  if (!track || track.fallback || primaryLanguage(track.languageCode) === "vi") {
    return "not_applicable";
  }
  if (track.isTranslatable === false) {
    return "unavailable";
  }
  return snapshot.translationLanguages.some((language) => primaryLanguage(language) === "vi") ? "available" : "unavailable";
}

function parseLastJson(stdout, label) {
  const lines = stdout.split(/\r?\n/).filter((line) => line.trim());
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    try {
      return JSON.parse(lines[index]);
    } catch {
    }
  }
  throw new Error(`${label}_json_invalid`);
}

function runServerProbe(args) {
  return new Promise((resolve, reject) => {
    const child = spawn("python3", args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    let settled = false;
    let timedOut = false;
    let killTimer;
    const finish = (error, result) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      clearTimeout(killTimer);
      if (error) {
        reject(error);
      } else {
        resolve(result);
      }
    };
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
      killTimer = setTimeout(() => child.kill("SIGKILL"), 2000);
    }, serverProcessTimeoutMs);
    child.stdout.on("data", (chunk) => {
      if (stdout.length < 1024 * 1024) {
        stdout += chunk.toString("utf8");
      }
    });
    child.stderr.on("data", (chunk) => {
      if (stderr.length < 256 * 1024) {
        stderr += chunk.toString("utf8");
      }
    });
    child.on("error", (error) => finish(error));
    child.on("close", (code, signal) => {
      if (timedOut) {
        finish(new Error("server_probe_timeout"));
      } else if (code !== 0) {
        const detail = stderr.trim().split(/\r?\n/).slice(-3).join(" | ");
        finish(new Error(`server_probe_exit_${code ?? signal}${detail ? `: ${detail}` : ""}`));
      } else {
        finish(null, { stdout, stderr });
      }
    });
  });
}

async function pathExists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

function validateServerPayload(payload, config) {
  if (!payload || typeof payload !== "object" || !payload.sources || typeof payload.sources !== "object") {
    throw new Error("server_payload_invalid");
  }
  if (payload.case_id !== config.caseId || payload.browser !== config.browser ||
      payload.browser_version !== config.browserVersion || payload.auth !== config.auth) {
    throw new Error("server_payload_identity_mismatch");
  }
  if (!payload.sources.server || typeof payload.sources.server !== "object") {
    throw new Error("server_payload_missing_server");
  }
  return normalizeSource(payload.sources.server, "server");
}

async function probeTranslation(page, config, track, snapshot, pageSource) {
  const availability = translationAvailability(track, snapshot);
  if (availability === "not_applicable") {
    appendNote(pageSource, "tlang_vi=not_applicable");
    return "";
  }
  if (availability === "unavailable") {
    appendNote(pageSource, "tlang_vi=no_track");
    return "";
  }
  const translated = await evaluateWithTimeout(page, runCaptionProbe, {
    caseId: config.caseId,
    videoId: config.videoId,
    browser: config.browser,
    browserVersion: config.browserVersion,
    auth: config.auth,
    lang: track.languageCode,
    kind: kindOf(track),
    translationLanguage: "vi",
    timeoutMs: 8000,
    download: false,
    measureSeek: false,
    restore: true,
  }, translationProbeTimeoutMs, "translation_probe");
  const translatedSource = translated?.sources?.page;
  const outcome = translationOutcome(translatedSource);
  appendNote(pageSource, `tlang_vi=${outcome}`);
  return blockedBy(translatedSource);
}

export async function measure(page, directory, config) {
  validateInputs(page, directory, config);
  const initialSnapshot = await evaluateWithTimeout(page, readPlayerSnapshot, undefined, evaluateTimeoutMs, "initial_snapshot");
  if (initialSnapshot.videoId !== config.videoId) {
    throw new Error(`video_mismatch: player=${initialSnapshot.videoId || "missing"} config=${config.videoId}`);
  }

  const probeSource = await readFile(probePath, "utf8");
  await withTimeout(page.evaluate(`window.__CAPTION_PROBE_AUTO_RUN__ = false;\n${probeSource}`), evaluateTimeoutMs, "inject_probe");

  const tags = [...config.tags];
  const selectedTrack = chooseTrack(initialSnapshot.tracks, tags) || fallbackTrack(tags);
  const pageResult = await evaluateWithTimeout(page, runCaptionProbe, {
    caseId: config.caseId,
    videoId: config.videoId,
    browser: config.browser,
    browserVersion: config.browserVersion,
    auth: config.auth,
    lang: selectedTrack.languageCode,
    kind: kindOf(selectedTrack),
    timeoutMs: 12000,
    download: false,
    measureSeek: true,
    restore: true,
  }, pageProbeTimeoutMs, "page_probe");
  if (!pageResult) {
    throw new Error("page_probe_busy");
  }
  if (pageResult.sources?.page?.notes?.includes("video_mismatch")) {
    throw new Error("video_mismatch: video đổi trước khi probe chạy");
  }
  const pageSource = normalizeSource(pageResult.sources?.page, "page");
  if (selectedTrack.fallback) {
    appendNote(pageSource, `server_track_fallback=${selectedTrack.languageCode}.${kindOf(selectedTrack)}`);
  }

  const pageBlockError = accessBlockedError("page", pageSource);
  if (pageBlockError) {
    throw pageBlockError;
  }

  const preServerSnapshot = await evaluateWithTimeout(page, readPlayerSnapshot, undefined, evaluateTimeoutMs, "pre_server_snapshot");
  if (preServerSnapshot.videoId !== config.videoId) {
    throw new Error("video_mismatch: video đổi trước nguồn server");
  }

  const temporaryDirectory = await mkdtemp(join(tmpdir(), "dubflow-caption-measure-"));
  let watchStarted = false;
  try {
    await evaluateWithTimeout(page, startCaptionServerWatch, { download: false, timeoutMs: 150000 }, evaluateTimeoutMs, "start_server_watch");
    watchStarted = true;
    const pageOnlyPayload = casePayload(config, { page: pageSource });
    const pagePath = join(temporaryDirectory, "page.json");
    const timingPath = join(temporaryDirectory, "timing.json");
    await writeFile(pagePath, `${JSON.stringify(pageOnlyPayload)}\n`, "utf8");
    const args = [
      serverProbePath,
      directory,
      pagePath,
      "--lang", selectedTrack.languageCode,
      "--kind", kindOf(selectedTrack),
      "--timing", timingPath,
      "--expect-video-id", config.videoId,
    ];
    const processResult = await runServerProbe(args);
    const serverPayload = parseLastJson(processResult.stdout, "server_probe");
    validateServerPayload(serverPayload, config);
    let timing;
    if (await pathExists(timingPath)) {
      timing = JSON.parse(await readFile(timingPath, "utf8"));
    } else {
      timing = { video: config.videoId, started: 0, ready: 0, minutes: [], target: null, payload: serverPayload };
    }
    if (timing.video !== config.videoId) {
      throw new Error("video_mismatch: nguồn server đo sai video");
    }
    let finishedPayload;
    try {
      finishedPayload = await evaluateWithTimeout(page, finishCaptionServerWatch, timing, finishWatchTimeoutMs, "finish_server_watch");
      watchStarted = false;
    } catch (error) {
      await evaluateWithTimeout(page, cancelCaptionServerWatch, undefined, evaluateTimeoutMs, "cancel_server_watch").catch(() => {});
      throw error;
    }
    const serverSource = validateServerPayload(finishedPayload, config);
    const finalSnapshot = await evaluateWithTimeout(page, readPlayerSnapshot, undefined, evaluateTimeoutMs, "final_snapshot");
    if (finalSnapshot.videoId !== config.videoId) {
      throw new Error("video_mismatch: video đổi trong lúc ghép nguồn server");
    }
    if (!blockedBy(serverSource) && pageSource.status === "read") {
      try {
        await probeTranslation(page, config, selectedTrack, initialSnapshot, pageSource);
      } catch {
        appendNote(pageSource, "tlang_vi=track_error:incomplete");
      }
    }
    return casePayload(config, { page: pageSource, server: serverSource });
  } finally {
    if (watchStarted) {
      await evaluateWithTimeout(page, cancelCaptionServerWatch, undefined, evaluateTimeoutMs, "cancel_server_watch").catch(() => {});
    }
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
}
