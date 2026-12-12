import json
import os
import subprocess
import sys
import tempfile
import textwrap
import unittest
from pathlib import Path
from unittest import mock

import run_spike


class ClassifyErrorTest(unittest.TestCase):
    def test_bot_check_wins_over_cookie_advice(self):
        text = (
            "ERROR: [youtube] abc: Sign in to confirm you’re not a bot. "
            "Use --cookies-from-browser or --cookies for the authentication."
        )
        self.assertEqual(run_spike.classify_error(text, 1), "bot_check")

    def test_cookie_required(self):
        self.assertEqual(run_spike.classify_error("ERROR: Sign in required. Use --cookies for authentication.", 1), "cookie_required")

    def test_rate_limit(self):
        self.assertEqual(run_spike.classify_error("ERROR: HTTP Error 429: Too Many Requests", 1), "http_429")

    def test_forbidden(self):
        self.assertEqual(run_spike.classify_error("ERROR: unable to download video data: HTTP Error 403: Forbidden", 1), "http_403")

    def test_network_error(self):
        self.assertEqual(run_spike.classify_error("URLError: temporary failure in name resolution", 1), "network_error")

    def test_success_has_no_error(self):
        self.assertEqual(run_spike.classify_error("", 0), "none")


class SanitizeTest(unittest.TestCase):
    def test_redacts_urls_and_ip_addresses(self):
        text = "failed https://example.test/audio?sig=SECRET&x=1 from 203.0.113.10 and 2001:db8::42"
        clean = run_spike.sanitize_text(text)
        self.assertNotIn("SECRET", clean)
        self.assertNotIn("203.0.113.10", clean)
        self.assertNotIn("2001:db8::42", clean)
        self.assertIn("<url>", clean)
        self.assertIn("<ip>", clean)

    def test_redacts_home_directory(self):
        clean = run_spike.sanitize_text(f"traceback in {Path.home()}/private-tool failed")
        self.assertNotIn(str(Path.home()), clean)
        self.assertIn("<home>", clean)


class InputAndCommandTest(unittest.TestCase):
    def test_duplicate_video_id_rejected_even_with_different_selectors(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "videos.tsv"
            path.write_text(
                "video_id\turl\texpected_audio_track\tformat_selector\tallow_download\n"
                "abc123\t\ten\tbestaudio\tyes\n"
                "abc123\t\tfr\tbest\tyes\n",
                encoding="utf-8",
            )
            with self.assertRaisesRegex(SystemExit, "trùng video_id"):
                run_spike.read_rows(path)

    def test_language_aliases_and_unmapped_codes(self):
        for code in ("dut", "nld"):
            self.assertTrue(run_spike.track_matches("nl", code))
        self.assertTrue(run_spike.track_matches("sv", "swe-SE"))
        self.assertIsNone(run_spike.track_matches("fi", "fin"))
        self.assertIsNone(run_spike.track_matches("fin-FI", "fi-FI"))

    def test_read_rows_defaults_selector_and_url(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "videos.tsv"
            path.write_text(
                "video_id\turl\texpected_audio_track\tformat_selector\tallow_download\n"
                "abc123\t\ten\t\tyes\n",
                encoding="utf-8",
            )
            rows = run_spike.read_rows(path)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0].format_selector, "bestaudio/best")
        self.assertIn("abc123", rows[0].url)
        self.assertTrue(rows[0].allow_download)

    def test_example_file_is_parseable(self):
        rows = run_spike.read_rows(Path(run_spike.__file__).with_name("videos.example.tsv"))
        self.assertGreaterEqual(len(rows), 1)
        self.assertTrue(all(row.video_id for row in rows))

    def test_base_command_forces_no_cookies_and_config(self):
        cmd = run_spike.base_cmd(Path("/tmp/yt-dlp"), "without-deno", None)
        self.assertIn("--ignore-config", cmd)
        self.assertIn("--no-cookies", cmd)
        self.assertIn("--no-cookies-from-browser", cmd)
        self.assertIn("--no-js-runtimes", cmd)
        self.assertNotIn("--cookies", cmd)
        self.assertNotIn("--cookies-from-browser", cmd)

    def test_with_deno_enables_only_deno(self):
        cmd = run_spike.base_cmd(Path("/tmp/yt-dlp"), "with-deno", "/opt/deno/deno")
        joined = " ".join(cmd)
        self.assertIn("--no-js-runtimes", cmd)
        self.assertIn("deno:/opt/deno/deno", joined)


class BlockingIntegrationTest(unittest.TestCase):
    def test_run_stops_after_bot_check(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            fake = root / "fake-ytdlp-blocked"
            fake.write_text(
                textwrap.dedent(
                    """\
                    #!/usr/bin/env python3
                    import sys

                    if sys.argv[1:] == ["--version"]:
                        print("2026.12.06")
                        raise SystemExit(0)
                    print("ERROR: [youtube] abc: Sign in to confirm you’re not a bot.", file=sys.stderr)
                    raise SystemExit(1)
                    """
                ),
                encoding="utf-8",
            )
            fake.chmod(0o755)
            input_path = root / "videos.tsv"
            input_path.write_text(
                "video_id\turl\texpected_audio_track\tformat_selector\tallow_download\n"
                "one\t\t\t\tyes\n"
                "two\t\t\t\tyes\n",
                encoding="utf-8",
            )
            output_dir = root / "results"
            proc = subprocess.run(
                [
                    sys.executable,
                    str(Path(run_spike.__file__).with_name("run_spike.py")),
                    "run",
                    "--input",
                    str(input_path),
                    "--environment",
                    "oracle",
                    "--scenarios",
                    "without-deno,with-deno",
                    "--yt-dlp",
                    str(fake),
                    "--output-dir",
                    str(output_dir),
                    "--sleep-between-s",
                    "0",
                ],
                capture_output=True,
                text=True,
                timeout=30,
            )
            self.assertEqual(proc.returncode, 0, proc.stderr + proc.stdout)
            jsonl = next(output_dir.glob("*.jsonl"))
            rows = [json.loads(line) for line in jsonl.read_text(encoding="utf-8").splitlines()]
            self.assertEqual(len(rows), 1)
            self.assertEqual(rows[0]["error_class"], "bot_check")
            self.assertIn("Dừng run", proc.stdout)


class WarningTest(unittest.TestCase):
    def test_detects_missing_javascript_runtime_warning(self):
        row = {"warnings": "", "js_runtime_warning": False}
        run_spike.update_warnings(
            row,
            "metadata",
            "WARNING: [youtube] No supported JavaScript runtime could be found. See https://example.test/docs?sig=secret",
        )
        self.assertTrue(row["js_runtime_warning"])
        self.assertIn("metadata:", row["warnings"])
        self.assertNotIn("secret", row["warnings"])


class ContainerTest(unittest.TestCase):
    def test_detect_container_reads_only_the_header(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "audio.webm"
            path.write_bytes(bytes([0x1A, 0x45, 0xDF, 0xA3]) + b"payload")
            with mock.patch.object(Path, "read_bytes", side_effect=AssertionError("read whole file")):
                self.assertEqual(run_spike.detect_container(path), "webm_or_matroska")


class FormatSelectionTest(unittest.TestCase):
    def test_language_match_uses_structured_language_tag(self):
        self.assertFalse(run_spike.track_matches("en", {"language": "fr", "format_note": "French"}))
        self.assertTrue(run_spike.track_matches("en", {"language": "en-US"}))
        self.assertTrue(run_spike.track_matches("en-US", {"language": "en-US"}))
        self.assertFalse(run_spike.track_matches("en-US", {"language": "en-GB"}))
        self.assertIsNone(run_spike.track_matches("en-US", {"language": "en"}))
        self.assertTrue(run_spike.track_matches("en", {"language": "eng"}))
        self.assertFalse(run_spike.track_matches("en", {"language": "fra"}))

    def test_language_match_is_unknown_when_file_language_is_missing(self):
        self.assertIsNone(run_spike.track_matches("en", {"language": None, "format_note": "English"}))
        self.assertIsNone(run_spike.track_matches("en", {"format_note": "English"}))

    def test_selected_requested_audio_format_and_track_match(self):
        info = {
            "requested_formats": [
                {
                    "format_id": "251",
                    "language": "en-US",
                    "format_note": "original",
                    "acodec": "opus",
                    "vcodec": "none",
                }
            ]
        }
        fmt = run_spike.selected_audio_format(info)
        self.assertEqual(fmt["format_id"], "251")
        self.assertTrue(run_spike.track_matches("en", fmt))
        self.assertFalse(run_spike.track_matches("vi", fmt))
        self.assertIsNone(run_spike.track_matches("", fmt))

    def test_audio_summary_never_contains_urls(self):
        info = {
            "formats": [
                {
                    "format_id": "251",
                    "language": "en",
                    "format_note": "original",
                    "ext": "webm",
                    "acodec": "opus",
                    "url": "https://signed.example/?sig=secret",
                }
            ]
        }
        self.assertEqual(run_spike.audio_format_summary(info), "251:en:original:webm")


class OfflineIntegrationTest(unittest.TestCase):
    def test_run_command_downloads_and_summarizes_with_fake_ytdlp(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            fake = root / "fake-ytdlp"
            fake.write_text(
                textwrap.dedent(
                    """\
                    #!/usr/bin/env python3
                    import json
                    import pathlib
                    import sys

                    if sys.argv[1:] == ["--version"]:
                        print("2026.12.06")
                        raise SystemExit(0)
                    if "--dump-single-json" in sys.argv:
                        print(json.dumps({
                            "id": "fakevideo",
                            "duration": 30,
                            "license": "Creative Commons Attribution license (reuse allowed)",
                            "formats": [{
                                "format_id": "251",
                                "language": "en-US",
                                "format_note": "original",
                                "ext": "webm",
                                "acodec": "opus",
                                "vcodec": "none",
                            }],
                            "requested_formats": [{
                                "format_id": "251",
                                "language": "fr",
                                "format_note": "French",
                                "ext": "m4a",
                                "acodec": "mp4a",
                                "vcodec": "none",
                            }],
                        }))
                        raise SystemExit(0)
                    output = sys.argv[sys.argv.index("-o") + 1].replace("%(ext)s", "webm")
                    pathlib.Path(output).write_bytes(bytes([0x1A, 0x45, 0xDF, 0xA3]) + b"fake audio")
                    """
                ),
                encoding="utf-8",
            )
            fake.chmod(0o755)
            ffprobe = root / "ffprobe"
            ffprobe.write_text(
                textwrap.dedent(
                    """\
                    #!/usr/bin/env python3
                    import json

                    print(json.dumps({
                        "format": {"duration": "30.000"},
                        "streams": [{
                            "codec_type": "audio",
                            "codec_name": "opus",
                            "sample_rate": "48000",
                            "channels": 2,
                            "tags": {"language": "en-US"},
                        }],
                    }))
                    """
                ),
                encoding="utf-8",
            )
            ffprobe.chmod(0o755)
            input_path = root / "videos.tsv"
            input_path.write_text(
                "video_id\turl\texpected_audio_track\tformat_selector\tallow_download\n"
                "fakevideo\thttps://www.youtube.com/watch?v=fakevideo\ten\tbestaudio/best\tyes\n",
                encoding="utf-8",
            )
            output_dir = root / "results"
            env = os.environ.copy()
            env["PATH"] = str(root) + os.pathsep + env.get("PATH", "")
            proc = subprocess.run(
                [
                    sys.executable,
                    str(Path(run_spike.__file__).with_name("run_spike.py")),
                    "run",
                    "--input",
                    str(input_path),
                    "--environment",
                    "home",
                    "--scenarios",
                    "without-deno",
                    "--yt-dlp",
                    str(fake),
                    "--output-dir",
                    str(output_dir),
                    "--sleep-between-s",
                    "0",
                    "--pause-before-cleanup",
                ],
                capture_output=True,
                text=True,
                timeout=30,
                env=env,
                input="\n",
            )
            self.assertEqual(proc.returncode, 0, proc.stderr + proc.stdout)
            self.assertIn("file audio tạm ở", proc.stdout)
            jsonl = list(output_dir.glob("*.jsonl"))
            self.assertEqual(len(jsonl), 1)
            rows = [json.loads(line) for line in jsonl[0].read_text(encoding="utf-8").splitlines()]
            self.assertEqual(len(rows), 1)
            row = rows[0]
            self.assertEqual(row["status"], "ok")
            self.assertEqual(row["error_class"], "none")
            self.assertEqual(row["downloaded_bytes"], len(bytes([0x1A, 0x45, 0xDF, 0xA3]) + b"fake audio"))
            self.assertEqual(row["file_container"], "webm_or_matroska")
            self.assertEqual(row["file_ext"], "webm")
            self.assertEqual(row["file_codec"], "opus")
            self.assertEqual(row["file_language"], "en-us")
            self.assertEqual(row["file_duration_s"], 30.0)
            self.assertEqual(row["audio_stream_count"], 1)
            self.assertEqual(row["selected_format_id"], "251")
            self.assertEqual(row["selected_format_language"], "fr")
            self.assertEqual(row["selected_format_acodec"], "mp4a")
            self.assertEqual(row["audio_format_count"], 1)
            self.assertFalse(row["js_runtime_warning"])
            self.assertTrue(row["track_match"])
            self.assertIsNone(row["offset_ms"])
            self.assertIsNotNone(row["total_s"])
            media_files = [path for path in output_dir.iterdir() if path.suffix in {".webm", ".m4a", ".opus"}]
            self.assertEqual(media_files, [])
            summary = next(output_dir.glob("*.md")).read_text(encoding="utf-8")
            self.assertIn("webm/webm_or_matroska/opus/en-us", summary)
            self.assertNotIn("m4a/mp4a/fr", summary)

    def test_run_errors_when_ffprobe_finds_no_audio_stream(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            fake = root / "fake-ytdlp"
            fake.write_text(
                textwrap.dedent(
                    """\
                    #!/usr/bin/env python3
                    import json
                    import pathlib
                    import sys

                    if sys.argv[1:] == ["--version"]:
                        print("2026.12.06")
                        raise SystemExit(0)
                    if "--dump-single-json" in sys.argv:
                        print(json.dumps({
                            "id": "fakevideo",
                            "duration": 30,
                            "license": "Creative Commons Attribution license (reuse allowed)",
                            "formats": [],
                            "requested_formats": [{"format_id": "251", "language": "en-US", "acodec": "opus"}],
                        }))
                        raise SystemExit(0)
                    output = sys.argv[sys.argv.index("-o") + 1].replace("%(ext)s", "webm")
                    pathlib.Path(output).write_bytes(bytes([0x1A, 0x45, 0xDF, 0xA3]) + b"not really audio")
                    """
                ),
                encoding="utf-8",
            )
            fake.chmod(0o755)
            ffprobe = root / "ffprobe"
            ffprobe.write_text(
                textwrap.dedent(
                    """\
                    #!/usr/bin/env python3
                    import json

                    print(json.dumps({
                        "format": {"duration": "30.000"},
                        "streams": [{"codec_type": "video", "codec_name": "vp9"}],
                    }))
                    """
                ),
                encoding="utf-8",
            )
            ffprobe.chmod(0o755)
            input_path = root / "videos.tsv"
            input_path.write_text(
                "video_id\turl\texpected_audio_track\tformat_selector\tallow_download\n"
                "fakevideo\t\ten\t\tyes\n",
                encoding="utf-8",
            )
            output_dir = root / "results"
            env = os.environ.copy()
            env["PATH"] = str(root) + os.pathsep + env.get("PATH", "")
            proc = subprocess.run(
                [
                    sys.executable,
                    str(Path(run_spike.__file__).with_name("run_spike.py")),
                    "run",
                    "--input",
                    str(input_path),
                    "--environment",
                    "home",
                    "--scenarios",
                    "without-deno",
                    "--yt-dlp",
                    str(fake),
                    "--output-dir",
                    str(output_dir),
                    "--sleep-between-s",
                    "0",
                ],
                capture_output=True,
                text=True,
                timeout=30,
                env=env,
            )
            self.assertEqual(proc.returncode, 0, proc.stderr + proc.stdout)
            jsonl = next(output_dir.glob("*.jsonl"))
            row = json.loads(jsonl.read_text(encoding="utf-8").splitlines()[0])
            self.assertEqual(row["status"], "error")
            self.assertEqual(row["error_class"], "no_audio_stream")
            self.assertEqual(row["audio_stream_count"], 0)


class SummaryTest(unittest.TestCase):
    def test_duplicate_successes_cannot_share_a_manual_offset(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "offsets.tsv"
            original = ("run_id\tenvironment\tscenario\tvideo_id\toffset_ms\tnote\n"
                        "run1\thome\twith-deno\tabc\t42\t\n")
            path.write_text(original, encoding="utf-8")
            row = dict(run_id="run1", environment="home", scenario="with-deno", video_id="abc", status="ok")
            rows = [row, row.copy()]
            with self.assertRaisesRegex(SystemExit, "trùng khóa"):
                run_spike.write_offsets_template(rows, path)
            self.assertEqual(path.read_text(encoding="utf-8"), original)
            with self.assertRaisesRegex(SystemExit, "trùng khóa"):
                run_spike.apply_offsets(rows, str(path))

    def test_apply_offsets_matches_exact_successful_attempt(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "offsets.tsv"
            path.write_text(
                "run_id\tenvironment\tscenario\tvideo_id\toffset_ms\tnote\n"
                "run1\thome\twith-deno\tabc\t42\tnloidong\n",
                encoding="utf-8",
            )
            rows = run_spike.apply_offsets(
                [
                    {"run_id": "run1", "environment": "home", "scenario": "with-deno", "video_id": "abc", "status": "ok", "offset_ms": None},
                    {"run_id": "run1", "environment": "home", "scenario": "without-deno", "video_id": "abc", "status": "ok", "offset_ms": None},
                    {"run_id": "run1", "environment": "home", "scenario": "with-deno", "video_id": "abc", "status": "error", "offset_ms": None},
                ],
                str(path),
            )
        self.assertEqual(rows[0]["offset_ms"], 42.0)
        self.assertEqual(rows[0]["offset_method"], "manual_offset_file")
        self.assertIsNone(rows[1]["offset_ms"])
        self.assertIsNone(rows[2]["offset_ms"])

    def test_blank_offset_does_not_overwrite_existing_measurement(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "offsets.tsv"
            path.write_text(
                "run_id\tenvironment\tscenario\tvideo_id\toffset_ms\tnote\n"
                "run1\toracle\twithout-deno\tabc\t\t\n",
                encoding="utf-8",
            )
            rows = run_spike.apply_offsets(
                [{"run_id": "run1", "environment": "oracle", "scenario": "without-deno", "video_id": "abc", "status": "ok", "offset_ms": 99.0, "offset_method": "manual_offset_file"}],
                str(path),
            )
        self.assertEqual(rows[0]["offset_ms"], 99.0)

    def test_offsets_template_keeps_old_measurements_and_adds_only_successes(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "offsets.tsv"
            path.write_text(
                "run_id\tenvironment\tscenario\tvideo_id\toffset_ms\tnote\n"
                "oldrun\thome\twith-deno\toldvideo\t77\tđã nghe\n",
                encoding="utf-8",
            )
            rows = [
                {"run_id": "run2", "environment": "home", "scenario": "with-deno", "video_id": "newvideo", "status": "ok"},
                {"run_id": "run2", "environment": "home", "scenario": "with-deno", "video_id": "badvideo", "status": "error"},
            ]
            run_spike.write_offsets_template(rows, path)
            text = path.read_text(encoding="utf-8")
        self.assertIn("oldrun\thome\twith-deno\toldvideo\t77\tđã nghe", text)
        self.assertIn("run2\thome\twith-deno\tnewvideo\t\t", text)
        self.assertNotIn("badvideo", text)

    def test_summary_separates_environment_and_counts_first_block(self):
        rows = [
            {
                "environment": "oracle",
                "scenario": "without-deno",
                "video_id": "a",
                "status": "ok",
                "error_class": "none",
                "total_s": 1.2,
                "track_match": None,
                "downloaded_bytes": 10,
                "format_id": "251",
                "format_language": "en",
                "format_note": "original",
                "attempted": True,
            },
            {
                "environment": "oracle",
                "scenario": "without-deno",
                "video_id": "b",
                "status": "error",
                "error_class": "http_429",
                "total_s": None,
                "track_match": None,
                "downloaded_bytes": 0,
                "format_id": None,
                "format_language": None,
                "format_note": None,
                "attempted": True,
            },
            {
                "environment": "home",
                "scenario": "without-deno",
                "video_id": "c",
                "status": "ok",
                "error_class": "none",
                "total_s": 2,
                "track_match": True,
                "downloaded_bytes": 20,
                "format_id": "140",
                "format_language": "en",
                "format_note": "original",
                "attempted": True,
            },
        ]
        text = run_spike.summarize_rows(rows)
        self.assertIn("## oracle / without-deno", text)
        self.assertIn("## home / without-deno", text)
        oracle_section = text.split("## oracle / without-deno", 1)[1].split("## home / without-deno", 1)[0]
        self.assertIn("video thử thứ gặp chặn: 2", oracle_section)


if __name__ == "__main__":
    unittest.main()
