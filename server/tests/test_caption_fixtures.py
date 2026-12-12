import json
from pathlib import Path

FIXTURE_DIR = Path(__file__).resolve().parents[2] / "extension" / "test" / "fixtures" / "captions"


def test_shared_caption_fixtures_are_present_and_non_overlapping():
    expected_files = sorted(FIXTURE_DIR.glob("*.expected.json"))
    assert [path.name for path in expected_files] == ["edge-cases.expected.json", "standard-10min.expected.json"]
    assert (FIXTURE_DIR / "empty-track.json3").stat().st_size == 0

    for path in expected_files:
        cues = json.loads(path.read_text(encoding="utf-8"))
        assert cues
        for index, cue in enumerate(cues):
            assert cue["text"].strip("\r\n") or cue["text"] == ""
            assert cue["endS"] >= cue["startS"]
            if index + 1 < len(cues):
                assert cue["endS"] <= cues[index + 1]["startS"]
