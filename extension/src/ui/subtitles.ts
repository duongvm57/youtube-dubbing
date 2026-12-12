import {
  applyDocumentTheme,
  createDefaultSettings,
  loadSettings,
  patchSettings,
  subscribeSettings,
  watchSystemTheme,
  type DubFlowSettings,
  type SubtitleDisplayMode,
  type SubtitleEdgeStyle,
  type SubtitleFontPreset,
  type SubtitleFontWeight,
  type SubtitleLineOrder,
  type SubtitlePosition,
  type ThemeChoice,
} from "./settings-store.ts";
import {
  buildSubtitlePreviewModel,
  buildSubtitleSettingsPatch,
  cloneSubtitleDraft,
  extractSubtitleDraft,
  isSubtitleDraftDirty,
  reconcileSubtitleDraftOnExternalUpdate,
  resetSubtitleDraftStyle,
  type SubtitleEditorDraft,
} from "./subtitles-state.ts";

function setHidden(el: Element | null, hide: boolean): void {
  if (el) {
    el.toggleAttribute("hidden", hide);
  }
}

function updateSliderTrack(inputEl: HTMLInputElement | null): void {
  if (!inputEl) {
    return;
  }
  const min = Number(inputEl.min) || 0;
  const max = Number(inputEl.max) || 100;
  const val = Number(inputEl.value) || 0;
  const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
  inputEl.style.setProperty("--range-pct", `${pct.toFixed(1)}%`);
}

function syncSwatchGroup(doc: Document, groupName: string, currentHex: string): void {
  const normalized = currentHex.toUpperCase();
  const group = doc.querySelector(`[data-swatch-group="${groupName}"]`);
  if (!group) {
    return;
  }
  Array.from(group.querySelectorAll<HTMLButtonElement>(".swatch-btn")).forEach((btn) => {
    const match = (btn.dataset.color ?? "").toUpperCase() === normalized;
    btn.setAttribute("aria-pressed", match ? "true" : "false");
  });
}

export function startSubtitlesPage(doc: Document = document): void {
  const win = doc.defaultView;
  let settings: DubFlowSettings = createDefaultSettings();
  let savedDraft: SubtitleEditorDraft = extractSubtitleDraft(settings);
  let draft: SubtitleEditorDraft = cloneSubtitleDraft(savedDraft);
  let saving = false;
  let saveErrorMessage: string | null = null;
  let settingsVersion = 0;

  const panelScroll = doc.getElementById("panel-scroll");
  const previewDock = doc.getElementById("preview-dock");
  const subAnchor = doc.getElementById("panel-sub-anchor");
  const subBox = doc.getElementById("panel-sub-box");

  const themeButtons = Array.from(doc.querySelectorAll<HTMLButtonElement>(".theme-seg-btn[data-theme-choice]"));
  const tabTranslated = doc.getElementById("tab-translated") as HTMLButtonElement | null;
  const tabBilingual = doc.getElementById("tab-bilingual") as HTMLButtonElement | null;
  const cardOriginal = doc.getElementById("card-original");
  const origStyleFields = Array.from(doc.querySelectorAll<HTMLElement>("[data-orig-style-field]"));

  const posSelect = doc.getElementById("pos-select") as HTMLSelectElement | null;
  const edgeInput = doc.getElementById("edge-input") as HTMLInputElement | null;

  const trFont = doc.getElementById("tr-font") as HTMLSelectElement | null;
  const trSize = doc.getElementById("tr-size") as HTMLInputElement | null;
  const trSizeVal = doc.getElementById("tr-size-val");
  const trColorCustom = doc.getElementById("tr-color-custom") as HTMLInputElement | null;
  const trColorHex = doc.getElementById("tr-color-hex");
  const trWeight = doc.getElementById("tr-weight") as HTMLSelectElement | null;
  const trEdge = doc.getElementById("tr-edge") as HTMLSelectElement | null;

  const origSameSwitch = doc.getElementById("orig-same-switch") as HTMLButtonElement | null;
  const origFont = doc.getElementById("orig-font") as HTMLSelectElement | null;
  const origSize = doc.getElementById("orig-size") as HTMLInputElement | null;
  const origSizeVal = doc.getElementById("orig-size-val");
  const origColorCustom = doc.getElementById("orig-color-custom") as HTMLInputElement | null;
  const origColorHex = doc.getElementById("orig-color-hex");
  const origWeight = doc.getElementById("orig-weight") as HTMLSelectElement | null;
  const origEdge = doc.getElementById("orig-edge") as HTMLSelectElement | null;
  const lineOrder = doc.getElementById("line-order") as HTMLSelectElement | null;

  const bgColorCustom = doc.getElementById("bg-color-custom") as HTMLInputElement | null;
  const bgColorHex = doc.getElementById("bg-color-hex");
  const bgOpacity = doc.getElementById("bg-opacity") as HTMLInputElement | null;
  const bgOpacityVal = doc.getElementById("bg-opacity-val");

  const saveStatus = doc.getElementById("sub-save-status");
  const btnResetDefaults = doc.getElementById("btn-reset-defaults") as HTMLButtonElement | null;
  const btnSave = doc.getElementById("btn-save-subtitles") as HTMLButtonElement | null;

  function renderTheme(): void {
    applyDocumentTheme(doc, settings.theme);
    themeButtons.forEach((btn) => {
      btn.setAttribute("aria-checked", btn.dataset.themeChoice === settings.theme ? "true" : "false");
    });
  }

  function renderPreview(): void {
    if (!subAnchor || !subBox) {
      return;
    }
    const model = buildSubtitlePreviewModel(draft);
    subAnchor.dataset.pos = model.position;
    subAnchor.style.setProperty("--sub-edge", model.edgePctCss);
    subBox.style.setProperty("--sub-bg", model.bgRgba);
    subBox.style.padding = model.paddingCss;
    subBox.textContent = "";

    for (const line of model.lines) {
      const span = doc.createElement("span");
      span.className = "subtitle-line";
      span.dataset.edge = line.edge;
      span.dataset.lineKind = line.kind;
      span.textContent = line.text;
      span.style.fontFamily = line.fontFamily;
      span.style.fontSize = line.fontSizeCss;
      span.style.color = line.color;
      span.style.fontWeight = line.fontWeight;
      subBox.appendChild(span);
    }
  }

  function renderSaveState(): void {
    const dirty = isSubtitleDraftDirty(savedDraft, draft);
    if (btnSave) {
      btnSave.disabled = saving || !dirty;
      btnSave.textContent = saving ? "Đang lưu…" : "Lưu";
    }
    if (saveStatus) {
      const hasError = Boolean(saveErrorMessage) && !saving;
      saveStatus.classList.toggle("is-error", hasError);
      saveStatus.classList.toggle("is-dirty", !saving && !hasError && dirty);
      if (saving) {
        saveStatus.textContent = "Đang lưu…";
      } else if (hasError && saveErrorMessage) {
        saveStatus.textContent = saveErrorMessage;
      } else {
        saveStatus.textContent = dirty ? "Có thay đổi chưa lưu" : "Đã lưu";
      }
    }
  }

  function clearSaveError(): void {
    saveErrorMessage = null;
  }

  function renderControls(): void {
    const { style, subtitleMode } = draft;
    const isBilingual = subtitleMode === "bilingual";

    tabTranslated?.setAttribute("aria-selected", isBilingual ? "false" : "true");
    tabBilingual?.setAttribute("aria-selected", isBilingual ? "true" : "false");
    setHidden(cardOriginal, !isBilingual);

    if (posSelect) posSelect.value = style.position;
    if (edgeInput) {
      edgeInput.value = String(style.edgePct);
      edgeInput.disabled = style.position === "middle";
    }

    if (trFont) trFont.value = style.translated.font;
    if (trSize) {
      trSize.value = String(style.translated.size);
      updateSliderTrack(trSize);
    }
    if (trSizeVal) trSizeVal.textContent = `${style.translated.size}%`;
    if (trColorCustom) trColorCustom.value = style.translated.color.toLowerCase();
    if (trColorHex) trColorHex.textContent = style.translated.color.toUpperCase();
    syncSwatchGroup(doc, "tr", style.translated.color);
    if (trWeight) trWeight.value = style.translated.weight;
    if (trEdge) trEdge.value = style.translated.edge;

    origSameSwitch?.setAttribute("aria-checked", style.originalSameAsTranslated ? "true" : "false");
    origStyleFields.forEach((field) => {
      field.classList.toggle("is-disabled", style.originalSameAsTranslated);
    });

    if (origFont) {
      origFont.value = style.original.font;
      origFont.disabled = style.originalSameAsTranslated;
    }
    if (origSize) {
      origSize.value = String(style.original.size);
      origSize.disabled = style.originalSameAsTranslated;
      updateSliderTrack(origSize);
    }
    if (origSizeVal) origSizeVal.textContent = `${style.original.size}%`;
    if (origColorCustom) {
      origColorCustom.value = style.original.color.toLowerCase();
      origColorCustom.disabled = style.originalSameAsTranslated;
    }
    if (origColorHex) origColorHex.textContent = style.original.color.toUpperCase();
    syncSwatchGroup(doc, "orig", style.original.color);
    if (origWeight) {
      origWeight.value = style.original.weight;
      origWeight.disabled = style.originalSameAsTranslated;
    }
    if (origEdge) {
      origEdge.value = style.original.edge;
      origEdge.disabled = style.originalSameAsTranslated;
    }
    if (lineOrder) lineOrder.value = style.lineOrder;

    if (bgColorCustom) bgColorCustom.value = style.bgColor.toLowerCase();
    if (bgColorHex) bgColorHex.textContent = style.bgColor.toUpperCase();
    syncSwatchGroup(doc, "bg", style.bgColor);
    if (bgOpacity) {
      bgOpacity.value = String(style.bgOpacity);
      updateSliderTrack(bgOpacity);
    }
    if (bgOpacityVal) bgOpacityVal.textContent = `${style.bgOpacity}%`;

    renderPreview();
    renderSaveState();
  }

  function setMode(nextMode: SubtitleDisplayMode): void {
    if (draft.subtitleMode === nextMode) {
      return;
    }
    clearSaveError();
    draft.subtitleMode = nextMode;
    renderControls();
  }

  themeButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const choice = btn.dataset.themeChoice as ThemeChoice | undefined;
      if (!choice) {
        return;
      }
      const prevTheme = settings.theme;
      settings = { ...settings, theme: choice };
      renderTheme();
      void (async () => {
        try {
          const saved = await patchSettings({ theme: choice });
          settingsVersion += 1;
          settings = saved;
          renderTheme();
        } catch (error: unknown) {
          settings = { ...settings, theme: prevTheme };
          renderTheme();
          const detail = error instanceof Error && error.message.trim().length > 0 ? ` (${error.message.trim()})` : "";
          saveErrorMessage = `Không lưu được chủ đề${detail}.`;
          renderSaveState();
        }
      })();
    });
  });

  tabTranslated?.addEventListener("click", () => setMode("translated"));
  tabBilingual?.addEventListener("click", () => setMode("bilingual"));

  posSelect?.addEventListener("change", () => {
    clearSaveError();
    draft.style.position = posSelect.value as SubtitlePosition;
    renderControls();
  });

  edgeInput?.addEventListener("input", () => {
    const val = Number(edgeInput.value);
    if (Number.isFinite(val)) {
      clearSaveError();
      draft.style.edgePct = Math.max(0, Math.min(30, Math.round(val)));
      renderPreview();
      renderSaveState();
    }
  });

  trFont?.addEventListener("change", () => {
    clearSaveError();
    draft.style.translated.font = trFont.value as SubtitleFontPreset;
    renderPreview();
    renderSaveState();
  });

  trSize?.addEventListener("input", () => {
    clearSaveError();
    draft.style.translated.size = Number(trSize.value);
    renderControls();
  });

  trColorCustom?.addEventListener("input", () => {
    clearSaveError();
    draft.style.translated.color = trColorCustom.value.toUpperCase();
    renderControls();
  });

  trWeight?.addEventListener("change", () => {
    clearSaveError();
    draft.style.translated.weight = trWeight.value as SubtitleFontWeight;
    renderPreview();
    renderSaveState();
  });

  trEdge?.addEventListener("change", () => {
    clearSaveError();
    draft.style.translated.edge = trEdge.value as SubtitleEdgeStyle;
    renderPreview();
    renderSaveState();
  });

  origSameSwitch?.addEventListener("click", () => {
    clearSaveError();
    draft.style.originalSameAsTranslated = !draft.style.originalSameAsTranslated;
    renderControls();
  });

  origFont?.addEventListener("change", () => {
    clearSaveError();
    draft.style.original.font = origFont.value as SubtitleFontPreset;
    renderPreview();
    renderSaveState();
  });

  origSize?.addEventListener("input", () => {
    clearSaveError();
    draft.style.original.size = Number(origSize.value);
    renderControls();
  });

  origColorCustom?.addEventListener("input", () => {
    clearSaveError();
    draft.style.original.color = origColorCustom.value.toUpperCase();
    renderControls();
  });

  origWeight?.addEventListener("change", () => {
    clearSaveError();
    draft.style.original.weight = origWeight.value as SubtitleFontWeight;
    renderPreview();
    renderSaveState();
  });

  origEdge?.addEventListener("change", () => {
    clearSaveError();
    draft.style.original.edge = origEdge.value as SubtitleEdgeStyle;
    renderPreview();
    renderSaveState();
  });

  lineOrder?.addEventListener("change", () => {
    clearSaveError();
    draft.style.lineOrder = lineOrder.value as SubtitleLineOrder;
    renderPreview();
    renderSaveState();
  });

  bgColorCustom?.addEventListener("input", () => {
    clearSaveError();
    draft.style.bgColor = bgColorCustom.value.toUpperCase();
    renderControls();
  });

  bgOpacity?.addEventListener("input", () => {
    clearSaveError();
    draft.style.bgOpacity = Number(bgOpacity.value);
    renderControls();
  });

  Array.from(doc.querySelectorAll<HTMLElement>("[data-swatch-group]")).forEach((group) => {
    const groupName = group.dataset.swatchGroup;
    Array.from(group.querySelectorAll<HTMLButtonElement>(".swatch-btn")).forEach((btn) => {
      btn.addEventListener("click", () => {
        const color = (btn.dataset.color ?? "").toUpperCase();
        if (!color) {
          return;
        }
        clearSaveError();
        if (groupName === "tr") {
          draft.style.translated.color = color;
        } else if (groupName === "orig" && !draft.style.originalSameAsTranslated) {
          draft.style.original.color = color;
        } else if (groupName === "bg") {
          draft.style.bgColor = color;
        }
        renderControls();
      });
    });
  });

  btnResetDefaults?.addEventListener("click", () => {
    clearSaveError();
    draft = resetSubtitleDraftStyle(draft);
    renderControls();
  });

  btnSave?.addEventListener("click", () => {
    if (saving || !isSubtitleDraftDirty(savedDraft, draft)) {
      return;
    }
    saving = true;
    saveErrorMessage = null;
    renderSaveState();
    const patch = buildSubtitleSettingsPatch(draft);
    void (async () => {
      try {
        const saved = await patchSettings(patch);
        settingsVersion += 1;
        settings = saved;
        savedDraft = extractSubtitleDraft(saved);
        draft = cloneSubtitleDraft(savedDraft);
        saveErrorMessage = null;
      } catch (error: unknown) {
        const detail = error instanceof Error && error.message.trim().length > 0 ? ` (${error.message.trim()})` : "";
        saveErrorMessage = `Không lưu được kiểu phụ đề${detail}.`;
      } finally {
        saving = false;
        renderControls();
      }
    })();
  });

  panelScroll?.addEventListener(
    "scroll",
    () => {
      if (previewDock) {
        previewDock.classList.toggle("is-compact", panelScroll.scrollTop > 40);
      }
    },
    { passive: true },
  );

  subscribeSettings(
    (next) => {
      settingsVersion += 1;
      settings = next;
      const reconciled = reconcileSubtitleDraftOnExternalUpdate(savedDraft, draft, next);
      savedDraft = reconciled.nextSavedDraft;
      draft = reconciled.nextDraft;
      renderTheme();
      renderControls();
    },
    { win },
  );

  watchSystemTheme(doc, () => settings.theme);
  renderTheme();
  renderControls();

  const initialLoadVersion = settingsVersion;
  void loadSettings().then((loaded) => {
    if (settingsVersion !== initialLoadVersion) {
      return;
    }
    settings = loaded;
    const reconciled = reconcileSubtitleDraftOnExternalUpdate(savedDraft, draft, loaded);
    savedDraft = reconciled.nextSavedDraft;
    draft = reconciled.nextDraft;
    renderTheme();
    renderControls();
  });
}

if (typeof document !== "undefined") {
  startSubtitlesPage(document);
}
