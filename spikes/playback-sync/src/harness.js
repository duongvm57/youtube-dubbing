import { cuesForVideo, lookaheadS } from "/src/scenario.mjs";
import { PlaybackScheduler } from "/src/scheduler.js";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(predicate, timeoutMs, label) {
  const started = performance.now();
  while (performance.now() - started < timeoutMs) {
    if (predicate()) return;
    await sleep(20);
  }
  throw new Error(`timeout chờ ${label}`);
}

function once(target, event, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`timeout chờ event ${event}`));
    }, timeoutMs);
    function cleanup() {
      clearTimeout(timer);
      target.removeEventListener(event, onEvent);
    }
    function onEvent() {
      cleanup();
      resolve();
    }
    target.addEventListener(event, onEvent, { once: true });
  });
}

async function createRig() {
  const player = document.getElementById("movie_player");
  const video = document.getElementById("fixture-video");
  const voice = new Audio();
  const background = new Audio();
  const nonce = Math.random().toString(36).slice(2);
  video.preload = "auto";
  video.volume = 0.8;
  video.playbackRate = 1;
  video.src = `/media/fixture-video-low.webm?nonce=${nonce}`;
  background.preload = "auto";
  background.volume = 0.7;
  background.src = `/media/background.wav?nonce=${nonce}`;
  voice.volume = 0.9;
  await once(video, "canplay", 8000);
  let adShowing = false;
  const scheduler = new PlaybackScheduler({
    video,
    voice,
    background,
    clips: cuesForVideo("fixture-spa-a"),
    clipUrl: (clip) => `/media/clips/${clip.videoId}/${clip.id}.wav?latency=${clip.latencyMs}`,
    isAdShowing: () => adShowing,
    lookaheadS
  });
  return { player, video, voice, background, scheduler, setAdShowing: (value) => { adShowing = value; }, nonce };
}

async function seekBeforeStart(video, positionS) {
  const seeked = once(video, "seeked", 3000);
  video.currentTime = positionS;
  await seeked;
  await waitFor(() => Math.abs(video.currentTime - positionS) < 0.08, 3000, `seek đầu ${positionS}`);
  await sleep(50);
}

async function begin(rig, startS) {
  await seekBeforeStart(rig.video, startS);
  rig.scheduler.startDubbing();
  await rig.scheduler.playVideo("initial");
}

function countEvents(scheduler, type) {
  return scheduler.measurements.events.filter((event) => event.type === type).length;
}

function watchPlayEventsWhileUserPaused(rig) {
  const { video, voice, background, scheduler } = rig;
  const events = [];
  const listeners = [];
  for (const [name, media] of [["video", video], ["voice", voice], ["background", background]]) {
    const listener = () => {
      if (scheduler.state.pausedBy !== "user") return;
      events.push({
        name,
        atMs: Math.round(performance.now()),
        videoTimeS: Number(video.currentTime.toFixed(4)),
        pausedBy: scheduler.state.pausedBy
      });
    };
    media.addEventListener("play", listener);
    listeners.push([media, listener]);
  }
  return {
    events,
    stop() {
      for (const [media, listener] of listeners) media.removeEventListener("play", listener);
    }
  };
}

function finalize(rig, extra = {}) {
  rig.scheduler.stopDubbing();
  const rateRestored = Math.abs(rig.video.playbackRate - rig.scheduler.state.userRate) < 1e-6;
  const volumeRestored = Math.abs(rig.video.volume - rig.scheduler.state.userVolume) < 1e-6;
  const result = {
    ...rig.scheduler.measurements,
    restoration: {
      expectedRate: rig.scheduler.state.userRate,
      actualRate: rig.video.playbackRate,
      expectedVolume: rig.scheduler.state.userVolume,
      actualVolume: rig.video.volume,
      rateRestored,
      volumeRestored
    },
    extra
  };
  rig.video.pause();
  rig.voice.pause();
  rig.background.pause();
  rig.scheduler.destroy();
  return result;
}

async function runRateScenario(rig) {
  const { video, scheduler } = rig;
  scheduler.measurementTag = "before-rate";
  await begin(rig, 1.0);
  await waitFor(() => video.currentTime >= 5.62, 10000, "hết hai cue trước đổi rate");
  scheduler.setUserRate(1.5);
  scheduler.measurementTag = "after-rate";
  await waitFor(() => video.currentTime >= 15.58 || video.ended, 15000, "hết các cue sau đổi rate");
  await sleep(150);
  return finalize(rig, { rateChangeObserved: 1, voiceStarted: countEvents(scheduler, "voiceStarted") });
}

async function runSeekScenario(rig) {
  const { video, scheduler } = rig;
  scheduler.measurementTag = "seek";
  await begin(rig, 1.0);
  await waitFor(() => countEvents(scheduler, "voiceStarted") >= 1, 5000, "voice đầu tiên");
  const targets = [6.05, 11.05, 3.55, 8.55];
  for (const target of targets) {
    video.currentTime = target;
    await sleep(2100);
  }
  await sleep(250);
  return finalize(rig, { seekCount: targets.length, voiceStarted: countEvents(scheduler, "voiceStarted") });
}

async function runPauseWaitingScenario(rig) {
  const { scheduler } = rig;
  scheduler.measurementTag = "pause-waiting";
  await begin(rig, 10.95);
  await waitFor(() => scheduler.state.pausedBy === "waitingForDub", 5000, "pausedBy=waitingForDub");
  const playWatch = watchPlayEventsWhileUserPaused(rig);
  const watchStartedAtMs = performance.now();
  scheduler.userPause();
  const userPauseAtMs = performance.now();
  await waitFor(
    () => scheduler.measurements.events.some((event) => event.type === "clipReady" && event.clipId === "clip-4" && event.atMs >= userPauseAtMs),
    5000,
    "clip-4 ready trong lúc user pause"
  );
  const clipReadyEvent = scheduler.measurements.events.find((event) => event.type === "clipReady" && event.clipId === "clip-4" && event.atMs >= userPauseAtMs);
  await sleep(350);
  const unexpectedPlayEventsDuringUserPause = [...playWatch.events];
  const autoResumeObserved = unexpectedPlayEventsDuringUserPause.length;
  const voiceStartedBeforeResume = countEvents(scheduler, "voiceStarted");
  const userPlayAtMs = performance.now();
  scheduler.userPlay();
  playWatch.stop();
  const watchStoppedAtMs = performance.now();
  await waitFor(() => countEvents(scheduler, "voiceStarted") > voiceStartedBeforeResume, 5000, "voice sau user play");
  await sleep(2400);
  return finalize(rig, {
    autoResumeObserved,
    unexpectedPlayEventsDuringUserPause,
    userPauseObservationWindow: {
      watchStartedAtMs,
      userPauseAtMs,
      clipReadyAtMs: clipReadyEvent?.atMs ?? null,
      userPlayAtMs,
      watchStoppedAtMs
    },
    clipReadyWhileUserPaused: 1,
    waitingStateObserved: 1,
    manualResumeVoiceStarted: 1,
    voiceStarted: countEvents(scheduler, "voiceStarted")
  });
}

async function runAdScenario(rig) {
  const { player, video, voice, background, scheduler, setAdShowing } = rig;
  scheduler.measurementTag = "ad";
  await begin(rig, 1.0);
  await waitFor(() => countEvents(scheduler, "voiceStarted") >= 1, 5000, "voice trước quảng cáo");
  setAdShowing(true);
  player.classList.add("ad-showing");
  await waitFor(() => scheduler.state.pausedBy === "ad", 1000, "pausedBy=ad");
  await sleep(950);
  const voicePausedDuringAd = voice.paused ? 1 : 0;
  const backgroundPausedDuringAd = background.paused ? 1 : 0;
  setAdShowing(false);
  player.classList.remove("ad-showing");
  await waitFor(() => scheduler.state.pausedBy === "none" && !video.paused, 2000, "resume sau quảng cáo");
  await sleep(1700);
  return finalize(rig, {
    adPauseStateObserved: 1,
    voicePausedDuringAd,
    backgroundPausedDuringAd,
    resumedAfterAd: 1,
    adStartedObserved: countEvents(scheduler, "adStarted") > 0 ? 1 : 0,
    adEndedObserved: countEvents(scheduler, "adEnded") > 0 ? 1 : 0,
    voiceStarted: countEvents(scheduler, "voiceStarted")
  });
}

async function simulateQualityChange(rig, quality) {
  const { video, scheduler } = rig;
  const position = video.currentTime;
  scheduler.beginMediaReload();
  const loaded = once(video, "loadedmetadata", 5000);
  video.src = `/media/fixture-video-${quality}.webm?nonce=${Math.random().toString(36).slice(2)}`;
  await loaded;
  video.currentTime = Math.min(position + 0.04, Math.max(0, video.duration - 0.3));
  await waitFor(() => Math.abs(video.currentTime - position - 0.04) < 0.15, 3000, "seek sau đổi chất lượng");
  scheduler.endMediaReload();
  rig.qualityEvidence = {
    rateReappliedAfterReload: Math.abs(video.playbackRate - scheduler.state.appliedRate) < 1e-6 ? 1 : 0,
    appliedRateAfterReload: video.playbackRate
  };
}

async function runQualityScenario(rig) {
  const { video, scheduler } = rig;
  scheduler.measurementTag = "quality";
  await begin(rig, 1.0);
  await waitFor(() => countEvents(scheduler, "voiceStarted") >= 1, 5000, "voice trước đổi chất lượng");
  await sleep(350);
  await simulateQualityChange(rig, "high");
  await waitFor(() => video.currentTime >= 9.7, 10000, "hai cue sau đổi chất lượng");
  await sleep(150);
  return finalize(rig, {
    qualityVariant: "low-to-high-same-timeline",
    mediaReloadStartedObserved: countEvents(scheduler, "mediaReloadStarted") > 0 ? 1 : 0,
    mediaReloadEndedObserved: countEvents(scheduler, "mediaReloadEnded") > 0 ? 1 : 0,
    rateReappliedAfterReload: rig.qualityEvidence?.rateReappliedAfterReload ?? 0,
    appliedRateAfterReload: rig.qualityEvidence?.appliedRateAfterReload ?? null,
    voiceStarted: countEvents(scheduler, "voiceStarted")
  });
}

async function runSpaScenario(rig) {
  const { video, scheduler } = rig;
  scheduler.measurementTag = "spa";
  await begin(rig, 10.95);
  await waitFor(
    () => scheduler.measurements.events.some((event) => event.type === "clipRequested" && event.clipId === "clip-4"),
    3000,
    "clip cũ đang fetch trước SPA"
  );
  const loaded = once(video, "loadedmetadata", 5000);
  video.pause();
  video.src = `/media/fixture-video-low.webm?spa=fixture-spa-b&nonce=${Math.random().toString(36).slice(2)}`;
  await loaded;
  scheduler.setClips(cuesForVideo("fixture-spa-b"));
  video.currentTime = 1.0;
  await waitFor(() => Math.abs(video.currentTime - 1.0) < 0.08, 3000, "seek đầu video SPA");
  await scheduler.playVideo("spa-navigation");
  await sleep(900);
  const staleVoiceStarts = scheduler.measurements.events.filter((event) => event.type === "voiceStarted" && !event.validContext).length;
  await waitFor(() => video.currentTime >= 5.62, 9000, "hai cue sau SPA");
  return finalize(rig, {
    staleVoiceStarts,
    clipRequestedBeforeNavigation: 1,
    programChangedObserved: countEvents(scheduler, "programChanged") > 0 ? 1 : 0,
    voiceStarted: countEvents(scheduler, "voiceStarted")
  });
}

async function runScenario(name) {
  const rig = await createRig();
  try {
    if (name === "rate") return await runRateScenario(rig);
    if (name === "seek") return await runSeekScenario(rig);
    if (name === "pause-waiting") return await runPauseWaitingScenario(rig);
    if (name === "ad") return await runAdScenario(rig);
    if (name === "quality") return await runQualityScenario(rig);
    if (name === "spa") return await runSpaScenario(rig);
    throw new Error(`scenario không biết: ${name}`);
  } catch (error) {
    return finalize(rig, { scenarioError: String(error?.message ?? error) });
  }
}

window.runPlaybackSyncScenario = runScenario;
