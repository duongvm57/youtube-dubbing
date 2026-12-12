import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import server_probe as probe


VIDEO = "synth000001"
FIXTURE = Path(__file__).resolve().parents[2] / "extension/test/fixtures/captions/standard-10min.json3"


class ServerProbeTest(unittest.TestCase):
    def run_fixture(self, body=None, error=b"", requested=True, url="", timing=None):
        run = subprocess.run

        def offline(cmd, **kwargs):
            if cmd[0] == "node":
                return run(cmd, **kwargs)
            self.assertEqual(cmd[0], "fake-yt-dlp")
            if cmd[-1] == "--version":
                return subprocess.CompletedProcess(cmd, 0, probe.VERSION.encode())
            self.assertIn("--no-cookies-from-browser", cmd)
            self.assertIn("--skip-download", cmd)
            self.assertIn("--write-auto-subs", cmd)
            directory = Path(kwargs["cwd"])
            self.addCleanup(lambda: self.assertFalse(directory.exists()))
            info = {"id": VIDEO}
            if requested:
                info["requested_subtitles"] = {"en": {"ext": "json3", "url": url}}
            if body is not None:
                (directory / "track.en.json3").write_bytes(body)
            return subprocess.CompletedProcess(cmd, int(bool(error)), json.dumps(info).encode(), error)

        with patch.object(probe.subprocess, "run", offline):
            return probe.measure("fake-yt-dlp", VIDEO, "en", "asr", timing)

    def test_timing_contains_only_local_offsets_and_no_caption_text(self):
        timing = {}
        body = b'{"events":[{"tStartMs":63000,"dDurationMs":500,"segs":[{"utf8":"private text"}]}]}'
        result = self.run_fixture(body, timing=timing)
        self.assertEqual(timing["ready"] - timing["started"], result["first_cue_latency_ms"])
        self.assertEqual(timing["target"], {"startS": 63, "endS": 63.5})
        self.assertEqual(timing["minutes"], [1])
        self.assertNotIn("private text", json.dumps(timing))
        self.assertNotIn("video", result)

    def test_shared_converter_and_partial_import(self):
        result = self.run_fixture(FIXTURE.read_bytes())
        self.assertEqual(result["text_cue_count"], 195)
        self.assertEqual(result["segment_count"], 195)
        self.assertNotIn("seek_timestamp_error_ms", result)
        gate = probe.csv_gate
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            gate.write_templates(directory, False)
            payload = dict(case_id="V01", browser="chrome", browser_version="159", auth="signed_in")
            for source in ("page", "server"):
                path = directory / f"{source}.json"
                path.write_text(json.dumps(dict(payload, sources={source: result})), encoding="utf-8")
                self.assertGreater(gate.import_case(directory, path), 0)
                self.assertEqual(gate.import_case(directory, path), 0)
            rows = gate.read_csv(directory / "measurements.csv", gate.MEASUREMENT_FIELDS)
            self.assertEqual([row["text_cue_count"] for row in rows[:2]], ["195", "195"])

    def test_continuous_target_exports_only_transition_times(self):
        timing = {}
        body = json.dumps({"events": [
            {"tStartMs": i * 3000, "dDurationMs": 3000, "segs": [{"utf8": text}]}
            for i, text in enumerate(("previous", "target", "later"))
        ]}).encode()
        self.run_fixture(body, timing=timing)
        self.assertEqual(timing["target"], {"previousStartS": 0, "startS": 3, "endS": 6})

    def test_absence_is_distinct_from_failure(self):
        self.assertEqual(self.run_fixture(requested=False), {"status": "no_track"})
        self.assertEqual(self.run_fixture(b""), probe.failure("0_byte"))
        for code in ("403", "429"):
            self.assertEqual(self.run_fixture(error=f"HTTP Error {code}".encode()), probe.failure(code))
        for body in (None, b"not json", b'{"events":[]}'):
            self.assertEqual(self.run_fixture(body), probe.failure())

    def test_translated_track_not_counted_as_original(self):
        result = self.run_fixture(FIXTURE.read_bytes(), url="https://example.invalid/?tlang=en")
        self.assertEqual(result, probe.failure())


if __name__ == "__main__":
    unittest.main()
