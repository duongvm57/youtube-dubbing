import type { ServerEndpoint } from "../shared/server-endpoint.ts";
import {
  classifyServerUrl,
  formatEndpointHost,
  serverKindShortLabel,
  validateBearerToken,
  voiceStageLabel,
} from "./endpoint-classifier.ts";
import {
  buildServerSaveUpdate,
  clearServerCache,
  createServerCheckController,
  fetchServerCacheStats,
  formatViGb,
  INSTALL_COMMANDS,
  parseSettingsSectionFromHash,
  probeAiEndpoint,
  selectServerPreset,
  syncServerCacheLimit,
  validateAiConfig,
  type CacheStats,
  type InstallPlatform,
  type ServerProbeResult,
  type SettingsNavSection,
} from "./settings-state.ts";
import {
  applyDocumentTheme,
  createDefaultSettings,
  getPairingTokenForOrigin,
  loadSettings,
  patchSettings,
  resolveEffectiveEndpoint,
  subscribeSettings,
  watchSystemTheme,
  type DubFlowSettings,
  type ThemeChoice,
} from "./settings-store.ts";

type StripStageState = "idle" | "running" | "waiting" | "error" | "skipped";

function setHidden(el: Element | null, hide: boolean): void {
  if (el) {
    el.toggleAttribute("hidden", hide);
  }
}

function buildSignalNodeSvg(doc: Document, state: StripStageState): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = doc.createElementNS(ns, "svg");
  svg.setAttribute("class", "signal-node-svg");
  svg.setAttribute("viewBox", "0 0 10 10");
  svg.setAttribute("width", "10");
  svg.setAttribute("height", "10");
  svg.setAttribute("aria-hidden", "true");

  const circle = doc.createElementNS(ns, "circle");
  circle.setAttribute("cx", "5");
  circle.setAttribute("cy", "5");

  if (state === "running") {
    circle.setAttribute("class", "signal-circle-running");
    circle.setAttribute("r", "4");
  } else if (state === "waiting") {
    circle.setAttribute("class", "signal-circle-waiting");
    circle.setAttribute("r", "4");
  } else if (state === "error") {
    circle.setAttribute("class", "signal-circle-error");
    circle.setAttribute("r", "3.4");
  } else {
    circle.setAttribute("class", "signal-circle-idle");
    circle.setAttribute("r", "2.5");
  }
  svg.appendChild(circle);

  if (state === "skipped") {
    const line = doc.createElementNS(ns, "line");
    line.setAttribute("class", "signal-strike");
    line.setAttribute("x1", "1");
    line.setAttribute("y1", "5");
    line.setAttribute("x2", "9");
    line.setAttribute("y2", "5");
    svg.appendChild(line);
  }
  return svg;
}

function renderSignalStrip(
  doc: Document,
  container: HTMLElement | null,
  endpoint: ServerEndpoint,
  voiceState: StripStageState,
  translateSkipped: boolean,
  bgEnabled: boolean,
): void {
  if (!container) {
    return;
  }
  const stages: Array<{ label: string; state: StripStageState }> = [
    { label: "Phụ đề", state: "idle" },
    { label: "Dịch", state: translateSkipped ? "skipped" : "idle" },
    { label: voiceStageLabel(endpoint.kind), state: voiceState },
    { label: "Nền", state: bgEnabled ? "idle" : "skipped" },
    { label: "Loa", state: "idle" },
  ];

  container.textContent = "";
  stages.forEach((stage, index) => {
    if (index > 0) {
      const wire = doc.createElement("span");
      wire.className = "signal-wire";
      wire.setAttribute("aria-hidden", "true");
      container.appendChild(wire);
    }
    const group = doc.createElement("span");
    group.className = "signal-node-group";
    group.dataset.stageState = stage.state;
    group.appendChild(buildSignalNodeSvg(doc, stage.state));

    const label = doc.createElement("span");
    label.className = "signal-node-label";
    label.textContent = stage.label;
    group.appendChild(label);
    container.appendChild(group);
  });
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export function startSettingsPage(doc: Document = document): void {
  const win = doc.defaultView;

  let settings: DubFlowSettings = createDefaultSettings();
  let activeNav: SettingsNavSection = parseSettingsSectionFromHash(win?.location.hash ?? "");
  let installPlatform: InstallPlatform = "mac";
  let useBuildDefault = true;
  let lastOriginForToken = resolveEffectiveEndpoint(settings).url;
  let serverTokenVisible = false;
  let aiKeyVisible = false;
  let serverChecking = false;
  let serverSaving = false;
  let aiSaving = false;
  let aiCheckSeq = 0;
  let cacheLimitSeq = 0;
  let clearingCache = false;
  let settingsVersion = 0;
  let lastProbe: ServerProbeResult | null = null;
  let cacheStats: CacheStats = { totalBytes: 0, voiceBytes: 0, bgBytes: 0, subBytes: 0, fromServer: false };
  const serverCheckController = createServerCheckController();

  const contentScroll = doc.getElementById("content-scroll");
  const navButtons = Array.from(doc.querySelectorAll<HTMLButtonElement>(".nav-item[data-nav]"));
  const themeButtons = Array.from(doc.querySelectorAll<HTMLButtonElement>(".theme-seg-btn[data-theme-choice]"));
  const sections: Record<SettingsNavSection, HTMLElement | null> = {
    server: doc.getElementById("section-server"),
    ai: doc.getElementById("section-ai"),
    cache: doc.getElementById("section-cache"),
    install: doc.getElementById("section-install"),
  };

  const statusDot = doc.getElementById("server-status-dot");
  const statusErrIcon = doc.getElementById("server-status-err-icon");
  const statusHeading = doc.getElementById("server-status-heading");
  const statusAddr = doc.getElementById("server-status-addr");
  const statusKind = doc.getElementById("server-status-kind");
  const signalStrip = doc.getElementById("server-signal-path");

  const inputServerUrl = doc.getElementById("input-server-url") as HTMLInputElement | null;
  const serverUrlWarning = doc.getElementById("server-url-warning");
  const serverUrlError = doc.getElementById("server-url-error");
  const serverUrlErrorText = doc.getElementById("server-url-error-text");
  const btnServerDefault = doc.getElementById("btn-server-default");
  const btnServerLocal = doc.getElementById("btn-server-local");

  const inputServerToken = doc.getElementById("input-server-token") as HTMLInputElement | null;
  const btnToggleServerToken = doc.getElementById("btn-toggle-server-token");
  const serverEyeOpen = doc.getElementById("server-eye-open");
  const serverEyeClosed = doc.getElementById("server-eye-closed");
  const serverTokenError = doc.getElementById("server-token-error");
  const serverTokenErrorText = doc.getElementById("server-token-error-text");

  const metaVersionRow = doc.getElementById("server-meta-version-row");
  const metaVersion = doc.getElementById("server-meta-version");
  const metaModelRow = doc.getElementById("server-meta-model-row");
  const metaModel = doc.getElementById("server-meta-model");
  const metaAuthRow = doc.getElementById("server-meta-auth-row");
  const metaAuth = doc.getElementById("server-meta-auth");
  const localGuide = doc.getElementById("server-local-guide");
  const linkGotoInstall = doc.getElementById("link-goto-install");

  const serverFeedback = doc.getElementById("server-check-feedback");
  const serverLastChecked = doc.getElementById("server-last-checked");
  const btnServerCheck = doc.getElementById("btn-server-check") as HTMLButtonElement | null;
  const btnServerSave = doc.getElementById("btn-server-save") as HTMLButtonElement | null;
  const switchBgAudio = doc.getElementById("switch-bg-audio") as HTMLButtonElement | null;

  const inputAiUrl = doc.getElementById("input-ai-url") as HTMLInputElement | null;
  const inputAiKey = doc.getElementById("input-ai-key") as HTMLInputElement | null;
  const inputAiModel = doc.getElementById("input-ai-model") as HTMLInputElement | null;
  const btnToggleAiKey = doc.getElementById("btn-toggle-ai-key");
  const iconEyeOpen = doc.getElementById("icon-eye-open");
  const iconEyeClosed = doc.getElementById("icon-eye-closed");
  const aiKeyError = doc.getElementById("ai-key-error");
  const aiKeyErrorText = doc.getElementById("ai-key-error-text");
  const aiFeedback = doc.getElementById("ai-check-feedback");
  const btnAiCheck = doc.getElementById("btn-ai-check") as HTMLButtonElement | null;
  const btnAiSave = doc.getElementById("btn-ai-save") as HTMLButtonElement | null;

  const cacheUsageLabel = doc.getElementById("cache-usage-label");
  const cacheProgress = doc.getElementById("cache-progress");
  const cacheUsageFill = doc.getElementById("cache-usage-fill");
  const cacheBreakdown = doc.getElementById("cache-breakdown");
  const rangeCacheLimit = doc.getElementById("range-cache-limit") as HTMLInputElement | null;
  const inputCacheLimit = doc.getElementById("input-cache-limit") as HTMLInputElement | null;
  const cacheFeedback = doc.getElementById("cache-feedback");
  const btnClearCache = doc.getElementById("btn-clear-cache") as HTMLButtonElement | null;
  const dialogClearCache = doc.getElementById("dialog-clear-cache") as HTMLDialogElement | null;
  const btnCancelClear = doc.getElementById("btn-cancel-clear");
  const btnConfirmClear = doc.getElementById("btn-confirm-clear");

  const installTabButtons = Array.from(doc.querySelectorAll<HTMLButtonElement>(".tab-btn[data-platform]"));
  const cmdInstall = doc.getElementById("cmd-install");
  const panelInstallCmd = doc.getElementById("panel-install-cmd");
  const installPlatformNote = doc.getElementById("install-platform-note");

  function renderThemeControls(): void {
    applyDocumentTheme(doc, settings.theme);
    themeButtons.forEach((btn) => {
      btn.setAttribute("aria-checked", btn.dataset.themeChoice === settings.theme ? "true" : "false");
    });
  }

  function renderNav(): void {
    (Object.keys(sections) as SettingsNavSection[]).forEach((key) => {
      setHidden(sections[key], key !== activeNav);
    });
    navButtons.forEach((btn) => {
      if (btn.dataset.nav === activeNav) {
        btn.setAttribute("aria-current", "page");
      } else {
        btn.removeAttribute("aria-current");
      }
    });
    if (contentScroll) {
      contentScroll.scrollTop = 0;
    }
  }

  function validateServerInputsLive(): { endpoint: ServerEndpoint | null; tokenValid: boolean } {
    const rawUrl = inputServerUrl?.value ?? "";
    const classified = classifyServerUrl(rawUrl);

    if (classified.ok) {
      inputServerUrl?.classList.remove("is-error");
      inputServerUrl?.removeAttribute("aria-invalid");
      setHidden(serverUrlError, true);
      if (serverUrlWarning) {
        serverUrlWarning.textContent = classified.httpWarning ?? "";
        setHidden(serverUrlWarning, !classified.httpWarning);
      }
      if (classified.endpoint.url !== lastOriginForToken) {
        lastOriginForToken = classified.endpoint.url;
        if (inputServerToken) {
          inputServerToken.value = getPairingTokenForOrigin(settings, classified.endpoint.url) ?? "";
        }
      }
    } else {
      inputServerUrl?.classList.add("is-error");
      inputServerUrl?.setAttribute("aria-invalid", "true");
      if (serverUrlErrorText) {
        serverUrlErrorText.textContent = classified.error;
      }
      setHidden(serverUrlError, false);
      setHidden(serverUrlWarning, true);
    }

    const tokenCheck = validateBearerToken(inputServerToken?.value ?? "");
    if (tokenCheck.ok) {
      inputServerToken?.classList.remove("is-error");
      inputServerToken?.removeAttribute("aria-invalid");
      setHidden(serverTokenError, true);
    } else {
      inputServerToken?.classList.add("is-error");
      inputServerToken?.setAttribute("aria-invalid", "true");
      if (serverTokenErrorText) {
        serverTokenErrorText.textContent = tokenCheck.error;
      }
      setHidden(serverTokenError, false);
    }

    const canCheck = classified.ok && tokenCheck.ok && !serverChecking;
    const canSave = canCheck && !serverSaving;
    if (btnServerCheck) btnServerCheck.disabled = !canCheck;
    if (btnServerSave) btnServerSave.disabled = !canSave;

    return {
      endpoint: classified.ok ? classified.endpoint : null,
      tokenValid: tokenCheck.ok,
    };
  }

  function renderServerStatus(): void {
    const endpoint = lastProbe?.endpoint ?? resolveEffectiveEndpoint(settings);
    if (statusAddr) {
      statusAddr.textContent = formatEndpointHost(endpoint.url);
    }
    if (statusKind) {
      statusKind.textContent = serverKindShortLabel(endpoint.kind);
    }

    let voiceState: StripStageState;
    if (serverChecking || !lastProbe) {
      if (statusDot) {
        statusDot.className = "status-dot-wait";
        setHidden(statusDot, false);
      }
      setHidden(statusErrIcon, true);
      if (statusHeading) {
        statusHeading.textContent = "Đang kiểm tra…";
        statusHeading.classList.remove("is-error");
      }
      voiceState = "waiting";
      setHidden(metaVersionRow, true);
      setHidden(metaModelRow, true);
      setHidden(metaAuthRow, true);
      setHidden(localGuide, true);
    } else if (lastProbe.status === "ready") {
      if (statusDot) {
        statusDot.className = "status-dot-connected";
        setHidden(statusDot, false);
      }
      setHidden(statusErrIcon, true);
      if (statusHeading) {
        statusHeading.textContent = lastProbe.heading;
        statusHeading.classList.remove("is-error");
      }
      voiceState = "running";
      setHidden(metaVersionRow, !lastProbe.health);
      setHidden(metaModelRow, !lastProbe.health);
      setHidden(metaAuthRow, !lastProbe.health);
      setHidden(localGuide, true);
    } else if (lastProbe.status === "loading") {
      if (statusDot) {
        statusDot.className = "status-dot-wait";
        setHidden(statusDot, false);
      }
      setHidden(statusErrIcon, true);
      if (statusHeading) {
        statusHeading.textContent = lastProbe.heading;
        statusHeading.classList.remove("is-error");
      }
      voiceState = "waiting";
      setHidden(metaVersionRow, !lastProbe.health);
      setHidden(metaModelRow, !lastProbe.health);
      setHidden(metaAuthRow, !lastProbe.health);
      setHidden(localGuide, true);
    } else {
      setHidden(statusDot, true);
      setHidden(statusErrIcon, false);
      if (statusHeading) {
        statusHeading.textContent = lastProbe.heading;
        statusHeading.classList.add("is-error");
      }
      voiceState = "error";
      setHidden(metaVersionRow, !lastProbe.health);
      setHidden(metaModelRow, !lastProbe.health);
      setHidden(metaAuthRow, !lastProbe.health);
      setHidden(localGuide, endpoint.kind !== "local" || lastProbe.tokenError || lastProbe.hostNotAllowedHost !== null);
    }

    if (lastProbe?.health) {
      if (metaVersion) metaVersion.textContent = lastProbe.health.version;
      if (metaModel) metaModel.textContent = lastProbe.health.ttsModel;
      if (metaAuth) {
        const authText = lastProbe.health.authModes.length > 0 ? lastProbe.health.authModes.join(", ") : "không";
        const voiceInfo = lastProbe.voiceCount !== null ? ` · ${lastProbe.voiceCount} giọng` : "";
        metaAuth.textContent = `${authText}${voiceInfo}`;
      }
    }

    if (serverFeedback && lastProbe) {
      serverFeedback.textContent = lastProbe.feedback;
      serverFeedback.className =
        lastProbe.status === "error"
          ? "feedback-inline is-error"
          : lastProbe.status === "ready"
            ? "feedback-inline is-primary"
            : "feedback-inline";
    }
    if (serverLastChecked && lastProbe) {
      serverLastChecked.textContent = `Kiểm tra lúc ${lastProbe.checkedAt}`;
      setHidden(serverLastChecked, false);
    }

    switchBgAudio?.setAttribute("aria-checked", settings.bgAudioEnabled ? "true" : "false");
    renderSignalStrip(
      doc,
      signalStrip,
      endpoint,
      voiceState,
      settings.translationSource === "youtube-vi",
      settings.bgAudioEnabled,
    );
  }

  async function runServerCheck(): Promise<void> {
    const live = validateServerInputsLive();
    if (!live.endpoint || !live.tokenValid) {
      return;
    }

    const tokenInput = (inputServerToken?.value ?? "").trim();
    const effectiveToken = tokenInput.length > 0 ? tokenInput : getPairingTokenForOrigin(settings, live.endpoint.url);

    await serverCheckController.check(live.endpoint, effectiveToken, {
      onStart: () => {
        serverChecking = true;
        renderServerStatus();
        validateServerInputsLive();
      },
      onProbe: (result) => {
        serverChecking = false;
        lastProbe = result;
        renderServerStatus();
        validateServerInputsLive();
      },
      onCacheStats: (stats) => {
        cacheStats = stats;
        renderCacheSection();
      },
    });
  }

  function renderServerTokenToggle(): void {
    if (inputServerToken) {
      inputServerToken.type = serverTokenVisible ? "text" : "password";
    }
    btnToggleServerToken?.setAttribute("aria-pressed", serverTokenVisible ? "true" : "false");
    btnToggleServerToken?.setAttribute("aria-label", serverTokenVisible ? "Ẩn token" : "Hiện token");
    btnToggleServerToken?.setAttribute("title", serverTokenVisible ? "Ẩn token" : "Hiện token");
    setHidden(serverEyeOpen, serverTokenVisible);
    setHidden(serverEyeClosed, !serverTokenVisible);
  }

  function renderAiKeyToggle(): void {
    if (inputAiKey) {
      inputAiKey.type = aiKeyVisible ? "text" : "password";
    }
    btnToggleAiKey?.setAttribute("aria-pressed", aiKeyVisible ? "true" : "false");
    btnToggleAiKey?.setAttribute("aria-label", aiKeyVisible ? "Ẩn khoá API" : "Hiện khoá API");
    btnToggleAiKey?.setAttribute("title", aiKeyVisible ? "Ẩn khoá API" : "Hiện khoá API");
    setHidden(iconEyeOpen, aiKeyVisible);
    setHidden(iconEyeClosed, !aiKeyVisible);
  }

  function showAiError(message: string | null): void {
    const hasError = Boolean(message);
    inputAiKey?.classList.toggle("is-error", hasError);
    if (hasError && message) {
      inputAiKey?.setAttribute("aria-invalid", "true");
      if (aiKeyErrorText) aiKeyErrorText.textContent = message;
      setHidden(aiKeyError, false);
    } else {
      inputAiKey?.removeAttribute("aria-invalid");
      setHidden(aiKeyError, true);
    }
  }

  function renderCacheSection(): void {
    const limit = Math.max(1, Math.min(100, Math.round(settings.cacheLimitGb)));
    const usedGb = cacheStats.totalBytes / 1_000_000_000;
    const ratio = Math.min(1, usedGb / limit);

    if (cacheUsageLabel) {
      cacheUsageLabel.textContent = `${formatViGb(cacheStats.totalBytes)} GB / ${limit} GB`;
    }
    if (cacheProgress) {
      cacheProgress.setAttribute("aria-valuemax", String(limit));
      cacheProgress.setAttribute("aria-valuenow", usedGb.toFixed(2));
    }
    if (cacheUsageFill) {
      cacheUsageFill.style.transform = `scaleX(${ratio.toFixed(4)})`;
    }
    if (cacheBreakdown) {
      if (!cacheStats.fromServer) {
        cacheBreakdown.textContent = "Kết nối server đã ghép cặp để xem mức dùng bộ nhớ đệm thực tế.";
      } else if (cacheStats.totalBytes <= 0) {
        cacheBreakdown.textContent = "Chưa có dữ liệu lưu tạm.";
      } else {
        cacheBreakdown.textContent = `Giọng đã sinh ${formatViGb(cacheStats.voiceBytes)} GB · Âm nền ${formatViGb(cacheStats.bgBytes)} GB · Bản dịch ${formatViGb(cacheStats.subBytes)} GB`;
      }
    }
    if (inputCacheLimit && Number(inputCacheLimit.value) !== limit) {
      inputCacheLimit.value = String(limit);
    }
    if (rangeCacheLimit) {
      const clampedRange = Math.min(50, limit);
      rangeCacheLimit.value = String(clampedRange);
      const pct = ((clampedRange - 1) / 49) * 100;
      rangeCacheLimit.style.setProperty("--range-pct", `${pct.toFixed(1)}%`);
    }
  }

  function renderInstallSection(): void {
    const info = INSTALL_COMMANDS[installPlatform];
    if (cmdInstall) {
      cmdInstall.textContent = info.cmd;
    }
    panelInstallCmd?.setAttribute("aria-labelledby", info.tabId);
    installTabButtons.forEach((tab) => {
      tab.setAttribute("aria-selected", tab.dataset.platform === installPlatform ? "true" : "false");
    });
    if (installPlatformNote) {
      installPlatformNote.textContent = "";
      installPlatformNote.appendChild(doc.createTextNode(info.notePrefix));
      const linkBtn = doc.createElement("button");
      linkBtn.type = "button";
      linkBtn.className = "inline-link inline-link-sm";
      linkBtn.textContent = "Kết nối server";
      linkBtn.addEventListener("click", () => {
        activeNav = "server";
        renderNav();
      });
      installPlatformNote.appendChild(linkBtn);
      installPlatformNote.appendChild(doc.createTextNode(" để kiểm tra."));
    }
  }

  function hydrateFormsFromSettings(): void {
    const effective = resolveEffectiveEndpoint(settings);
    useBuildDefault = settings.serverUrl === null;
    lastOriginForToken = effective.url;

    if (inputServerUrl) {
      inputServerUrl.value = effective.url;
    }
    if (inputServerToken) {
      inputServerToken.value = getPairingTokenForOrigin(settings, effective.url) ?? "";
    }
    if (inputAiUrl) inputAiUrl.value = settings.ai.apiUrl;
    if (inputAiKey) inputAiKey.value = settings.ai.apiKey;
    if (inputAiModel) inputAiModel.value = settings.ai.model;

    renderThemeControls();
    renderServerTokenToggle();
    renderAiKeyToggle();
    validateServerInputsLive();
    renderServerStatus();
    renderCacheSection();
    renderInstallSection();
  }

  navButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.nav as SettingsNavSection | undefined;
      if (!target) {
        return;
      }
      activeNav = target;
      renderNav();
      try {
        win?.history.replaceState(null, "", `#${target}`);
      } catch {
        return;
      }
    });
  });

  function formatStorageError(error: unknown): string {
    if (error instanceof Error && error.message.trim().length > 0) {
      return `Không lưu được cài đặt (${error.message.trim()}).`;
    }
    return "Không lưu được cài đặt vào bộ nhớ trình duyệt.";
  }

  themeButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const choice = btn.dataset.themeChoice as ThemeChoice | undefined;
      if (!choice) {
        return;
      }
      const prevTheme = settings.theme;
      settings = { ...settings, theme: choice };
      renderThemeControls();
      void (async () => {
        try {
          const saved = await patchSettings({ theme: choice });
          settingsVersion += 1;
          settings = saved;
          renderThemeControls();
        } catch (error: unknown) {
          settings = { ...settings, theme: prevTheme };
          renderThemeControls();
          if (serverFeedback) {
            serverFeedback.textContent = formatStorageError(error);
            serverFeedback.className = "feedback-inline is-error";
          }
        }
      })();
    });
  });

  inputServerUrl?.addEventListener("input", () => {
    useBuildDefault = false;
    validateServerInputsLive();
  });

  inputServerToken?.addEventListener("input", () => {
    validateServerInputsLive();
  });

  btnServerDefault?.addEventListener("click", () => {
    const preset = selectServerPreset("default");
    useBuildDefault = preset.useBuildDefault;
    if (inputServerUrl) {
      inputServerUrl.value = preset.url;
    }
    validateServerInputsLive();
  });

  btnServerLocal?.addEventListener("click", () => {
    const preset = selectServerPreset("local");
    useBuildDefault = preset.useBuildDefault;
    if (inputServerUrl) {
      inputServerUrl.value = preset.url;
    }
    validateServerInputsLive();
  });

  btnToggleServerToken?.addEventListener("click", () => {
    serverTokenVisible = !serverTokenVisible;
    renderServerTokenToggle();
  });

  btnServerCheck?.addEventListener("click", () => {
    void runServerCheck();
  });

  btnServerSave?.addEventListener("click", () => {
    if (serverSaving) {
      return;
    }
    const result = buildServerSaveUpdate(
      settings,
      inputServerUrl?.value ?? "",
      useBuildDefault,
      inputServerToken?.value ?? "",
    );
    if (!result.ok) {
      if (result.urlError && serverUrlErrorText) {
        serverUrlErrorText.textContent = result.urlError;
        setHidden(serverUrlError, false);
      }
      if (result.tokenError && serverTokenErrorText) {
        serverTokenErrorText.textContent = result.tokenError;
        setHidden(serverTokenError, false);
      }
      return;
    }
    serverSaving = true;
    validateServerInputsLive();
    void (async () => {
      let saveSucceeded = false;
      try {
        const saved = await patchSettings(result.patch);
        settingsVersion += 1;
        settings = saved;
        lastOriginForToken = result.endpoint.url;
        saveSucceeded = true;
        if (serverFeedback) {
          serverFeedback.textContent = "Đã lưu cấu hình server.";
          serverFeedback.className = "feedback-inline is-primary";
        }
      } catch (error: unknown) {
        if (serverFeedback) {
          serverFeedback.textContent = formatStorageError(error);
          serverFeedback.className = "feedback-inline is-error";
        }
      } finally {
        serverSaving = false;
        validateServerInputsLive();
      }
      if (saveSucceeded) {
        void runServerCheck();
      }
    })();
  });

  switchBgAudio?.addEventListener("click", () => {
    const prevBg = settings.bgAudioEnabled;
    const nextBg = !prevBg;
    settings = { ...settings, bgAudioEnabled: nextBg };
    renderServerStatus();
    void (async () => {
      try {
        const saved = await patchSettings({ bgAudioEnabled: nextBg });
        settingsVersion += 1;
        settings = saved;
        renderServerStatus();
      } catch (error: unknown) {
        settings = { ...settings, bgAudioEnabled: prevBg };
        renderServerStatus();
        if (serverFeedback) {
          serverFeedback.textContent = formatStorageError(error);
          serverFeedback.className = "feedback-inline is-error";
        }
      }
    })();
  });

  linkGotoInstall?.addEventListener("click", () => {
    activeNav = "install";
    renderNav();
  });

  btnToggleAiKey?.addEventListener("click", () => {
    aiKeyVisible = !aiKeyVisible;
    renderAiKeyToggle();
  });

  btnAiSave?.addEventListener("click", () => {
    if (aiSaving) {
      return;
    }
    const candidate = {
      apiUrl: inputAiUrl?.value ?? "",
      apiKey: inputAiKey?.value ?? "",
      model: inputAiModel?.value ?? "",
    };
    const validated = validateAiConfig(candidate);
    if (!validated.ok) {
      showAiError(validated.error);
      return;
    }
    showAiError(null);
    aiSaving = true;
    if (btnAiSave) btnAiSave.disabled = true;
    void (async () => {
      try {
        const saved = await patchSettings({ ai: validated.normalized });
        settingsVersion += 1;
        settings = saved;
        if (aiFeedback) {
          aiFeedback.textContent = "Đã lưu cấu hình dịch bằng AI cục bộ.";
          aiFeedback.className = "feedback-inline is-primary";
          setHidden(aiFeedback, false);
        }
      } catch (error: unknown) {
        if (aiFeedback) {
          aiFeedback.textContent = formatStorageError(error);
          aiFeedback.className = "feedback-inline is-error";
          setHidden(aiFeedback, false);
        }
      } finally {
        aiSaving = false;
        if (btnAiSave) btnAiSave.disabled = false;
      }
    })();
  });

  btnAiCheck?.addEventListener("click", () => {
    const candidate = {
      apiUrl: inputAiUrl?.value ?? "",
      apiKey: inputAiKey?.value ?? "",
      model: inputAiModel?.value ?? "",
    };
    const seq = ++aiCheckSeq;
    if (btnAiCheck) btnAiCheck.disabled = true;
    void (async () => {
      try {
        const result = await probeAiEndpoint(candidate);
        if (seq !== aiCheckSeq) {
          return;
        }
        showAiError(result.fieldError);
        if (aiFeedback) {
          if (result.feedback) {
            aiFeedback.textContent = result.feedback;
            aiFeedback.className = result.ok ? "feedback-inline is-primary" : "feedback-inline is-error";
            setHidden(aiFeedback, false);
          } else {
            setHidden(aiFeedback, true);
          }
        }
      } catch (error: unknown) {
        if (seq === aiCheckSeq && aiFeedback) {
          const detail = error instanceof Error && error.message.trim().length > 0 ? error.message.trim() : "Lỗi không xác định";
          aiFeedback.textContent = `Kiểm tra AI thất bại (${detail}).`;
          aiFeedback.className = "feedback-inline is-error";
          setHidden(aiFeedback, false);
        }
      } finally {
        if (seq === aiCheckSeq && btnAiCheck) {
          btnAiCheck.disabled = false;
        }
      }
    })();
  });

  function previewCacheLimit(nextGb: number): number {
    const clamped = Math.max(1, Math.min(100, Math.round(nextGb)));
    settings = { ...settings, cacheLimitGb: clamped };
    renderCacheSection();
    return clamped;
  }

  function persistCacheLimit(nextGb: number): void {
    const clamped = previewCacheLimit(nextGb);
    const seq = ++cacheLimitSeq;
    void (async () => {
      try {
        const saved = await patchSettings({ cacheLimitGb: clamped });
        settingsVersion += 1;
        settings = saved;
        if (seq !== cacheLimitSeq) {
          return;
        }
        renderCacheSection();

        const endpoint = resolveEffectiveEndpoint(saved);
        const token = getPairingTokenForOrigin(saved, endpoint.url);
        const syncResult = await syncServerCacheLimit(endpoint, token, clamped);
        if (seq !== cacheLimitSeq) {
          return;
        }
        if (cacheFeedback) {
          cacheFeedback.textContent = syncResult.feedback;
          cacheFeedback.className = !syncResult.ok
            ? "feedback-inline is-error"
            : syncResult.syncedToServer
              ? "feedback-inline is-primary"
              : "feedback-inline";
          setHidden(cacheFeedback, false);
        }
      } catch (error: unknown) {
        if (seq === cacheLimitSeq && cacheFeedback) {
          cacheFeedback.textContent = formatStorageError(error);
          cacheFeedback.className = "feedback-inline is-error";
          setHidden(cacheFeedback, false);
        }
      }
    })();
  }

  rangeCacheLimit?.addEventListener("input", () => {
    previewCacheLimit(Number(rangeCacheLimit.value));
  });

  rangeCacheLimit?.addEventListener("change", () => {
    persistCacheLimit(Number(rangeCacheLimit.value));
  });

  inputCacheLimit?.addEventListener("change", () => {
    const parsed = Number(inputCacheLimit.value);
    if (Number.isFinite(parsed)) {
      persistCacheLimit(parsed);
    } else {
      renderCacheSection();
    }
  });

  btnClearCache?.addEventListener("click", () => {
    if (clearingCache) {
      return;
    }
    if (dialogClearCache && typeof dialogClearCache.showModal === "function") {
      dialogClearCache.showModal();
    }
  });

  btnCancelClear?.addEventListener("click", () => {
    dialogClearCache?.close();
  });

  btnConfirmClear?.addEventListener("click", () => {
    dialogClearCache?.close();
    if (clearingCache) {
      return;
    }
    const endpoint = resolveEffectiveEndpoint(settings);
    const token = getPairingTokenForOrigin(settings, endpoint.url);
    clearingCache = true;
    if (btnClearCache) btnClearCache.disabled = true;
    void (async () => {
      try {
        const clearResult = await clearServerCache(endpoint, token);
        if (cacheFeedback) {
          cacheFeedback.textContent = clearResult.feedback;
          cacheFeedback.className = clearResult.ok ? "feedback-inline is-primary" : "feedback-inline is-error";
          setHidden(cacheFeedback, false);
        }
        if (clearResult.ok) {
          cacheStats = await fetchServerCacheStats(endpoint, token);
          renderCacheSection();
        }
      } catch (error: unknown) {
        if (cacheFeedback) {
          const detail = error instanceof Error && error.message.trim().length > 0 ? error.message.trim() : "Lỗi không xác định";
          cacheFeedback.textContent = `Không thể xoá bộ nhớ đệm (${detail}).`;
          cacheFeedback.className = "feedback-inline is-error";
          setHidden(cacheFeedback, false);
        }
      } finally {
        clearingCache = false;
        if (btnClearCache) btnClearCache.disabled = false;
      }
    })();
  });

  installTabButtons.forEach((tab) => {
    tab.addEventListener("click", () => {
      const platform = tab.dataset.platform as InstallPlatform | undefined;
      if (!platform) {
        return;
      }
      installPlatform = platform;
      renderInstallSection();
    });
  });

  Array.from(doc.querySelectorAll<HTMLButtonElement>("[data-copy-target]")).forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetId = btn.dataset.copyTarget;
      const codeEl = targetId ? doc.getElementById(targetId) : null;
      const text = codeEl?.textContent?.trim() ?? "";
      if (!text) {
        return;
      }
      void copyText(text).then(() => {
        const labelSpan = btn.querySelector("span");
        btn.classList.add("is-copied");
        if (labelSpan) labelSpan.textContent = "Đã sao chép";
        setTimeout(() => {
          btn.classList.remove("is-copied");
          if (labelSpan) labelSpan.textContent = "Sao chép";
        }, 1600);
      });
    });
  });

  win?.addEventListener("hashchange", () => {
    activeNav = parseSettingsSectionFromHash(win.location.hash);
    renderNav();
  });

  subscribeSettings(
    (next) => {
      const prev = settings;
      const prevEndpoint = resolveEffectiveEndpoint(prev);
      const prevToken = getPairingTokenForOrigin(prev, prevEndpoint.url) ?? "";
      const nextEndpoint = resolveEffectiveEndpoint(next);
      const nextToken = getPairingTokenForOrigin(next, nextEndpoint.url) ?? "";

      const serverFormClean =
        (inputServerUrl?.value ?? prevEndpoint.url) === prevEndpoint.url &&
        (inputServerToken?.value ?? prevToken) === prevToken &&
        useBuildDefault === (prev.serverUrl === null);
      const aiFormClean =
        (inputAiUrl?.value ?? prev.ai.apiUrl) === prev.ai.apiUrl &&
        (inputAiKey?.value ?? prev.ai.apiKey) === prev.ai.apiKey &&
        (inputAiModel?.value ?? prev.ai.model) === prev.ai.model;
      const cacheInputClean = !inputCacheLimit || Number(inputCacheLimit.value) === prev.cacheLimitGb;

      settingsVersion += 1;
      settings = next;
      renderThemeControls();

      if (serverFormClean) {
        useBuildDefault = next.serverUrl === null;
        lastOriginForToken = nextEndpoint.url;
        if (inputServerUrl) inputServerUrl.value = nextEndpoint.url;
        if (inputServerToken) inputServerToken.value = nextToken;
        validateServerInputsLive();
      }
      if (aiFormClean) {
        if (inputAiUrl) inputAiUrl.value = next.ai.apiUrl;
        if (inputAiKey) inputAiKey.value = next.ai.apiKey;
        if (inputAiModel) inputAiModel.value = next.ai.model;
      }
      if (cacheInputClean) {
        renderCacheSection();
      }
      renderServerStatus();

      if (serverFormClean && (prevEndpoint.url !== nextEndpoint.url || prevToken !== nextToken)) {
        void runServerCheck();
      }
    },
    { win },
  );

  watchSystemTheme(doc, () => settings.theme);
  renderNav();
  hydrateFormsFromSettings();

  const initialLoadVersion = settingsVersion;
  void loadSettings().then((loaded) => {
    if (settingsVersion !== initialLoadVersion) {
      return;
    }
    settings = loaded;
    hydrateFormsFromSettings();
    void runServerCheck();
  });
}

if (typeof document !== "undefined") {
  startSettingsPage(document);
}
