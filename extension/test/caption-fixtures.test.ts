import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import test from "node:test";

const fixtureDirectory = new URL("./fixtures/captions/", import.meta.url);

function readJson(relativePath: string) {
  return JSON.parse(readFileSync(new URL(relativePath, fixtureDirectory), "utf8"));
}

test("expected_caption_fixtures_have_no_overlaps_or_newline_only_cues", () => {
  const expectedFiles = readdirSync(fixtureDirectory)
    .filter((name) => name.endsWith(".expected.json"))
    .sort();
  assert.deepEqual(expectedFiles, ["edge-cases.expected.json", "standard-10min.expected.json"]);

  for (const file of expectedFiles) {
    const cues = readJson(file) as { startS: number; endS: number; text: string }[];
    assert.ok(cues.length > 0, `${file} is empty`);
    cues.forEach((cue, index) => {
      assert.equal(/^[\r\n]+$/.test(cue.text), false, `${file} cue ${index} only contains newlines`);
      assert.ok(cue.endS >= cue.startS, `${file} cue ${index} ends before it starts`);
      const next = cues[index + 1];
      if (next) {
        assert.ok(cue.endS <= next.startS, `${file} cue ${index} overlaps the next cue`);
      }
    });
  }
});

test("edge_fixture_contains_overlapping_events_and_newline_only_event", () => {
  const payload = readJson("edge-cases.json3") as {
    events: { tStartMs: number; dDurationMs: number; segs: { utf8: string }[] }[];
  };
  const texts = payload.events.map((event) => event.segs.map((segment) => segment.utf8).join(""));
  assert.ok(texts.some((text) => /^[\r\n]+$/.test(text)));

  const hasOverlap = payload.events.some((event, index) =>
    payload.events
      .slice(0, index)
      .some((previous) => event.tStartMs < previous.tStartMs + previous.dDurationMs),
  );
  assert.equal(hasOverlap, true);
});

test("caption_fixture_set_includes_zero_byte_track_and_ten_minute_track", () => {
  assert.equal(statSync(new URL("empty-track.json3", fixtureDirectory)).size, 0);
  const standard = readJson("standard-10min.expected.json") as { endS: number }[];
  assert.ok(Math.max(...standard.map((cue) => cue.endS)) <= 600);
  assert.ok(standard.length > 100);
});
