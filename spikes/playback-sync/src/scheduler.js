function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function syncRates(slotS, clipS, userRate) {
  const videoCoefficient = clamp((2 * slotS) / (slotS + clipS), 0.75, 1.25);
  const audioCoefficient = clamp((2 * clipS) / (slotS + clipS), 0.9, 1.5);
  return {
    videoRate: videoCoefficient * userRate,
    audioRate: audioCoefficient * userRate,
    videoCoefficient,
    audioCoefficient
  };
}

export class PlaybackScheduler {
  constructor({ video, voice, background, clips, clipUrl, isAdShowing, lookaheadS = 3 }) {
    this.video = video;
    this.voice = voice;
    this.background = background;
    this.clips = clips;
    this.clipUrl = clipUrl;
    this.isAdShowing = isAdShowing;
    this.lookaheadS = lookaheadS;
    this.state = {
      mode: "off",
      epoch: 0,
      pausedBy: "none",
      userRate: video.playbackRate || 1,
      appliedRate: video.playbackRate || 1,
      userVolume: video.volume
    };
    this.cache = new Map();
    this.pending = new Map();
    this.active = null;
    this.starting = null;
    this.measurementTag = "untagged";
    this.measurements = {
      voiceBoundary: [],
      voiceSamples: [],
      voiceDirectSamples: [],
      backgroundSamples: [],
      events: [],
      counters: {
        staleClipPlays: 0,
        staleResponses: 0,
        waitingCount: 0,
        waitingMs: 0,
        fetchErrors: 0,
        playErrors: 0,
        bytesFetched: 0,
        clipsStarted: 0,
        backgroundCorrections: 0,
        playInterruptions: 0
      }
    };
    this.waitingSince = null;
    this.lastBackgroundSampleAt = 0;
    this.lastVoiceSampleAt = 0;
    this.destroyed = false;
    this.adPaused = false;
    this.mediaReloading = false;
    this.videoPlayPending = false;
    this.mediaReloadSuppressUntilMs = 0;
    this.suppressNextSeekEpoch = false;
    this.timer = setInterval(() => this.tick(), 20);
    this.video.addEventListener("seeking", () => this.handleSeeking());
    this.voice.addEventListener("ended", () => {
      if (this.active?.ended !== true) this.finishActiveVoice("ended");
    });
  }

  emit(type, detail = {}) {
    this.measurements.events.push({
      type,
      tag: this.measurementTag,
      atMs: Math.round(performance.now()),
      videoTimeS: Number(this.video.currentTime.toFixed(4)),
      epoch: this.state.epoch,
      ...detail
    });
  }

  clipKey(clip) {
    return `${clip.videoId}/${clip.id}`;
  }

  startDubbing() {
    this.state.mode = "dub";
    this.state.epoch += 1;
    this.state.pausedBy = "none";
    this.state.userRate = this.video.playbackRate || 1;
    this.state.userVolume = this.video.volume;
    this.video.volume = this.state.userVolume * 0.25;
    this.emit("dubbingStarted", { userRate: this.state.userRate, userVolume: this.state.userVolume });
    this.tick();
  }

  stopDubbing() {
    this.state.epoch += 1;
    this.state.mode = "off";
    this.stopActiveVoice("dubbing-off");
    this.background.pause();
    this.clearWaiting();
    this.state.pausedBy = "none";
    this.video.volume = this.state.userVolume;
    this.applyVideoRate(this.state.userRate);
    this.emit("dubbingStopped", { restoredRate: this.video.playbackRate, restoredVolume: this.video.volume });
  }

  setClips(clips) {
    this.clips = clips;
    this.state.epoch += 1;
    this.suppressNextSeekEpoch = true;
    this.stopActiveVoice("program-change");
    this.emit("programChanged");
  }

  setUserRate(rate) {
    this.state.userRate = rate;
    if (!this.active) {
      this.applyVideoRate(rate);
    } else {
      const rates = syncRates(this.active.clip.endS - this.active.clip.startS, this.active.clip.durationS, rate);
      this.applyVideoRate(rates.videoRate);
      this.advanceVoiceClock(this.active);
      this.active.currentVoiceRate = rates.audioRate;
      this.voice.playbackRate = rates.audioRate;
    }
    this.emit("userRateChanged", { rate });
  }

  advanceVoiceClock(token, now = performance.now()) {
    if (!token.clockRunning || token.clockStartedAtMs === null) return;
    const elapsedMs = now - token.clockStartedAtMs;
    token.voiceMediaS += (elapsedMs / 1000) * token.currentVoiceRate;
    token.voiceWallMs += elapsedMs;
    token.clockStartedAtMs = now;
  }

  pauseVoiceForState() {
    if (this.active) {
      this.advanceVoiceClock(this.active);
      this.active.clockRunning = false;
    }
    this.voice.pause();
  }

  resumeVoiceForState() {
    const token = this.active;
    if (!token) return null;
    if (!token.clockRunning) {
      token.clockStartedAtMs = performance.now();
      token.clockRunning = true;
    }
    return this.voice.play();
  }

  userPause() {
    this.state.pausedBy = "user";
    this.video.pause();
    this.pauseVoiceForState();
    this.background.pause();
    this.emit("userPaused");
  }

  userPlay() {
    if (this.state.pausedBy === "user") this.state.pausedBy = "none";
    this.playVideo("user");
    const voiceStart = this.resumeVoiceForState();
    if (voiceStart) voiceStart.catch(() => {});
    this.emit("userPlayed");
    this.tick();
  }

  handleSeeking() {
    if (this.state.mode !== "dub" || this.mediaReloading) return;
    if (performance.now() < this.mediaReloadSuppressUntilMs) return;
    if (this.suppressNextSeekEpoch) {
      this.suppressNextSeekEpoch = false;
      this.emit("navigationSeekJoined");
      return;
    }
    this.state.epoch += 1;
    this.stopActiveVoice("seek");
    this.background.pause();
    this.emit("seekEpoch", { epoch: this.state.epoch });
  }

  applyVideoRate(rate) {
    if (!Number.isFinite(rate) || rate <= 0) return;
    if (Math.abs(this.video.playbackRate - rate) > 1e-9) this.video.playbackRate = rate;
    this.state.appliedRate = rate;
    if (Math.abs(this.background.playbackRate - rate) > 1e-9) this.background.playbackRate = rate;
  }

  currentClipAt(positionS) {
    return this.clips.find((clip) => positionS >= clip.startS && positionS < clip.endS) ?? null;
  }

  ensureClip(clip) {
    const key = this.clipKey(clip);
    if (this.cache.has(key)) return Promise.resolve(this.cache.get(key));
    if (this.pending.has(key)) return this.pending.get(key).promise;

    const epoch = this.state.epoch;
    const startedAt = performance.now();
    const url = `${this.clipUrl(clip)}&epoch=${epoch}&nonce=${Math.random().toString(36).slice(2)}`;
    const promise = (async () => {
      try {
        const response = await fetch(url, { cache: "no-store" });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const blob = await response.blob();
        if (blob.size === 0) throw new Error("clip rỗng");
        const entry = {
          objectUrl: URL.createObjectURL(blob),
          bytes: blob.size,
          fetchMs: performance.now() - startedAt,
          responseEpoch: epoch
        };
        this.cache.set(key, entry);
        this.measurements.counters.bytesFetched += blob.size;
        const stale = epoch !== this.state.epoch;
        if (stale) this.measurements.counters.staleResponses += 1;
        this.emit("clipReady", {
          clipId: clip.id,
          videoId: clip.videoId,
          responseEpoch: epoch,
          stale,
          fetchMs: Math.round(entry.fetchMs),
          bytes: blob.size
        });
        this.tick();
        return entry;
      } catch (error) {
        this.measurements.counters.fetchErrors += 1;
        this.emit("clipFetchError", { clipId: clip.id, message: String(error?.message ?? error) });
        throw error;
      } finally {
        this.pending.delete(key);
      }
    })();
    this.pending.set(key, { promise, epoch });
    this.emit("clipRequested", { clipId: clip.id, videoId: clip.videoId, responseEpoch: epoch });
    return promise;
  }

  enterWaiting() {
    if (this.state.pausedBy === "waitingForDub") return;
    if (this.state.pausedBy === "user" || this.state.pausedBy === "ad") return;
    this.state.pausedBy = "waitingForDub";
    this.waitingSince = performance.now();
    this.measurements.counters.waitingCount += 1;
    this.video.pause();
    this.background.pause();
    this.emit("waitingForDub");
  }

  clearWaiting() {
    if (this.waitingSince !== null) {
      this.measurements.counters.waitingMs += performance.now() - this.waitingSince;
      this.waitingSince = null;
    }
    if (this.state.pausedBy === "waitingForDub") this.state.pausedBy = "none";
  }

  playVideo(reason) {
    if (this.state.pausedBy === "user" || this.state.pausedBy === "ad") return Promise.resolve(false);
    this.videoPlayPending = true;
    const promise = this.video.play() ?? Promise.resolve();
    promise.catch((error) => {
      if (String(error?.message ?? error).includes("interrupted by a call to pause")) {
        this.measurements.counters.playInterruptions += 1;
      } else {
        this.measurements.counters.playErrors += 1;
        this.emit("videoPlayError", { reason, message: String(error?.message ?? error) });
      }
    }).finally(() => {
      this.videoPlayPending = false;
    });
    this.updateBackgroundPlayback();
    return promise.then(() => true);
  }

  stopActiveVoice(reason) {
    if (!this.active && !this.starting) return;
    const token = this.active ?? this.starting;
    token.cancelled = true;
    if (this.active) {
      if (reason === "outside-cue") {
        this.finishActiveVoice(reason);
      } else {
        this.voice.pause();
        this.emit("voiceStopped", { clipId: this.active.clip.id, reason });
        this.active = null;
      }
    }
    if (this.starting) this.starting = null;
    this.voice.removeAttribute("src");
    this.voice.load();
    this.applyVideoRate(this.state.userRate);
  }

  async startClip(clip, entry) {
    if (this.starting || this.destroyed) return;
    if (this.state.pausedBy === "user" || this.state.pausedBy === "ad") return;
    const epoch = this.state.epoch;
    const token = { clip, entry, epoch, cancelled: false, ended: false };
    this.starting = token;
    const rates = syncRates(clip.endS - clip.startS, clip.durationS, this.state.userRate);
    this.voice.src = entry.objectUrl;
    this.voice.currentTime = 0;
    this.voice.playbackRate = rates.audioRate;
    this.applyVideoRate(rates.videoRate);
    this.clearWaiting();

    try {
      const videoStart = this.video.paused ? this.video.play() : Promise.resolve();
      const voiceStart = this.voice.play();
      await Promise.all([videoStart, voiceStart]);
      if (token.cancelled || epoch !== this.state.epoch || this.state.mode !== "dub") {
        this.voice.pause();
        this.emit("staleVoiceStartPrevented", { clipId: clip.id, responseEpoch: epoch });
        return;
      }
      token.startedAtMs = performance.now();
      token.startedAtVideoS = this.video.currentTime;
      token.voiceMediaS = 0;
      token.voiceWallMs = 0;
      token.clockStartedAtMs = token.startedAtMs;
      token.clockRunning = true;
      token.currentVoiceRate = this.voice.playbackRate;
      this.active = token;
      this.starting = null;
      this.measurements.counters.clipsStarted += 1;
      const expectedClip = this.currentClipAt(this.video.currentTime);
      const validContext = expectedClip?.id === clip.id && expectedClip.videoId === clip.videoId;
      if (!validContext) this.measurements.counters.staleClipPlays += 1;
      this.emit("voiceStarted", {
        clipId: clip.id,
        videoId: clip.videoId,
        validContext,
        startedEpoch: epoch,
        audioRate: this.voice.playbackRate,
        videoRate: this.video.playbackRate
      });
      this.updateBackgroundPlayback();
    } catch (error) {
      this.measurements.counters.playErrors += 1;
      this.emit("voicePlayError", { clipId: clip.id, message: String(error?.message ?? error) });
      if (this.starting === token) this.starting = null;
    }
  }

  finishActiveVoice(reason) {
    const token = this.active;
    if (!token || token.ended) return;
    token.ended = true;
    const clip = token.clip;
    const videoRate = this.video.playbackRate || this.state.userRate;
    const voiceRate = this.voice.playbackRate || 1;
    const videoRemainingMs = ((clip.endS - this.video.currentTime) / videoRate) * 1000;
    const now = performance.now();
    const estimatedVoiceTimeS = token.voiceMediaS + (token.clockRunning ? ((now - token.clockStartedAtMs) / 1000) * token.currentVoiceRate : 0);
    const voiceRemainingMs = (Math.max(0, clip.durationS - estimatedVoiceTimeS) / voiceRate) * 1000;
    const errorMs = videoRemainingMs - voiceRemainingMs;
    this.measurements.voiceBoundary.push({
      tag: this.measurementTag,
      clipId: clip.id,
      videoId: clip.videoId,
      errorMs,
      absErrorMs: Math.abs(errorMs),
      videoRemainingMs,
      voiceRemainingMs,
      voiceTimeS: estimatedVoiceTimeS,
      elementVoiceTimeS: this.voice.currentTime,
      reason,
      epoch: token.epoch
    });
    this.emit("voiceEnded", { clipId: clip.id, boundaryErrorMs: Math.round(errorMs * 10) / 10 });
    this.active = null;
    this.voice.removeAttribute("src");
    this.voice.load();
    this.applyVideoRate(this.state.userRate);
  }

  beginMediaReload() {
    this.mediaReloading = true;
    this.video.pause();
    this.pauseVoiceForState();
    this.background.pause();
    this.emit("mediaReloadStarted");
  }

  endMediaReload() {
    this.mediaReloading = false;
    this.mediaReloadSuppressUntilMs = performance.now() + 300;
    this.applyVideoRate(this.state.appliedRate);
    this.emit("mediaReloadEnded");
    if (this.state.mode === "dub" && this.state.pausedBy === "none") {
      this.playVideo("media-reload");
      const voiceStart = this.resumeVoiceForState();
      if (voiceStart) voiceStart.catch(() => {});
    }
    this.tick();
  }

  updateAdState() {
    const showing = Boolean(this.isAdShowing());
    if (showing && this.state.pausedBy !== "ad" && this.state.pausedBy !== "user") {
      this.state.pausedBy = "ad";
      this.video.pause();
      this.pauseVoiceForState();
      this.background.pause();
      this.emit("adStarted");
    } else if (!showing && this.state.pausedBy === "ad") {
      this.state.pausedBy = "none";
      this.emit("adEnded");
      if (this.state.mode === "dub") {
        this.playVideo("ad-ended");
        const voiceStart = this.resumeVoiceForState();
        if (voiceStart) voiceStart.catch(() => {});
      }
    }
  }

  updateBackgroundPlayback() {
    if (this.state.mode !== "dub" || this.state.pausedBy !== "none" || (this.video.paused && !this.videoPlayPending) || this.video.ended) {
      if (!this.background.paused) this.background.pause();
      return;
    }
    const position = this.video.currentTime;
    if (position >= videoDurationUpperBound(this.background)) {
      if (!this.background.paused) this.background.pause();
      return;
    }
    this.background.playbackRate = this.video.playbackRate;
    if (this.background.paused) {
      try {
        this.background.currentTime = position;
      } catch {}
      const promise = this.background.play();
      if (promise) {
        promise.catch((error) => {
          if (String(error?.message ?? error).includes("interrupted by a call to pause")) {
            this.measurements.counters.playInterruptions += 1;
          } else {
            this.measurements.counters.playErrors += 1;
            this.emit("backgroundPlayError", { message: String(error?.message ?? error) });
          }
        });
      }
    } else if (Math.abs(this.background.currentTime - position) > 0.45) {
      this.background.currentTime = position;
      this.measurements.counters.backgroundCorrections += 1;
      this.emit("backgroundHardCorrection", { positionS: Number(position.toFixed(3)) });
    }
  }

  sampleVoice() {
    const now = performance.now();
    if (now - this.lastVoiceSampleAt < 75) return;
    this.lastVoiceSampleAt = now;
    const token = this.active;
    if (!token || this.state.mode !== "dub" || this.state.pausedBy !== "none") return;
    if (this.video.paused || this.voice.paused) return;
    this.advanceVoiceClock(token, now);
    const videoRate = this.video.playbackRate || this.state.userRate;
    const videoProgressWallMs = ((this.video.currentTime - token.clip.startS) / videoRate) * 1000;
    const errorMs = token.voiceWallMs - videoProgressWallMs;
    this.measurements.voiceSamples.push({
      tag: this.measurementTag,
      clipId: token.clip.id,
      errorMs,
      absErrorMs: Math.abs(errorMs),
      videoTimeS: this.video.currentTime,
      voiceWallMs: token.voiceWallMs,
      videoProgressWallMs,
      rate: videoRate
    });

    const voiceRate = this.voice.playbackRate || token.currentVoiceRate || 1;
    const videoElapsedWallS = (this.video.currentTime - token.clip.startS) / videoRate;
    const expectedVoiceMediaS = videoElapsedWallS * voiceRate;
    const directErrorMs = ((this.voice.currentTime - expectedVoiceMediaS) / voiceRate) * 1000;
    this.measurements.voiceDirectSamples.push({
      tag: this.measurementTag,
      clipId: token.clip.id,
      errorMs: directErrorMs,
      absErrorMs: Math.abs(directErrorMs),
      videoTimeS: this.video.currentTime,
      voiceTimeS: this.voice.currentTime,
      expectedVoiceMediaS,
      voiceRate,
      videoRate,
      videoProgressWallMs
    });
  }

  sampleBackground() {
    const now = performance.now();
    if (now - this.lastBackgroundSampleAt < 75) return;
    this.lastBackgroundSampleAt = now;
    if (this.state.mode !== "dub" || this.state.pausedBy !== "none") return;
    if (this.video.paused || this.background.paused) return;
    const rate = this.video.playbackRate || this.state.userRate;
    const errorMs = ((this.video.currentTime - this.background.currentTime) / rate) * 1000;
    this.measurements.backgroundSamples.push({
      tag: this.measurementTag,
      errorMs,
      absErrorMs: Math.abs(errorMs),
      videoTimeS: this.video.currentTime,
      backgroundTimeS: this.background.currentTime,
      rate
    });
  }

  tick() {
    if (this.destroyed || this.state.mode !== "dub") return;
    this.updateAdState();
    this.sampleVoice();
    this.sampleBackground();
    if (this.mediaReloading) return;
    if (this.state.pausedBy === "user" || this.state.pausedBy === "ad") return;

    const position = this.video.currentTime;
    for (const clip of this.clips) {
      if (clip.startS >= position && clip.startS <= position + this.lookaheadS) this.ensureClip(clip).catch(() => {});
    }

    const clip = this.currentClipAt(position);
    if (!clip) {
      if (this.active) this.stopActiveVoice("outside-cue");
      this.applyVideoRate(this.state.userRate);
      this.updateBackgroundPlayback();
      return;
    }

    if (this.active?.clip.id === clip.id && this.active.clip.videoId === clip.videoId) {
      this.updateBackgroundPlayback();
      return;
    }
    if (this.starting?.clip.id === clip.id && this.starting.clip.videoId === clip.videoId) return;
    if (this.active) this.stopActiveVoice("clip-change");

    const cached = this.cache.get(this.clipKey(clip));
    if (!cached) {
      this.ensureClip(clip).catch(() => {});
      this.enterWaiting();
      return;
    }
    this.startClip(clip, cached);
  }

  destroy() {
    this.destroyed = true;
    clearInterval(this.timer);
    this.stopActiveVoice("destroy");
    this.background.pause();
    for (const entry of this.cache.values()) URL.revokeObjectURL(entry.objectUrl);
  }
}

function videoDurationUpperBound(media) {
  return Number.isFinite(media.duration) && media.duration > 0 ? media.duration - 0.05 : Number.MAX_SAFE_INTEGER;
}
