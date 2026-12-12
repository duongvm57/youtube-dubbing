import assert from "node:assert/strict";
import test from "node:test";
import { createDefaultSettings } from "../src/ui/settings-store.ts";
import {
  buildSubtitlePreviewModel,
  cloneSubtitleDraft,
  createDefaultSubtitleDraft,
  extractSubtitleDraft,
  hexToRgba,
  isSubtitleDraftDirty,
  mergeSubtitleDraftIntoSettings,
  reconcileSubtitleDraftOnExternalUpdate,
  resetSubtitleDraftStyle,
} from "../src/ui/subtitles-state.ts";

test("subtitle_preview_model_matches_design_defaults_for_bilingual_and_translated", () => {
  const bilingual = createDefaultSubtitleDraft("bilingual");
  const model = buildSubtitlePreviewModel(bilingual);

  assert.equal(model.position, "bottom");
  assert.equal(model.edgePctCss, "10%");
  assert.equal(model.bgRgba, "rgba(0, 0, 0, 0.75)");
  assert.equal(model.lines.length, 2);
  assert.equal(model.lines[0]?.kind, "translated");
  assert.equal(model.lines[0]?.color, "#FFFFFF");
  assert.equal(model.lines[0]?.edge, "none");
  assert.equal(model.lines[1]?.kind, "original");
  assert.equal(model.lines[1]?.color, "#D1D5DB");
  assert.equal(model.lines[1]?.edge, "shadow");

  const translatedOnly = buildSubtitlePreviewModel({ ...bilingual, subtitleMode: "translated" });
  assert.equal(translatedOnly.lines.length, 1);
  assert.equal(translatedOnly.lines[0]?.kind, "translated");
});

test("subtitle_preview_respects_line_order_same_as_translated_and_zero_opacity", () => {
  const draft = createDefaultSubtitleDraft("bilingual");
  draft.style.position = "top";
  draft.style.edgePct = 15;
  draft.style.lineOrder = "original-first";
  draft.style.originalSameAsTranslated = true;
  draft.style.translated.color = "#FFD27A";
  draft.style.translated.edge = "outline";
  draft.style.bgOpacity = 0;

  const model = buildSubtitlePreviewModel(draft);
  assert.equal(model.position, "top");
  assert.equal(model.edgePctCss, "15%");
  assert.equal(model.bgRgba, "rgba(0, 0, 0, 0.00)");
  assert.equal(model.lines[0]?.kind, "original");
  assert.equal(model.lines[0]?.color, "#FFD27A");
  assert.equal(model.lines[0]?.edge, "outline");
  assert.equal(model.lines[1]?.kind, "translated");
});

test("subtitle_draft_tracks_dirty_and_merges_into_shared_settings", () => {
  const settings = createDefaultSettings();
  const saved = extractSubtitleDraft(settings);
  const edited = cloneSubtitleDraft(saved);
  edited.style.bgColor = "#1C2B4D";
  edited.style.bgOpacity = 60;

  assert.equal(isSubtitleDraftDirty(saved, saved), false);
  assert.equal(isSubtitleDraftDirty(saved, edited), true);
  assert.equal(hexToRgba("#1C2B4D", 60), "rgba(28, 43, 77, 0.60)");

  const merged = mergeSubtitleDraftIntoSettings(settings, edited);
  assert.equal(merged.subtitleStyle.bgColor, "#1C2B4D");
  assert.equal(merged.subtitleStyle.bgOpacity, 60);
});

test("reset_subtitle_draft_style_preserves_current_subtitle_mode", () => {
  const translatedDraft = createDefaultSubtitleDraft("translated");
  translatedDraft.style.position = "top";
  translatedDraft.style.edgePct = 22;
  translatedDraft.style.translated.color = "#FFD27A";
  translatedDraft.style.bgOpacity = 30;

  const resetTranslated = resetSubtitleDraftStyle(translatedDraft);
  assert.equal(resetTranslated.subtitleMode, "translated");
  assert.equal(resetTranslated.style.position, "bottom");
  assert.equal(resetTranslated.style.edgePct, 10);
  assert.equal(resetTranslated.style.translated.color, "#FFFFFF");
  assert.equal(resetTranslated.style.bgOpacity, 75);

  const bilingualDraft = createDefaultSubtitleDraft("bilingual");
  bilingualDraft.style.position = "middle";
  const resetBilingual = resetSubtitleDraftStyle(bilingualDraft);
  assert.equal(resetBilingual.subtitleMode, "bilingual");
  assert.equal(resetBilingual.style.position, "bottom");
});

test("subtitles_external_settings_reconcile_updates_clean_fields_and_preserves_dirty_edits", () => {
  const initial = createDefaultSettings();
  const saved = extractSubtitleDraft(initial);
  const edited = cloneSubtitleDraft(saved);
  edited.style.translated.color = "#FFCC00";

  const external = {
    ...initial,
    subtitleMode: "translated" as const,
    subtitleStyle: {
      ...initial.subtitleStyle,
      position: "top" as const,
      translated: {
        ...initial.subtitleStyle.translated,
        color: "#00FFAA",
      },
    },
  };

  const { nextSavedDraft, nextDraft } = reconcileSubtitleDraftOnExternalUpdate(saved, edited, external);
  assert.equal(nextSavedDraft.subtitleMode, "translated");
  assert.equal(nextDraft.subtitleMode, "translated");
  assert.equal(nextDraft.style.position, "top");
  assert.equal(nextDraft.style.translated.color, "#FFCC00");
  assert.equal(isSubtitleDraftDirty(nextSavedDraft, nextDraft), true);
});
