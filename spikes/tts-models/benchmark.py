#!/usr/bin/env python3
"""Repeatable TTS and separation benchmark harness for the model spike.

The runner is model-agnostic. A model is represented by a persistent adapter
process implementing the JSON-lines protocol documented in README.md. The
harness never downloads artifacts and refuses matrix entries without an
explicit adapter command.
"""

from __future__ import annotations

import argparse
import collections
import hashlib
import json
import math
import os
import platform
import queue
import shutil
import statistics
import subprocess
import sys
import threading
import time
import wave
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Iterable

SCHEMA_VERSION = 1
DEFAULT_TTS_TIMEOUT_S = 300.0
DEFAULT_SEPARATION_TIMEOUT_S = 7200.0


class BenchmarkError(Exception):
    pass


class AdapterClient:
    def __init__(self, command: list[str], cwd: Path, name: str) -> None:
        self.name = name
        self.command = command
        self.events: queue.Queue[dict[str, Any]] = queue.Queue()
        self.stderr_lines: collections.deque[str] = collections.deque(maxlen=200)
        self.startedAt = time.monotonic()
        self.process = subprocess.Popen(
            command,
            cwd=cwd,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
            bufsize=1,
        )
        self.stdout_thread = threading.Thread(target=self._read_stdout, daemon=True)
        self.stderr_thread = threading.Thread(target=self._read_stderr, daemon=True)
        self.stdout_thread.start()
        self.stderr_thread.start()

    def _read_stdout(self) -> None:
        assert self.process.stdout is not None
        for line in self.process.stdout:
            try:
                event = json.loads(line)
            except json.JSONDecodeError:
                event = {"type": "adapter_error", "error": f"non-json stdout: {line.rstrip()}"}
            event["_receivedAt"] = time.monotonic()
            self.events.put(event)
        self.events.put({"type": "adapter_exit", "returncode": self.process.poll(), "_receivedAt": time.monotonic()})

    def _read_stderr(self) -> None:
        assert self.process.stderr is not None
        for line in self.process.stderr:
            self.stderr_lines.append(line.rstrip())

    def send(self, message: dict[str, Any]) -> None:
        if self.process.poll() is not None:
            raise BenchmarkError(f"{self.name} exited with code {self.process.returncode}")
        assert self.process.stdin is not None
        self.process.stdin.write(json.dumps(message, ensure_ascii=False, separators=(",", ":")) + "\n")
        self.process.stdin.flush()

    def next_event(self, timeout_s: float) -> dict[str, Any]:
        try:
            return self.events.get(timeout=timeout_s)
        except queue.Empty as exc:
            raise TimeoutError(f"timeout after {timeout_s:.1f}s waiting for {self.name}") from exc

    def close(self) -> None:
        if self.process.stdin is not None and not self.process.stdin.closed:
            try:
                self.process.stdin.close()
            except (BrokenPipeError, OSError):
                pass
        if self.process.poll() is None:
            try:
                self.process.wait(timeout=1.0)
            except subprocess.TimeoutExpired:
                self.process.terminate()
                try:
                    self.process.wait(timeout=1.0)
                except subprocess.TimeoutExpired:
                    self.process.kill()
        if self.process.stdout is not None:
            self.process.stdout.close()
        if self.process.stderr is not None:
            self.process.stderr.close()

    def stderr_tail(self, limit: int = 20) -> str:
        return "\n".join(list(self.stderr_lines)[-limit:])


def utc_now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def read_json(path: Path) -> Any:
    with path.open(encoding="utf-8") as source:
        return json.load(source)


def write_json(path: Path, value: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as target:
        json.dump(value, target, ensure_ascii=False, indent=2)
        target.write("\n")


def write_jsonl_line(target: Any, value: dict[str, Any]) -> None:
    target.write(json.dumps(value, ensure_ascii=False, separators=(",", ":")) + "\n")
    target.flush()


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def resolve_input_path(config_dir: Path, value: str) -> Path:
    path = Path(value)
    if path.is_absolute():
        return path
    candidate = (config_dir / path).resolve()
    if candidate.exists():
        return candidate
    return (Path.cwd() / path).resolve()


def load_config(path: Path) -> dict[str, Any]:
    config = read_json(path)
    if config.get("schemaVersion") != SCHEMA_VERSION:
        raise BenchmarkError(f"schemaVersion phải là {SCHEMA_VERSION}")
    return config


def machine_for(config: dict[str, Any], machine_id: str | None) -> dict[str, Any]:
    machines = config.get("machines", [])
    if not machines:
        raise BenchmarkError("config thiếu machines")
    if machine_id is None:
        if len(machines) != 1:
            raise BenchmarkError("config có nhiều machines; truyền --machine")
        return machines[0]
    for machine in machines:
        if machine.get("id") == machine_id:
            return machine
    raise BenchmarkError(f"không có machine {machine_id!r} trong config")


def threads_for(entry: dict[str, Any], machine_id: str, default: int = 1) -> int:
    by_machine = entry.get("threadsByMachine", {})
    return int(by_machine.get(machine_id, entry.get("threads", default)))


def has_todo_placeholder(value: Any) -> bool:
    return value is None or "todo" in str(value).lower()


def finite_number(value: Any) -> bool:
    return type(value) in (int, float) and abs(value) <= sys.float_info.max


def positive_integer(value: Any) -> bool:
    return type(value) is int and value >= 1


def audio_fixture_spec_errors(spec: Any) -> list[str]:
    if not isinstance(spec, dict):
        return ["inputs.audioFixtureSpec phải là object với durationS, sampleRate và channels"]
    errors: list[str] = []
    duration = spec.get("durationS")
    sample_rate = spec.get("sampleRate")
    channels = spec.get("channels")
    if not finite_number(duration) or duration <= 0:
        errors.append("inputs.audioFixtureSpec.durationS phải là số hữu hạn dương")
    if not positive_integer(sample_rate):
        errors.append("inputs.audioFixtureSpec.sampleRate phải là số nguyên dương")
    if not positive_integer(channels):
        errors.append("inputs.audioFixtureSpec.channels phải là số nguyên dương")
    return errors


def audio_fixture_errors(path: Path, spec: Any) -> list[str]:
    errors = audio_fixture_spec_errors(spec)
    if errors:
        return errors
    duration = spec["durationS"]
    sample_rate = spec["sampleRate"]
    channels = spec["channels"]
    try:
        with wave.open(str(path), "rb") as source:
            actual_channels = source.getnchannels()
            actual_rate = source.getframerate()
            actual_width = source.getsampwidth()
            compression = source.getcomptype()
            actual_frames = source.getnframes()
            actual_duration = actual_frames / float(actual_rate) if actual_rate else 0.0
            final_frame = b""
            if actual_frames:
                source.setpos(actual_frames - 1)
                # getnframes rounds down. Read past the last frame to detect partial PCM.
                final_frame = source.readframes(2)
    except (EOFError, OSError, wave.Error) as exc:
        return errors + [f"inputs.audioFixturePath không phải WAV đọc được: {exc}"]
    if actual_width != 2 or compression != "NONE":
        errors.append("inputs.audioFixturePath phải là WAV PCM16 không nén")
    if actual_channels != channels:
        errors.append(f"inputs.audioFixturePath channels là {actual_channels}, cần {channels}")
    if actual_rate != sample_rate:
        errors.append(f"inputs.audioFixturePath sampleRate là {actual_rate}, cần {sample_rate}")
    frame_size = actual_channels * actual_width
    if len(final_frame) > frame_size:
        errors.append("inputs.audioFixturePath chứa dữ liệu PCM dư không đủ một frame")
    elif actual_frames < 1 or len(final_frame) != frame_size:
        errors.append("inputs.audioFixturePath bị cắt hoặc không đọc đủ frame cuối")
    tolerance_s = 0.5 / float(sample_rate)
    if abs(actual_duration - float(duration)) > tolerance_s:
        errors.append(f"inputs.audioFixturePath duration là {actual_duration:.6f}s, cần {float(duration):.6f}s")
    return errors


def validate_config(config: dict[str, Any], config_dir: Path, machine: dict[str, Any]) -> list[str]:
    errors: list[str] = []
    machine_id = str(machine.get("id"))
    if has_todo_placeholder(machine.get("os")):
        errors.append(f"machine {machine_id}.os phải là OS thực tế khi đo")
    if not isinstance(machine.get("ramBytes"), int) or machine.get("ramBytes", 0) < 1:
        errors.append(f"machine {machine_id}.ramBytes phải là số bytes RAM thực tế")
    inputs = config.get("inputs", {})
    for key in ("phrasesPath", "speechSchedulePath", "audioFixturePath"):
        value = inputs.get(key)
        if not value:
            errors.append(f"inputs.{key} trống")
        elif not resolve_input_path(config_dir, str(value)).exists():
            errors.append(f"inputs.{key} không tồn tại: {value}")

    repetitions = config.get("repetitions")
    if not isinstance(repetitions, int) or repetitions < 1:
        errors.append("repetitions phải là số nguyên >= 1")
    if not config.get("ttsVoiceId"):
        errors.append("ttsVoiceId trống; benchmark phải ghim một giọng chung cho mọi model")

    phrases_path_value = inputs.get("phrasesPath")
    schedule_path_value = inputs.get("speechSchedulePath")
    if phrases_path_value and resolve_input_path(config_dir, str(phrases_path_value)).exists():
        try:
            phrases = load_phrases(resolve_input_path(config_dir, str(phrases_path_value)))
            if len(phrases) != 30:
                errors.append(f"inputs.phrasesPath phải có đúng 30 câu cho spike, hiện có {len(phrases)}")
        except (BenchmarkError, UnicodeDecodeError) as exc:
            errors.append(f"không đọc được phrases: {exc}")
    if schedule_path_value and resolve_input_path(config_dir, str(schedule_path_value)).exists():
        try:
            schedule = load_schedule(resolve_input_path(config_dir, str(schedule_path_value)))
            indices = {entry["phraseIndex"] for entry in schedule}
            expected = set(range(30))
            if indices != expected:
                errors.append(f"inputs.speechSchedulePath phải có đúng phraseIndex 0..29; thiếu {sorted(expected - indices)}, thừa {sorted(indices - expected)}")
        except (BenchmarkError, ValueError, TypeError) as exc:
            errors.append(f"không đọc được speech schedule: {exc}")

    audio_path_value = inputs.get("audioFixturePath")
    audio_spec = inputs.get("audioFixtureSpec")
    spec_errors = audio_fixture_spec_errors(audio_spec)
    errors.extend(spec_errors)
    if not spec_errors and audio_path_value and resolve_input_path(config_dir, str(audio_path_value)).exists():
        errors.extend(audio_fixture_errors(resolve_input_path(config_dir, str(audio_path_value)), audio_spec))
    expected_audio = audio_spec if isinstance(audio_spec, dict) else {}

    for collection in ("ttsModels", "separators"):
        seen: set[str] = set()
        if not config.get(collection):
            errors.append(f"{collection} trống")
        for entry in config.get(collection, []):
            entry_id = str(entry.get("id", ""))
            if not entry_id:
                errors.append(f"{collection} có entry thiếu id")
            elif entry_id in seen:
                errors.append(f"{collection} trùng id {entry_id}")
            seen.add(entry_id)
            if not entry.get("adapterCommand"):
                errors.append(f"{collection}.{entry_id} thiếu adapterCommand; harness không tải hay tự chọn artifact")
            elif not isinstance(entry["adapterCommand"], list):
                errors.append(f"{collection}.{entry_id}.adapterCommand phải là array")
            elif entry["adapterCommand"]:
                executable = str(entry["adapterCommand"][0])
                executable_path = Path(executable)
                if not executable_path.is_absolute():
                    executable_path = config_dir / executable_path
                if shutil.which(executable) is None and not executable_path.exists():
                    errors.append(f"{collection}.{entry_id} executable không tồn tại hoặc không nằm trong PATH: {executable}")
            if not entry.get("artifact"):
                errors.append(f"{collection}.{entry_id} thiếu artifact")
            elif has_todo_placeholder(entry.get("artifact")):
                errors.append(f"{collection}.{entry_id}.artifact còn placeholder; cần exact artifact, revision và hash")
            if not entry.get("license"):
                errors.append(f"{collection}.{entry_id} thiếu license")
            if has_todo_placeholder(entry.get("licenseEvidence")):
                errors.append(f"{collection}.{entry_id}.licenseEvidence còn placeholder hoặc trống")
            adapter_config = entry.get("adapterConfig", {})
            if not isinstance(adapter_config, dict):
                errors.append(f"{collection}.{entry_id}.adapterConfig phải là object")
                continue
            if entry.get("machines") is None or machine_id in entry["machines"]:
                for key, value in adapter_config.items():
                    if value is None or value == "":
                        errors.append(f"{collection}.{entry_id}.adapterConfig.{key} trống")
                if collection == "separators":
                    for key in ("sampleRate", "channels"):
                        value = adapter_config.get(key)
                        if key not in adapter_config and not uses_synthetic_adapter(entry):
                            errors.append(f"{collection}.{entry_id}.adapterConfig.{key} thiếu; cần khai báo theo artifact")
                        elif value is not None and value != "" and not positive_integer(value):
                            errors.append(f"{collection}.{entry_id}.adapterConfig.{key} phải là số nguyên dương")
                        expected = expected_audio.get(key)
                        if positive_integer(value) and positive_integer(expected) and value != expected:
                            errors.append(
                                f"{collection}.{entry_id}.adapterConfig.{key} là {value}, không khớp inputs.audioFixtureSpec.{key} là {expected}"
                            )
            reserved = {"type", "kind", "modelId", "artifact", "threads", "voiceId"} & set(adapter_config)
            if reserved:
                errors.append(f"{collection}.{entry_id}.adapterConfig không được override các key protocol: {sorted(reserved)}")
            by_machine = entry.get("threadsByMachine", {})
            thread_value = by_machine.get(machine_id, entry.get("threads")) if isinstance(by_machine, dict) else entry.get("threads")
            if not isinstance(thread_value, int) or thread_value < 1:
                errors.append(f"{collection}.{entry_id} cần threads hoặc threadsByMachine.{machine_id} là số nguyên >= 1")

    supported_separator = False
    for separator in config.get("separators", []):
        machines = separator.get("machines")
        if machines is None or machine_id in machines:
            supported_separator = True
    if config.get("separators") and not supported_separator:
        errors.append(f"không separator nào hỗ trợ machine {machine_id}")

    policy_ids = set()
    for policy in config.get("policies", []):
        policy_id = policy.get("id")
        policy_type = policy.get("type")
        if policy_id in policy_ids:
            errors.append(f"trùng policy id {policy_id}")
        policy_ids.add(policy_id)
        if policy_type not in {"tts_absolute", "parallel_limited"}:
            errors.append(f"policy {policy_id} có type không hỗ trợ: {policy_type}")
        for kind in ("tts", "separation"):
            key = f"{kind}Threads"
            by_machine_key = f"{kind}ThreadsByMachine"
            by_machine = policy.get(by_machine_key, {})
            machine_override = isinstance(by_machine, dict) and machine_id in by_machine
            present = machine_override or key in policy
            value = by_machine.get(machine_id, policy.get(key)) if isinstance(by_machine, dict) else policy.get(key)
            if present and (not isinstance(value, int) or value < 1):
                errors.append(f"policy {policy_id}.{key} phải là số nguyên >= 1 khi có mặt")
    if not policy_ids:
        errors.append("policies trống")
    return errors


def load_phrases(path: Path) -> list[str]:
    phrases = [line.strip() for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]
    if not phrases:
        raise BenchmarkError(f"không có câu nào trong {path}")
    return phrases


def load_schedule(path: Path) -> list[dict[str, Any]]:
    value = read_json(path)
    entries = value.get("entries") if isinstance(value, dict) else value
    if not isinstance(entries, list) or not entries:
        raise BenchmarkError(f"schedule {path} phải là list hoặc có entries")
    normalized = []
    for index, entry in enumerate(entries):
        if "dueS" not in entry:
            raise BenchmarkError(f"schedule entry {index} thiếu dueS")
        normalized.append({"phraseIndex": int(entry.get("phraseIndex", index)), "dueS": float(entry["dueS"])})
    return sorted(normalized, key=lambda item: item["dueS"])


def uses_synthetic_adapter(entry: dict[str, Any]) -> bool:
    return "synthetic_adapter.py" in " ".join(map(str, entry.get("adapterCommand") or []))


def policy_threads(policy: dict[str, Any] | None, kind: str, machine_id: str, default: int) -> int:
    if not policy:
        return default
    key = f"{kind}Threads"
    by_machine_key = f"{kind}ThreadsByMachine"
    by_machine = policy.get(by_machine_key, {})
    value = by_machine.get(machine_id, policy.get(key, default)) if isinstance(by_machine, dict) else policy.get(key, default)
    return int(value)


def adapter_config(
    entry: dict[str, Any], machine_id: str, kind: str, policy: dict[str, Any] | None = None, voice_id: str | None = None
) -> dict[str, Any]:
    threads = policy_threads(policy, kind, machine_id, threads_for(entry, machine_id))
    message = {
        "type": "configure",
        "kind": kind,
        "modelId": entry.get("id"),
        "artifact": entry.get("artifact"),
        "threads": threads,
    }
    if voice_id is not None:
        message["voiceId"] = voice_id
    message.update(entry.get("adapterConfig", {}))
    message["threads"] = threads
    return message


def configure_adapter(client: AdapterClient, message: dict[str, Any], timeout_s: float = 120.0) -> dict[str, Any]:
    started = client.startedAt
    client.send(message)
    while True:
        event = client.next_event(timeout_s)
        if event.get("type") == "ready":
            return {
                "wallLoadS": event["_receivedAt"] - started,
                "adapterLoadS": event.get("loadS"),
                "peakRssBytes": event.get("peakRssBytes"),
                "synthetic": bool(event.get("synthetic")),
            }
        if event.get("type") in {"error", "adapter_error", "adapter_exit"}:
            raise BenchmarkError(f"{client.name} failed while loading: {event}; stderr: {client.stderr_tail()}")


def case_base(machine: dict[str, Any], case: dict[str, Any], repetition: int) -> dict[str, Any]:
    return {
        "schemaVersion": SCHEMA_VERSION,
        "machineId": machine.get("id"),
        "caseType": case["caseType"],
        "policyId": case.get("policy", {}).get("id"),
        "ttsModelId": case.get("tts", {}).get("id"),
        "separatorId": case.get("separator", {}).get("id"),
        "browserLoad": bool(case.get("browserLoad")),
        "repetition": repetition,
    }


def send_tts_batch(
    client: AdapterClient,
    phrases: list[str],
    schedule: list[dict[str, Any]],
    base: dict[str, Any],
    case_start: float,
    timeout_s: float,
    warmup: bool,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    sends: dict[str, dict[str, Any]] = {}
    start_events: dict[str, dict[str, Any]] = {}
    first_events: dict[str, dict[str, Any]] = {}
    done_events: dict[str, dict[str, Any]] = {}
    errors: list[str] = []

    if warmup:
        warmup_id = "warmup-0"
        client.send({"type": "tts", "requestId": warmup_id, "text": phrases[0]})
        warmup_deadline = time.monotonic() + timeout_s
        warmup_done = False
        while not warmup_done and time.monotonic() < warmup_deadline:
            try:
                event = client.next_event(max(0.1, warmup_deadline - time.monotonic()))
            except TimeoutError:
                errors.append("timeout waiting for warmup")
                break
            if event.get("requestId") != warmup_id:
                continue
            if event.get("type") == "done":
                warmup_done = True
            elif event.get("type") == "error":
                errors.append(f"warmup failed: {event.get('error', 'adapter error')}")
                warmup_done = True
        if not warmup_done and not any(error.startswith("timeout waiting for warmup") for error in errors):
            errors.append("timeout waiting for warmup")

    queue_origin = time.monotonic()

    def send_one(request_id: str, phrase_index: int, text: str) -> None:
        started = time.monotonic()
        client.send({"type": "tts", "requestId": request_id, "text": text})
        sends[request_id] = {
            "phraseIndex": phrase_index,
            "chars": len(text),
            "requestOffsetS": started - queue_origin,
            "startedAt": started,
        }

    for index, phrase in enumerate(phrases):
        due = next((item["dueS"] for item in schedule if item["phraseIndex"] == index), None)
        request_id = f"tts-{base['repetition']}-{index}"
        send_one(request_id, index, phrase)
        sends[request_id]["dueS"] = due

    pending = set(sends)
    event_sequences = {request_id: [] for request_id in sends}
    deadline = time.monotonic() + timeout_s
    timed_out = False
    while pending and not timed_out and time.monotonic() < deadline:
        try:
            event = client.next_event(max(0.1, deadline - time.monotonic()))
        except TimeoutError:
            timed_out = True
            break
        event_type = event.get("type")
        request_id = str(event.get("requestId")) if event.get("requestId") is not None else None
        if event_type in {"start", "first_audio", "done", "error"} and request_id in event_sequences:
            event_sequences[request_id].append(event_type)
        if event_type == "start" and request_id in pending:
            start_events[request_id] = event
        elif event_type == "first_audio" and request_id in pending:
            first_events[request_id] = event
        elif event_type == "done" and request_id in pending:
            done_events[request_id] = event
            pending.remove(request_id)
        elif event_type == "error" and request_id in pending:
            errors.append(str(event.get("error", "adapter error")))
            done_events[request_id] = event
            pending.remove(request_id)
        elif event_type in {"adapter_error", "adapter_exit"}:
            errors.append(str(event.get("error", f"adapter exited: {event.get('returncode')}")))
            break

    for request_id in sorted(pending):
        reason = "timeout waiting for" if timed_out or time.monotonic() >= deadline else "adapter stopped before"
        errors.append(f"{reason} {request_id}")

    records: list[dict[str, Any]] = []
    peaks: list[int] = []
    for request_id, send in sends.items():
        first = first_events.get(request_id)
        start_event = start_events.get(request_id)
        done = done_events.get(request_id)
        error = None
        if done is None:
            error = f"missing done event for {request_id}"
        elif done.get("type") == "error":
            error = str(done.get("error", "adapter error"))
        elif start_event is None:
            error = f"missing start event for {request_id}"
        audio_duration = done.get("audioDurationS") if done else None
        audio_bytes = done.get("audioBytes") if done else None
        cpu_s = done.get("cpuS") if done else None
        if error is None:
            if event_sequences[request_id] != ["start", "first_audio", "done"]:
                error = f"invalid TTS event order for {request_id}"
            elif start_event is None or first is None:
                error = f"missing TTS lifecycle event for {request_id}"
            elif not all(finite_number(event.get("_receivedAt")) for event in (start_event, first, done)):
                error = f"invalid TTS event timestamp for {request_id}"
            elif not (send["startedAt"] <= start_event["_receivedAt"] <= first["_receivedAt"] <= done["_receivedAt"]):
                error = f"out-of-order TTS event timestamp for {request_id}"
            elif not finite_number(audio_duration) or audio_duration <= 0:
                error = f"invalid audioDurationS for {request_id}"
            elif type(audio_bytes) is not int or audio_bytes < 1:
                error = f"invalid audioBytes for {request_id}"
            elif cpu_s is not None and (not finite_number(cpu_s) or cpu_s < 0):
                error = f"invalid cpuS for {request_id}"
        if error is None:
            processing_s = done["_receivedAt"] - start_event["_receivedAt"]
            total_s = done["_receivedAt"] - send["startedAt"]
            ttfa_s = first["_receivedAt"] - start_event["_receivedAt"]
            end_to_end_first_audio_s = first["_receivedAt"] - send["startedAt"]
            queue_wait_s = start_event["_receivedAt"] - send["startedAt"]
            ready_offset_s = done["_receivedAt"] - queue_origin
            rtf = processing_s / float(audio_duration)
            if not math.isfinite(rtf):
                error = f"non-finite RTF for {request_id}"
        if error is not None:
            processing_s = total_s = ttfa_s = end_to_end_first_audio_s = queue_wait_s = ready_offset_s = rtf = None
            audio_duration = None
            audio_bytes = None
            cpu_s = None
        if done and isinstance(done.get("peakRssBytes"), int):
            peaks.append(int(done["peakRssBytes"]))
        records.append(
            {
                **base,
                "recordType": "tts_item",
                "phraseIndex": send["phraseIndex"],
                "chars": send["chars"],
                "dueS": send.get("dueS"),
                "requestOffsetS": send["requestOffsetS"],
                "queueWaitS": queue_wait_s,
                "ttfaS": ttfa_s,
                "endToEndFirstAudioS": end_to_end_first_audio_s,
                "processingS": processing_s,
                "totalS": total_s,
                "readyOffsetS": ready_offset_s,
                "audioDurationS": audio_duration,
                "audioBytes": audio_bytes,
                "cpuS": cpu_s,
                "rtf": rtf,
                "error": error,
                "synthetic": any(e.get("synthetic") for e in (start_event, first, done) if e),
            }
        )
    diagnostics = {"errors": errors, "peakRssBytes": max(peaks) if peaks else None}
    return records, diagnostics

def send_separation(client: AdapterClient, audio_path: Path, request_id: str, case_start: float) -> dict[str, Any]:
    started = time.monotonic()
    client.send({"type": "separate", "requestId": request_id, "inputPath": str(audio_path), "segmentS": 30})
    return {"startedAt": started, "requestOffsetS": started - case_start, "requestId": request_id}


def collect_separation(
    client: AdapterClient,
    sent: dict[str, Any],
    base: dict[str, Any],
    case_start: float,
    timeout_s: float,
) -> tuple[dict[str, Any], dict[str, Any]]:
    first_segment = None
    done = None
    errors: list[str] = []
    deadline = time.monotonic() + timeout_s
    while done is None and time.monotonic() < deadline:
        try:
            event = client.next_event(max(0.1, deadline - time.monotonic()))
        except TimeoutError:
            break
        event_type = event.get("type")
        if event_type in {"first_segment", "done", "error"} and event.get("requestId") != sent["requestId"]:
            errors.append("separation event with wrong requestId")
            break
        if event.get("requestId") not in {sent["requestId"], None}:
            continue
        if event_type == "first_segment":
            if first_segment is not None or event.get("segmentIndex") != 0:
                errors.append("duplicate or invalid first_segment")
                break
            first_segment = event
        elif event_type == "done":
            done = event
        elif event_type == "error":
            done = event
        elif event_type in {"adapter_error", "adapter_exit"}:
            errors.append(str(event.get("error", f"adapter exited: {event.get('returncode')}")))
            break
    output_duration = done.get("outputDurationS") if done else None
    count = done.get("segmentCount") if done else None
    error = errors[0] if errors else None
    if not errors and done is None:
        error = f"timeout waiting for {sent['requestId']}"
    elif done and done.get("type") == "error":
        error = str(done.get("error", "adapter error"))
    elif done and first_segment is None:
        error = "missing first_segment"
    elif done and (not finite_number(output_duration) or output_duration <= 0):
        error = "invalid outputDurationS"
    elif done and (type(count) is not int or count != math.ceil(output_duration / 30)):
        error = "invalid segmentCount"
    if error and not errors:
        errors.append(error)
    total_s = (done["_receivedAt"] - sent["startedAt"]) if done and "_receivedAt" in done else None
    if error:
        output_duration = None
    record = {
        **base,
        "recordType": "separation_job",
        "requestOffsetS": sent["requestOffsetS"],
        "timeToFirstSegmentS": (first_segment["_receivedAt"] - sent["startedAt"]) if first_segment else None,
        "firstSegmentOffsetS": (first_segment["_receivedAt"] - case_start) if first_segment else None,
        "totalS": total_s,
        "outputDurationS": output_duration,
        "rtf": (total_s / float(output_duration)) if total_s is not None and output_duration else None,
        "segmentCount": count if not error else None,
        "cpuS": done.get("cpuS") if done else None,
        "error": error,
        "synthetic": any(e.get("synthetic") for e in (first_segment, done) if e),
    }
    diagnostics = {"errors": errors, "peakRssBytes": done.get("peakRssBytes") if done else None}
    return record, diagnostics


def build_cases(config: dict[str, Any], machine_id: str) -> list[dict[str, Any]]:
    cases: list[dict[str, Any]] = []
    for tts in config.get("ttsModels", []):
        cases.append({"caseType": "tts_only", "tts": tts, "browserLoad": False})
        if config.get("includeBrowserBaseline", True):
            cases.append({"caseType": "tts_only", "tts": tts, "browserLoad": True})
    separators = []
    for separator in config.get("separators", []):
        machines = separator.get("machines")
        if machines is None or machine_id in machines:
            separators.append(separator)
            cases.append({"caseType": "separation_only", "separator": separator, "browserLoad": False})
    browser_load = bool(config.get("browserLoadForCombined", True))
    for tts in config.get("ttsModels", []):
        for separator in separators:
            for policy in config.get("policies", []):
                cases.append(
                    {
                        "caseType": "combined",
                        "tts": tts,
                        "separator": separator,
                        "policy": policy,
                        "browserLoad": browser_load,
                    }
                )
    return cases


def filter_cases_by_browser_load(cases: list[dict[str, Any]], mode: str) -> list[dict[str, Any]]:
    if mode == "both":
        return cases
    if mode == "off":
        return [case for case in cases if not case.get("browserLoad")]
    if mode == "on":
        return [case for case in cases if case.get("browserLoad")]
    raise BenchmarkError(f"browser load filter không hỗ trợ: {mode}")


def case_timeout(config: dict[str, Any], key: str, default: float) -> float:
    return float(config.get("timeouts", {}).get(key, default))


def run_case(
    case: dict[str, Any],
    config: dict[str, Any],
    config_dir: Path,
    machine: dict[str, Any],
    phrases: list[str],
    schedule: list[dict[str, Any]],
    audio_path: Path,
    repetition: int,
    output: Any,
) -> None:
    machine_id = str(machine.get("id"))
    base = case_base(machine, case, repetition)
    case_start = time.monotonic()
    clients: list[AdapterClient] = []
    case_errors: list[str] = []
    tts_records_written = False
    separation_record_written = False
    tts_load = None
    separation_load = None
    records = []
    separation_record = None
    tts_peak = None
    separation_peak = None
    try:
        if case["caseType"] in {"tts_only", "combined"}:
            tts_client = AdapterClient(case["tts"]["adapterCommand"], config_dir, f"tts:{case['tts']['id']}")
            clients.append(tts_client)
            tts_load = configure_adapter(tts_client, adapter_config(case["tts"], machine_id, "tts", case.get("policy"), config.get("ttsVoiceId")))
        if case["caseType"] in {"separation_only", "combined"}:
            separation_client = AdapterClient(
                case["separator"]["adapterCommand"], config_dir, f"separation:{case['separator']['id']}"
            )
            clients.append(separation_client)
            separation_load = configure_adapter(separation_client, adapter_config(case["separator"], machine_id, "separation", case.get("policy")))

        if case["caseType"] == "tts_only":
            records, diagnostics = send_tts_batch(
                clients[0],
                phrases,
                schedule,
                base,
                case_start,
                case_timeout(config, "ttsCaseS", DEFAULT_TTS_TIMEOUT_S),
                warmup=bool(config.get("warmup", True)),
            )
            case_errors.extend(diagnostics["errors"])
            tts_peak = diagnostics["peakRssBytes"]
            for record in records:
                write_jsonl_line(output, record)
            tts_records_written = True

        elif case["caseType"] == "separation_only":
            sent = send_separation(clients[0], audio_path, f"sep-{repetition}", case_start)
            separation_record, diagnostics = collect_separation(
                clients[0], sent, base, case_start, case_timeout(config, "separationCaseS", DEFAULT_SEPARATION_TIMEOUT_S)
            )
            case_errors.extend(diagnostics["errors"])
            separation_peak = diagnostics["peakRssBytes"]
            write_jsonl_line(output, separation_record)
            separation_record_written = True

        elif case["caseType"] == "combined":
            tts_client = clients[0]
            separation_client = clients[1]
            policy_type = case.get("policy", {}).get("type")
            if policy_type == "tts_absolute":
                separation_client.send({"type": "control", "command": "pause"})
            sent = send_separation(separation_client, audio_path, f"sep-combined-{repetition}", case_start)
            try:
                records, diagnostics = send_tts_batch(
                    tts_client,
                    phrases,
                    schedule,
                    base,
                    case_start,
                    case_timeout(config, "ttsCaseS", DEFAULT_TTS_TIMEOUT_S),
                    warmup=bool(config.get("warmup", True)),
                )
                case_errors.extend(diagnostics["errors"])
                tts_peak = diagnostics["peakRssBytes"]
            finally:
                if policy_type == "tts_absolute":
                    try:
                        separation_client.send({"type": "control", "command": "resume"})
                    except BenchmarkError as exc:
                        case_errors.append(str(exc))
            for record in records:
                write_jsonl_line(output, record)
            tts_records_written = True
            separation_record, separation_diagnostics = collect_separation(
                separation_client,
                sent,
                base,
                case_start,
                case_timeout(config, "separationCaseS", DEFAULT_SEPARATION_TIMEOUT_S),
            )
            case_errors.extend(separation_diagnostics["errors"])
            separation_peak = separation_diagnostics["peakRssBytes"]
            write_jsonl_line(output, separation_record)
            separation_record_written = True
    except (BenchmarkError, TimeoutError) as exc:
        case_errors.append(str(exc))
        if case["caseType"] in {"tts_only", "combined"} and not tts_records_written:
            for index, phrase in enumerate(phrases):
                due = next((item["dueS"] for item in schedule if item["phraseIndex"] == index), None)
                write_jsonl_line(
                    output,
                    {
                        **base,
                        "recordType": "tts_item",
                        "phraseIndex": index,
                        "chars": len(phrase),
                        "dueS": due,
                        "requestOffsetS": None,
                        "queueWaitS": None,
                        "ttfaS": None,
                        "endToEndFirstAudioS": None,
                        "processingS": None,
                        "totalS": None,
                        "readyOffsetS": None,
                        "audioDurationS": None,
                        "audioBytes": None,
                        "cpuS": None,
                        "rtf": None,
                        "error": str(exc),
                        "synthetic": uses_synthetic_adapter(case.get("tts", {})),
                    },
                )
        if case["caseType"] in {"separation_only", "combined"} and not separation_record_written:
            write_jsonl_line(
                output,
                {
                    **base,
                    "recordType": "separation_job",
                    "requestOffsetS": None,
                    "timeToFirstSegmentS": None,
                    "firstSegmentOffsetS": None,
                    "totalS": None,
                    "outputDurationS": None,
                    "rtf": None,
                    "segmentCount": None,
                    "cpuS": None,
                    "error": str(exc),
                    "synthetic": uses_synthetic_adapter(case.get("separator", {})),
                },
            )
    finally:
        for client in clients:
            client.close()

    write_jsonl_line(
        output,
        {
            **base,
            "recordType": "case",
            "ttsLoadS": tts_load.get("wallLoadS") if tts_load else None,
            "separationLoadS": separation_load.get("wallLoadS") if separation_load else None,
            "ttsAdapterLoadS": tts_load.get("adapterLoadS") if tts_load else None,
            "separationAdapterLoadS": separation_load.get("adapterLoadS") if separation_load else None,
            "ttsPeakRssBytes": max(filter(None, [tts_peak, tts_load.get("peakRssBytes") if tts_load else None]), default=None),
            "separationPeakRssBytes": max(
                filter(None, [separation_peak, separation_load.get("peakRssBytes") if separation_load else None]), default=None
            ),
            "errors": case_errors,
            "errorCount": len(case_errors),
            "caseDurationS": time.monotonic() - case_start,
            "synthetic": any(r.get("synthetic") for r in (tts_load, separation_load, separation_record) if r)
            or any(r.get("synthetic") for r in records)
            or uses_synthetic_adapter(case.get("tts", {}))
            or uses_synthetic_adapter(case.get("separator", {})),
        },
    )


def environment_manifest(config: dict[str, Any], machine: dict[str, Any], config_path: Path) -> dict[str, Any]:
    entries = list(config.get("ttsModels", [])) + list(config.get("separators", []))
    uses_synthetic = any(uses_synthetic_adapter(entry) for entry in entries)
    load_average = None
    if hasattr(os, "getloadavg"):
        try:
            load_average = list(os.getloadavg())
        except OSError:
            load_average = None
    return {
        "schemaVersion": SCHEMA_VERSION,
        "createdAt": utc_now_iso(),
        "configPath": str(config_path),
        "machine": machine,
        "python": sys.version.split()[0],
        "platform": platform.platform(),
        "processor": platform.processor() or None,
        "cpuCount": os.cpu_count(),
        "loadAverageAtStart": load_average,
        "repetitions": config.get("repetitions"),
        "warmup": bool(config.get("warmup", True)),
        "ttsVoiceId": config.get("ttsVoiceId"),
        "includeBrowserBaseline": config.get("includeBrowserBaseline"),
        "browserLoadForCombined": config.get("browserLoadForCombined"),
        "browserLoadFilter": config.get("browserLoadFilter"),
        "inputs": config.get("inputs"),
        "ttsModels": config.get("ttsModels"),
        "separators": config.get("separators"),
        "policies": config.get("policies"),
        "notes": config.get("notes"),
        "resultKind": "synthetic" if uses_synthetic else "adapter-provided",
        "important": "kết quả synthetic chỉ kiểm chứng harness; không phải baseline model thật" if uses_synthetic else "kiểm tra artifact, license evidence và adapter output trước khi dùng làm baseline",
    }


def command_validate(args: argparse.Namespace) -> int:
    config_path = Path(args.config).resolve()
    config = load_config(config_path)
    machine = machine_for(config, args.machine)
    errors = validate_config(config, config_path.parent, machine)
    if errors:
        for error in errors:
            print(f"ERROR: {error}", file=sys.stderr)
        return 1
    print(f"OK: {config_path} cho machine {machine.get('id')}")
    return 0


def command_run(args: argparse.Namespace) -> int:
    config_path = Path(args.config).resolve()
    config = load_config(config_path)
    machine = machine_for(config, args.machine)
    errors = validate_config(config, config_path.parent, machine)
    if errors:
        for error in errors:
            print(f"ERROR: {error}", file=sys.stderr)
        return 2
    config = dict(config)
    config["browserLoadFilter"] = args.browser_load
    if args.repetitions is not None:
        config["repetitions"] = args.repetitions
    phrases = load_phrases(resolve_input_path(config_path.parent, config["inputs"]["phrasesPath"]))
    schedule = load_schedule(resolve_input_path(config_path.parent, config["inputs"]["speechSchedulePath"]))
    audio_path = resolve_input_path(config_path.parent, config["inputs"]["audioFixturePath"])
    output_dir = Path(args.output).resolve()
    output_dir.mkdir(parents=True, exist_ok=True)
    measurements_path = output_dir / "measurements.jsonl"
    manifest = environment_manifest(config, machine, config_path)
    write_json(output_dir / "run-manifest.json", manifest)
    write_json(output_dir / "input-schedule.json", {"schemaVersion": SCHEMA_VERSION, "entries": schedule})
    (output_dir / "input-phrases.txt").write_text("\n".join(phrases) + "\n", encoding="utf-8")

    cases = build_cases(config, str(machine.get("id")))
    cases = filter_cases_by_browser_load(cases, args.browser_load)
    if not cases:
        raise BenchmarkError(f"không case nào khớp --browser-load {args.browser_load}")
    repetitions = int(config.get("repetitions", 5))
    started = time.monotonic()
    with measurements_path.open("w", encoding="utf-8") as output:
        for repetition in range(1, repetitions + 1):
            offset = (repetition - 1) % len(cases)
            ordered_cases = cases[offset:] + cases[:offset]
            for case in ordered_cases:
                run_case(case, config, config_path.parent, machine, phrases, schedule, audio_path, repetition, output)
    elapsed_s = time.monotonic() - started
    (output_dir / "input-audio.sha256").write_text(sha256_file(audio_path) + "  " + str(audio_path) + "\n", encoding="utf-8")
    summary = {"measurements": str(measurements_path), "cases": len(cases), "repetitions": repetitions, "elapsedS": elapsed_s}
    write_json(output_dir / "run-complete.json", summary)
    print(json.dumps(summary, ensure_ascii=False))
    return 0


def percentile_type7(values: Iterable[float], percentile: float) -> float | None:
    ordered = sorted(float(value) for value in values if value is not None)
    if not ordered:
        return None
    if len(ordered) == 1:
        return ordered[0]
    position = (len(ordered) - 1) * percentile / 100.0
    lower = int(position)
    upper = min(lower + 1, len(ordered) - 1)
    fraction = position - lower
    return ordered[lower] + (ordered[upper] - ordered[lower]) * fraction


def median(values: Iterable[float]) -> float | None:
    clean = [float(value) for value in values if value is not None]
    return statistics.median(clean) if clean else None


def value_range(values: Iterable[float]) -> list[float] | None:
    clean = [float(value) for value in values if value is not None]
    if not clean:
        return None
    return [min(clean), max(clean)]


def simulate_stalls(items: list[dict[str, Any]], schedule: list[dict[str, Any]]) -> dict[str, Any]:
    by_index = {int(item["phraseIndex"]): item for item in items if item.get("phraseIndex") is not None}
    offset_s = 0.0
    stalls: list[dict[str, float]] = []
    missing: list[int] = []
    error_count = 0
    for entry in sorted(schedule, key=lambda item: item["dueS"]):
        index = int(entry["phraseIndex"])
        item = by_index.get(index)
        if item is None:
            missing.append(index)
            continue
        if item.get("error") or item.get("readyOffsetS") is None:
            error_count += 1
            continue
        due_wall_s = float(entry["dueS"]) + offset_s
        ready_s = float(item["readyOffsetS"])
        if ready_s > due_wall_s:
            stall_s = ready_s - due_wall_s
            stalls.append({"phraseIndex": index, "startS": due_wall_s, "durationS": stall_s})
            offset_s += stall_s
    return {
        "stallCount": len(stalls),
        "totalStallS": sum(item["durationS"] for item in stalls),
        "maxStallS": max((item["durationS"] for item in stalls), default=0.0),
        "missingCount": len(missing),
        "errorCount": error_count,
        "valid": not missing and error_count == 0,
        "stalls": stalls,
    }


def read_records(path: Path) -> list[dict[str, Any]]:
    measurements = path / "measurements.jsonl" if path.is_dir() else path
    records = []
    with measurements.open(encoding="utf-8") as source:
        for line in source:
            if line.strip():
                records.append(json.loads(line))
    return records


def group_key(record: dict[str, Any]) -> tuple[Any, ...]:
    return (
        record.get("machineId"),
        record.get("caseType"),
        record.get("ttsModelId"),
        record.get("separatorId"),
        record.get("policyId"),
        record.get("browserLoad"),
    )


def summarize_tts(records: list[dict[str, Any]], schedule: list[dict[str, Any]]) -> list[dict[str, Any]]:
    synthetic_groups = {group_key(record) for record in records if record.get("synthetic")}
    groups: dict[tuple[Any, ...], list[dict[str, Any]]] = {}
    case_records: dict[tuple[Any, ...], list[dict[str, Any]]] = {}
    for record in records:
        if record.get("recordType") == "tts_item":
            groups.setdefault(group_key(record), []).append(record)
        elif record.get("recordType") == "case" and record.get("ttsModelId"):
            case_records.setdefault(group_key(record), []).append(record)

    summaries = []
    for key, items in sorted(groups.items(), key=lambda pair: tuple(str(part) for part in pair[0])):
        machine_id, case_type, tts_model, separator, policy, browser_load = key
        by_repetition: dict[int, list[dict[str, Any]]] = {}
        for item in items:
            by_repetition.setdefault(int(item["repetition"]), []).append(item)
        simulations = {rep: simulate_stalls(rep_items, schedule) for rep, rep_items in by_repetition.items()}
        cases = case_records.get(key, [])
        valid = [item for item in items if not item.get("error")]
        cpu_ratios = [
            item["cpuS"] / item["processingS"]
            for item in valid
            if item.get("cpuS") is not None and item.get("processingS")
        ]
        summaries.append(
            {
                "machineId": machine_id,
                "caseType": case_type,
                "ttsModelId": tts_model,
                "separatorId": separator,
                "policyId": policy,
                "browserLoad": browser_load,
                "synthetic": key in synthetic_groups,
                "itemCount": len(items),
                "errorCount": sum(1 for item in items if item.get("error")),
                "diagnosticErrorCount": sum(int(case.get("errorCount") or 0) for case in cases),
                "ttfaP50S": percentile_type7((item.get("ttfaS") for item in valid), 50),
                "ttfaP95S": percentile_type7((item.get("ttfaS") for item in valid), 95),
                "ttfaRangeS": value_range((item.get("ttfaS") for item in valid)),
                "queueWaitP50S": percentile_type7((item.get("queueWaitS") for item in valid), 50),
                "queueWaitP95S": percentile_type7((item.get("queueWaitS") for item in valid), 95),
                "endToEndFirstAudioP50S": percentile_type7((item.get("endToEndFirstAudioS") for item in valid), 50),
                "endToEndFirstAudioP95S": percentile_type7((item.get("endToEndFirstAudioS") for item in valid), 95),
                "rtfP50": percentile_type7((item.get("rtf") for item in valid), 50),
                "rtfP95": percentile_type7((item.get("rtf") for item in valid), 95),
                "rtfRange": value_range((item.get("rtf") for item in valid)),
                "cpuP50S": percentile_type7((item.get("cpuS") for item in valid), 50),
                "cpuToWallRatioP50": percentile_type7(cpu_ratios, 50),
                "ttsLoadMedianS": median(case.get("ttsLoadS") for case in cases),
                "ttsLoadRangeS": value_range((case.get("ttsLoadS") for case in cases)),
                "ttsPeakRssBytes": max((case.get("ttsPeakRssBytes") or 0 for case in cases), default=0) or None,
                "stallCountMax": max((simulation["stallCount"] for simulation in simulations.values()), default=None),
                "stallTotalP95S": percentile_type7((simulation["totalStallS"] for simulation in simulations.values()), 95),
                "stallTotalRangeS": value_range((simulation["totalStallS"] for simulation in simulations.values())),
                "simulationValid": all(simulation["valid"] for simulation in simulations.values()) if simulations else False,
                "simulations": simulations,
            }
        )
    return summaries


def summarize_separation(records: list[dict[str, Any]]) -> list[dict[str, Any]]:
    groups: dict[tuple[Any, ...], list[dict[str, Any]]] = {}
    case_records: dict[tuple[Any, ...], list[dict[str, Any]]] = {}
    for record in records:
        if record.get("recordType") == "separation_job":
            groups.setdefault(group_key(record), []).append(record)
        elif record.get("recordType") == "case" and record.get("separatorId"):
            case_records.setdefault(group_key(record), []).append(record)
    summaries = []
    for key, items in sorted(groups.items(), key=lambda pair: tuple(str(part) for part in pair[0])):
        machine_id, case_type, _tts_model, separator, policy, browser_load = key
        cases = case_records.get(key, [])
        valid = [item for item in items if not item.get("error")]
        cpu_ratios = [item["cpuS"] / item["totalS"] for item in valid if item.get("cpuS") is not None and item.get("totalS")]
        summaries.append(
            {
                "machineId": machine_id,
                "caseType": case_type,
                "ttsModelId": _tts_model,
                "separatorId": separator,
                "policyId": policy,
                "browserLoad": browser_load,
                "synthetic": any(item.get("synthetic") for item in items + cases),
                "jobCount": len(items),
                "errorCount": sum(1 for item in items if item.get("error")),
                "diagnosticErrorCount": sum(int(case.get("errorCount") or 0) for case in cases),
                "timeToFirstSegmentP50S": percentile_type7((item.get("timeToFirstSegmentS") for item in valid), 50),
                "timeToFirstSegmentP95S": percentile_type7((item.get("timeToFirstSegmentS") for item in valid), 95),
                "totalP50S": percentile_type7((item.get("totalS") for item in valid), 50),
                "totalP95S": percentile_type7((item.get("totalS") for item in valid), 95),
                "rtfP50": percentile_type7((item.get("rtf") for item in valid), 50),
                "rtfP95": percentile_type7((item.get("rtf") for item in valid), 95),
                "cpuP50S": percentile_type7((item.get("cpuS") for item in valid), 50),
                "cpuToWallRatioP50": percentile_type7(cpu_ratios, 50),
                "separationLoadMedianS": median(case.get("separationLoadS") for case in cases),
                "separationLoadRangeS": value_range((case.get("separationLoadS") for case in cases)),
                "separationPeakRssBytes": max((case.get("separationPeakRssBytes") or 0 for case in cases), default=0) or None,
            }
        )
    return summaries


def compare_combined_to_baseline(tts_summaries: list[dict[str, Any]]) -> list[dict[str, Any]]:
    baselines = [item for item in tts_summaries if item["caseType"] == "tts_only"]
    comparisons = []
    for combined in [item for item in tts_summaries if item["caseType"] == "combined"]:
        exact = [
            item
            for item in baselines
            if item["machineId"] == combined["machineId"]
            and item["ttsModelId"] == combined["ttsModelId"]
            and item["browserLoad"] == combined["browserLoad"]
        ]
        fallback = [
            item
            for item in baselines
            if item["machineId"] == combined["machineId"] and item["ttsModelId"] == combined["ttsModelId"]
        ]
        baseline = exact[0] if exact else (fallback[0] if fallback else None)
        increase = None
        if (
            baseline and baseline.get("ttfaP95S") and combined.get("ttfaP95S") is not None
            and all(
                sample.get("simulationValid") and sample.get("errorCount") == 0
                and sample.get("diagnosticErrorCount") == 0
                for sample in (baseline, combined)
            )
        ):
            increase = ((combined["ttfaP95S"] - baseline["ttfaP95S"]) / baseline["ttfaP95S"]) * 100.0
        comparisons.append(
            {
                "machineId": combined["machineId"],
                "ttsModelId": combined["ttsModelId"],
                "separatorId": combined["separatorId"],
                "policyId": combined["policyId"],
                "browserLoad": combined["browserLoad"],
                "synthetic": combined.get("synthetic") or (baseline.get("synthetic") if baseline else False),
                "baselineBrowserLoad": baseline.get("browserLoad") if baseline else None,
                "baselineExact": bool(exact),
                "baselineTtfaP95S": baseline.get("ttfaP95S") if baseline else None,
                "combinedTtfaP95S": combined.get("ttfaP95S"),
                "ttfaIncreasePct": increase,
                "stallCountMax": combined.get("stallCountMax"),
                "stallTotalP95S": combined.get("stallTotalP95S"),
                "simulationValid": combined.get("simulationValid"),
                "errorCount": combined.get("errorCount"),
                "diagnosticErrorCount": combined.get("diagnosticErrorCount"),
                "comparisonNote": None if exact else ("không có baseline cùng browserLoad; dùng baseline gần nhất" if baseline else "không có baseline"),
            }
        )
    return comparisons


def derive_max_ttfa_increase(comparisons: list[dict[str, Any]], selected_policy: str | None = None) -> dict[str, Any]:
    usable = [
        item
        for item in comparisons
        if item.get("synthetic") is False
        and finite_number(item.get("ttfaIncreasePct"))
        and item.get("baselineExact")
        and item.get("ttfaIncreasePct") > 0
        and item.get("stallCountMax") == 0
        and item.get("simulationValid")
        and item.get("errorCount") == 0
        and item.get("diagnosticErrorCount") == 0
    ]
    per_policy: dict[str, Any] = {}
    policies = sorted({str(item.get("policyId")) for item in comparisons if item.get("policyId")})
    for policy in policies:
        candidates = [item for item in usable if item.get("policyId") == policy]
        if candidates:
            winner = max(candidates, key=lambda item: item["ttfaIncreasePct"])
            per_policy[policy] = {
                "percent": winner["ttfaIncreasePct"],
                "basis": "measured-zero-stall",
                "evidence": {
                    "machineId": winner["machineId"],
                    "ttsModelId": winner["ttsModelId"],
                    "separatorId": winner["separatorId"],
                    "synthetic": bool(winner.get("synthetic")),
                },
            }
        else:
            per_policy[policy] = {"percent": 25.0, "basis": "fallback-no-positive-zero-stall-measurement", "evidence": None}
    selected = per_policy.get(selected_policy) if selected_policy else None
    return {
        "unit": "percent-increase-of-ttfa-p95",
        "selectedPolicy": selected_policy,
        "selected": selected,
        "perPolicy": per_policy,
        "warning": "25% là fallback do Plan đề xuất, không phải baseline đo được" if any(v["basis"].startswith("fallback") for v in per_policy.values()) else None,
    }


def format_float(value: float | None, digits: int = 3) -> str:
    return "—" if value is None else f"{value:.{digits}f}"


def render_markdown(summary: dict[str, Any]) -> str:
    lines = [
        "# Tóm tắt benchmark tts-models",
        "",
        "Số liệu trong file này được sinh từ measurements.jsonl. Kiểm tra cột synthetic trước khi dùng làm baseline.",
        "",
        "## TTS",
        "",
        "| machine | case | model | policy | browser load | synthetic | n | errors | diag errors | TTFA p50 s | TTFA p95 s | queueWait p95 s | RTF p50 | RTF p95 | RAM đỉnh bytes | stall max | stall tổng p95 s |",
        "|---|---|---|---|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
    ]
    for item in summary["tts"]:
        lines.append(
            "| {machine} | {case} | {model} | {policy} | {browser} | {synthetic} | {n} | {errors} | {diag_errors} | {ttfa50} | {ttfa95} | {queue95} | {rtf50} | {rtf95} | {rss} | {stalls} | {stall_total} |".format(
                machine=item["machineId"],
                case=item["caseType"],
                model=item["ttsModelId"],
                policy=item.get("policyId") or "—",
                browser=item["browserLoad"],
                synthetic=item.get("synthetic"),
                n=item["itemCount"],
                errors=item["errorCount"],
                diag_errors=item.get("diagnosticErrorCount"),
                ttfa50=format_float(item.get("ttfaP50S")),
                ttfa95=format_float(item.get("ttfaP95S")),
                queue95=format_float(item.get("queueWaitP95S")),
                rtf50=format_float(item.get("rtfP50")),
                rtf95=format_float(item.get("rtfP95")),
                rss=item.get("ttsPeakRssBytes") or "—",
                stalls=item.get("stallCountMax"),
                stall_total=format_float(item.get("stallTotalP95S")),
            )
        )
    lines.extend(
        [
            "",
            "## Separation",
            "",
            "| machine | case | TTS model | separator | policy | jobs | errors | diag errors | first segment p50 s | total p50 s | RTF p50 | RAM đỉnh bytes |",
            "|---|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|",
        ]
    )
    for item in summary["separation"]:
        lines.append(
            "| {machine} | {case} | {tts_model} | {separator} | {policy} | {jobs} | {errors} | {diag_errors} | {first} | {total} | {rtf} | {rss} |".format(
                machine=item["machineId"],
                case=item["caseType"],
                tts_model=item.get("ttsModelId") or "—",
                separator=item["separatorId"],
                policy=item.get("policyId") or "—",
                jobs=item["jobCount"],
                errors=item["errorCount"],
                diag_errors=item.get("diagnosticErrorCount"),
                first=format_float(item.get("timeToFirstSegmentP50S")),
                total=format_float(item.get("totalP50S")),
                rtf=format_float(item.get("rtfP50")),
                rss=item.get("separationPeakRssBytes") or "—",
            )
        )
    lines.extend(
        [
            "",
            "## TTFA increase",
            "",
            "| machine | model | separator | policy | baseline TTFA p95 s | combined TTFA p95 s | increase % | stall max | note |",
            "|---|---|---|---|---:|---:|---:|---:|---|",
        ]
    )
    for item in summary["comparisons"]:
        lines.append(
            "| {machine} | {model} | {separator} | {policy} | {base} | {combined} | {increase} | {stalls} | {note} |".format(
                machine=item["machineId"],
                model=item["ttsModelId"],
                tts_model=item.get("ttsModelId") or "—",
                separator=item["separatorId"],
                policy=item["policyId"],
                base=format_float(item.get("baselineTtfaP95S")),
                combined=format_float(item.get("combinedTtfaP95S")),
                increase=format_float(item.get("ttfaIncreasePct"), 2),
                stalls=item.get("stallCountMax"),
                note=item.get("comparisonNote") or "",
            )
        )
    lines.extend(["", "## maxTtfaIncrease", "", "```json", json.dumps(summary["maxTtfaIncrease"], ensure_ascii=False, indent=2), "```", ""])
    return "\n".join(lines)


def analyze_records(records: list[dict[str, Any]], schedule: list[dict[str, Any]], selected_policy: str | None = None) -> dict[str, Any]:
    tts = summarize_tts(records, schedule)
    separation = summarize_separation(records)
    comparisons = compare_combined_to_baseline(tts)
    return {
        "schemaVersion": SCHEMA_VERSION,
        "createdAt": utc_now_iso(),
        "definitions": {
            "ttfa": "giây từ event start của adapter tới first_audio; queueWaitS được báo riêng",
            "endToEndFirstAudio": "giây từ khi runner ghi request vào hàng đợi tới first_audio, gồm queue wait",
            "rtf": "(giây từ start tới done) / audioDurationS",
            "playbackReady": "mô phỏng dừng video dùng done kể từ lúc batch được xếp hàng, không dùng first_audio, vì API clip chỉ ready khi clip hoàn chỉnh",
            "percentile": "linear interpolation type 7",
        },
        "tts": tts,
        "separation": separation,
        "comparisons": comparisons,
        "maxTtfaIncrease": derive_max_ttfa_increase(comparisons, selected_policy),
    }


def validate_compatible_manifests(input_paths: list[Path]) -> None:
    manifests = []
    for input_path in input_paths:
        directory = input_path if input_path.is_dir() else input_path.parent
        manifest_path = directory / "run-manifest.json"
        if manifest_path.exists():
            manifests.append(read_json(manifest_path))
    if len(manifests) != len(input_paths):
        if len(input_paths) > 1:
            raise BenchmarkError("merge nhiều run yêu cầu run-manifest.json trong mọi input")
        return
    keys = (
        "machine",
        "repetitions",
        "warmup",
        "ttsVoiceId",
        "includeBrowserBaseline",
        "browserLoadForCombined",
        "ttsModels",
        "separators",
        "policies",
    )
    first = manifests[0]
    for key in keys:
        values = {json.dumps(manifest.get(key), sort_keys=True, ensure_ascii=False) for manifest in manifests}
        if len(values) > 1:
            raise BenchmarkError(f"các input run có manifest khác nhau ở {key}; không merge được một cách an toàn")


def schedule_for_analysis(input_paths: list[Path], explicit_schedule: str | None) -> list[dict[str, Any]]:
    validate_compatible_manifests(input_paths)
    schedules: list[list[dict[str, Any]]] = []
    for input_path in input_paths:
        candidate = (input_path if input_path.is_dir() else input_path.parent) / "input-schedule.json"
        if candidate.exists():
            schedules.append(load_schedule(candidate))
    unique = {json.dumps(schedule, sort_keys=True) for schedule in schedules}
    if len(unique) > 1:
        raise BenchmarkError("các input run có input-schedule.json khác nhau; không merge được một cách an toàn")
    if schedules and len(schedules) != len(input_paths):
        raise BenchmarkError("một số input run thiếu input-schedule.json; không merge được một cách an toàn")
    phrase_sets = []
    audio_hashes = []
    for input_path in input_paths:
        directory = input_path if input_path.is_dir() else input_path.parent
        phrases_path = directory / "input-phrases.txt"
        audio_hash_path = directory / "input-audio.sha256"
        if phrases_path.exists():
            phrase_sets.append(phrases_path.read_text(encoding="utf-8"))
        if audio_hash_path.exists():
            audio_hashes.append(audio_hash_path.read_text(encoding="utf-8").split()[0])
    if len(set(phrase_sets)) > 1:
        raise BenchmarkError("các input run có input-phrases.txt khác nhau; không merge được một cách an toàn")
    if phrase_sets and len(phrase_sets) != len(input_paths):
        raise BenchmarkError("một số input run thiếu input-phrases.txt; không merge được một cách an toàn")
    if len(set(audio_hashes)) > 1:
        raise BenchmarkError("các input run có audio hash khác nhau; không merge được một cách an toàn")
    if audio_hashes and len(audio_hashes) != len(input_paths):
        raise BenchmarkError("một số input run thiếu input-audio.sha256; không merge được một cách an toàn")
    if len(input_paths) > 1 and (not schedules or not phrase_sets or not audio_hashes):
        raise BenchmarkError("merge nhiều run yêu cầu đủ input-schedule.json, input-phrases.txt và input-audio.sha256 trong mọi run")
    if explicit_schedule:
        return load_schedule(Path(explicit_schedule).resolve())
    if schedules:
        return schedules[0]
    return load_schedule(Path(__file__).parent / "fixtures" / "dense_speech_schedule.json")


def command_analyze(args: argparse.Namespace) -> int:
    input_paths: list[Path] = []
    for value in args.input:
        input_path = Path(value).resolve()
        if input_path not in input_paths:
            input_paths.append(input_path)
    records = [record for input_path in input_paths for record in read_records(input_path)]
    machine_ids = {record.get("machineId") for record in records if record.get("machineId")}
    if len(machine_ids) > 1:
        raise BenchmarkError(f"không merge measurements của nhiều máy trong một analysis: {sorted(machine_ids)}")
    schedule = schedule_for_analysis(input_paths, args.schedule)
    summary = analyze_records(records, schedule, args.policy)
    if args.output:
        output_dir = Path(args.output).resolve()
    elif len(input_paths) == 1:
        input_path = input_paths[0]
        output_dir = input_path if input_path.is_dir() else input_path.parent
    else:
        raise BenchmarkError("nhiều input cần --output")
    output_dir.mkdir(parents=True, exist_ok=True)
    write_json(output_dir / "summary.json", summary)
    (output_dir / "summary.md").write_text(render_markdown(summary), encoding="utf-8")
    print(json.dumps({"summary": str(output_dir / "summary.json"), "markdown": str(output_dir / "summary.md")}, ensure_ascii=False))
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=__doc__)
    subcommands = parser.add_subparsers(dest="command", required=True)

    validate = subcommands.add_parser("validate", help="kiểm tra matrix không chạy benchmark")
    validate.add_argument("--config", required=True)
    validate.add_argument("--machine")
    validate.set_defaults(func=command_validate)

    run = subcommands.add_parser("run", help="chạy benchmark matrix")
    run.add_argument("--config", required=True)
    run.add_argument("--machine")
    run.add_argument("--output", required=True)
    run.add_argument("--repetitions", type=int, help="override số repetition; chỉ dùng cho smoke test")
    run.add_argument("--browser-load", choices=("both", "off", "on"), default="both", help="lọc case theo tải trình duyệt; đo thật nên chạy off và on riêng")
    run.set_defaults(func=command_run)

    analyze = subcommands.add_parser("analyze", help="phân tích measurements.jsonl")
    analyze.add_argument("--input", required=True, nargs="+", help="một hoặc nhiều thư mục run/file measurements.jsonl")
    analyze.add_argument("--schedule", help="schedule JSON; mặc định fixture dense speech")
    analyze.add_argument("--policy", help="policy đã chọn để tính selected maxTtfaIncrease")
    analyze.add_argument("--output", help="thư mục output; mặc định cùng input")
    analyze.set_defaults(func=command_analyze)
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        return int(args.func(args))
    except (BenchmarkError, TimeoutError, OSError, json.JSONDecodeError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
