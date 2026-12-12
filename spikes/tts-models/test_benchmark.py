from __future__ import annotations

import contextlib
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock

sys.path.insert(0, str(Path(__file__).parent))

import benchmark


class StatisticsTest(unittest.TestCase):
    def test_template_requests_only_applicable_local_model_settings(self):
        directory = Path(__file__).parent
        template = json.loads((directory / "matrix.template.json").read_text(encoding="utf-8"))
        for machine in template["machines"]:
            errors = benchmark.validate_config(template, directory, machine)
            self.assertTrue(any("mdx-net-onnx.adapterConfig.modelPath" in e for e in errors))
            self.assertEqual(any("demucs-mlx.adapterConfig.modelDir" in e for e in errors),
                             machine["id"] == "mac-m1-pro")

    def test_separation_requires_valid_first_segment_and_output(self):
        sent = dict(requestId="a", startedAt=1, requestOffsetS=0)
        first = dict(type="first_segment", requestId="a", segmentIndex=0, _receivedAt=2)
        done = dict(type="done", requestId="a", outputDurationS=30.1, segmentCount=2, _receivedAt=3)
        for events in ([done], [first, first, done], [dict(first, requestId="b"), done],
                       [first, dict(done, segmentCount=1)], [first, dict(done, outputDurationS="bad")],
                       [first, dict(done, outputDurationS=float("nan"))]):
            client = Mock()
            client.next_event.side_effect = events
            record, diagnostics = benchmark.collect_separation(client, sent, {}, 1, 2)
            self.assertTrue(record["error"])
            self.assertTrue(diagnostics["errors"])
            self.assertIsNone(record["rtf"])

    def test_failed_run_cannot_set_measured_threshold(self) -> None:
        base = dict(machineId="m", ttsModelId="v", browserLoad=True, simulationValid=True,
                    stallCountMax=0, diagnosticErrorCount=0, errorCount=0, synthetic=False)
        baseline = dict(base, caseType="tts_only", ttfaP95S=1)
        combined = dict(base, caseType="combined", separatorId="s", policyId="p", ttfaP95S=1.8)
        valid = benchmark.compare_combined_to_baseline([baseline, combined])
        self.assertAlmostEqual(valid[0]["ttfaIncreasePct"], 80)
        for index in (0, 1):
            for fault in ({"errorCount": 1}, {"diagnosticErrorCount": 1}, {"simulationValid": False}):
                rows = [baseline.copy(), combined.copy()]
                rows[index].update(fault)
                comparisons = benchmark.compare_combined_to_baseline(rows)
                self.assertIsNone(comparisons[0]["ttfaIncreasePct"])
                self.assertIsNone(benchmark.derive_max_ttfa_increase(comparisons, "p")["selected"]["evidence"])

    def test_percentile_type7(self) -> None:
        self.assertEqual(benchmark.percentile_type7([1], 95), 1)
        self.assertEqual(benchmark.percentile_type7([1, 2, 3, 4], 50), 2.5)
        self.assertAlmostEqual(benchmark.percentile_type7([1, 2, 3, 4], 95), 3.85)
        self.assertIsNone(benchmark.percentile_type7([], 95))

    def test_simulate_stalls_without_stall(self) -> None:
        schedule = [
            {"phraseIndex": 0, "dueS": 2.0},
            {"phraseIndex": 1, "dueS": 4.0},
        ]
        items = [
            {"phraseIndex": 0, "readyOffsetS": 1.0, "error": None},
            {"phraseIndex": 1, "readyOffsetS": 3.5, "error": None},
        ]
        result = benchmark.simulate_stalls(items, schedule)
        self.assertEqual(result["stallCount"], 0)
        self.assertEqual(result["totalStallS"], 0.0)
        self.assertTrue(result["valid"])

    def test_simulate_stalls_accumulates_video_offset(self) -> None:
        schedule = [
            {"phraseIndex": 0, "dueS": 2.0},
            {"phraseIndex": 1, "dueS": 4.0},
        ]
        items = [
            {"phraseIndex": 0, "readyOffsetS": 3.0, "error": None},
            {"phraseIndex": 1, "readyOffsetS": 5.5, "error": None},
        ]
        result = benchmark.simulate_stalls(items, schedule)
        self.assertEqual(result["stallCount"], 2)
        self.assertAlmostEqual(result["totalStallS"], 1.5)
        self.assertAlmostEqual(result["stalls"][0]["durationS"], 1.0)
        self.assertAlmostEqual(result["stalls"][1]["durationS"], 0.5)

    def test_max_ttfa_increase_requires_positive_zero_stall_measurement(self) -> None:
        base = {
            "machineId": "machine",
            "ttsModelId": "model",
            "separatorId": "separator",
            "policyId": "policy",
            "stallCountMax": 0,
            "simulationValid": True,
            "errorCount": 0,
            "diagnosticErrorCount": 0,
            "synthetic": False,
        }
        negative = benchmark.derive_max_ttfa_increase([{**base, "ttfaIncreasePct": -2.0}])
        self.assertEqual(negative["perPolicy"]["policy"]["basis"], "fallback-no-positive-zero-stall-measurement")
        positive = benchmark.derive_max_ttfa_increase([{**base, "ttfaIncreasePct": 7.5, "baselineExact": True}])
        self.assertEqual(positive["perPolicy"]["policy"]["basis"], "measured-zero-stall")
        self.assertEqual(positive["perPolicy"]["policy"]["percent"], 7.5)
        mismatched = benchmark.derive_max_ttfa_increase([{**base, "ttfaIncreasePct": 7.5, "baselineExact": False}])
        self.assertEqual(mismatched["perPolicy"]["policy"]["basis"], "fallback-no-positive-zero-stall-measurement")

    def test_browser_load_filter_splits_cases(self) -> None:
        root = Path(__file__).parent
        config = benchmark.read_json(root / "matrix.synthetic.json")
        cases = benchmark.build_cases(config, "synthetic-machine")
        self.assertEqual(len(benchmark.filter_cases_by_browser_load(cases, "both")), 9)
        self.assertEqual(len(benchmark.filter_cases_by_browser_load(cases, "off")), 3)
        self.assertEqual(len(benchmark.filter_cases_by_browser_load(cases, "on")), 6)

    def test_analyze_rejects_mixed_machines(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            for machine in ("machine-a", "machine-b"):
                directory = root / machine
                directory.mkdir()
                record = {"recordType": "case", "machineId": machine, "errorCount": 0}
                (directory / "measurements.jsonl").write_text(json.dumps(record) + "\n", encoding="utf-8")
            with contextlib.redirect_stderr(io.StringIO()):
                result = benchmark.main(
                    ["analyze", "--input", str(root / "machine-a"), str(root / "machine-b"), "--output", str(root / "out")]
                )
            self.assertEqual(result, 2)


class SyntheticEndToEndTest(unittest.TestCase):
    def test_synthetic_matrix_runs_and_analyzes_offline(self) -> None:
        root = Path(__file__).parent
        config = root / "matrix.synthetic.json"
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary) / "run"
            self.assertEqual(
                benchmark.main(["validate", "--config", str(config), "--machine", "synthetic-machine"]),
                0,
            )
            self.assertEqual(
                benchmark.main(
                    [
                        "run",
                        "--config",
                        str(config),
                        "--machine",
                        "synthetic-machine",
                        "--output",
                        str(output),
                        "--repetitions",
                        "1",
                    ]
                ),
                0,
            )
            measurements = output / "measurements.jsonl"
            self.assertTrue(measurements.exists())
            records = [json.loads(line) for line in measurements.read_text(encoding="utf-8").splitlines()]
            self.assertIn("tts_item", {record["recordType"] for record in records})
            self.assertIn("separation_job", {record["recordType"] for record in records})
            self.assertTrue(all(record.get("synthetic") for record in records if record["recordType"] == "tts_item"))

            self.assertEqual(benchmark.main(["analyze", "--input", str(output)]), 0)
            summary = json.loads((output / "summary.json").read_text(encoding="utf-8"))
            self.assertTrue(summary["tts"])
            self.assertTrue(all(item["errorCount"] == 0 for item in summary["tts"]))
            self.assertTrue(all(item["ttfaP95S"] is not None for item in summary["tts"]))
            self.assertTrue(all(item["queueWaitP95S"] is not None for item in summary["tts"]))
            self.assertTrue(all(item["rtfP50"] is not None for item in summary["tts"]))
            self.assertTrue(all(item["synthetic"] for item in summary["tts"]))
            self.assertTrue(summary["comparisons"])
            self.assertEqual(summary["maxTtfaIncrease"]["unit"], "percent-increase-of-ttfa-p95")
            self.assertIn("perPolicy", summary["maxTtfaIncrease"])
            self.assertTrue(
                all(
                    value["basis"] in {"measured-zero-stall-synthetic-not-baseline", "fallback-no-positive-zero-stall-measurement"}
                    for value in summary["maxTtfaIncrease"]["perPolicy"].values()
                )
            )
            self.assertTrue((output / "summary.md").exists())
            combined_separation = [item for item in summary["separation"] if item["caseType"] == "combined"]
            for tts_model in {item["ttsModelId"] for item in combined_separation}:
                absolute = next(item for item in combined_separation if item["ttsModelId"] == tts_model and item["policyId"] == "tts-absolute")
                parallel = next(item for item in combined_separation if item["ttsModelId"] == tts_model and item["policyId"] == "parallel-limited")
                self.assertGreater(absolute["totalP50S"], parallel["totalP50S"])
            merged_output = Path(temporary) / "merged-analysis"
            self.assertEqual(
                benchmark.main(["analyze", "--input", str(output), str(output), "--output", str(merged_output)]),
                0,
            )
            self.assertTrue((merged_output / "summary.json").exists())

    def test_adapter_load_failure_is_counted_in_summary(self) -> None:
        root = Path(__file__).parent
        config = json.loads((root / "matrix.synthetic.json").read_text(encoding="utf-8"))
        config["repetitions"] = 1
        config["inputs"] = {
            key: str((root / value).resolve()) for key, value in config["inputs"].items()
        }
        config["ttsModels"] = [dict(config["ttsModels"][0])]
        config["ttsModels"][0]["adapterCommand"] = ["python3", "-c", "raise SystemExit(3)"]
        config["separators"][0]["adapterCommand"] = ["python3", str((root / "synthetic_adapter.py").resolve())]
        with tempfile.TemporaryDirectory() as temporary:
            matrix = Path(temporary) / "matrix.failure.json"
            matrix.write_text(json.dumps(config, ensure_ascii=False), encoding="utf-8")
            output = Path(temporary) / "failure-run"
            self.assertEqual(
                benchmark.main(
                    [
                        "run",
                        "--config",
                        str(matrix),
                        "--machine",
                        "synthetic-machine",
                        "--output",
                        str(output),
                    ]
                ),
                0,
            )
            self.assertEqual(benchmark.main(["analyze", "--input", str(output)]), 0)
            summary = json.loads((output / "summary.json").read_text(encoding="utf-8"))
            self.assertTrue(summary["tts"])
            self.assertTrue(all(item["errorCount"] == item["itemCount"] for item in summary["tts"]))
            self.assertTrue(all(item["ttfaP95S"] is None for item in summary["tts"]))


if __name__ == "__main__":
    unittest.main()
