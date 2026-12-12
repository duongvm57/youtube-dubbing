(() => {
  "use strict";

  const VERSION = "page-console-v2";
  const PATCH_KEY = "__captionProbeTimedtextPatch__";
  const ACTIVE_KEY = "__captionProbeActive__";
  const RESULT_KEY = "__captionProbeLastResult__";
  const SERVER_FINISH_KEY = "__captionProbeServerFinish__";
  let lastTransition = null;

  function emptyRow() {
    return {
      case_id: "",
      browser: "",
      browser_version: "",
      auth: "",
      source: "page",
      status: "",
      error_kind: "",
      first_cue_latency_ms: "",
      next_minute_cue_ready: "",
      seek_timestamp_error_ms: "",
      text_cue_count: "",
      segment_count: "",
      notes: "",
    };
  }

  function safeCall(fn, fallback) {
    try {
      return fn();
    } catch {
      return fallback;
    }
  }

  function detectBrowser() {
    const ua = safeCall(() => window.navigator.userAgent, "") || "";
    const edge = ua.match(/Edg(?:e|A|iOS)?\/(\d+(?:\.\d+)*)/);
    if (edge) {
      return { browser: "edge", version: edge[1] };
    }
    const chrome = ua.match(/(?:Chrome|Chromium)\/(\d+(?:\.\d+)*)/);
    if (chrome) {
      return { browser: "chrome", version: chrome[1] };
    }
    return { browser: "", version: "" };
  }

  function token(value) {
    return String(value || "").replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 48);
  }

  function normalizeWhitespace(text) {
    return String(text || "").replace(/\r/g, "\n").split("\n").join(" ").replace(/\s+/g, " ").trim();
  }

  function looksLikeBotBlock(text) {
    const normalized = String(text || "").toLowerCase();
    return normalized.includes("not a bot") || normalized.includes("captcha") || normalized.includes("unusual traffic");
  }

  function eventText(event) {
    if (!event || !Array.isArray(event.segs)) {
      return "";
    }
    return event.segs.map((segment) => (segment && typeof segment.utf8 === "string" ? segment.utf8 : "")).join("");
  }

  function json3ToCuesProbe(payload) {
    const events = Array.isArray(payload && payload.events) ? payload.events : [];
    const prepared = [];
    events.forEach((event, index) => {
      const startMs = Number(event && event.tStartMs);
      if (!Number.isFinite(startMs)) {
        return;
      }
      const durationValue = Number(event && event.dDurationMs);
      const durationMs = Number.isFinite(durationValue) ? Math.max(0, durationValue) : 0;
      const text = eventText(event);
      if (!normalizeWhitespace(text)) {
        return;
      }
      prepared.push({ index, startMs, durationMs, text });
    });
    prepared.sort((left, right) => left.startMs - right.startMs || left.index - right.index);
    return prepared.map((event, index) => {
      const next = prepared[index + 1];
      const naturalEndMs = event.startMs + event.durationMs;
      const endMs = next ? Math.min(naturalEndMs, next.startMs) : naturalEndMs;
      return {
        id: `c${index}`,
        startS: event.startMs / 1000,
        endS: endMs / 1000,
        text: event.text,
      };
    });
  }

  function words(text) {
    const normalized = normalizeWhitespace(text);
    return normalized ? normalized.split(" ") : [];
  }

  function wordKey(word) {
    return word.toLocaleLowerCase().replace(/^\p{P}+|\p{P}+$/gu, "");
  }

  function overlapWordCount(leftText, rightText) {
    const left = words(leftText).map(wordKey);
    const right = words(rightText).map(wordKey);
    const maximum = Math.min(left.length, right.length);
    for (let size = maximum; size > 0; size -= 1) {
      let matches = true;
      for (let index = 0; index < size; index += 1) {
        if (left[left.length - size + index] !== right[index]) {
          matches = false;
          break;
        }
      }
      if (matches) {
        return size;
      }
    }
    return 0;
  }

  function mergeOverlappingText(existingText, additionText) {
    const existing = normalizeWhitespace(existingText);
    const addition = normalizeWhitespace(additionText);
    if (!existing) {
      return addition;
    }
    if (!addition) {
      return existing;
    }
    const overlap = overlapWordCount(existing, addition);
    const remaining = words(addition).slice(overlap).join(" ");
    return remaining ? `${existing} ${remaining}` : existing;
  }

  function groupCuesForProbe(cues) {
    const segments = [];
    let current = null;
    for (const cue of cues) {
      const text = normalizeWhitespace(cue.text);
      if (!text) {
        continue;
      }
      if (!current) {
        current = { startS: cue.startS, endS: cue.endS, cueIds: [], text: "" };
      } else {
        const gapS = cue.startS - current.endS;
        const durationS = cue.startS - current.startS;
        const endsSentence = /[.!?…]['"”’)\]]?$/.test(current.text);
        if (endsSentence || gapS > 0.8 || durationS >= 8) {
          segments.push(current);
          current = { startS: cue.startS, endS: cue.endS, cueIds: [], text: "" };
        }
      }
      current.text = mergeOverlappingText(current.text, text);
      current.endS = Math.max(current.endS, cue.endS);
      current.cueIds.push(cue.id);
    }
    if (current) {
      segments.push(current);
    }
    return segments.map((segment, index) => ({
      id: `s${index}`,
      startS: segment.startS,
      endS: segment.endS,
      cueIds: segment.cueIds,
      sourceText: segment.text,
    }));
  }

  function timedtextMetadata(url) {
    if (typeof url !== "string" || !url) {
      return null;
    }
    try {
      const parsed = new URL(url, window.location.href);
      if (!/(^|\/)api\/timedtext\/?$/.test(parsed.pathname)) {
        return null;
      }
      const flags = [];
      if (parsed.searchParams.has("v")) {
        flags.push("v");
      }
      if (parsed.searchParams.has("pot")) {
        flags.push("pot");
      }
      if (parsed.searchParams.has("c")) {
        flags.push("c");
      }
      if (parsed.searchParams.has("cver")) {
        flags.push("cver");
      }
      if (parsed.searchParams.has("sig") || parsed.searchParams.has("signature")) {
        flags.push("sig");
      }
      return {
        videoId: parsed.searchParams.get("v") || "",
        lang: parsed.searchParams.get("lang") || "",
        kind: parsed.searchParams.get("kind") || "",
        fmt: parsed.searchParams.get("fmt") || "",
        tlang: parsed.searchParams.get("tlang") || "",
        paramFlags: flags.join("_") || "none",
      };
    } catch {
      return null;
    }
  }

  async function readXhrBody(xhr) {
    try {
      if (!xhr.responseType || xhr.responseType === "text") {
        return { body: typeof xhr.responseText === "string" ? xhr.responseText : "", bodyError: false };
      }
      if (xhr.responseType === "json") {
        return { body: xhr.response, bodyError: false };
      }
      if (xhr.responseType === "arraybuffer" && xhr.response) {
        return { body: new TextDecoder().decode(xhr.response), bodyError: false };
      }
      if (xhr.responseType === "blob" && xhr.response && typeof xhr.response.text === "function") {
        return { body: await xhr.response.text(), bodyError: false };
      }
      return { body: typeof xhr.responseText === "string" ? xhr.responseText : "", bodyError: false };
    } catch {
      return { body: "", bodyError: true };
    }
  }

  function installCapture(win) {
    if (win[PATCH_KEY]) {
      return win[PATCH_KEY];
    }
    const listeners = new Set();
    const patch = {
      add(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
    win[PATCH_KEY] = patch;

    const emit = (event) => {
      for (const listener of Array.from(listeners)) {
        try {
          listener(event);
        } catch {
        }
      }
    };

    if (win.XMLHttpRequest && win.XMLHttpRequest.prototype) {
      const xhrPrototype = win.XMLHttpRequest.prototype;
      const originalOpen = xhrPrototype.open;
      const originalSend = xhrPrototype.send;
      xhrPrototype.open = function open(method, url, ...rest) {
        this.__captionProbeTimedtextMeta = timedtextMetadata(url);
        return originalOpen.call(this, method, url, ...rest);
      };
      xhrPrototype.send = function send(...args) {
        const meta = this.__captionProbeTimedtextMeta;
        if (meta) {
          const started = performance.now();
          this.addEventListener(
            "loadend",
            () => {
              const ended = performance.now();
              readXhrBody(this).then(({ body, bodyError }) => {
                emit({ transport: "xhr", status: this.status, body, bodyError, meta, started, ended });
              });
            },
            { once: true },
          );
        }
        return originalSend.apply(this, args);
      };
    }

    if (typeof win.fetch === "function") {
      const originalFetch = win.fetch;
      win.fetch = function fetch(input, init) {
        const url = typeof input === "string" ? input : input && input.url;
        const meta = timedtextMetadata(url);
        const started = performance.now();
        const result = originalFetch.apply(this, arguments);
        if (meta) {
          result
            .then((response) => {
              const ended = performance.now();
              const emitReadError = () => {
                emit({ transport: "fetch", status: response.status, body: "", bodyError: true, meta, started, ended });
              };
              try {
                const clone = response.clone();
                clone.text().then(
                  (body) => emit({ transport: "fetch", status: response.status, body, bodyError: false, meta, started, ended }),
                  emitReadError,
                );
              } catch {
                emitReadError();
              }
            })
            .catch(() => {
              emit({ transport: "fetch", status: 0, body: "", bodyError: true, meta, started, ended: performance.now() });
            });
        }
        return result;
      };
    }

    return patch;
  }

  function responseMatches(event, videoId, track, translationLanguage) {
    const meta = event.meta || {};
    return meta.videoId === videoId && meta.lang === track.languageCode &&
      meta.kind === (track.kind || "") && meta.tlang === translationLanguage;
  }

  function waitForTimedtext(matches, timeoutMs) {
    return new Promise((resolve) => {
      const patch = installCapture(window);
      let finished = false;
      let remove = () => {};
      const finish = (value) => {
        if (finished) {
          return;
        }
        finished = true;
        clearTimeout(timer);
        remove();
        resolve(value);
      };
      remove = patch.add((event) => {
        if (matches(event)) {
          finish(event);
        }
      });
      const timer = setTimeout(() => finish(null), timeoutMs);
    });
  }

  function getPlayer() {
    const player = document.getElementById("movie_player") || document.querySelector(".html5-video-player");
    if (!player) {
      return null;
    }
    return player;
  }

  function translationLanguageObject(renderer, languageCode) {
    const languages = renderer && Array.isArray(renderer.translationLanguages) ? renderer.translationLanguages : [];
    return languages.find((language) => language && language.languageCode === languageCode) || { languageCode };
  }

  function playerTime(player) {
    const value = safeCall(() => player.getCurrentTime(), NaN);
    return Number.isFinite(value) ? value : NaN;
  }

  function normalizedTrackKind(track) {
    return track && track.kind === "asr" ? "asr" : "manual";
  }

  function selectTrack(tracks, config) {
    const wantedLanguage = config.lang || config.languageCode || "";
    const wantedKind = config.kind || "";
    let candidates = tracks;
    if (wantedLanguage) {
      candidates = candidates.filter((track) => track.languageCode === wantedLanguage);
    }
    if (wantedKind) {
      candidates = candidates.filter((track) => normalizedTrackKind(track) === wantedKind);
    }
    return candidates[0] || null;
  }

  function enableTrack(player, track, translationLanguage) {
    if (typeof player.setOption !== "function") {
      throw new Error("missing_set_option");
    }
    const desired = { ...track };
    if (translationLanguage) {
      desired.translationLanguage = typeof translationLanguage === "string" ? { languageCode: translationLanguage } : translationLanguage;
    }
    safeCall(() => {
      if (typeof player.loadModule === "function") {
        player.loadModule("captions");
      }
    }, undefined);
    const ensureSubtitlesOn = () => {
      safeCall(() => {
        if (typeof player.toggleSubtitlesOn === "function") {
          player.toggleSubtitlesOn();
        }
      }, undefined);
    };
    try {
      player.setOption("captions", "track", desired);
      ensureSubtitlesOn();
      return "captions";
    } catch {
      player.setOption("cc", "track", desired);
      ensureSubtitlesOn();
      return "cc";
    }
  }

  function bodyByteLength(body) {
    if (typeof body === "string") {
      return new TextEncoder().encode(body).length;
    }
    if (body && typeof body === "object") {
      return new TextEncoder().encode(JSON.stringify(body)).length;
    }
    return 0;
  }

  function parseJson3Body(body) {
    const payload = typeof body === "string" ? JSON.parse(body) : body;
    if (!payload || typeof payload !== "object") {
      throw new Error("payload_not_object");
    }
    if (payload.events !== undefined && !Array.isArray(payload.events)) {
      throw new Error("events_not_array");
    }
    return payload;
  }

  function computeNextMinuteReady(cues, startPlayheadS, readyPlayheadS) {
    if (!Number.isFinite(startPlayheadS) || !Number.isFinite(readyPlayheadS)) {
      return "";
    }
    const boundaryS = (Math.floor(startPlayheadS / 60) + 1) * 60;
    const hasCue = cues.some((cue) => cue.startS >= boundaryS && cue.startS < boundaryS + 60);
    if (!hasCue) {
      return "no";
    }
    return readyPlayheadS < boundaryS ? "yes" : "";
  }

  function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function waitForCondition(condition, timeoutMs, intervalMs) {
    const started = performance.now();
    while (performance.now() - started < timeoutMs) {
      if (condition()) {
        return true;
      }
      await delay(intervalMs);
    }
    return condition();
  }

  function hasVisibleCaption() {
    const nodes = document.querySelectorAll(".ytp-caption-segment, .caption-window, .ytp-caption-window");
    for (const node of nodes) {
      if (node.textContent && node.textContent.trim() && node.getClientRects().length > 0) {
        return true;
      }
    }
    return false;
  }

  function visibleText() {
    const nodes = document.querySelectorAll(".ytp-caption-segment");
    return normalizeWhitespace(Array.from(nodes)
      .filter(node => node.getClientRects().length > 0)
      .map(node => node.textContent).join(" "));
  }

  function findSeekTarget(cues, allowContinuous = false) {
    const preGapS = 1.2;
    let continuous = null;
    for (let index = 0; index < cues.length; index += 1) {
      const cue = cues[index];
      if (cue.startS < preGapS + 1 || cue.endS - cue.startS < 0.2) {
        continue;
      }
      const seekS = cue.startS - preGapS;
      const previous = cues[index - 1];
      if (previous && previous.endS > seekS) {
        if (allowContinuous && !continuous && previous.startS <= seekS &&
            previous.endS === cue.startS && normalizeWhitespace(previous.text) !== normalizeWhitespace(cue.text)) {
          continuous = { cue, seekS, preGapS, previous };
        }
        continue;
      }
      return { cue, seekS, preGapS };
    }
    return continuous;
  }

  async function measureSeekTimestampError(player, videoId, cues, config, notes) {
    const sameVideo = () => getPlayer() === player &&
      safeCall(() => player.getPlayerResponse()?.videoDetails?.videoId, null) === videoId;
    const visible = () => {
      if (!sameVideo()) throw new Error("video_changed");
      return hasVisibleCaption();
    };
    const target = findSeekTarget(cues, true);
    if (!target) {
      notes.push("seek_unmeasured=no_gap");
      return "";
    }
    const initialTime = playerTime(player);
    const initialState = safeCall(() => player.getPlayerState(), NaN);
    const rate = safeCall(() => player.getPlaybackRate(), 1) || 1;
    const timeoutMs = Math.max(config.seekTimeoutMs || 7000, ((target.preGapS + 2) / Math.max(0.25, rate)) * 1000);
    try {
      if (typeof player.seekTo !== "function") {
        notes.push("seek_unmeasured=no_seek_api");
        return "";
      }
      player.seekTo(target.seekS, true);
      if (!sameVideo()) throw new Error("video_changed");
      safeCall(() => {
        if (typeof player.playVideo === "function") {
          player.playVideo();
        }
      }, undefined);
      await delay(100);
      if (target.previous) {
        notes.push("seek_method=continuous");
        const previous = normalizeWhitespace(target.previous.text);
        const expected = normalizeWhitespace(target.cue.text);
        let sawPrevious = false;
        const matched = await waitForCondition(() => {
          if (!sameVideo()) throw new Error("video_changed");
          const text = visibleText();
          if (text === previous && playerTime(player) < target.cue.startS) sawPrevious = true;
          return sawPrevious && text === expected && playerTime(player) < target.cue.endS;
        }, timeoutMs, 50);
        if (!matched) {
          notes.push("seek_unmeasured=transition_not_confirmed");
          return "";
        }
        return Math.round((playerTime(player) - target.cue.startS) * 1000);
      }
      if (visible()) {
        const cleared = await waitForCondition(() => !visible(), 1500, 50);
        if (!cleared) {
          notes.push("seek_unmeasured=caption_not_clear");
          return "";
        }
      }
      const appeared = await waitForCondition(visible, timeoutMs, 50);
      if (!appeared) {
        notes.push("seek_unmeasured=no_caption_appear");
        return "";
      }
      const appearanceTimeS = playerTime(player);
      if (!Number.isFinite(appearanceTimeS)) {
        notes.push("seek_unmeasured=no_player_time");
        return "";
      }
      return Math.round((appearanceTimeS - target.cue.startS) * 1000);
    } catch (error) {
      notes.push(error?.message === "video_changed" ? "seek_unmeasured=video_changed" : "seek_unmeasured=probe_error");
      return "";
    } finally {
      if (config.restore !== false && sameVideo()) {
        safeCall(() => {
          if (Number.isFinite(initialTime) && typeof player.seekTo === "function") {
            player.seekTo(initialTime, true);
          }
          if (!sameVideo()) return;
          if (initialState === 1 && typeof player.playVideo === "function") {
            player.playVideo();
          } else if (typeof player.pauseVideo === "function") {
            player.pauseVideo();
          }
        }, undefined);
      }
    }
  }

  function downloadResult(row) {
    safeCall(() => {
      const blob = new Blob([`${JSON.stringify(row, null, 2)}\n`], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      const casePart = token(row.case_id) || "case";
      anchor.href = url;
      anchor.download = `caption-probe-${casePart}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
      anchor.style.display = "none";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, undefined);
  }

  function casePayload(row) {
    return {
      case_id: row.case_id,
      browser: row.browser,
      browser_version: row.browser_version,
      auth: row.auth,
      sources: {
        page: {
          status: row.status,
          error_kind: row.error_kind,
          first_cue_latency_ms: row.first_cue_latency_ms,
          next_minute_cue_ready: row.next_minute_cue_ready,
          seek_timestamp_error_ms: row.seek_timestamp_error_ms,
          text_cue_count: row.text_cue_count,
          segment_count: row.segment_count,
          notes: row.notes,
        },
      },
    };
  }

  function finalize(row, notes, config) {
    row.notes = notes.filter(Boolean).join(";");
    const payload = casePayload(row);
    window[RESULT_KEY] = payload;
    console.info(`[caption-probe] ${JSON.stringify(payload)}`);
    if (config.download !== false) {
      downloadResult(payload);
    }
    return payload;
  }

  async function measure(userConfig) {
    lastTransition = null;
    const config = {
      timeoutMs: 15000,
      download: true,
      measureSeek: true,
      restore: true,
      ...(userConfig || {}),
    };
    const detected = detectBrowser();
    const row = emptyRow();
    row.case_id = config.caseId || config.case_id || "";
    row.browser = config.browser || detected.browser;
    row.browser_version = config.browserVersion || config.browser_version || detected.version;
    row.auth = config.auth || "";
    const notes = [`probe=${VERSION}`, "t0=probe_start"];

    try {
      const player = getPlayer();
      if (!player || typeof player.getPlayerResponse !== "function") {
        notes.push("player_missing");
        return finalize(row, notes, config);
      }

      const response = player.getPlayerResponse();
      const videoId = response?.videoDetails?.videoId;
      const renderer = response?.captions?.playerCaptionsTracklistRenderer;
      const playability = response?.playabilityStatus;
      if (videoId && config.videoId && videoId !== config.videoId) {
        row.status = "track_error";
        row.error_kind = "other";
        notes.push("video_mismatch");
        return finalize(row, notes, config);
      }
      if (!videoId || (response.captions && !Array.isArray(renderer?.captionTracks))) {
        notes.push("player_response_incomplete");
        return finalize(row, notes, config);
      }
      if (playability?.status !== "OK") {
        row.status = "track_error";
        row.error_kind = "other";
        const reason = playability?.reason || playability?.status || "unknown";
        notes.push(looksLikeBotBlock(reason) ? "blocked=bot" : `playability_status=${token(playability?.status || "unknown")}`);
        return finalize(row, notes, config);
      }
      const tracks = renderer?.captionTracks ?? [];
      notes.push(`track_count=${tracks.length}`);
      if (tracks.length === 0) {
        row.status = "no_track";
        return finalize(row, notes, config);
      }

      const track = selectTrack(tracks, config);
      if (!track) {
        row.status = "no_track";
        notes.push("selected_track_missing");
        return finalize(row, notes, config);
      }
      notes.push(`track_lang=${token(track.languageCode)}`);
      notes.push(`track_kind=${token(track.kind || "manual")}`);
      const translationLanguage = config.translationLanguage || config.tlang || "";
      const translationSelection = translationLanguage ? translationLanguageObject(renderer, translationLanguage) : null;
      if (translationLanguage) {
        notes.push(`tlang=${token(translationLanguage)}`);
      }

      const started = performance.now();
      const startPlayheadS = playerTime(player);
      const capturePromise = waitForTimedtext(
        (event) => responseMatches(event, videoId, track, translationLanguage),
        Math.max(1000, Number(config.timeoutMs) || 15000),
      );

      try {
        enableTrack(player, track, translationSelection);
      } catch (error) {
        row.status = "track_error";
        row.error_kind = "other";
        notes.push(error && error.message === "missing_set_option" ? "player_api_missing" : "enable_track_failed");
        return finalize(row, notes, config);
      }

      const event = await capturePromise;
      if (getPlayer() !== player || player.getPlayerResponse()?.videoDetails?.videoId !== videoId) {
        notes.push("video_changed");
        return finalize(row, notes, config);
      }
      if (!event) {
        row.status = "track_error";
        row.error_kind = "other";
        notes.push("timedtext_timeout");
        return finalize(row, notes, config);
      }
      if (event.transport) {
        notes.push(`transport=${token(event.transport)}`);
      }
      if (event.meta && event.meta.fmt) {
        notes.push(`fmt=${token(event.meta.fmt)}`);
      }
      if (event.meta && event.meta.lang) {
        notes.push(`timedtext_lang=${token(event.meta.lang)}`);
      }
      if (event.meta && event.meta.kind) {
        notes.push(`timedtext_kind=${token(event.meta.kind)}`);
      }
      if (event.meta && event.meta.paramFlags) {
        notes.push(`param_flags=${token(event.meta.paramFlags)}`);
      }
      if (translationLanguage) {
        notes.push(`tlang_response=${event.meta && event.meta.tlang ? token(event.meta.tlang) : "missing"}`);
      }
      if (event.status === 403 || event.status === 429) {
        row.status = "track_error";
        row.error_kind = String(event.status);
        return finalize(row, notes, config);
      }
      if (event.bodyError) {
        row.status = "track_error";
        row.error_kind = "other";
        notes.push("body_read_error");
        return finalize(row, notes, config);
      }
      const byteLength = bodyByteLength(event.body);
      if (event.status >= 200 && event.status < 300 && byteLength === 0) {
        row.status = "track_error";
        row.error_kind = "0_byte";
        return finalize(row, notes, config);
      }
      if (!(event.status >= 200 && event.status < 300)) {
        row.status = "track_error";
        row.error_kind = "other";
        notes.push(`http_status=${token(event.status)}`);
        return finalize(row, notes, config);
      }

      let payload;
      try {
        payload = parseJson3Body(event.body);
      } catch {
        row.status = "track_error";
        row.error_kind = "other";
        notes.push("json3_parse_error");
        return finalize(row, notes, config);
      }
      const cues = json3ToCuesProbe(payload);
      if (cues.length === 0) {
        row.status = "track_error";
        row.error_kind = "other";
        notes.push("no_text_cues");
        return finalize(row, notes, config);
      }

      const readyPlayheadS = playerTime(player);
      const transition = findSeekTarget(cues, true);
      if (transition?.previous && !translationLanguage) {
        lastTransition = { videoId, caseId: row.case_id, previous: transition.previous, cue: transition.cue };
      }
      row.status = "read";
      row.first_cue_latency_ms = Math.max(0, Math.round(performance.now() - started));
      row.next_minute_cue_ready = computeNextMinuteReady(cues, startPlayheadS, readyPlayheadS);
      row.text_cue_count = cues.length;
      row.segment_count = groupCuesForProbe(cues).length;
      if (config.measureSeek === false) {
        notes.push("seek_unmeasured=disabled");
      } else {
        row.seek_timestamp_error_ms = await measureSeekTimestampError(player, videoId, cues, config, notes);
      }
      return finalize(row, notes, config);
    } catch (error) {
      notes.push(`probe_error=${token(error && error.name ? error.name : "Error")}`);
      return finalize(row, notes, config);
    }
  }

  function runMeasurement(userConfig) {
    if (window[ACTIVE_KEY]) {
      console.warn("[caption-probe] một lượt đo khác đang chạy");
      return Promise.resolve(null);
    }
    window[ACTIVE_KEY] = true;
    return measure(userConfig).finally(() => {
      window[ACTIVE_KEY] = false;
    });
  }

  // Observe the browser clock during a separate, local yt-dlp run. Never fetch from the page.
  function watchServerProbe(userOptions) {
    const options = { download: true, timeoutMs: 120000, ...(userOptions || {}) };
    const player = getPlayer();
    const reference = lastTransition;
    const videoId = player?.getPlayerResponse()?.videoDetails?.videoId;
    if (!videoId) throw new Error("Player chưa sẵn sàng");
    const sameVideo = () => getPlayer() === player && player.getPlayerResponse()?.videoDetails?.videoId === videoId;
    const samples = [];
    let changed = false;
    let expired = false;
    const record = () => {
      if (!sameVideo()) changed = true;
      samples.push({ at: Date.now(), position: playerTime(player) });
    };
    record();
    const timer = setInterval(record, 50);
    const expiry = setTimeout(() => {
      expired = true;
      clearInterval(timer);
    }, Math.max(1000, Number(options.timeoutMs) || 120000));
    const finish = async ({ video, started, ready, minutes, target, payload }) => {
      record();
      clearInterval(timer);
      clearTimeout(expiry);
      if (expired) throw new Error("watch_expired");
      if (changed || !sameVideo() || video !== videoId) throw new Error("Video đã đổi");
      const endSample = samples[samples.length - 1];
      const row = payload.sources.server;
      const canMeasureTiming = row?.status === "read" && Number.isFinite(started) && Number.isFinite(ready) &&
        started > 0 && ready >= started;
      if (canMeasureTiming) {
        const absoluteStart = samples.findLast(sample => sample.at <= started);
        const absoluteEnd = samples.find(sample => sample.at >= ready);
        const absoluteAligned = Boolean(
          absoluteStart && started >= absoluteStart.at && started - absoluteStart.at < 200 &&
          absoluteEnd && absoluteEnd.at - ready < 200,
        );
        let start;
        let end;
        let effectiveReadyAt;
        let timingUsable = false;
        if (absoluteAligned) {
          start = absoluteStart;
          end = absoluteEnd;
          effectiveReadyAt = ready;
          timingUsable = true;
        } else {
          const elapsed = ready - started;
          effectiveReadyAt = endSample.at;
          const effectiveStartAt = effectiveReadyAt - elapsed;
          start = samples.findLast(sample => sample.at <= effectiveStartAt) || samples[0];
          end = endSample;
          timingUsable = Boolean(
            start &&
            effectiveStartAt >= samples[0].at - 200 &&
            Math.abs(effectiveStartAt - start.at) < 200,
          );
        }
        if (timingUsable) {
          const windowSamples = samples.filter(s => s.at >= start.at && s.at <= effectiveReadyAt);
          const continuous = windowSamples.every((s, i) => {
            if (!Number.isFinite(s.position)) return false;
            if (!i) return true;
            const prior = windowSamples[i - 1];
            return s.at - prior.at < 200 && s.position >= prior.position && s.position - prior.position < 1;
          });
          if (continuous) {
            const minute = Math.floor(start.position / 60) + 1;
            if (!minutes.includes(minute) || end.position < minute * 60) {
              row.next_minute_cue_ready = minutes.includes(minute) ? "yes" : "no";
            } else if (windowSamples.some(s => s.at <= effectiveReadyAt && s.position >= minute * 60)) {
              row.next_minute_cue_ready = "no";
            }
          }
        }
      }
      if (target) {
        const notes = [];
        let cues = [target];
        if (target.previousStartS !== undefined) {
          // Match the transition in memory; the server never exports caption text.
          const matches = reference?.videoId === videoId && reference.caseId === payload.case_id &&
            reference.previous.startS === target.previousStartS && reference.cue.startS === target.startS &&
            reference.cue.endS === target.endS;
          cues = matches ? [reference.previous, { ...target, text: reference.cue.text }] : [];
        }
        const error = await measureSeekTimestampError(player, videoId, cues, {}, notes);
        if (Number.isFinite(error)) row.seek_timestamp_error_ms = error;
        else console.warn(notes.join(";"));
      }
      if (!sameVideo()) throw new Error("Video đã đổi");
      if (options.download !== false) {
        downloadResult(payload);
      }
      return payload;
    };
    finish.cancel = () => {
      expired = true;
      clearInterval(timer);
      clearTimeout(expiry);
    };
    return finish;
  }

  function startCaptionServerWatch(options) {
    cancelCaptionServerWatch();
    window[SERVER_FINISH_KEY] = watchServerProbe(options);
    return true;
  }

  async function finishCaptionServerWatch(timing) {
    const finish = window[SERVER_FINISH_KEY];
    window[SERVER_FINISH_KEY] = null;
    if (typeof finish !== "function") {
      throw new Error("Chưa mở watchCaptionServer");
    }
    return finish(timing);
  }

  function cancelCaptionServerWatch() {
    const finish = window[SERVER_FINISH_KEY];
    window[SERVER_FINISH_KEY] = null;
    if (finish && typeof finish.cancel === "function") {
      finish.cancel();
    }
    return true;
  }

  if (typeof window === "undefined") {
    const payload = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
    const cues = json3ToCuesProbe(payload);
    const selection = findSeekTarget(cues, true);
    const target = selection?.cue;
    console.log(JSON.stringify({
      text_cue_count: cues.length,
      segment_count: groupCuesForProbe(cues).length,
      minutes: [...new Set(cues.map(cue => Math.floor(cue.startS / 60)))],
      target: target ? { startS: target.startS, endS: target.endS, previousStartS: selection.previous?.startS } : null,
    }));
    return;
  }

  window.__watchCaptionServer = watchServerProbe;
  window.__startCaptionServerWatch = startCaptionServerWatch;
  window.__finishCaptionServerWatch = finishCaptionServerWatch;
  window.__cancelCaptionServerWatch = cancelCaptionServerWatch;
  const previousRunner = window.__captionProbeRun;
  if (!previousRunner || window.__CAPTION_PROBE_AUTO_RUN__ === false) {
    window.__captionProbeRun = runMeasurement;
  }
  if (window.__CAPTION_PROBE_AUTO_RUN__ !== false) {
    window.__captionProbeRun(window.__CAPTION_PROBE_CONFIG__ || {});
  }
})();
