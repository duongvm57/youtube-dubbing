from __future__ import annotations

import contextlib
import io
import json
import sys
import tempfile
import time
import unittest
import wave
from pathlib import Path
from unittest.mock import Mock

sys.path.insert(0, str(Path(__file__).parent))

import benchmark

_UNSET = object()


class TtsEventValidationTest(unittest.TestCase):
    def valid_events(self) -> list[dict]:
        started = time.monotonic() + 1.0
        return [
            {"type": "start", "requestId": "tts-1-0", "_receivedAt": started},
            {"type": "first_audio", "requestId": "tts-1-0", "_receivedAt": started + 0.25},
            {
                "type": "done",
                "requestId": "tts-1-0",
                "audioDurationS": 2.0,
                "audioBytes": 96_000,
                "_receivedAt": started + 1.0,
            },
        ]

    def collect(self, events: list[dict]) -> tuple[dict, dict]:
        client = Mock()
        client.next_event.side_effect = events
        records, diagnostics = benchmark.send_tts_batch(
            client,
            ["xin chào"],
            [{"phraseIndex": 0, "dueS": 0.0}],
            {"repetition": 1},
            0.0,
            1.0,
            False,
        )
        self.assertEqual(len(records), 1)
        return records[0], diagnostics

    def test_overflowing_rtf_invalidates_item(self) -> None:
        events = self.valid_events()
        events[-1]["audioDurationS"] = 5e-324
        record, _ = self.collect(events)
        self.assertTrue(record["error"])
        self.assertIsNone(record["rtf"])
        self.assertIsNone(record["ttfaS"])
        json.dumps(record, allow_nan=False)

    def test_valid_tts_events_produce_finite_metrics(self) -> None:
        record, _diagnostics = self.collect(self.valid_events())
        self.assertIsNone(record["error"])
        self.assertAlmostEqual(record["ttfaS"], 0.25)
        self.assertAlmostEqual(record["processingS"], 1.0)
        self.assertAlmostEqual(record["rtf"], 0.5)
        self.assertEqual(record["audioDurationS"], 2.0)
        self.assertEqual(record["audioBytes"], 96_000)

    def test_tts_events_must_arrive_in_start_first_audio_done_order(self) -> None:
        valid = self.valid_events()
        start, first, done = valid
        for events in (
            [first, start, done],
            [start, done, first],
            [start, first, dict(first), done],
            [start, dict(start), first, done],
        ):
            with self.subTest(events=[event["type"] for event in events]):
                record, _diagnostics = self.collect(events)
                self.assertTrue(record["error"])
                self.assertIsNone(record["ttfaS"])
                self.assertIsNone(record["rtf"])

    def test_tts_event_timestamps_must_be_finite_and_ordered(self) -> None:
        for mutate in (
            lambda events: events[0].update(_receivedAt=float("nan")),
            lambda events: events[1].update(_receivedAt=events[0]["_receivedAt"] - 0.1),
            lambda events: events[2].update(_receivedAt=events[1]["_receivedAt"] - 0.1),
        ):
            events = self.valid_events()
            mutate(events)
            with self.subTest(events=events):
                record, _diagnostics = self.collect(events)
                self.assertTrue(record["error"])
                self.assertIsNone(record["ttfaS"])
                self.assertIsNone(record["rtf"])

    def test_tts_start_timestamp_cannot_precede_request_send(self) -> None:
        events = self.valid_events()
        events[0]["_receivedAt"] = 0.0
        record, _diagnostics = self.collect(events)
        self.assertTrue(record["error"])
        self.assertIsNone(record["queueWaitS"])
        self.assertIsNone(record["ttfaS"])
        self.assertIsNone(record["rtf"])

    def test_tts_cpu_time_must_be_finite_nonnegative_when_present(self) -> None:
        for value in (float("nan"), float("inf"), -0.1, "1", True):
            events = self.valid_events()
            events[-1]["cpuS"] = value
            with self.subTest(cpuS=value):
                record, _diagnostics = self.collect(events)
                self.assertTrue(record["error"])
                self.assertIsNone(record["cpuS"])
                self.assertIsNone(record["rtf"])

    def test_tts_audio_duration_must_be_finite_positive_number(self) -> None:
        for value in (0, -1, float("nan"), float("inf"), "2", True, 10**1000):
            events = self.valid_events()
            events[-1]["audioDurationS"] = value
            with self.subTest(audioDurationS=value):
                record, _diagnostics = self.collect(events)
                self.assertTrue(record["error"])
                self.assertIsNone(record["ttfaS"])
                self.assertIsNone(record["rtf"])
                self.assertIsNone(record["audioDurationS"])

    def test_tts_audio_bytes_must_be_positive_integer_not_bool(self) -> None:
        for value in (0, -1, 1.5, "96000", True, None):
            events = self.valid_events()
            events[-1]["audioBytes"] = value
            with self.subTest(audioBytes=value):
                record, _diagnostics = self.collect(events)
                self.assertTrue(record["error"])
                self.assertIsNone(record["ttfaS"])
                self.assertIsNone(record["rtf"])
                self.assertIsNone(record["audioBytes"])


class AudioFixtureValidationTest(unittest.TestCase):
    def write_wav(self, path: Path, duration_s: float, sample_rate: int, channels: int, sample_width: int = 2) -> None:
        frames = int(duration_s * sample_rate)
        with wave.open(str(path), "wb") as target:
            target.setnchannels(channels)
            target.setsampwidth(sample_width)
            target.setframerate(sample_rate)
            target.writeframes(b"\x01" * frames * channels * sample_width)

    def config_for(
        self,
        wav_path: Path,
        spec=_UNSET,
        separator_rate: int | None = None,
        separator_channels: int | None = None,
    ) -> dict:
        root = Path(__file__).parent
        config = json.loads((root / "matrix.synthetic.json").read_text(encoding="utf-8"))
        config["inputs"] = dict(config["inputs"], audioFixturePath=str(wav_path))
        if spec is not _UNSET:
            if spec is None:
                config["inputs"].pop("audioFixtureSpec", None)
            else:
                config["inputs"]["audioFixtureSpec"] = spec
        adapter_config = dict(config["separators"][0]["adapterConfig"])
        if separator_rate is not None:
            adapter_config["sampleRate"] = separator_rate
        if separator_channels is not None:
            adapter_config["channels"] = separator_channels
        config["separators"][0]["adapterConfig"] = adapter_config
        return config

    def validate(self, config: dict) -> list[str]:
        root = Path(__file__).parent
        return benchmark.validate_config(config, root, config["machines"][0])

    def test_audio_fixture_spec_is_required(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "input.wav"
            self.write_wav(path, 0.25, 48_000, 2)
            config = self.config_for(path, None, 48_000, 2)
            self.assertTrue(any("audioFixtureSpec" in error for error in self.validate(config)))

    def test_audio_fixture_spec_rejects_invalid_duration_rate_or_channels(self) -> None:
        valid = {"durationS": 0.25, "sampleRate": 48_000, "channels": 2}
        invalid_updates = (
            {"durationS": 0},
            {"durationS": float("nan")},
            {"durationS": "0.25"},
            {"sampleRate": 0},
            {"sampleRate": 48_000.0},
            {"sampleRate": True},
            {"channels": 0},
            {"channels": 1.5},
            {"channels": True},
        )
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "input.wav"
            self.write_wav(path, 0.25, 48_000, 2)
            for update in invalid_updates:
                spec = dict(valid, **update)
                with self.subTest(update=update):
                    config = self.config_for(path, spec, 48_000, 2)
                    self.assertTrue(any("audioFixtureSpec" in error for error in self.validate(config)))

    def test_audio_fixture_rejects_shape_not_matching_config(self) -> None:
        spec = {"durationS": 0.25, "sampleRate": 44_100, "channels": 2}
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "input.wav"
            self.write_wav(path, 0.25, 16_000, 1)
            config = self.config_for(path, spec, 44_100, 2)
            errors = self.validate(config)
            self.assertTrue(any("channels" in error for error in errors))
            self.assertTrue(any("sampleRate" in error for error in errors))

    def test_audio_fixture_rejects_pcm8_and_wrong_duration(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "input.wav"
            self.write_wav(path, 0.25, 48_000, 2, sample_width=1)
            spec = {"durationS": 0.5, "sampleRate": 48_000, "channels": 2}
            config = self.config_for(path, spec, 48_000, 2)
            errors = self.validate(config)
            self.assertTrue(any("PCM16" in error for error in errors))
            self.assertTrue(any("duration" in error for error in errors))

    def test_audio_fixture_rejects_partial_frame_inside_data_chunk(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "partial.wav"
            for channels in (1, 2):
                with self.subTest(channels=channels), wave.open(str(path), "wb") as out:
                    out.setparams((channels, 2, 16000, 0, "NONE", ""))
                    out.writeframes(bytes(8000 * channels * 2 + 1))
                spec = dict(durationS=0.5, sampleRate=16000, channels=channels)
                self.assertTrue(benchmark.audio_fixture_errors(path, spec))

    def test_audio_fixture_rejects_truncated_pcm_data(self) -> None:
        spec = {"durationS": 1.0, "sampleRate": 44_100, "channels": 2}
        with tempfile.TemporaryDirectory() as temporary:
            valid_path = Path(temporary) / "valid.wav"
            self.write_wav(valid_path, 1.0, 44_100, 2)
            valid_config = self.config_for(valid_path, spec, 44_100, 2)
            self.assertEqual(self.validate(valid_config), [])
            valid_bytes = valid_path.read_bytes()
            for name, data in (
                ("header-only.wav", valid_bytes[:44]),
                ("missing-one-byte.wav", valid_bytes[:-1]),
            ):
                path = Path(temporary) / name
                path.write_bytes(data)
                with self.subTest(name=name):
                    config = self.config_for(path, spec, 44_100, 2)
                    errors = self.validate(config)
                    self.assertTrue(any("frame cuối" in error for error in errors), errors)

    def test_audio_fixture_uses_configured_sample_rate_without_assuming_mdx_rate(self) -> None:
        spec = {"durationS": 0.25, "sampleRate": 48_000, "channels": 2}
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "input.wav"
            self.write_wav(path, 0.25, 48_000, 2)
            matching = self.config_for(path, spec, 48_000, 2)
            self.assertEqual(self.validate(matching), [])
            mismatched = self.config_for(path, spec, 44_100, 2)
            errors = self.validate(mismatched)
            self.assertTrue(any("sampleRate" in error for error in errors))

    def test_generator_writes_requested_stereo_pcm16_workload(self) -> None:
        from fixtures.make_synthetic_audio import write_fixture

        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "source-10min.wav"
            write_fixture(path, duration_s=0.25, sample_rate=48_000, channels=2)
            with wave.open(str(path), "rb") as source:
                self.assertEqual(source.getnchannels(), 2)
                self.assertEqual(source.getsampwidth(), 2)
                self.assertEqual(source.getframerate(), 48_000)
                self.assertEqual(source.getnframes(), 12_000)

    def test_template_declares_real_workload_shape_as_config(self) -> None:
        root = Path(__file__).parent
        template = json.loads((root / "matrix.template.json").read_text(encoding="utf-8"))
        spec = template["inputs"].get("audioFixtureSpec")
        self.assertIsInstance(spec, dict)
        self.assertEqual(spec.get("durationS"), 600)
        self.assertEqual(spec.get("channels"), 2)
        self.assertIn("sampleRate", spec)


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
        measured = dict(base, ttfaIncreasePct=7.5, baselineExact=True)
        synthetic = dict(measured, ttfaIncreasePct=99, synthetic=True)
        mixed = benchmark.derive_max_ttfa_increase([measured, synthetic], "policy")
        self.assertEqual(mixed["selected"]["percent"], 7.5)
        only_synthetic = benchmark.derive_max_ttfa_increase([synthetic], "policy")
        self.assertIsNone(only_synthetic["selected"]["evidence"])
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
    def test_combined_inherits_separator_label_without_filename_hint(self) -> None:
        root = Path(__file__).parent
        config = benchmark.read_json(root / "matrix.synthetic.json")
        config["warmup"] = False
        case = next(c for c in benchmark.build_cases(config, "synthetic-machine") if c["caseType"] == "combined")
        adapter = """
import json, sys
for line in sys.stdin:
    msg = json.loads(line)
    def emit(kind, **fields):
        print(json.dumps(dict(type=kind, requestId=msg.get('requestId'),
                              synthetic=kind == sys.argv[1], **fields)), flush=True)
    if msg['type'] == 'configure':
        emit('ready')
    elif msg['type'] == 'tts':
        emit('start')
        emit('first_audio')
        emit('done', audioDurationS=1, audioBytes=32000)
    elif msg['type'] == 'separate':
        emit('first_segment', segmentIndex=0)
        emit('done', outputDurationS=1, segmentCount=1)
    elif msg['type'] == 'shutdown':
        break
"""
        case["tts"]["adapterCommand"] = [sys.executable, "-c", adapter, "none"]
        for label in ("none", "ready", "first_segment", "done"):
            with self.subTest(label=label):
                case["separator"]["adapterCommand"] = [sys.executable, "-c", adapter, label]
                output = io.StringIO()
                benchmark.run_case(case, config, root, {"id": "synthetic-machine"}, ["test"], [],
                                   root / "fixtures/synthetic-source.wav", 1, output)
                rows = [json.loads(line) for line in output.getvalue().splitlines()]
                self.assertEqual(rows[-1]["errorCount"], 0)
                self.assertEqual(rows[-1]["synthetic"], label != "none")
                if label == "done":
                    rows[-1]["synthetic"] = False
                self.assertEqual(benchmark.summarize_tts(rows, [])[0]["synthetic"], label != "none")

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
                    value["basis"] == "fallback-no-positive-zero-stall-measurement"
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
            key: str((root / value).resolve()) if isinstance(value, str) else value
            for key, value in config["inputs"].items()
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
