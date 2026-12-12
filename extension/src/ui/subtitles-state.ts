import {
  createDefaultSubtitleStyle,
  type DubFlowSettings,
  type SubtitleDisplayMode,
  type SubtitleFontPreset,
  type SubtitleStyleConfig,
  type SubtitleTextStyle,
} from "./settings-store.ts";

export interface SubtitleEditorDraft {
  subtitleMode: SubtitleDisplayMode;
  style: SubtitleStyleConfig;
}

export interface RenderedSubtitleLine {
  kind: "translated" | "original";
  text: string;
  fontFamily: string;
  fontSizeCss: string;
  color: string;
  fontWeight: string;
  edge: SubtitleTextStyle["edge"];
}

export interface SubtitlePreviewModel {
  position: SubtitleStyleConfig["position"];
  edgePctCss: string;
  bgRgba: string;
  paddingCss: string;
  lines: RenderedSubtitleLine[];
}

export const SAMPLE_ORIGINAL_TEXT = "So the first thing you want to check is the oil level.";
export const SAMPLE_TRANSLATED_TEXT = "Việc đầu tiên bạn cần kiểm tra là mức dầu.";

export const SUBTITLE_FONT_STACKS: Record<SubtitleFontPreset, string> = {
  default: 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", "Helvetica Neue", Arial, sans-serif',
  "system-sans": '-apple-system, BlinkMacSystemFont, "Segoe UI", "Helvetica Neue", Arial, sans-serif',
  serif: 'Georgia, "Times New Roman", "Noto Serif", Times, serif',
  mono: 'ui-monospace, "SF Mono", "Cascadia Mono", Consolas, "Liberation Mono", monospace',
  rounded: 'ui-rounded, "SF Pro Rounded", "Hiragino Maru Gothic ProN", "Segoe UI", "Trebuchet MS", sans-serif',
};

export function hexToRgba(hex: string, opacityPct: number): string {
  const raw = hex.replace("#", "").trim();
  const clean =
    raw.length === 3
      ? `${raw[0]}${raw[0]}${raw[1]}${raw[1]}${raw[2]}${raw[2]}`
      : /^[0-9a-fA-F]{6}$/.test(raw)
        ? raw
        : "000000";
  const r = Number.parseInt(clean.slice(0, 2), 16) || 0;
  const g = Number.parseInt(clean.slice(2, 4), 16) || 0;
  const b = Number.parseInt(clean.slice(4, 6), 16) || 0;
  const alpha = Math.max(0, Math.min(100, opacityPct)) / 100;
  return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(2)})`;
}

export function cloneSubtitleDraft(draft: SubtitleEditorDraft): SubtitleEditorDraft {
  return {
    subtitleMode: draft.subtitleMode,
    style: {
      ...draft.style,
      translated: { ...draft.style.translated },
      original: { ...draft.style.original },
    },
  };
}

export function extractSubtitleDraft(settings: DubFlowSettings): SubtitleEditorDraft {
  return cloneSubtitleDraft({
    subtitleMode: settings.subtitleMode,
    style: settings.subtitleStyle,
  });
}

export function createDefaultSubtitleDraft(mode: SubtitleDisplayMode = "bilingual"): SubtitleEditorDraft {
  return {
    subtitleMode: mode,
    style: createDefaultSubtitleStyle(),
  };
}

export function resetSubtitleDraftStyle(draft: SubtitleEditorDraft): SubtitleEditorDraft {
  return {
    subtitleMode: draft.subtitleMode,
    style: createDefaultSubtitleStyle(),
  };
}

export function buildSubtitleSettingsPatch(draft: SubtitleEditorDraft): {
  subtitleMode: SubtitleDisplayMode;
  subtitleStyle: SubtitleStyleConfig;
} {
  const cloned = cloneSubtitleDraft(draft);
  return {
    subtitleMode: cloned.subtitleMode,
    subtitleStyle: cloned.style,
  };
}

function reconcileTextStyle(
  saved: SubtitleTextStyle,
  current: SubtitleTextStyle,
  next: SubtitleTextStyle,
): SubtitleTextStyle {
  return {
    font: current.font === saved.font ? next.font : current.font,
    size: current.size === saved.size ? next.size : current.size,
    color: current.color === saved.color ? next.color : current.color,
    weight: current.weight === saved.weight ? next.weight : current.weight,
    edge: current.edge === saved.edge ? next.edge : current.edge,
  };
}

export function reconcileSubtitleDraftOnExternalUpdate(
  savedDraft: SubtitleEditorDraft,
  currentDraft: SubtitleEditorDraft,
  nextSettings: DubFlowSettings,
): { nextSavedDraft: SubtitleEditorDraft; nextDraft: SubtitleEditorDraft } {
  const nextSavedDraft = extractSubtitleDraft(nextSettings);
  const nextDraft: SubtitleEditorDraft = {
    subtitleMode:
      currentDraft.subtitleMode === savedDraft.subtitleMode ? nextSavedDraft.subtitleMode : currentDraft.subtitleMode,
    style: {
      position:
        currentDraft.style.position === savedDraft.style.position
          ? nextSavedDraft.style.position
          : currentDraft.style.position,
      edgePct:
        currentDraft.style.edgePct === savedDraft.style.edgePct
          ? nextSavedDraft.style.edgePct
          : currentDraft.style.edgePct,
      translated: reconcileTextStyle(
        savedDraft.style.translated,
        currentDraft.style.translated,
        nextSavedDraft.style.translated,
      ),
      originalSameAsTranslated:
        currentDraft.style.originalSameAsTranslated === savedDraft.style.originalSameAsTranslated
          ? nextSavedDraft.style.originalSameAsTranslated
          : currentDraft.style.originalSameAsTranslated,
      original: reconcileTextStyle(
        savedDraft.style.original,
        currentDraft.style.original,
        nextSavedDraft.style.original,
      ),
      lineOrder:
        currentDraft.style.lineOrder === savedDraft.style.lineOrder
          ? nextSavedDraft.style.lineOrder
          : currentDraft.style.lineOrder,
      bgColor:
        currentDraft.style.bgColor === savedDraft.style.bgColor
          ? nextSavedDraft.style.bgColor
          : currentDraft.style.bgColor,
      bgOpacity:
        currentDraft.style.bgOpacity === savedDraft.style.bgOpacity
          ? nextSavedDraft.style.bgOpacity
          : currentDraft.style.bgOpacity,
    },
  };
  return { nextSavedDraft, nextDraft };
}

function isTextStyleEqual(a: SubtitleTextStyle, b: SubtitleTextStyle): boolean {
  return a.font === b.font && a.size === b.size && a.color === b.color && a.weight === b.weight && a.edge === b.edge;
}

export function isSubtitleDraftDirty(saved: SubtitleEditorDraft, current: SubtitleEditorDraft): boolean {
  return (
    saved.subtitleMode !== current.subtitleMode ||
    saved.style.position !== current.style.position ||
    saved.style.edgePct !== current.style.edgePct ||
    saved.style.originalSameAsTranslated !== current.style.originalSameAsTranslated ||
    saved.style.lineOrder !== current.style.lineOrder ||
    saved.style.bgColor !== current.style.bgColor ||
    saved.style.bgOpacity !== current.style.bgOpacity ||
    !isTextStyleEqual(saved.style.translated, current.style.translated) ||
    !isTextStyleEqual(saved.style.original, current.style.original)
  );
}

export function mergeSubtitleDraftIntoSettings(
  settings: DubFlowSettings,
  draft: SubtitleEditorDraft,
): DubFlowSettings {
  const cloned = cloneSubtitleDraft(draft);
  return {
    ...settings,
    subtitleMode: cloned.subtitleMode,
    subtitleStyle: cloned.style,
  };
}

function buildLineModel(
  kind: "translated" | "original",
  text: string,
  cfg: SubtitleTextStyle,
): RenderedSubtitleLine {
  const isOriginal = kind === "original";
  const scale = Math.max(50, Math.min(200, cfg.size)) / 100;
  const baseCqi = isOriginal ? 1.82 : 2.08;
  const minPx = (isOriginal ? 9.5 : 10.5) * scale;
  const maxPx = (isOriginal ? 36 : 42) * scale;

  return {
    kind,
    text,
    fontFamily: SUBTITLE_FONT_STACKS[cfg.font],
    fontSizeCss: `clamp(${minPx.toFixed(1)}px, ${(baseCqi * scale).toFixed(3)}cqi, ${maxPx.toFixed(1)}px)`,
    color: cfg.color,
    fontWeight: cfg.weight,
    edge: cfg.edge,
  };
}

export function buildSubtitlePreviewModel(draft: SubtitleEditorDraft): SubtitlePreviewModel {
  const { style, subtitleMode } = draft;
  const origCfg = style.originalSameAsTranslated ? style.translated : style.original;
  const translatedLine = buildLineModel("translated", SAMPLE_TRANSLATED_TEXT, style.translated);
  const originalLine = buildLineModel("original", SAMPLE_ORIGINAL_TEXT, origCfg);

  const lines: RenderedSubtitleLine[] =
    subtitleMode === "translated"
      ? [translatedLine]
      : style.lineOrder === "original-first"
        ? [originalLine, translatedLine]
        : [translatedLine, originalLine];

  return {
    position: style.position,
    edgePctCss: `${style.edgePct}%`,
    bgRgba: hexToRgba(style.bgColor, style.bgOpacity),
    paddingCss: style.bgOpacity === 0 ? "0.35cqi 0.7cqi" : "0.85cqi 1.5cqi",
    lines,
  };
}
