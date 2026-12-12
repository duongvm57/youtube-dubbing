#!/usr/bin/env python3
"""Create deterministic synthetic WAV fixtures for offline harness tests."""

from __future__ import annotations

import argparse
import math
import wave
from array import array
from pathlib import Path


def write_fixture(path: Path, duration_s: float = 0.5, sample_rate: int = 16_000) -> None:
    frames = int(duration_s * sample_rate)
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as target:
        target.setnchannels(1)
        target.setsampwidth(2)
        target.setframerate(sample_rate)
        for start in range(0, frames, sample_rate):
            stop = min(start + sample_rate, frames)
            chunk = array("h")
            for index in range(start, stop):
                envelope = 0.35 + 0.2 * math.sin(2 * math.pi * index / (sample_rate / 8))
                sample = int(12_000 * envelope * math.sin(2 * math.pi * 440 * index / sample_rate))
                chunk.append(sample)
            target.writeframes(chunk.tobytes())


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", nargs="?", type=Path, default=Path(__file__).with_name("synthetic-source.wav"))
    parser.add_argument("--duration-s", type=float, default=0.5)
    args = parser.parse_args()
    write_fixture(args.output, duration_s=args.duration_s)
    print(args.output)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
