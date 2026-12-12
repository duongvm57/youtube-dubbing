#!/usr/bin/env python3
"""Regression test cho kết luận tổng thể trong report spike phụ đề."""
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import captions_spike as spike


SCRIPT = Path(__file__).with_name("captions_spike.py").resolve()
CONCLUSION = re.compile(r"^## Kết luận tổng thể\n\n\*\*(PASS|FAIL|INCONCLUSIVE)\*\*", re.MULTILINE)


def write_case(directory, rows, videos=None):
    spike.write_synthetic_case(directory, videos or spike.synthetic_videos(), rows)


def report_for(rows, videos=None):
    with tempfile.TemporaryDirectory(prefix="captions-report-test-") as temp:
        directory = Path(temp) / "data"
        write_case(directory, rows, videos)
        completed = subprocess.run(
            [sys.executable, str(SCRIPT), "summarize", str(directory)],
            capture_output=True,
            text=True,
        )
        if completed.returncode != 0:
            raise AssertionError(f"summarize thoát {completed.returncode}: {completed.stderr}")
        return completed.stdout


def conclusion_of(report):
    match = CONCLUSION.search(report)
    return match.group(1) if match else None


def mark_track_error(row):
    row.update(
        {
            "status": "track_error",
            "error_kind": "0_byte" if row["source"] == "page" else "429",
            "first_cue_latency_ms": "",
            "next_minute_cue_ready": "",
            "seek_timestamp_error_ms": "",
            "text_cue_count": "",
            "segment_count": "",
        }
    )


def low_signed_out_rows():
    rows = spike.synthetic_measurements(14)
    for row in rows:
        if row["auth"] == "signed_out" and row["case_id"] in ("V12", "V13", "V14", "V15"):
            mark_track_error(row)
    return rows


def edge_signed_in_fail_rows():
    rows = spike.synthetic_measurements(14)
    for row in rows:
        if (
            row["browser"] == "edge"
            and row["auth"] == "signed_in"
            and row["case_id"] in ("V12", "V13", "V14")
        ):
            mark_track_error(row)
    return rows


def signed_in_control_miss_rows():
    rows = spike.synthetic_measurements(14)
    for row in rows:
        if row["auth"] == "signed_in" and row["case_id"] == "V15":
            mark_track_error(row)
    return rows


class ReportConclusionTest(unittest.TestCase):
    def assert_conclusion(self, rows, expected, videos=None):
        report = report_for(rows, videos)
        self.assertEqual(conclusion_of(report), expected, report[:1000])
        self.assertLess(
            report.index("## Kết luận tổng thể"),
            report.index("## Ngưỡng signed_in theo browser"),
        )
        return report

    def test_missing_all_signed_out_is_inconclusive(self):
        rows = [row for row in spike.synthetic_measurements(14) if row["auth"] == "signed_in"]
        report = self.assert_conclusion(rows, "INCONCLUSIVE")
        self.assertIn("| chrome | 14/14 | correct_no_track | 0 | PASS |", report)
        self.assertIn("| edge | 14/14 | correct_no_track | 0 | PASS |", report)

    def test_missing_one_metric_in_one_source_is_inconclusive(self):
        rows = spike.synthetic_measurements(14)
        row = next(
            row
            for row in rows
            if row["case_id"] == "V01"
            and row["browser"] == "chrome"
            and row["auth"] == "signed_out"
            and row["source"] == "page"
        )
        row["first_cue_latency_ms"] = ""
        self.assert_conclusion(rows, "INCONCLUSIVE")

    def test_missing_entire_row_is_inconclusive(self):
        rows = [
            row
            for row in spike.synthetic_measurements(14)
            if not (
                row["case_id"] == "V03"
                and row["browser"] == "edge"
                and row["auth"] == "signed_out"
                and row["source"] == "server"
            )
        ]
        self.assert_conclusion(rows, "INCONCLUSIVE")

    def test_low_signed_out_with_wrong_control_does_not_fail(self):
        report = self.assert_conclusion(low_signed_out_rows(), "PASS")
        self.assertIn("| chrome | 11/14 | missed_no_track | 0 |", report)

    def test_signed_in_failure_on_one_browser_fails_overall(self):
        report = self.assert_conclusion(edge_signed_in_fail_rows(), "FAIL")
        self.assertIn("| edge | 11/14 | correct_no_track | 0 | FAIL |", report)

    def test_signed_in_control_miss_fails_overall(self):
        self.assert_conclusion(signed_in_control_miss_rows(), "FAIL")

    def test_missing_required_coverage_is_inconclusive(self):
        self.assert_conclusion(
            spike.synthetic_measurements(14),
            "INCONCLUSIVE",
            videos=spike.missing_required_group_videos(),
        )

    def test_complete_passing_data_passes_overall(self):
        self.assert_conclusion(spike.synthetic_measurements(14), "PASS")


if __name__ == "__main__":
    unittest.main()
