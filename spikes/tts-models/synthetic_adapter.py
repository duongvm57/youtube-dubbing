#!/usr/bin/env python3
"""Deterministic in-memory adapter used to test the benchmark harness offline.

The delays in this process are fixture controls, not measurements of any TTS or
separation model. Results emitted through it must stay labelled as synthetic.
"""

from __future__ import annotations

import argparse
import json
import queue
import sys
import threading
import time
import wave
from typing import Any

from adapterlib import cpu_time_s, peak_rss_bytes, read_message, write_message


class SyntheticAdapter:
    def __init__(self) -> None:
        self.commands: queue.Queue[dict[str, Any] | None] = queue.Queue()
        self.pause_requested = threading.Event()
        self.config: dict[str, Any] = {}
        self.stop_requested = False

    def reader(self) -> None:
        while True:
            try:
                message = read_message(sys.stdin)
            except json.JSONDecodeError as exc:
                write_message({"type": "error", "error": f"invalid json: {exc}"})
                continue
            if message is None:
                self.commands.put(None)
                return
            if message.get("type") == "control":
                command = message.get("command")
                if command == "pause":
                    self.pause_requested.set()
                elif command == "resume":
                    self.pause_requested.clear()
                elif command == "stop":
                    self.stop_requested = True
                continue
            self.commands.put(message)

    def serve(self) -> None:
        thread = threading.Thread(target=self.reader, daemon=True)
        thread.start()
        while not self.stop_requested:
            message = self.commands.get()
            if message is None:
                return
            try:
                self.handle(message)
            except Exception as exc:  # noqa: BLE001 - adapters must surface failures as data
                write_message(
                    {
                        "type": "error",
                        "requestId": message.get("requestId"),
                        "error": f"{type(exc).__name__}: {exc}",
                    }
                )

    def handle(self, message: dict[str, Any]) -> None:
        kind = message.get("type")
        if kind == "configure":
            self.configure(message)
        elif kind == "tts":
            self.run_tts(message)
        elif kind == "separate":
            self.run_separation(message)
        else:
            write_message({"type": "error", "requestId": message.get("requestId"), "error": f"unknown message type {kind!r}"})

    def configure(self, message: dict[str, Any]) -> None:
        self.config = dict(message)
        load_s = float(message.get("loadS", 0.01))
        self.sleep_slice(load_s)
        write_message(
            {
                "type": "ready",
                "kind": message.get("kind"),
                "loadS": load_s,
                "peakRssBytes": peak_rss_bytes(),
                "synthetic": True,
            }
        )

    def run_tts(self, message: dict[str, Any]) -> None:
        text = str(message.get("text", ""))
        audio_duration = 0.8 + min(len(text), 120) * 0.02
        rtf = float(self.config.get("rtf", 0.02))
        compute_s = max(0.001, audio_duration * rtf)
        ttfa_s = min(float(self.config.get("ttfaS", 0.01)), compute_s)
        write_message({"type": "start", "requestId": message.get("requestId"), "synthetic": True})
        cpu_start_s = cpu_time_s()
        self.sleep_slice(ttfa_s)
        write_message({"type": "first_audio", "requestId": message.get("requestId"), "synthetic": True})
        self.sleep_slice(compute_s - ttfa_s)
        write_message(
            {
                "type": "done",
                "requestId": message.get("requestId"),
                "audioDurationS": audio_duration,
                "audioBytes": int(audio_duration * 24_000 * 2),
                "cpuS": cpu_time_s() - cpu_start_s,
                "peakRssBytes": peak_rss_bytes(),
                "synthetic": True,
            }
        )

    def run_separation(self, message: dict[str, Any]) -> None:
        duration_s = self.input_duration_s(str(message.get("inputPath", "")))
        duration_s = float(self.config.get("outputDurationS", duration_s))
        segment_s = float(message.get("segmentS", 30))
        threads = max(1, int(self.config.get("threads", 1)))
        rtf = float(self.config.get("separationRtf", 0.001))
        compute_s = max(0.001, duration_s * rtf / threads)
        first_segment_s = min(compute_s, max(0.001, segment_s * rtf / threads))
        cpu_start_s = cpu_time_s()
        self.sleep_slice(first_segment_s)
        write_message({"type": "first_segment", "requestId": message.get("requestId"), "segmentIndex": 0, "synthetic": True})
        self.sleep_slice(compute_s - first_segment_s)
        write_message(
            {
                "type": "done",
                "requestId": message.get("requestId"),
                "outputDurationS": duration_s,
                "segmentCount": int((duration_s + segment_s - 1) // segment_s),
                "cpuS": cpu_time_s() - cpu_start_s,
                "peakRssBytes": peak_rss_bytes(),
                "synthetic": True,
            }
        )

    def input_duration_s(self, path: str) -> float:
        try:
            with wave.open(path, "rb") as source:
                return source.getnframes() / float(source.getframerate())
        except (OSError, EOFError, wave.Error, ZeroDivisionError):
            return float(self.config.get("outputDurationS", 600.0))

    def sleep_slice(self, duration_s: float) -> None:
        remaining = max(0.0, duration_s)
        while remaining > 0 and not self.stop_requested:
            if self.pause_requested.is_set():
                time.sleep(0.005)
                continue
            step = min(remaining, 0.01)
            time.sleep(step)
            remaining -= step


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.parse_args()
    SyntheticAdapter().serve()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
