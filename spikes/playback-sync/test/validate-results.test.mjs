import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateResults } from "../src/validate-results.mjs";
import { playbackMinimumsPerIteration, seriesMinimumsPerIteration } from "../src/validate-results.mjs";
import { scenarioNames } from "../src/scenario.mjs";

function samples(tag, count, field) {
  return Array.from({ length: count }, (_, index) => ({
    tag,
    errorMs: -10,
    absErrorMs: 10,
    videoTimeS: 1 + index / 100,
    voiceTimeS: index / 100,
    backgroundTimeS: 1 + index / 100,
    [field]: index / 100
  }));
}

function makeRow(scenario) {
  const minimums = playbackMinimumsPerIteration[scenario];
  const tag = scenario === "rate" ? "before-rate" : scenario;
  const enough = Math.max(minimums.voiceSamples, minimums.voiceDirectSamples, minimums.backgroundSamples) + 40;
  const counters = {
    staleClipPlays: 0,
    staleResponses: scenario === "spa" ? 2 : 0,
    waitingCount: scenario === "seek" || scenario === "pause-waiting" ? 1 : 0,
    waitingMs: 100,
    fetchErrors: 0,
    playErrors: 0,
    bytesFetched: 1000,
    clipsStarted: minimums.clipsStarted,
    backgroundCorrections: 0,
    playInterruptions: 0
  };
  const extra = {
    voiceStarted: minimums.voiceStarted,
    rateChangeObserved: scenario === "rate" ? 1 : 0,
    seekCount: scenario === "seek" ? 4 : 0,
    waitingStateObserved: scenario === "pause-waiting" ? 1 : 0,
    clipReadyWhileUserPaused: scenario === "pause-waiting" ? 1 : 0,
    unexpectedPlayEventsDuringUserPause: [],
    userPauseObservationWindow: { watchStartedAtMs: 10, userPauseAtMs: 11, clipReadyAtMs: 12, userPlayAtMs: 13, watchStoppedAtMs: 14 },
    autoResumeObserved: 0,
    manualResumeVoiceStarted: scenario === "pause-waiting" ? 1 : 0,
    adPauseStateObserved: scenario === "ad" ? 1 : 0,
    voicePausedDuringAd: scenario === "ad" ? 1 : 0,
    backgroundPausedDuringAd: scenario === "ad" ? 1 : 0,
    resumedAfterAd: scenario === "ad" ? 1 : 0,
    adStartedObserved: scenario === "ad" ? 1 : 0,
    adEndedObserved: scenario === "ad" ? 1 : 0,
    qualityVariant: scenario === "quality" ? "low-to-high-same-timeline" : "none",
    mediaReloadStartedObserved: scenario === "quality" ? 1 : 0,
    mediaReloadEndedObserved: scenario === "quality" ? 1 : 0,
    rateReappliedAfterReload: scenario === "quality" ? 1 : 0,
    staleVoiceStarts: 0,
    clipRequestedBeforeNavigation: scenario === "spa" ? 1 : 0,
    programChangedObserved: scenario === "spa" ? 1 : 0
  };
  return {
    scenario,
    iteration: 1,
    voiceBoundary: samples(tag, Math.max(minimums.voiceBoundary + 2, 6), "voiceTimeS"),
    voiceSamples: samples(tag, enough, "voiceTimeS"),
    voiceDirectSamples: samples(tag, enough, "voiceTimeS"),
    backgroundSamples: samples(tag, enough, "backgroundTimeS"),
    events: [],
    counters,
    restoration: { rateRestored: true, volumeRestored: true },
    extra
  };
}

function makeValidOutput() {
  const rawResults = scenarioNames.map((scenario) => makeRow(scenario));
  const rate = rawResults.find((row) => row.scenario === "rate");
  const tagCount = Math.ceil(rate.voiceSamples.length / 2);
  rate.voiceSamples.forEach((sample, index) => { if (index >= tagCount) sample.tag = "after-rate"; });
  rate.voiceDirectSamples.forEach((sample, index) => { if (index >= tagCount) sample.tag = "after-rate"; });
  rate.backgroundSamples.forEach((sample, index) => { if (index >= tagCount) sample.tag = "after-rate"; });
  rate.voiceBoundary.forEach((sample, index) => { if (index >= 2) sample.tag = "after-rate"; });
  const measurements = {};
  for (const requirement of seriesMinimumsPerIteration) {
    const enough = Math.max(requirement.voiceBoundary, requirement.voiceSamples, requirement.voiceDirectSamples, requirement.backgroundSamples) + 1;
    measurements[`${requirement.scenario}/${requirement.tag}`] = {
      voiceBoundaryAbsError: { count: enough },
      voiceInstantAbsError: { count: enough },
      voiceDirectAbsError: { count: enough },
      backgroundAbsError: { count: enough }
    };
  }
  return {
    iterationsPerScenario: 1,
    serverStats: { clipRequests: 20, mediaRequests: 10, bytesServed: 10000, serverErrors: 0 },
    browserConsoleErrors: [],
    merged: { measurements },
    rawResults
  };
}

function expectFailure(output, code) {
  const result = validateResults(output);
  assert.equal(result.ok, false);
  assert.ok(result.failures.some((failure) => failure.code === code), `expected ${code}, got ${JSON.stringify(result.failures)}`);
}

const valid = makeValidOutput();
assert.deepEqual(validateResults(valid), { ok: true, failures: [] });

{
  const bad = makeValidOutput();
  bad.rawResults.find((row) => row.scenario === "quality").extra.scenarioError = "timeout";
  expectFailure(bad, "scenario-error");
}
{
  const bad = makeValidOutput();
  bad.rawResults.find((row) => row.scenario === "seek").counters.fetchErrors = 1;
  expectFailure(bad, "media-error");
}
{
  const bad = makeValidOutput();
  bad.rawResults.find((row) => row.scenario === "spa").counters.staleClipPlays = 1;
  expectFailure(bad, "stale-invariant");
}
{
  const bad = makeValidOutput();
  bad.rawResults.find((row) => row.scenario === "pause-waiting").extra.unexpectedPlayEventsDuringUserPause = [{ name: "video" }];
  expectFailure(bad, "pause-invariant");
}
{
  const bad = makeValidOutput();
  bad.rawResults.find((row) => row.scenario === "ad").extra.voicePausedDuringAd = 0;
  expectFailure(bad, "ad-expectation");
}
{
  const bad = makeValidOutput();
  bad.rawResults.find((row) => row.scenario === "spa").counters.staleResponses = 0;
  expectFailure(bad, "spa-expectation");
}
{
  const bad = makeValidOutput();
  bad.rawResults.find((row) => row.scenario === "rate").voiceDirectSamples = [];
  expectFailure(bad, "insufficient-series");
}
{
  const bad = makeValidOutput();
  bad.rawResults = bad.rawResults.filter((row) => row.scenario !== "ad");
  expectFailure(bad, "missing-scenario");
}
{
  const bad = makeValidOutput();
  bad.rawResults.find((row) => row.scenario === "pause-waiting").counters.clipsStarted = 0;
  expectFailure(bad, "playback-evidence");
}

{
  const testRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "playback-sync-gate-"));
  const badOutput = makeValidOutput();
  badOutput.rawResults.find((row) => row.scenario === "spa").counters.staleClipPlays = 1;
  const badPath = path.join(tempDir, "bad-results.json");
  fs.writeFileSync(badPath, JSON.stringify(badOutput));
  const badRun = spawnSync(process.execPath, [path.join(testRoot, "run.mjs"), "--validate-only", badPath], { encoding: "utf8" });
  assert.equal(badRun.status, 1, badRun.stdout + badRun.stderr);
  const writtenBad = JSON.parse(fs.readFileSync(badPath, "utf8"));
  assert.equal(writtenBad.validation.ok, false);
  assert.ok(writtenBad.validation.failures.some((failure) => failure.code === "stale-invariant"));

  const validPath = path.join(tempDir, "valid-results.json");
  fs.writeFileSync(validPath, JSON.stringify(makeValidOutput()));
  const validRun = spawnSync(process.execPath, [path.join(testRoot, "run.mjs"), "--validate-only", validPath], { encoding: "utf8" });
  assert.equal(validRun.status, 0, validRun.stdout + validRun.stderr);
  assert.equal(JSON.parse(fs.readFileSync(validPath, "utf8")).validation.ok, true);
}

console.log("validate-results gate tests passed");
