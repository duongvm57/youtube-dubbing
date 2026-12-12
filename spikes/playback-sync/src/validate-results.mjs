import { scenarioNames } from "./scenario.mjs";

export const playbackMinimumsPerIteration = {
  rate: { voiceStarted: 6, clipsStarted: 6, voiceBoundary: 6, voiceSamples: 70, voiceDirectSamples: 70, backgroundSamples: 100 },
  seek: { voiceStarted: 5, clipsStarted: 5, voiceBoundary: 2, voiceSamples: 55, voiceDirectSamples: 55, backgroundSamples: 65 },
  "pause-waiting": { voiceStarted: 1, clipsStarted: 1, voiceBoundary: 1, voiceSamples: 18, voiceDirectSamples: 18, backgroundSamples: 22 },
  ad: { voiceStarted: 1, clipsStarted: 1, voiceBoundary: 1, voiceSamples: 14, voiceDirectSamples: 14, backgroundSamples: 16 },
  quality: { voiceStarted: 4, clipsStarted: 4, voiceBoundary: 3, voiceSamples: 55, voiceDirectSamples: 55, backgroundSamples: 75 },
  spa: { voiceStarted: 2, clipsStarted: 2, voiceBoundary: 2, voiceSamples: 30, voiceDirectSamples: 30, backgroundSamples: 38 }
};

export const seriesMinimumsPerIteration = [
  { scenario: "rate", tag: "before-rate", voiceBoundary: 2, voiceSamples: 32, voiceDirectSamples: 32, backgroundSamples: 40 },
  { scenario: "rate", tag: "after-rate", voiceBoundary: 4, voiceSamples: 45, voiceDirectSamples: 45, backgroundSamples: 65 },
  { scenario: "seek", tag: "seek", voiceBoundary: 2, voiceSamples: 55, voiceDirectSamples: 55, backgroundSamples: 65 },
  { scenario: "pause-waiting", tag: "pause-waiting", voiceBoundary: 1, voiceSamples: 18, voiceDirectSamples: 18, backgroundSamples: 22 },
  { scenario: "ad", tag: "ad", voiceBoundary: 1, voiceSamples: 14, voiceDirectSamples: 14, backgroundSamples: 16 },
  { scenario: "quality", tag: "quality", voiceBoundary: 3, voiceSamples: 55, voiceDirectSamples: 55, backgroundSamples: 75 },
  { scenario: "spa", tag: "spa", voiceBoundary: 2, voiceSamples: 30, voiceDirectSamples: 30, backgroundSamples: 38 }
];

function fail(failures, code, message) {
  failures.push({ code, message });
}

function countTagged(rows, field, tag) {
  return rows.reduce((sum, row) => sum + (row[field] ?? []).filter((item) => item.tag === tag).length, 0);
}

function hasForwardProgress(samples, field) {
  return (samples ?? []).some((sample, index, array) => index > 0 && sample[field] > array[index - 1][field]);
}

function validateScenarioExpectations(row, failures) {
  const label = `${row.scenario}#${row.iteration}`;
  const extra = row.extra ?? {};
  const counters = row.counters ?? {};
  if (row.scenario === "rate") {
    if (extra.rateChangeObserved !== 1) fail(failures, "rate-expectation", `${label}: không có bằng chứng đổi user rate sang 1.5x`);
  }
  if (row.scenario === "seek") {
    if (extra.seekCount !== 4) fail(failures, "seek-expectation", `${label}: seekCount=${extra.seekCount ?? "missing"}, kỳ vọng 4`);
    if ((counters.waitingCount ?? 0) < 1) fail(failures, "seek-expectation", `${label}: seek không đi vào waitingForDub, chưa kiểm tra đúng race`);
  }
  if (row.scenario === "pause-waiting") {
    if (extra.waitingStateObserved !== 1) fail(failures, "pause-expectation", `${label}: không quan sát được pausedBy=waitingForDub`);
    if ((counters.waitingCount ?? 0) < 1) fail(failures, "pause-expectation", `${label}: counters không có waitingForDub`);
    if (extra.clipReadyWhileUserPaused !== 1) fail(failures, "pause-expectation", `${label}: clip không ready trong khoảng user pause, scenario chưa kiểm tra đúng race`);
    if (!Array.isArray(extra.unexpectedPlayEventsDuringUserPause)) {
      fail(failures, "pause-expectation", `${label}: thiếu danh sách play event trong khoảng user pause`);
    } else if (extra.unexpectedPlayEventsDuringUserPause.length !== 0) {
      fail(failures, "pause-invariant", `${label}: có ${extra.unexpectedPlayEventsDuringUserPause.length} play event trong khoảng user pause`);
    }
    const observation = extra.userPauseObservationWindow;
    const numericKeys = ["watchStartedAtMs", "userPauseAtMs", "clipReadyAtMs", "userPlayAtMs", "watchStoppedAtMs"];
    if (!observation || numericKeys.some((key) => typeof observation[key] !== "number")) {
      fail(failures, "pause-expectation", `${label}: thiếu userPauseObservationWindow đầy đủ`);
    } else {
      const toleranceMs = 2;
      if (!(observation.watchStartedAtMs <= observation.userPauseAtMs + toleranceMs)) fail(failures, "pause-expectation", `${label}: play watcher không bắt đầu trước user pause`);
      if (!(observation.clipReadyAtMs >= observation.userPauseAtMs - toleranceMs)) fail(failures, "pause-expectation", `${label}: clipReady không nằm sau user pause`);
      if (!(observation.userPlayAtMs >= observation.clipReadyAtMs - toleranceMs)) fail(failures, "pause-expectation", `${label}: userPlay không nằm sau clipReady`);
      if (!(observation.watchStoppedAtMs >= observation.userPlayAtMs - toleranceMs)) fail(failures, "pause-expectation", `${label}: play watcher dừng trước userPlay`);
    }
    if ((extra.autoResumeObserved ?? 0) !== 0) fail(failures, "pause-invariant", `${label}: autoResumeObserved=${extra.autoResumeObserved}`);
    if (extra.manualResumeVoiceStarted !== 1) fail(failures, "pause-expectation", `${label}: không có voice start sau userPlay`);
  }
  if (row.scenario === "ad") {
    for (const key of ["adPauseStateObserved", "voicePausedDuringAd", "backgroundPausedDuringAd", "resumedAfterAd", "adStartedObserved", "adEndedObserved"]) {
      if (extra[key] !== 1) fail(failures, "ad-expectation", `${label}: thiếu expectation ad ${key}`);
    }
  }
  if (row.scenario === "quality") {
    if (extra.qualityVariant !== "low-to-high-same-timeline") fail(failures, "quality-expectation", `${label}: qualityVariant không đúng`);
    for (const key of ["mediaReloadStartedObserved", "mediaReloadEndedObserved", "rateReappliedAfterReload"]) {
      if (extra[key] !== 1) fail(failures, "quality-expectation", `${label}: thiếu expectation quality ${key}`);
    }
  }
  if (row.scenario === "spa") {
    if ((counters.staleResponses ?? 0) < 1) fail(failures, "spa-expectation", `${label}: không có stale response, race SPA chưa được kiểm tra`);
    if ((extra.staleVoiceStarts ?? 1) !== 0) fail(failures, "spa-invariant", `${label}: staleVoiceStarts=${extra.staleVoiceStarts ?? "missing"}`);
    for (const key of ["clipRequestedBeforeNavigation", "programChangedObserved"]) {
      if (extra[key] !== 1) fail(failures, "spa-expectation", `${label}: thiếu expectation SPA ${key}`);
    }
  }
}

export function validateResults(output) {
  const failures = [];
  const iterations = output?.iterationsPerScenario;
  if (!Number.isInteger(iterations) || iterations < 1) {
    fail(failures, "shape", "iterationsPerScenario không phải số nguyên dương");
    return { ok: false, failures };
  }
  const rows = Array.isArray(output.rawResults) ? output.rawResults : [];
  if ((output.browserConsoleErrors ?? []).length !== 0) {
    fail(failures, "browser-console", `có ${output.browserConsoleErrors.length} browser console/page error`);
  }
  const serverStats = output.serverStats ?? {};
  if ((serverStats.serverErrors ?? 0) !== 0) fail(failures, "server", `serverErrors=${serverStats.serverErrors}`);
  if ((serverStats.clipRequests ?? 0) < 1 || (serverStats.mediaRequests ?? 0) < 1 || (serverStats.bytesServed ?? 0) < 1) {
    fail(failures, "playback-evidence", "server không nhận đủ clip/media request hoặc byte, không chứng minh playback pipeline chạy thật");
  }

  for (const scenario of scenarioNames) {
    const scenarioRows = rows.filter((row) => row.scenario === scenario);
    if (scenarioRows.length !== iterations) {
      fail(failures, "missing-scenario", `${scenario}: có ${scenarioRows.length}/${iterations} iteration`);
      continue;
    }
    const minimums = playbackMinimumsPerIteration[scenario];
    for (const row of scenarioRows) {
      const label = `${scenario}#${row.iteration}`;
      const counters = row.counters ?? {};
      const extra = row.extra ?? {};
      if (extra.scenarioError) fail(failures, "scenario-error", `${label}: ${extra.scenarioError}`);
      for (const key of ["fetchErrors", "playErrors", "playInterruptions"]) {
        if ((counters[key] ?? 0) !== 0) fail(failures, "media-error", `${label}: ${key}=${counters[key]}`);
      }
      if ((counters.staleClipPlays ?? 0) !== 0) fail(failures, "stale-invariant", `${label}: staleClipPlays=${counters.staleClipPlays}`);
      if ((extra.autoResumeObserved ?? 0) !== 0) fail(failures, "pause-invariant", `${label}: autoResumeObserved=${extra.autoResumeObserved}`);
      if (row.restoration?.rateRestored !== true) fail(failures, "restore-invariant", `${label}: playbackRate không được khôi phục`);
      if (row.restoration?.volumeRestored !== true) fail(failures, "restore-invariant", `${label}: volume không được khôi phục`);
      if ((extra.voiceStarted ?? 0) < minimums.voiceStarted) fail(failures, "playback-evidence", `${label}: voiceStarted=${extra.voiceStarted ?? 0}, tối thiểu ${minimums.voiceStarted}`);
      if ((counters.clipsStarted ?? 0) < minimums.clipsStarted) fail(failures, "playback-evidence", `${label}: clipsStarted=${counters.clipsStarted ?? 0}, tối thiểu ${minimums.clipsStarted}`);
      if ((row.voiceBoundary?.length ?? 0) < minimums.voiceBoundary) fail(failures, "insufficient-series", `${label}: voiceBoundary count ${row.voiceBoundary?.length ?? 0}, tối thiểu ${minimums.voiceBoundary}`);
      if ((row.voiceSamples?.length ?? 0) < minimums.voiceSamples) fail(failures, "insufficient-series", `${label}: voiceSamples count ${row.voiceSamples?.length ?? 0}, tối thiểu ${minimums.voiceSamples}`);
      if ((row.voiceDirectSamples?.length ?? 0) < minimums.voiceDirectSamples) fail(failures, "insufficient-series", `${label}: voiceDirectSamples count ${row.voiceDirectSamples?.length ?? 0}, tối thiểu ${minimums.voiceDirectSamples}`);
      if ((row.backgroundSamples?.length ?? 0) < minimums.backgroundSamples) fail(failures, "insufficient-series", `${label}: backgroundSamples count ${row.backgroundSamples?.length ?? 0}, tối thiểu ${minimums.backgroundSamples}`);
      if ((row.voiceDirectSamples ?? []).filter((sample) => (sample.voiceTimeS ?? 0) > 0.02).length < 5) {
        fail(failures, "playback-evidence", `${label}: voice.currentTime không tiến đủ trong direct samples`);
      }
      if (!hasForwardProgress(row.voiceDirectSamples, "voiceTimeS")) fail(failures, "playback-evidence", `${label}: không thấy voice.currentTime tăng`);
      if (!hasForwardProgress(row.backgroundSamples, "backgroundTimeS")) fail(failures, "playback-evidence", `${label}: không thấy background.currentTime tăng`);
      if (!hasForwardProgress(row.voiceDirectSamples, "videoTimeS") && !hasForwardProgress(row.backgroundSamples, "videoTimeS")) {
        fail(failures, "playback-evidence", `${label}: không thấy video.currentTime tăng`);
      }
      validateScenarioExpectations(row, failures);
    }
  }

  const measurementFields = {
    voiceBoundary: "voiceBoundaryAbsError",
    voiceSamples: "voiceInstantAbsError",
    voiceDirectSamples: "voiceDirectAbsError",
    backgroundSamples: "backgroundAbsError"
  };
  for (const requirement of seriesMinimumsPerIteration) {
    const scenarioRows = rows.filter((row) => row.scenario === requirement.scenario);
    const measurementKey = `${requirement.scenario}/${requirement.tag}`;
    const measurement = output.merged?.measurements?.[measurementKey];
    if (!measurement) fail(failures, "insufficient-series", `${measurementKey}: thiếu merged measurement`);
    for (const field of ["voiceBoundary", "voiceSamples", "voiceDirectSamples", "backgroundSamples"]) {
      const count = countTagged(scenarioRows, field, requirement.tag);
      const expected = requirement[field] * iterations;
      if (count < expected) {
        fail(failures, "insufficient-series", `${measurementKey}: ${field} count ${count}, tối thiểu ${expected}`);
      }
      const mergedCount = measurement?.[measurementFields[field]]?.count ?? 0;
      if (mergedCount < expected) {
        fail(failures, "insufficient-series", `${measurementKey}: merged ${measurementFields[field]} count ${mergedCount}, tối thiểu ${expected}`);
      }
    }
  }

  return { ok: failures.length === 0, failures };
}
