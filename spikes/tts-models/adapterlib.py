"""Helpers for JSON-lines benchmark adapters.

Adapters are ordinary executables. They read one JSON object per line from
stdin and write one JSON object per line to stdout. The benchmark runner owns
wall-clock timing; adapters only do model work and report memory high-water
marks when their runtime exposes them.
"""

from __future__ import annotations

import ctypes
import json
import os
import sys
from typing import IO, Any


def read_message(stream: IO[str]) -> dict[str, Any] | None:
    line = stream.readline()
    if not line:
        return None
    return json.loads(line)


def write_message(message: dict[str, Any], stream: IO[str] | None = None) -> None:
    target = stream if stream is not None else sys.stdout
    target.write(json.dumps(message, ensure_ascii=False, separators=(",", ":")) + "\n")
    target.flush()


def cpu_time_s() -> float:
    """Return user plus system CPU seconds consumed by the current process."""
    times = os.times()
    return float(times.user + times.system)


def peak_rss_bytes() -> int | None:
    """Return the current process peak RSS, or None when unsupported."""
    if sys.platform.startswith("win"):
        return _peak_rss_windows()
    try:
        import resource
    except ImportError:
        return None
    value = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    if sys.platform == "darwin":
        return int(value)
    return int(value) * 1024


def _peak_rss_windows() -> int | None:
    class PROCESS_MEMORY_COUNTERS_EX(ctypes.Structure):
        _fields_ = [
            ("cb", ctypes.c_ulong),
            ("PageFaultCount", ctypes.c_ulong),
            ("PeakWorkingSetSize", ctypes.c_size_t),
            ("WorkingSetSize", ctypes.c_size_t),
            ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
            ("QuotaPagedPoolUsage", ctypes.c_size_t),
            ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
            ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
            ("PagefileUsage", ctypes.c_size_t),
            ("PeakPagefileUsage", ctypes.c_size_t),
        ]

    try:
        counters = PROCESS_MEMORY_COUNTERS_EX()
        counters.cb = ctypes.sizeof(counters)
        process = ctypes.windll.kernel32.GetCurrentProcess()
        ok = ctypes.windll.psapi.GetProcessMemoryInfo(process, ctypes.byref(counters), counters.cb)
        if not ok:
            return None
        return int(counters.PeakWorkingSetSize)
    except (AttributeError, OSError):
        return None
