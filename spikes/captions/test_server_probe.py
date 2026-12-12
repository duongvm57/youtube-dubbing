import csv
import io
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import server_probe as probe


VIDEO = "synth000001"
FIXTURE = Path(__file__).resolve().parents[2] / "extension/test/fixtures/captions/standard-10min.json3"


class ServerProbeTest(unittest.TestCase):
    def run_fixture(self, body=None, error=b"", requested=True, url="", timing=None, stdout_noise=False, requested_key="en-orig"):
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
            self.assertEqual(cmd[cmd.index("--sub-langs") + 1], "en-orig")
            directory = Path(kwargs["cwd"])
            self.addCleanup(lambda: self.assertFalse(directory.exists()))
            info = {"id": VIDEO}
            if requested:
                info["requested_subtitles"] = {requested_key: {"ext": "json3", "url": url}}
            if body is not None:
                (directory / f"track.{requested_key}.json3").write_bytes(body)
            stdout = json.dumps(info).encode()
            if stdout_noise:
                stdout = b"warning: not json\n" + stdout
            return subprocess.CompletedProcess(cmd, int(bool(error)), stdout, error)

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

    def test_bot_block_is_error_other_not_no_track(self):
        result = self.run_fixture(error=b"ERROR: Sign in to confirm you're not a bot")
        self.assertEqual(result["status"], "track_error")
        self.assertEqual(result["error_kind"], "other")
        self.assertEqual(result["notes"], "block=bot")
        self.assertNotEqual(result["status"], "no_track")

    def test_metadata_print_accepts_noise_before_json_line(self):
        result = self.run_fixture(FIXTURE.read_bytes(), stdout_noise=True)
        self.assertEqual(result["status"], "read")
        self.assertEqual(result["text_cue_count"], 195)

    def test_asr_orig_track_is_selected_and_reported(self):
        result = self.run_fixture(FIXTURE.read_bytes(), requested_key="en-orig")
        self.assertEqual(result["status"], "read")
        self.assertEqual(result["text_cue_count"], 195)
        self.assertEqual(result["notes"], "server_track=en-orig")

    def test_asr_falls_back_to_unsuffixed_original_track(self):
        result = self.run_fixture(FIXTURE.read_bytes(), requested_key="en")
        self.assertEqual(result["status"], "read")
        self.assertEqual(result["text_cue_count"], 195)
        self.assertEqual(result["notes"], "server_track=en")

    def write_dataset(self, directory):
        gate = probe.csv_gate
        gate.write_templates(directory, False)
        videos_path = directory / "videos.csv"
        with videos_path.open(newline="", encoding="utf-8") as handle:
            rows = list(csv.DictReader(handle))
        rows[0]["video_ref"] = VIDEO
        with videos_path.open("w", newline="", encoding="utf-8") as handle:
            writer = csv.DictWriter(handle, fieldnames=gate.VIDEO_FIELDS)
            writer.writeheader()
            writer.writerows(rows)
        page = {
            "case_id": "V01",
            "browser": "chrome",
            "browser_version": "159",
            "auth": "signed_in",
            "sources": {"page": {"status": "no_track"}},
        }
        page_path = directory / "page.json"
        page_path.write_text(json.dumps(page), encoding="utf-8")
        return page_path

    def run_main(self, directory, page_path, expected):
        argv = [
            "server_probe.py",
            str(directory),
            str(page_path),
            "--lang", "en",
            "--kind", "manual",
            "--expect-video-id", expected,
        ]
        with patch.object(sys, "argv", argv), patch.object(probe, "measure", return_value={"status": "no_track"}) as measure_mock:
            stdout = io.StringIO()
            with patch.object(sys, "stdout", stdout):
                probe.main()
        return measure_mock, stdout.getvalue()

    def test_expect_video_id_gate(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            page_path = self.write_dataset(directory)
            measure_mock, output = self.run_main(directory, page_path, VIDEO)
            self.assertEqual(measure_mock.call_args.args[1], VIDEO)
            self.assertEqual(json.loads(output)["sources"]["server"]["status"], "no_track")
            with patch.object(sys, "argv", [
                "server_probe.py", str(directory), str(page_path),
                "--lang", "en", "--kind", "manual", "--expect-video-id", "other000000",
            ]):
                with self.assertRaisesRegex(ValueError, "không khớp"):
                    probe.main()


if __name__ == "__main__":
    unittest.main()
