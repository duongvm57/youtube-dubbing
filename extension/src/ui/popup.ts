import { fetchServerHealth } from "../background/health.ts";
import { type ServerEndpoint } from "../shared/server-endpoint.ts";
import { formatEndpointHost, serverKindLabel, voiceStageLabel } from "./endpoint-classifier.ts";
import {
  buildPopupSettingsPatch,
  checkPopupServerHealth,
  createCheckingView,
  extractPopupDraft,
  fetchVoicesFromServer,
  isPopupDraftDirty,
  reconcilePopupDraftOnExternalUpdate,
  resolveVoiceMenuOptions,
  type PopupFormDraft,
  type PopupHealthView,
  type SignalStageState,
} from "./popup-state.ts";
import {
  applyDocumentTheme,
  createDefaultSettings,
  getPairingTokenForOrigin,
  isAiConfigured,
  loadSettings,
  openExtensionPage,
  patchSettings,
  resolveEffectiveEndpoint,
  SAMPLE_VOICES,
  subscribeSettings,
  watchSystemTheme,
  type DubFlowSettings,
  type PlaybackMode,
  type SubtitleDisplayMode,
  type TranslationSource,
  type VoiceOption,
} from "./settings-store.ts";

const VOICE_STAGE_CLASS: Record<SignalStageState, string> = {
  idle: "signal-node-idle",
  running: "signal-node-running",
  wait: "signal-node-wait",
  error: "signal-node-error",
};

const VOICE_STAGE_RADIUS: Record<SignalStageState, string> = {
  idle: "2.5",
  running: "4",
  wait: "4",
  error: "3.5",
};

const TRANSLATOR_DESCRIPTIONS: Record<TranslationSource, string> = {
  google: "Dịch miễn phí qua Google. Thêm dịch bằng AI trong phần Nâng cao.",
  "youtube-vi": "Dùng trực tiếp phụ đề tiếng Việt có sẵn của video, bỏ qua bước dịch.",
  ai: "Dịch phụ đề gốc qua API kiểu OpenAI đã cấu hình trong Cài đặt.",
};

function setHidden(el: Element | null, hide: boolean): void {
  if (el) {
    el.toggleAttribute("hidden", hide);
  }
}

function createCheckSvg(doc: Document): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = doc.createElementNS(ns, "svg");
  svg.setAttribute("class", "ui-icon voice-option-check");
  svg.setAttribute("style", "--icon-size: 14px;");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.5");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  const path = doc.createElementNS(ns, "path");
  path.setAttribute("d", "M3.5 8.5L6.5 11.5L12.5 4.5");
  svg.appendChild(path);
  return svg;
}

function playVoicePreviewTone(win: Window | null): void {
  if (!win) {
    return;
  }
  const audioWindow = win as Window & { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  const AudioCtor = audioWindow.AudioContext ?? audioWindow.webkitAudioContext;
  if (!AudioCtor) {
    return;
  }
  try {
    const ctx = new AudioCtor();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(440, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(528, ctx.currentTime + 0.16);
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.06, ctx.currentTime + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.32);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.34);
    win.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 420);
  } catch {
    return;
  }
}

export function startPopup(doc: Document = document): { refresh: () => Promise<PopupHealthView> } {
  const win = doc.defaultView;

  let persistedSettings: DubFlowSettings = createDefaultSettings();
  let savedDraft: PopupFormDraft = extractPopupDraft(persistedSettings);
  let draft: PopupFormDraft = { ...savedDraft };
  let voices: VoiceOption[] = [...SAMPLE_VOICES];
  let activeEndpoint: ServerEndpoint = resolveEffectiveEndpoint(persistedSettings);
  let saveState: "saved" | "dirty" | "saving" = "saved";
  let saveErrorMessage: string | null = null;
  let voiceMenuOpen = false;
  let previewingVoice = false;
  let advancedOpen = false;
  let voicePreviewTimer: ReturnType<typeof setTimeout> | null = null;
  let healthSequence = 0;
  let settingsVersion = 0;

  const serverRow = doc.querySelector<HTMLElement>("[data-dubflow-server-row]");
  const serverInfo = doc.getElementById("server-info");
  const serverConnectedLine = doc.getElementById("server-connected-line");
  const serverErrorLine = doc.getElementById("server-error-line");
  const endpointEl = doc.querySelector<HTMLElement>("[data-dubflow-server-endpoint]");
  const statusEl = doc.querySelector<HTMLElement>("[data-dubflow-server-status]");
  const errorMsgEl = doc.querySelector<HTMLElement>("[data-dubflow-server-error]");
  const voiceNode = doc.querySelector<Element>('[data-dubflow-signal-stage="voice"]');
  const translateSkipLine = doc.querySelector<Element>('[data-dubflow-signal-skip="translate"]');
  const bgSkipLine = doc.querySelector<Element>('[data-dubflow-signal-skip="bg"]');

  const bodyWrap = doc.getElementById("body-wrap");
  const popupBody = doc.getElementById("popup-body");

  const modeDubBtn = doc.getElementById("mode-dub") as HTMLButtonElement | null;
  const modeSubBtn = doc.getElementById("mode-sub") as HTMLButtonElement | null;
  const modeDesc = doc.getElementById("mode-desc");
  const dubOnlyGroup = doc.getElementById("dub-only-group");
  const dubOnlyNote = doc.getElementById("dub-only-note");

  const voiceTrigger = doc.getElementById("voice-trigger") as HTMLButtonElement | null;
  const voiceTriggerText = doc.getElementById("voice-trigger-text");
  const voicePreviewBtn = doc.getElementById("voice-preview-btn") as HTMLButtonElement | null;
  const voicePlayIcon = doc.getElementById("voice-play-icon");
  const voiceStopIcon = doc.getElementById("voice-stop-icon");
  const voiceMenu = doc.getElementById("voice-menu");

  const sliderOriginal = doc.getElementById("slider-original") as HTMLInputElement | null;
  const valOriginal = doc.getElementById("val-original");
  const sliderDub = doc.getElementById("slider-dub") as HTMLInputElement | null;
  const valDub = doc.getElementById("val-dub");
  const switchBgAudio = doc.getElementById("switch-bg-audio") as HTMLButtonElement | null;

  const selectSubtitle = doc.getElementById("select-subtitle") as HTMLSelectElement | null;
  const selectTranslator = doc.getElementById("select-translator") as HTMLSelectElement | null;
  const translatorDesc = doc.getElementById("translator-desc");

  const btnAdvanced = doc.getElementById("btn-advanced-disclosure") as HTMLButtonElement | null;
  const advancedPanel = doc.getElementById("advanced-panel");
  const aiConfigStatus = doc.getElementById("ai-config-status");
  const btnAiSettingsLabel = doc.getElementById("btn-ai-settings-label");

  const saveStatusEl = doc.getElementById("save-status");
  const btnSave = doc.getElementById("btn-save") as HTMLButtonElement | null;
  const saveSpinner = doc.getElementById("save-spinner");
  const btnSaveLabel = doc.getElementById("btn-save-label");

  const btnOpenSettings = doc.getElementById("btn-open-settings");
  const btnServerHelp = doc.getElementById("btn-server-help");
  const btnSubtitleStyle = doc.getElementById("btn-subtitle-style");
  const btnAiSettings = doc.getElementById("btn-ai-settings");

  function updateScrollShadows(): void {
    if (!popupBody || !bodyWrap) {
      return;
    }
    const hasTop = popupBody.scrollTop > 2;
    const hasBottom = popupBody.scrollTop + popupBody.clientHeight < popupBody.scrollHeight - 2;
    bodyWrap.classList.toggle("has-top-shadow", hasTop);
    bodyWrap.classList.toggle("has-bottom-shadow", hasBottom);
  }

  function applyHealthView(view: PopupHealthView): void {
    const isError = view.status === "error";
    if (serverRow) {
      serverRow.dataset.status = view.status;
    }
    if (endpointEl) {
      endpointEl.textContent = formatEndpointHost(view.endpointUrl);
    }
    if (statusEl) {
      statusEl.textContent = isError ? "" : view.statusText;
    }
    if (errorMsgEl) {
      errorMsgEl.textContent = isError ? view.statusText : "";
    }
    setHidden(serverConnectedLine, isError);
    setHidden(serverErrorLine, !isError);

    if (serverInfo) {
      const kindTitle = serverKindLabel(activeEndpoint.kind);
      serverInfo.title = `${kindTitle} · ${view.endpointUrl} · ${view.detailText}`;
    }

    if (voiceNode) {
      const label = voiceStageLabel(activeEndpoint.kind);
      voiceNode.setAttribute("class", VOICE_STAGE_CLASS[view.voiceStage]);
      voiceNode.setAttribute("r", VOICE_STAGE_RADIUS[view.voiceStage]);
      voiceNode.setAttribute("aria-label", label);
      const titleEl = voiceNode.querySelector("title");
      if (titleEl) {
        titleEl.textContent = label;
      }
    }
  }

  function renderSignalSkips(): void {
    setHidden(translateSkipLine, draft.translationSource !== "youtube-vi");
    setHidden(bgSkipLine, draft.bgAudioEnabled);
  }

  function stopVoicePreview(): void {
    if (voicePreviewTimer !== null) {
      clearTimeout(voicePreviewTimer);
      voicePreviewTimer = null;
    }
    previewingVoice = false;
    voicePreviewBtn?.setAttribute("aria-pressed", "false");
    setHidden(voicePlayIcon, false);
    setHidden(voiceStopIcon, true);
  }

  function closeVoiceMenu(returnFocus: boolean): void {
    voiceMenuOpen = false;
    voiceTrigger?.setAttribute("aria-expanded", "false");
    setHidden(voiceMenu, true);
    if (returnFocus && voiceTrigger && !voiceTrigger.disabled) {
      voiceTrigger.focus();
    }
  }

  function renderVoiceMenu(): void {
    if (!voiceMenu || !voiceTriggerText) {
      return;
    }
    const { options, activeOption } = resolveVoiceMenuOptions(voices, draft.voice);
    voiceTriggerText.textContent = activeOption.label;

    voiceMenu.textContent = "";
    options.forEach((voice, idx) => {
      const option = doc.createElement("button");
      option.type = "button";
      option.className = "voice-option";
      option.setAttribute("role", "option");
      option.dataset.voiceId = voice.id;
      option.setAttribute("aria-selected", voice.id === activeOption.id ? "true" : "false");

      const textSpan = doc.createElement("span");
      textSpan.textContent = voice.label;
      option.appendChild(textSpan);
      option.appendChild(createCheckSvg(doc));

      option.addEventListener("click", () => {
        if (voice.id !== draft.voice) {
          draft.voice = voice.id;
          renderVoiceMenu();
          syncDirtyState();
        }
        closeVoiceMenu(true);
      });

      option.addEventListener("keydown", (event) => {
        const buttons = Array.from(voiceMenu.querySelectorAll<HTMLButtonElement>(".voice-option"));
        if (event.key === "Escape") {
          event.preventDefault();
          closeVoiceMenu(true);
        } else if (event.key === "ArrowDown" && buttons.length > 0) {
          event.preventDefault();
          buttons[(idx + 1) % buttons.length]?.focus();
        } else if (event.key === "ArrowUp" && buttons.length > 0) {
          event.preventDefault();
          buttons[(idx - 1 + buttons.length) % buttons.length]?.focus();
        }
      });

      voiceMenu.appendChild(option);
    });
  }

  function renderModeAndDubControls(): void {
    const isSubOnly = draft.playbackMode === "sub";
    modeDubBtn?.setAttribute("aria-checked", isSubOnly ? "false" : "true");
    modeSubBtn?.setAttribute("aria-checked", isSubOnly ? "true" : "false");
    if (modeDesc) {
      modeDesc.textContent = isSubOnly
        ? "Chỉ hiện phụ đề dịch, giữ nguyên tiếng gốc."
        : "Nghe giọng Việt đọc thay, kèm phụ đề trên video.";
    }
    dubOnlyGroup?.classList.toggle("is-sub-only", isSubOnly);
    setHidden(dubOnlyNote, !isSubOnly);

    if (voiceTrigger) voiceTrigger.disabled = isSubOnly;
    if (voicePreviewBtn) voicePreviewBtn.disabled = isSubOnly;
    if (sliderOriginal) sliderOriginal.disabled = isSubOnly;
    if (sliderDub) sliderDub.disabled = isSubOnly;
    if (switchBgAudio) switchBgAudio.disabled = isSubOnly;

    if (isSubOnly && voiceMenuOpen) {
      closeVoiceMenu(false);
    }
    if (isSubOnly && previewingVoice) {
      stopVoicePreview();
    }
  }

  function renderSliders(): void {
    if (sliderOriginal && valOriginal) {
      sliderOriginal.value = String(draft.originalVolume);
      sliderOriginal.style.setProperty("--pct", `${draft.originalVolume}%`);
      valOriginal.textContent = `${draft.originalVolume}%`;
    }
    if (sliderDub && valDub) {
      sliderDub.value = String(draft.dubVolume);
      sliderDub.style.setProperty("--pct", `${draft.dubVolume}%`);
      valDub.textContent = `${draft.dubVolume}%`;
    }
  }

  function renderTranslationControls(): void {
    const aiReady = isAiConfigured(persistedSettings.ai);
    if (selectTranslator) {
      const aiOption = selectTranslator.querySelector<HTMLOptionElement>('option[value="ai"]');
      if (aiOption) {
        aiOption.disabled = !aiReady;
        aiOption.textContent = aiReady ? `Dịch bằng AI (${persistedSettings.ai.model})` : "Dịch bằng AI (chưa cấu hình)";
      }
      if (!aiReady && draft.translationSource === "ai") {
        draft.translationSource = "google";
      }
      selectTranslator.value = draft.translationSource;
    }
    if (translatorDesc) {
      translatorDesc.textContent = TRANSLATOR_DESCRIPTIONS[draft.translationSource];
    }
    if (aiConfigStatus && btnAiSettingsLabel) {
      if (aiReady) {
        aiConfigStatus.textContent = `Đã cấu hình (${persistedSettings.ai.model}) ·`;
        btnAiSettingsLabel.textContent = "Đổi trong trang Cài đặt";
      } else {
        aiConfigStatus.textContent = "Chưa cấu hình ·";
        btnAiSettingsLabel.textContent = "Cài trong trang Cài đặt";
      }
    }
  }

  function renderSaveFooter(): void {
    if (btnSave) {
      btnSave.dataset.state = saveState;
      btnSave.disabled = saveState !== "dirty";
    }
    setHidden(saveSpinner, saveState !== "saving");
    if (btnSaveLabel) {
      btnSaveLabel.textContent = saveState === "saving" ? "Đang lưu…" : "Lưu";
    }
    if (saveStatusEl) {
      const hasError = Boolean(saveErrorMessage) && saveState !== "saving";
      saveStatusEl.classList.toggle("is-error", hasError);
      saveStatusEl.classList.toggle("is-dirty", !hasError && saveState === "dirty");
      if (saveState === "saving") {
        saveStatusEl.textContent = "Đang lưu thay đổi…";
      } else if (hasError && saveErrorMessage) {
        saveStatusEl.textContent = saveErrorMessage;
      } else if (saveState === "dirty") {
        saveStatusEl.textContent = "Có thay đổi chưa lưu";
      } else {
        saveStatusEl.textContent = "Đã lưu";
      }
    }
  }

  function syncDirtyState(): void {
    saveErrorMessage = null;
    if (saveState === "saving") {
      return;
    }
    saveState = isPopupDraftDirty(savedDraft, draft) ? "dirty" : "saved";
    renderSaveFooter();
  }

  function renderAll(): void {
    renderModeAndDubControls();
    renderVoiceMenu();
    renderSliders();
    switchBgAudio?.setAttribute("aria-checked", draft.bgAudioEnabled ? "true" : "false");
    if (selectSubtitle) {
      selectSubtitle.value = draft.subtitleMode;
    }
    renderTranslationControls();
    renderSignalSkips();
    btnAdvanced?.setAttribute("aria-expanded", advancedOpen ? "true" : "false");
    setHidden(advancedPanel, !advancedOpen);
    renderSaveFooter();
    updateScrollShadows();
  }

  async function refresh(): Promise<PopupHealthView> {
    const seq = ++healthSequence;
    activeEndpoint = resolveEffectiveEndpoint(persistedSettings);
    applyHealthView(createCheckingView(activeEndpoint));
    const view = await checkPopupServerHealth(activeEndpoint, fetchServerHealth);
    if (seq !== healthSequence) {
      return view;
    }
    applyHealthView(view);

    if (view.status === "ready") {
      const token = getPairingTokenForOrigin(persistedSettings, activeEndpoint.url);
      const nextVoices = await fetchVoicesFromServer(activeEndpoint, token);
      if (seq === healthSequence) {
        voices = nextVoices;
        renderVoiceMenu();
      }
    }
    return view;
  }

  function selectMode(nextMode: PlaybackMode): void {
    if (draft.playbackMode === nextMode) {
      return;
    }
    draft.playbackMode = nextMode;
    renderModeAndDubControls();
    syncDirtyState();
    win?.requestAnimationFrame(updateScrollShadows);
  }

  modeDubBtn?.addEventListener("click", () => selectMode("dub"));
  modeSubBtn?.addEventListener("click", () => selectMode("sub"));
  [modeDubBtn, modeSubBtn].forEach((btn) => {
    btn?.addEventListener("keydown", (event) => {
      if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        event.preventDefault();
        const next: PlaybackMode = draft.playbackMode === "dub" ? "sub" : "dub";
        selectMode(next);
        (next === "dub" ? modeDubBtn : modeSubBtn)?.focus();
      }
    });
  });

  voiceTrigger?.addEventListener("click", () => {
    if (voiceTrigger.disabled) {
      return;
    }
    if (voiceMenuOpen) {
      closeVoiceMenu(false);
    } else {
      voiceMenuOpen = true;
      voiceTrigger.setAttribute("aria-expanded", "true");
      setHidden(voiceMenu, false);
      voiceMenu?.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus();
    }
  });

  doc.addEventListener("click", (event) => {
    if (!voiceMenuOpen) {
      return;
    }
    const target = event.target as Node | null;
    if (target && !voiceMenu?.contains(target) && !voiceTrigger?.contains(target)) {
      closeVoiceMenu(false);
    }
  });

  voicePreviewBtn?.addEventListener("click", () => {
    if (voicePreviewBtn.disabled) {
      return;
    }
    if (previewingVoice) {
      stopVoicePreview();
      return;
    }
    previewingVoice = true;
    voicePreviewBtn.setAttribute("aria-pressed", "true");
    setHidden(voicePlayIcon, true);
    setHidden(voiceStopIcon, false);
    playVoicePreviewTone(win);
    voicePreviewTimer = setTimeout(() => {
      stopVoicePreview();
    }, 1200);
  });

  sliderOriginal?.addEventListener("input", () => {
    draft.originalVolume = Number(sliderOriginal.value);
    renderSliders();
    syncDirtyState();
  });

  sliderDub?.addEventListener("input", () => {
    draft.dubVolume = Number(sliderDub.value);
    renderSliders();
    syncDirtyState();
  });

  switchBgAudio?.addEventListener("click", () => {
    if (switchBgAudio.disabled) {
      return;
    }
    draft.bgAudioEnabled = !draft.bgAudioEnabled;
    switchBgAudio.setAttribute("aria-checked", draft.bgAudioEnabled ? "true" : "false");
    renderSignalSkips();
    syncDirtyState();
  });

  selectSubtitle?.addEventListener("change", () => {
    draft.subtitleMode = selectSubtitle.value as SubtitleDisplayMode;
    syncDirtyState();
  });

  selectTranslator?.addEventListener("change", () => {
    draft.translationSource = selectTranslator.value as TranslationSource;
    renderTranslationControls();
    renderSignalSkips();
    syncDirtyState();
  });

  btnAdvanced?.addEventListener("click", () => {
    advancedOpen = !advancedOpen;
    btnAdvanced.setAttribute("aria-expanded", advancedOpen ? "true" : "false");
    setHidden(advancedPanel, !advancedOpen);
    win?.requestAnimationFrame(updateScrollShadows);
  });

  btnSave?.addEventListener("click", () => {
    if (saveState !== "dirty") {
      return;
    }
    saveState = "saving";
    saveErrorMessage = null;
    renderSaveFooter();
    const patch = buildPopupSettingsPatch(draft);
    void (async () => {
      try {
        const saved = await patchSettings(patch);
        settingsVersion += 1;
        persistedSettings = saved;
        savedDraft = extractPopupDraft(saved);
        draft = { ...savedDraft };
        saveErrorMessage = null;
        saveState = "saved";
      } catch (error: unknown) {
        const detail = error instanceof Error && error.message.trim().length > 0 ? ` (${error.message.trim()})` : "";
        saveErrorMessage = `Không lưu được cài đặt${detail}.`;
        saveState = isPopupDraftDirty(savedDraft, draft) ? "dirty" : "saved";
      } finally {
        if (saveState === "saving") {
          saveState = isPopupDraftDirty(savedDraft, draft) ? "dirty" : "saved";
        }
        renderAll();
      }
    })();
  });

  btnOpenSettings?.addEventListener("click", () => openExtensionPage("settings.html"));
  btnServerHelp?.addEventListener("click", () => openExtensionPage("settings.html", "#server"));
  btnSubtitleStyle?.addEventListener("click", () => openExtensionPage("subtitles.html"));
  btnAiSettings?.addEventListener("click", () => openExtensionPage("settings.html", "#ai"));

  popupBody?.addEventListener("scroll", updateScrollShadows, { passive: true });
  win?.addEventListener("resize", updateScrollShadows);

  subscribeSettings(
    (next) => {
      const prevEndpoint = activeEndpoint;
      const prevToken = getPairingTokenForOrigin(persistedSettings, prevEndpoint.url);
      const nextEndpoint = resolveEffectiveEndpoint(next);
      const nextToken = getPairingTokenForOrigin(next, nextEndpoint.url);

      settingsVersion += 1;
      persistedSettings = next;
      const reconciled = reconcilePopupDraftOnExternalUpdate(savedDraft, draft, next);
      savedDraft = reconciled.nextSavedDraft;
      draft = reconciled.nextDraft;
      activeEndpoint = nextEndpoint;
      applyDocumentTheme(doc, next.theme);
      if (saveState !== "saving") {
        saveState = isPopupDraftDirty(savedDraft, draft) ? "dirty" : "saved";
      }
      renderAll();

      if (prevEndpoint.url !== nextEndpoint.url || prevToken !== nextToken) {
        void refresh();
      }
    },
    { win },
  );

  applyDocumentTheme(doc, persistedSettings.theme);
  watchSystemTheme(doc, () => persistedSettings.theme);
  renderAll();

  const initialLoadVersion = settingsVersion;
  void loadSettings().then((loaded) => {
    if (settingsVersion !== initialLoadVersion) {
      return;
    }
    persistedSettings = loaded;
    const reconciled = reconcilePopupDraftOnExternalUpdate(savedDraft, draft, loaded);
    savedDraft = reconciled.nextSavedDraft;
    draft = reconciled.nextDraft;
    activeEndpoint = resolveEffectiveEndpoint(loaded);
    applyDocumentTheme(doc, loaded.theme);
    if (saveState !== "saving") {
      saveState = isPopupDraftDirty(savedDraft, draft) ? "dirty" : "saved";
    }
    renderAll();
    void refresh();
  });

  return { refresh };
}

if (typeof document !== "undefined") {
  startPopup(document);
}
