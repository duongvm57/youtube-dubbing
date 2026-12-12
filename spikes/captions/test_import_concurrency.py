#!/usr/bin/env python3
"""Regression test đồng thời cho import-case bằng subprocess thật."""
import csv
import json
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path

SCRIPT = Path(__file__).with_name("captions_spike.py").resolve()


def command(*args):
    return [sys.executable, str(SCRIPT), *(str(arg) for arg in args)]


def launch(*args):
    return subprocess.Popen(command(*args), stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)


def finish(processes):
    results = []
    for process in processes:
        stdout, stderr = process.communicate()
        results.append((process.returncode, stdout, stderr))
    return results


def import_payload(case_id, segment_count=17):
    return {
        "case_id": case_id,
        "browser": "chrome",
        "browser_version": "synthetic-1",
        "auth": "signed_in",
        "sources": {
            "page": {
                "status": "track_error",
                "error_kind": "0_byte",
                "notes": "page synthetic",
            },
            "server": {
                "status": "read",
                "first_cue_latency_ms": 500,
                "next_minute_cue_ready": "yes",
                "seek_timestamp_error_ms": 8,
                "text_cue_count": 42,
                "segment_count": segment_count,
                "notes": "server synthetic",
            },
        },
    }


def write_payload(directory, name, payload):
    path = directory / name
    path.write_text(json.dumps(payload, ensure_ascii=False) + "\n", encoding="utf-8")
    return path


def init_directory(testcase, directory):
    completed = subprocess.run(command("init", directory), capture_output=True, text=True)
    testcase.assertEqual(completed.returncode, 0, completed.stderr)


def measurement_rows(directory):
    with (directory / "measurements.csv").open(encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


class ImportConcurrencyTests(unittest.TestCase):
    def test_eight_parallel_imports_keep_all_cases(self):
        with tempfile.TemporaryDirectory(prefix="captions-import-race-") as temp:
            directory = Path(temp)
            init_directory(self, directory)
            paths = []
            processes = []
            for index in range(1, 9):
                case_id = f"V{index:02d}"
                paths.append(write_payload(directory, f"case-{index}.json", import_payload(case_id)))
            for path in paths:
                processes.append(launch("import-case", directory, path))
            results = finish(processes)
            failures = [stderr for returncode, _, stderr in results if returncode != 0]
            self.assertEqual(failures, [])
            rows = measurement_rows(directory)
            for index in range(1, 9):
                case_id = f"V{index:02d}"
                server = next(
                    row
                    for row in rows
                    if row["case_id"] == case_id
                    and row["browser"] == "chrome"
                    and row["auth"] == "signed_in"
                    and row["source"] == "server"
                )
                self.assertEqual(server["status"], "read", case_id)
                self.assertEqual(server["text_cue_count"], "42", case_id)

    def test_parallel_conflicting_imports_have_exactly_one_winner(self):
        with tempfile.TemporaryDirectory(prefix="captions-import-conflict-") as temp:
            directory = Path(temp)
            init_directory(self, directory)
            first = write_payload(directory, "first.json", import_payload("V01", segment_count=17))
            second = write_payload(directory, "second.json", import_payload("V01", segment_count=18))
            results = finish(
                [
                    launch("import-case", directory, first),
                    launch("import-case", directory, second),
                ]
            )
            returncodes = sorted(result[0] for result in results)
            self.assertEqual(returncodes, [0, 2], results)
            rejected = next(result for result in results if result[0] == 2)
            self.assertIn("không ghi đè", rejected[2])
            server = next(
                row
                for row in measurement_rows(directory)
                if row["case_id"] == "V01"
                and row["browser"] == "chrome"
                and row["auth"] == "signed_in"
                and row["source"] == "server"
            )
            self.assertIn(server["segment_count"], {"17", "18"})

    def test_nested_duplicate_json_key_is_rejected_without_touching_csv(self):
        with tempfile.TemporaryDirectory(prefix="captions-import-duplicate-") as temp:
            directory = Path(temp)
            init_directory(self, directory)
            before = (directory / "measurements.csv").read_bytes()
            duplicate = directory / "duplicate.json"
            duplicate.write_text(
                """{
  "case_id": "V01",
  "browser": "chrome",
  "browser_version": "synthetic-1",
  "auth": "signed_in",
  "sources": {
    "page": {
      "status": "no_track",
      "status": "track_error",
      "error_kind": "0_byte"
    },
    "server": {
      "status": "read",
      "first_cue_latency_ms": 500,
      "next_minute_cue_ready": "yes",
      "seek_timestamp_error_ms": 8,
      "text_cue_count": 42,
      "segment_count": 17
    }
  }
}
""",
                encoding="utf-8",
            )
            completed = subprocess.run(
                command("import-case", directory, duplicate),
                capture_output=True,
                text=True,
            )
            self.assertEqual(completed.returncode, 2)
            self.assertIn("key trùng", completed.stderr)
            self.assertEqual((directory / "measurements.csv").read_bytes(), before)

    def test_parallel_init_is_serialized(self):
        with tempfile.TemporaryDirectory(prefix="captions-init-race-") as temp:
            directory = Path(temp) / "data"
            results = finish([launch("init", directory), launch("init", directory)])
            returncodes = sorted(result[0] for result in results)
            self.assertEqual(returncodes, [0, 2], results)
            with (directory / "videos.csv").open(encoding="utf-8", newline="") as handle:
                videos = list(csv.DictReader(handle))
            measurements = measurement_rows(directory)
            self.assertEqual(len(videos), 15)
            self.assertEqual(len(measurements), 120)

    def test_lock_is_released_when_process_dies(self):
        with tempfile.TemporaryDirectory(prefix="captions-lock-death-") as temp:
            directory = Path(temp)
            init_directory(self, directory)
            sentinel = directory / "locked.sentinel"
            code = (
                "import sys, time\n"
                "sys.dont_write_bytecode = True\n"
                "from pathlib import Path\n"
                f"sys.path.insert(0, {str(SCRIPT.parent)!r})\n"
                "import captions_spike as spike\n"
                "with spike.dataset_lock(Path(sys.argv[1])):\n"
                "    Path(sys.argv[2]).write_text('locked', encoding='utf-8')\n"
                "    time.sleep(60)\n"
            )
            process = subprocess.Popen(
                [sys.executable, "-c", code, str(directory), str(sentinel)],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
            )
            try:
                deadline = time.monotonic() + 5
                while not sentinel.exists():
                    if process.poll() is not None:
                        self.fail(f"tiến trình giữ lock thoát sớm: {process.stderr.read()}")
                    if time.monotonic() > deadline:
                        self.fail("tiến trình không acquire được lock trong 5 giây")
                    time.sleep(0.02)
            finally:
                if process.poll() is None:
                    process.kill()
                process.communicate(timeout=5)
            payload = write_payload(directory, "case.json", import_payload("V01"))
            completed = subprocess.run(
                command("import-case", directory, payload),
                capture_output=True,
                text=True,
                timeout=10,
            )
            self.assertEqual(completed.returncode, 0, completed.stderr)


if __name__ == "__main__":
    unittest.main()
