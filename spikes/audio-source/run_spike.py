#!/usr/bin/env python3
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import os
import platform
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

SPIKE_DIR = Path(__file__).resolve().parent
TOOLS_DIR = SPIKE_DIR / ".tools"
RESULTS_DIR = SPIKE_DIR / "results"
YTDLP_VERSION = "2026.12.06"
YTDLP_ASSETS = {
    ("linux", "x86_64"): ("yt-dlp_linux", "babeaad74de6d6457ea026b3934fff8de57e0d65a353d93895957af07c427046"),
    ("linux", "aarch64"): ("yt-dlp_linux_aarch64", "08f4e51c5b8ed97db1a9ee4b0a30d4865472223f8ebb8684dc343f726e2cac31"),
    ("darwin", "x86_64"): ("yt-dlp_macos", "4cc85940e10e5d7f8705d1461dba87fda6d9f703fc3ea3de978349c4492c1417"),
    ("darwin", "arm64"): ("yt-dlp_macos", "4cc85940e10e5d7f8705d1461dba87fda6d9f703fc3ea3de978349c4492c1417"),
    ("windows", "amd64"): ("yt-dlp.exe", "ac8abef21e2c2a6a341cff7969b05497aad40390b22beb5ab1bd1cdcf8792df5"),
}
BLOCKING_CLASSES = {"bot_check", "cookie_required", "http_403", "http_429"}
URL_RE = re.compile(r"https?://[^\s\])\}\"']+")
IPV4_RE = re.compile(r"(?<!\d)(?:\d{1,3}\.){3}\d{1,3}(?!\d)")
IPV6_RE = re.compile(r"(?<![0-9a-fA-F:])(?:[0-9a-fA-F]{0,4}:){2,7}[0-9a-fA-F]{0,4}(?![0-9a-fA-F:])")
WHITESPACE_RE = re.compile(r"\s+")
ISO_639_2_TO_1 = {
    "chi": "zh",
    "deu": "de",
    "dut": "nl",
    "eng": "en",
    "fra": "fr",
    "fre": "fr",
    "ger": "de",
    "hin": "hi",
    "ind": "id",
    "ita": "it",
    "jpn": "ja",
    "kor": "ko",
    "nld": "nl",
    "por": "pt",
    "rus": "ru",
    "spa": "es",
    "swe": "sv",
    "tha": "th",
    "vie": "vi",
    "zho": "zh",
}


@dataclass(frozen=True)
class VideoRow:
    video_id: str
    url: str
    expected_audio_track: str
    format_selector: str
    allow_download: bool


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def normalize_machine(machine: str) -> str:
    value = machine.lower()
    if value in {"x64", "amd64"}:
        return "amd64" if platform.system().lower() == "windows" else "x86_64"
    return value


def ytdlp_asset() -> tuple[str, str]:
    key = (platform.system().lower(), normalize_machine(platform.machine()))
    if key not in YTDLP_ASSETS:
        supported = ", ".join(f"{system}/{machine}" for system, machine in sorted(YTDLP_ASSETS))
        raise SystemExit(f"Nền tảng chưa được hỗ trợ bootstrap: {key[0]}/{key[1]}. Hỗ trợ: {supported}")
    return YTDLP_ASSETS[key]


def ytdlp_path() -> Path:
    suffix = ".exe" if platform.system().lower() == "windows" else ""
    return TOOLS_DIR / f"yt-dlp{suffix}"


def download_verified(url: str, expected_sha256: str, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    with urllib.request.urlopen(url, timeout=90) as response:
        data = response.read()
    actual = sha256_bytes(data)
    if actual != expected_sha256:
        raise SystemExit(f"SHA256 không khớp cho {dest.name}: {actual}")
    tmp = dest.with_suffix(dest.suffix + ".tmp")
    tmp.write_bytes(data)
    tmp.chmod(0o755)
    os.replace(tmp, dest)


def bootstrap(_: argparse.Namespace) -> int:
    asset, expected = ytdlp_asset()
    dest = ytdlp_path()
    if dest.exists() and sha256_bytes(dest.read_bytes()) == expected:
        print(f"yt-dlp {YTDLP_VERSION} đã sẵn sàng tại {dest}")
        return 0
    url = f"https://github.com/yt-dlp/yt-dlp/releases/download/{YTDLP_VERSION}/{asset}"
    download_verified(url, expected, dest)
    print(f"Đã cài yt-dlp {YTDLP_VERSION} tại {dest}")
    return 0


def sanitize_text(text: str, limit: int = 500) -> str:
    text = URL_RE.sub("<url>", text)
    text = IPV4_RE.sub("<ip>", text)
    text = IPV6_RE.sub("<ip>", text)
    home = str(Path.home())
    if home and home != "/":
        text = text.replace(home, "<home>")
    text = WHITESPACE_RE.sub(" ", text).strip()
    if len(text) > limit:
        return text[: limit - 1] + "…"
    return text


def classify_error(text: str, returncode: int) -> str:
    t = text.lower()
    if "sign in to confirm" in t and "not a bot" in t:
        return "bot_check"
    if "http error 429" in t or "too many requests" in t or re.search(r"\b429\b", t):
        return "http_429"
    if "use --cookies" in t or "cookies-from-browser" in t or ("cookie" in t and "sign in" in t):
        return "cookie_required"
    if "http error 403" in t or "403 forbidden" in t or re.search(r"\b403\b", t):
        return "http_403"
    if "requested format is not available" in t or "no video formats found" in t or "no formats found" in t:
        return "no_audio_format"
    if "unsupported url" in t:
        return "unsupported_url"
    if "private video" in t or "video unavailable" in t or "this video is not available" in t:
        return "unavailable"
    if "filesize" in t and ("larger" in t or "too large" in t):
        return "skipped_too_large"
    network_marks = (
        "timed out",
        "temporary failure",
        "connection refused",
        "network is unreachable",
        "connection reset",
        "ssl:",
        "eof occurred",
        "name or service not known",
    )
    if any(mark in t for mark in network_marks):
        return "network_error"
    if returncode == 0:
        return "none"
    return "extraction_error"


def parse_bool(value: str | None) -> bool:
    return (value or "").strip().lower() in {"1", "true", "yes", "y"}


def read_rows(path: Path) -> list[VideoRow]:
    lines = [line for line in path.read_text(encoding="utf-8").splitlines() if line.strip() and not line.startswith("#")]
    if not lines:
        raise SystemExit(f"File input không có dòng video nào: {path}")
    reader = csv.DictReader(lines, delimiter="\t")
    required = {"video_id", "url", "expected_audio_track", "format_selector", "allow_download"}
    missing = required - set(reader.fieldnames or [])
    if missing:
        raise SystemExit(f"File input thiếu cột: {', '.join(sorted(missing))}")
    rows = []
    video_ids = set()
    for index, raw in enumerate(reader, start=2):
        video_id = (raw.get("video_id") or "").strip()
        url = (raw.get("url") or "").strip()
        if not video_id:
            raise SystemExit(f"Dòng {index}: thiếu video_id")
        if video_id in video_ids:
            raise SystemExit(f"Dòng {index}: trùng video_id {video_id}; dùng run riêng để đo lại")
        video_ids.add(video_id)
        if not url:
            url = f"https://www.youtube.com/watch?v={video_id}"
        selector = (raw.get("format_selector") or "").strip() or "bestaudio/best"
        rows.append(
            VideoRow(
                video_id=video_id,
                url=url,
                expected_audio_track=(raw.get("expected_audio_track") or "").strip(),
                format_selector=selector,
                allow_download=parse_bool(raw.get("allow_download")),
            )
        )
    return rows


def run_process(cmd: list[str]) -> tuple[subprocess.CompletedProcess[str], float]:
    started = time.monotonic()
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=240)
    except subprocess.TimeoutExpired as exc:
        stdout = exc.stdout if isinstance(exc.stdout, str) else ""
        stderr = exc.stderr if isinstance(exc.stderr, str) else ""
        proc = subprocess.CompletedProcess(cmd, 124, stdout, f"{stderr}\nprocess timed out".strip())
    return proc, time.monotonic() - started


def runtime_args(scenario: str, deno_executable: str | None) -> list[str]:
    if scenario == "without-deno":
        return ["--no-js-runtimes"]
    if scenario == "with-deno":
        if deno_executable:
            return ["--no-js-runtimes", "--js-runtimes", f"deno:{deno_executable}"]
        return []
    raise ValueError(f"scenario không hợp lệ: {scenario}")


def base_cmd(ytdlp: Path, scenario: str, deno_executable: str | None) -> list[str]:
    return [
        str(ytdlp),
        "--ignore-config",
        "--no-cookies",
        "--no-cookies-from-browser",
        "--no-playlist",
        *runtime_args(scenario, deno_executable),
    ]


def selected_audio_format(info: dict[str, Any]) -> dict[str, Any]:
    requested = info.get("requested_formats") or []
    audio = [f for f in requested if isinstance(f, dict) and f.get("acodec") not in (None, "none")]
    if audio:
        return audio[-1]
    if info.get("acodec") not in (None, "none"):
        return info
    return {}


def audio_formats(info: dict[str, Any]) -> list[dict[str, Any]]:
    return [
        fmt
        for fmt in info.get("formats") or []
        if isinstance(fmt, dict) and fmt.get("acodec") not in (None, "none")
    ]


def audio_format_summary(info: dict[str, Any], limit: int = 8) -> str:
    formats = []
    for fmt in audio_formats(info):
        piece = ":".join(
            str(fmt.get(key) or "-")
            for key in ("format_id", "language", "format_note", "ext")
        )
        formats.append(piece)
    if len(formats) > limit:
        return ";".join(formats[:limit]) + f";…+{len(formats) - limit}"
    return ";".join(formats)


def update_warnings(result: dict[str, Any], phase: str, stderr: str) -> None:
    warnings = [line.strip() for line in stderr.splitlines() if line.strip().startswith("WARNING:")]
    if not warnings:
        return
    clean = [sanitize_text(line, 240) for line in warnings[:4]]
    entry = "; ".join(f"{phase}: {line}" for line in clean)
    result["warnings"] = "; ".join(part for part in (result.get("warnings"), entry) if part)
    lowered = stderr.lower()
    if "no supported javascript runtime" in lowered or "extraction without a js runtime" in lowered:
        result["js_runtime_warning"] = True


def normalize_language_tag(value: Any) -> str | None:
    if not isinstance(value, str):
        return None
    tag = value.strip().lower().replace("_", "-")
    if tag in {"", "und", "unknown", "none", "null"}:
        return None
    if not re.fullmatch(r"[a-z0-9]{1,8}(?:-[a-z0-9]{1,8})*", tag):
        return None
    parts = tag.split("-", 1)
    parts[0] = ISO_639_2_TO_1.get(parts[0], parts[0])
    if not re.fullmatch(r"[a-z]{2}", parts[0]):
        return None
    return "-".join(parts)


def track_matches(expected: str, actual_language: Any) -> bool | None:
    expected_tag = normalize_language_tag(expected)
    if expected_tag is None:
        return None
    raw_language = actual_language.get("language") if isinstance(actual_language, dict) else actual_language
    actual_tag = normalize_language_tag(raw_language)
    if actual_tag is None:
        return None
    if actual_tag == expected_tag or actual_tag.startswith(expected_tag + "-"):
        return True
    if expected_tag.startswith(actual_tag + "-"):
        return None
    return False


def license_allows_download(info: dict[str, Any]) -> bool:
    license_text = str(info.get("license") or "").lower()
    return "creative commons" in license_text or "cc by" in license_text or "cc-by" in license_text


def media_candidates(workdir: Path) -> list[Path]:
    ignored = {".part", ".ytdl", ".json", ".jpg", ".jpeg", ".png", ".webp", ".description"}
    return [
        path
        for path in workdir.iterdir()
        if path.is_file() and path.suffix.lower() not in ignored and path.stat().st_size > 0
    ]


def detect_container(path: Path) -> str:
    with path.open("rb") as fh:
        head = fh.read(64)
    if head.startswith(b"\x1a\x45\xdf\xa3"):
        return "webm_or_matroska"
    if b"ftyp" in head[:16]:
        return "mp4_or_m4a"
    if head.startswith(b"OggS"):
        return "ogg"
    if head.startswith(b"fLaC"):
        return "flac"
    if head.startswith(b"RIFF") and head[8:12] == b"WAVE":
        return "wav"
    if head.startswith(b"ID3") or head[:2] in {b"\xff\xfb", b"\xff\xf3", b"\xff\xf2"}:
        return "mp3"
    return "unknown"


def probe_media(path: Path) -> dict[str, Any]:
    ffprobe = shutil.which("ffprobe")
    if not ffprobe:
        return {"probe": "ffprobe_unavailable"}
    cmd = [
        ffprobe,
        "-v",
        "error",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        str(path),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=30)
    if proc.returncode != 0:
        return {"probe": "ffprobe_error", "probe_error": sanitize_text(proc.stderr, 200)}
    try:
        data = json.loads(proc.stdout or "{}")
    except json.JSONDecodeError as exc:
        return {"probe": "ffprobe_error", "probe_error": sanitize_text(str(exc), 200)}
    audio_streams = [s for s in data.get("streams", []) if s.get("codec_type") == "audio"]
    first = audio_streams[0] if audio_streams else {}
    try:
        duration = round(float((data.get("format") or {}).get("duration") or 0), 3)
    except (TypeError, ValueError):
        duration = None
    tags = first.get("tags") or {}
    return {
        "probe": "ok",
        "file_duration_s": duration,
        "file_codec": first.get("codec_name"),
        "file_sample_rate": first.get("sample_rate"),
        "file_channels": first.get("channels"),
        "file_language": normalize_language_tag(tags.get("language")),
        "audio_stream_count": len(audio_streams),
    }


def initial_result(row: VideoRow, environment: str, scenario: str, run_id: str) -> dict[str, Any]:
    return {
        "run_id": run_id,
        "created_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "environment": environment,
        "scenario": scenario,
        "video_id": row.video_id,
        "status": "error",
        "error_class": "none",
        "error_detail": "",
        "metadata_s": None,
        "download_s": None,
        "total_s": None,
        "duration_s": None,
        "downloaded_bytes": 0,
        "selected_format_id": None,
        "selected_format_language": None,
        "selected_format_note": None,
        "selected_format_ext": None,
        "selected_format_acodec": None,
        "selected_format_abr": None,
        "file_ext": None,
        "file_container": None,
        "file_codec": None,
        "file_language": None,
        "file_duration_s": None,
        "file_sample_rate": None,
        "file_channels": None,
        "audio_stream_count": None,
        "track_match": None,
        "offset_ms": None,
        "offset_method": "not_measured",
        "license": None,
        "audio_formats": "",
        "audio_format_count": 0,
        "js_runtime_warning": False,
        "warnings": "",
        "attempted": False,
    }


def finish_error(result: dict[str, Any], error_class: str, detail: str) -> dict[str, Any]:
    skipped_classes = {"skipped_not_authorized", "skipped_duration_cap", "skipped_duration_unknown", "skipped_missing_deno", "skipped_too_large"}
    result["status"] = "error" if error_class not in skipped_classes else "skipped"
    result["error_class"] = error_class
    result["error_detail"] = sanitize_text(detail)
    return result


def run_one(
    row: VideoRow,
    ytdlp: Path,
    environment: str,
    scenario: str,
    deno_executable: str | None,
    run_id: str,
    max_duration_s: int | None,
    max_filesize: str,
    pause_before_cleanup: bool = False,
) -> dict[str, Any]:
    result = initial_result(row, environment, scenario, run_id)
    base = base_cmd(ytdlp, scenario, deno_executable)
    metadata_cmd = [*base, "--dump-single-json", "-f", row.format_selector, row.url]
    proc, metadata_s = run_process(metadata_cmd)
    result["attempted"] = True
    result["metadata_s"] = round(metadata_s, 3)
    update_warnings(result, "metadata", proc.stderr)
    if proc.returncode != 0:
        return finish_error(result, classify_error(proc.stderr + "\n" + proc.stdout, proc.returncode), proc.stderr or proc.stdout)
    try:
        info = json.loads(proc.stdout)
    except json.JSONDecodeError as exc:
        return finish_error(result, "invalid_metadata", str(exc))

    result["license"] = info.get("license")
    result["audio_formats"] = audio_format_summary(info)
    result["audio_format_count"] = len(audio_formats(info))
    duration = info.get("duration")
    result["duration_s"] = duration
    if not row.allow_download and not license_allows_download(info):
        return finish_error(result, "skipped_not_authorized", "input không xác nhận quyền tải và metadata không ghi Creative Commons")
    if max_duration_s is not None and not isinstance(duration, (int, float)):
        return finish_error(result, "skipped_duration_unknown", "metadata không có duration số nên không thể giới hạn lưu lượng")
    if max_duration_s is not None and duration > max_duration_s:
        return finish_error(result, "skipped_duration_cap", f"duration {duration}s vượt trần {max_duration_s}s")

    with tempfile.TemporaryDirectory(prefix="yd-audio-spike-") as tmp:
        workdir = Path(tmp)
        download_cmd = [
            *base,
            "--no-progress",
            "--newline",
            "--retries",
            "0",
            "--fragment-retries",
            "0",
            "--sleep-requests",
            "1",
            "--max-filesize",
            max_filesize,
            "-f",
            row.format_selector,
            "-o",
            str(workdir / "audio.%(ext)s"),
            row.url,
        ]
        proc, download_s = run_process(download_cmd)
        result["download_s"] = round(download_s, 3)
        result["total_s"] = round(metadata_s + download_s, 3)
        update_warnings(result, "download", proc.stderr)
        if proc.returncode != 0:
            return finish_error(result, classify_error(proc.stderr + "\n" + proc.stdout, proc.returncode), proc.stderr or proc.stdout)
        candidates = media_candidates(workdir)
        if not candidates:
            return finish_error(result, "no_output_file", "yt-dlp kết thúc thành công nhưng không có file audio khác 0 byte")
        media = max(candidates, key=lambda path: path.stat().st_size)
        container = detect_container(media)
        result["file_container"] = container
        result["file_ext"] = media.suffix.lower().lstrip(".") or None
        result["downloaded_bytes"] = media.stat().st_size
        if container == "unknown":
            return finish_error(result, "invalid_output_file", "file output khác 0 byte nhưng không có magic bytes của container audio đã biết")
        probe = probe_media(media)
        if probe.get("probe") == "ffprobe_error":
            return finish_error(result, "invalid_output_file", "ffprobe không đọc được file output: " + str(probe.get("probe_error") or "unknown"))
        if probe.get("probe") == "ok":
            for key in ("file_duration_s", "file_codec", "file_sample_rate", "file_channels", "file_language", "audio_stream_count"):
                result[key] = probe.get(key)
            if result["audio_stream_count"] == 0:
                return finish_error(result, "no_audio_stream", "ffprobe xác nhận file output không có stream audio")
        if pause_before_cleanup:
            input(f"Video {row.video_id}: file audio tạm ở {media}. Đo tay xong nhấn Enter để xóa và tiếp tục...")

    fmt = selected_audio_format(info)
    result["selected_format_id"] = fmt.get("format_id")
    result["selected_format_language"] = fmt.get("language")
    result["selected_format_note"] = fmt.get("format_note")
    result["selected_format_ext"] = fmt.get("ext")
    result["selected_format_acodec"] = fmt.get("acodec")
    result["selected_format_abr"] = fmt.get("abr")
    result["track_match"] = track_matches(row.expected_audio_track, result.get("file_language"))
    result["status"] = "ok"
    return result


def tool_versions(ytdlp: Path, deno_executable: str | None) -> dict[str, str | None]:
    ytdlp_version = subprocess.run([str(ytdlp), "--version"], capture_output=True, text=True, timeout=20).stdout.strip()
    deno_version = None
    if deno_executable:
        proc = subprocess.run([deno_executable, "--version"], capture_output=True, text=True, timeout=20)
        deno_version = proc.stdout.splitlines()[0] if proc.stdout else None
    return {"ytdlp": ytdlp_version, "deno": deno_version}


def format_seconds(value: Any) -> str:
    return "" if value is None else f"{float(value):.3f}"


def format_nullable(value: Any) -> str:
    return "" if value is None else str(value)


def summarize_rows(rows: list[dict[str, Any]]) -> str:
    lines = ["# Kết quả spike nguồn audio", ""]
    groups: dict[tuple[str, str], list[dict[str, Any]]] = {}
    for row in rows:
        groups.setdefault((str(row.get("environment")), str(row.get("scenario"))), []).append(row)
    for (environment, scenario), group in sorted(groups.items()):
        lines.append(f"## {environment} / {scenario}")
        lines.append("")
        total = len(group)
        ok = sum(row.get("status") == "ok" for row in group)
        errors = sum(row.get("status") == "error" for row in group)
        skipped = sum(row.get("status") == "skipped" for row in group)
        first_block = None
        attempted_count = 0
        for row in group:
            if row.get("attempted"):
                attempted_count += 1
            if row.get("error_class") in BLOCKING_CLASSES and first_block is None:
                first_block = attempted_count
        block_text = "không gặp" if first_block is None else str(first_block)
        lines.append(f"Tổng: {total}; ok: {ok}; lỗi: {errors}; bỏ qua: {skipped}; video thử thứ gặp chặn: {block_text}.")
        lines.append("")
        lines.append("| video_id | status | error_class | js_runtime_warning | audio_format_count | total_s | track_match | offset_ms | bytes | format |")
        lines.append("|---|---|---|---|---:|---:|---|---:|---:|---|")
        for row in group:
            file_container = row.get("file_container") or row.get("container")
            fmt = "/".join(str(value or "-") for value in (row.get("file_ext"), file_container, row.get("file_codec"), row.get("file_language")))
            lines.append(
                "| {video_id} | {status} | {error_class} | {js_runtime_warning} | {audio_format_count} | {total_s} | {track_match} | {offset_ms} | {downloaded_bytes} | {fmt} |".format(
                    video_id=row.get("video_id"),
                    status=row.get("status"),
                    error_class=row.get("error_class"),
                    js_runtime_warning=format_nullable(row.get("js_runtime_warning")),
                    audio_format_count=row.get("audio_format_count") or 0,
                    total_s=format_seconds(row.get("total_s")),
                    track_match=format_nullable(row.get("track_match")),
                    offset_ms=format_nullable(row.get("offset_ms")),
                    downloaded_bytes=row.get("downloaded_bytes") or 0,
                    fmt=fmt,
                )
            )
        lines.append("")
    return "\n".join(lines)


def result_key(row: dict[str, Any]) -> tuple[str, str, str, str]:
    return (
        str(row.get("run_id") or ""),
        str(row.get("environment") or ""),
        str(row.get("scenario") or ""),
        str(row.get("video_id") or ""),
    )


def read_offsets(path: Path) -> dict[tuple[str, str, str, str], dict[str, Any]]:
    if not path.exists():
        raise SystemExit(f"Không tìm thấy offsets TSV: {path}")
    lines = [line for line in path.read_text(encoding="utf-8").splitlines() if line.strip() and not line.lstrip().startswith("#")]
    if not lines:
        return {}
    try:
        reader = csv.DictReader(lines, delimiter="\t")
        required = {"run_id", "environment", "scenario", "video_id", "offset_ms"}
        missing = required - set(reader.fieldnames or [])
        if missing:
            raise SystemExit(f"offsets TSV thiếu cột: {', '.join(sorted(missing))}")
        offsets: dict[tuple[str, str, str, str], dict[str, Any]] = {}
        for index, raw in enumerate(reader, start=2):
            key = tuple(str(raw.get(part) or "").strip() for part in ("run_id", "environment", "scenario", "video_id"))
            if not all(key):
                raise SystemExit(f"offsets TSV dòng {index}: run_id, environment, scenario và video_id là bắt buộc")
            offset_text = str(raw.get("offset_ms") or "").strip()
            try:
                offset_ms = float(offset_text) if offset_text else None
            except ValueError:
                raise SystemExit(f"offsets TSV dòng {index}: offset_ms không phải số") from None
            if key in offsets:
                raise SystemExit(f"offsets TSV dòng {index}: trùng khóa lượt chạy")
            offsets[key] = {"offset_ms": offset_ms, "note": str(raw.get("note") or "").strip()}
        return offsets
    except csv.Error as exc:
        raise SystemExit(f"Không parse được offsets TSV: {exc}") from exc


def validate_offset_keys(rows: list[dict[str, Any]]) -> None:
    seen = set()
    for row in rows:
        if row.get("status") != "ok":
            continue
        key = result_key(row)
        if not all(key) or key in seen:
            raise SystemExit("JSONL thiếu hoặc trùng khóa lượt thành công; không thể gán offset")
        seen.add(key)


def apply_offsets(rows: list[dict[str, Any]], offsets_path: str | None) -> list[dict[str, Any]]:
    if not offsets_path:
        return rows
    validate_offset_keys(rows)
    offsets = read_offsets(Path(offsets_path))
    merged = []
    for row in rows:
        copy = dict(row)
        if copy.get("status") == "ok":
            measurement = offsets.get(result_key(copy))
            if measurement is not None and measurement["offset_ms"] is not None:
                copy["offset_ms"] = measurement["offset_ms"]
                copy["offset_method"] = "manual_offset_file"
        merged.append(copy)
    return merged


def write_offsets_template(rows: list[dict[str, Any]], output_path: Path) -> None:
    validate_offset_keys(rows)
    existing = read_offsets(output_path) if output_path.exists() else {}
    merged = dict(existing)
    for row in rows:
        if row.get("status") != "ok":
            continue
        key = result_key(row)
        merged.setdefault(key, {"offset_ms": None, "note": ""})
    with output_path.open("w", encoding="utf-8", newline="") as fh:
        writer = csv.writer(fh, delimiter="\t", lineterminator="\n")
        writer.writerow(["run_id", "environment", "scenario", "video_id", "offset_ms", "note"])
        for key, measurement in merged.items():
            offset_ms = measurement.get("offset_ms")
            offset_text = "" if offset_ms is None else format(float(offset_ms), "g")
            note = WHITESPACE_RE.sub(" ", str(measurement.get("note") or "")).strip()
            writer.writerow([*key, offset_text, note])


def load_jsonl_rows(names: list[str]) -> list[dict[str, Any]]:
    rows = []
    for name in names:
        with open(name, encoding="utf-8") as fh:
            rows.extend(json.loads(line) for line in fh if line.strip())
    return rows


def command_summarize(args: argparse.Namespace) -> int:
    rows = load_jsonl_rows(args.jsonl)
    text = summarize_rows(apply_offsets(rows, args.offsets))
    if args.output:
        Path(args.output).write_text(text + "\n", encoding="utf-8")
    else:
        print(text)
    return 0


def command_offsets_template(args: argparse.Namespace) -> int:
    rows = load_jsonl_rows(args.jsonl)
    output_path = Path(args.output)
    write_offsets_template(rows, output_path)
    print(f"Offsets template: {output_path}")
    return 0


def command_run(args: argparse.Namespace) -> int:
    ytdlp = Path(args.yt_dlp).resolve() if args.yt_dlp else ytdlp_path()
    if not ytdlp.exists():
        raise SystemExit("Chưa có yt-dlp pinned. Chạy: python3 spikes/audio-source/run_spike.py bootstrap")
    if args.deno_path:
        deno_path = Path(args.deno_path).resolve()
        if not deno_path.is_file() or not os.access(deno_path, os.X_OK):
            raise SystemExit(f"deno_path không phải file chạy được: {deno_path}")
        args.deno_path = str(deno_path)
    rows = read_rows(Path(args.input))
    scenarios = [part.strip() for part in args.scenarios.split(",") if part.strip()]
    invalid = sorted(set(scenarios) - {"with-deno", "without-deno"})
    if invalid:
        raise SystemExit(f"scenario không hợp lệ: {', '.join(invalid)}")
    if not scenarios or len(set(scenarios)) != len(scenarios):
        raise SystemExit("Danh sách scenario trống hoặc trùng lặp")
    max_duration_s = None if args.full else args.max_duration_s
    run_id = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    output_dir = Path(args.output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    jsonl_path = output_dir / f"{run_id}-{args.environment}.jsonl"
    summary_path = output_dir / f"{run_id}-{args.environment}.md"
    versions = tool_versions(ytdlp, args.deno_path or shutil.which("deno"))
    written: list[dict[str, Any]] = []
    stop_all = False

    with jsonl_path.open("x", encoding="utf-8") as fh:
        for scenario in scenarios:
            deno_executable = None
            missing_deno = False
            if scenario == "with-deno":
                candidate = args.deno_path or shutil.which("deno")
                if candidate:
                    deno_executable = str(Path(candidate).resolve()) if args.deno_path else candidate
                else:
                    missing_deno = True
            for row in rows:
                if stop_all:
                    break
                if missing_deno:
                    result = initial_result(row, args.environment, scenario, run_id)
                    result = finish_error(result, "skipped_missing_deno", "không tìm thấy deno trong PATH")
                else:
                    result = run_one(
                        row=row,
                        ytdlp=ytdlp,
                        environment=args.environment,
                        scenario=scenario,
                        deno_executable=deno_executable,
                        run_id=run_id,
                        max_duration_s=max_duration_s,
                        max_filesize=args.max_filesize,
                        pause_before_cleanup=args.pause_before_cleanup,
                    )
                result["tool_versions"] = versions
                fh.write(json.dumps(result, ensure_ascii=False, sort_keys=True) + "\n")
                fh.flush()
                written.append(result)
                print(f"{scenario} {row.video_id}: {result['status']} {result['error_class']}")
                if result["error_class"] in BLOCKING_CLASSES:
                    print(f"Dừng run vì gặp {result['error_class']}; không thử thêm video hay scenario.")
                    stop_all = True
                if result.get("attempted") and not stop_all:
                    time.sleep(args.sleep_between_s)
            if stop_all:
                break

    summary_path.write_text(summarize_rows(written) + "\n", encoding="utf-8")
    print(f"JSONL: {jsonl_path}")
    print(f"Summary: {summary_path}")
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Harness spike nguồn audio yt-dlp không cookie")
    sub = parser.add_subparsers(dest="command", required=True)
    boot = sub.add_parser("bootstrap", help="tải yt-dlp đã ghim và xác minh SHA256")
    boot.set_defaults(func=bootstrap)

    run = sub.add_parser("run", help="chạy ma trận video × scenario")
    run.add_argument("--input", required=True, help="TSV video đầu vào")
    run.add_argument("--environment", required=True, choices=("home", "oracle"), help="nhãn môi trường tách biệt")
    run.add_argument("--scenarios", default="with-deno,without-deno", help="danh sách phân cách bằng dấu phẩy")
    run.add_argument("--deno-path", help="đường dẫn binary deno khi không nằm trong PATH")
    run.add_argument("--yt-dlp", help="đường dẫn yt-dlp pinned đã bootstrap")
    run.add_argument("--output-dir", default=str(RESULTS_DIR))
    run.add_argument("--max-duration-s", type=int, default=180, help="bỏ qua video dài hơn trần này")
    run.add_argument("--max-filesize", default="25M", help="trần truyền cho yt-dlp")
    run.add_argument("--full", action="store_true", help="bỏ trần duration cho run chính thức trên máy nhà")
    run.add_argument("--sleep-between-s", type=float, default=5.0, help="nghỉ giữa hai video có truy cập mạng")
    run.add_argument("--pause-before-cleanup", action="store_true", help="dừng sau mỗi download hợp lệ để đo tay trước khi xóa file tạm")
    run.set_defaults(func=command_run)

    offsets_template = sub.add_parser("offsets-template", help="tạo/cập nhật offsets TSV cho các lượt download thành công")
    offsets_template.add_argument("jsonl", nargs="+")
    offsets_template.add_argument("--output", default=str(SPIKE_DIR / "offsets.local.tsv"), help="đường dẫn offsets TSV local")
    offsets_template.set_defaults(func=command_offsets_template)

    summary = sub.add_parser("summarize", help="tổng hợp một hoặc nhiều JSONL thành Markdown")
    summary.add_argument("jsonl", nargs="+")
    summary.add_argument("--offsets", help="offsets TSV đo tay theo run/environment/scenario/video")
    summary.add_argument("--output")
    summary.set_defaults(func=command_summarize)
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    return int(args.func(args))


if __name__ == "__main__":
    raise SystemExit(main())
