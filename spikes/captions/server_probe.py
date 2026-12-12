"""Measure a single server-side caption lookup. No browser credentials or retries."""
import argparse
import json
import re
import subprocess
import tempfile
import time
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import captions_spike as csv_gate


VERSION = "2026.12.06"
PROBE = Path(__file__).resolve().parent / "probe" / "caption-probe.js"


def failure(kind="other"):
    return {"status": "track_error", "error_kind": kind}


def measure(binary, video_id, lang, kind, timing=None):
    if not csv_gate.YOUTUBE_VIDEO_ID.fullmatch(video_id) or not re.fullmatch(r"[a-zA-Z0-9-]+", lang):
        raise ValueError("Video ID hoặc mã ngôn ngữ không hợp lệ")
    base = [binary, "--ignore-config", "--no-cookies", "--no-cookies-from-browser"]
    version = subprocess.run([*base, "--version"], capture_output=True, timeout=15)
    if version.returncode or version.stdout.strip() != VERSION.encode():
        raise ValueError(f"Cần yt-dlp {VERSION}")
    with tempfile.TemporaryDirectory(prefix="dubflow-caption-") as work:
        command = [
            *base, "--no-playlist", "--no-simulate", "--skip-download", "--no-cache-dir",
            "--retries", "0", "--extractor-retries", "0", "--fragment-retries", "0",
            "--write-subs" if kind == "manual" else "--write-auto-subs",
            "--sub-format", "json3", "--sub-langs", lang,
            "--print", "%(.{id,requested_subtitles})j", "-o", "track.%(ext)s",
            f"https://www.youtube.com/watch?v={video_id}",
        ]
        epoch_ms = time.time_ns() // 1_000_000
        started = time.monotonic()
        try:
            proc = subprocess.run(command, cwd=work, capture_output=True, timeout=90)
        except subprocess.TimeoutExpired:
            return failure()
        for code in ("429", "403"):
            if f"HTTP Error {code}".encode() in proc.stderr:
                return failure(code)
        if proc.returncode:
            return failure()
        try:
            metadata = json.loads(proc.stdout)
        except ValueError:
            return failure()
        if not isinstance(metadata, dict) or metadata.get("id") != video_id:
            return failure()
        path = Path(work) / f"track.{lang}.json3"
        requested = metadata.get("requested_subtitles")
        if requested is None or requested == {}:
            if proc.stderr.strip() or path.exists():
                return failure()
            return {"status": "no_track"}
        track_info = requested.get(lang) if isinstance(requested, dict) else None
        if not isinstance(track_info, dict) or track_info.get("ext") != "json3":
            return failure()
        if "tlang" in parse_qs(urlsplit(track_info.get("url", "")).query):
            return failure()
        if not path.is_file():
            return failure()
        if not path.stat().st_size:
            return failure("0_byte")
        with path.open("rb") as track:
            parsed = subprocess.run(["node", str(PROBE)], stdin=track, capture_output=True, timeout=15)
        if parsed.returncode:
            return failure()
        counts = json.loads(parsed.stdout)
        if not counts["text_cue_count"]:
            return failure()
        elapsed = round((time.monotonic() - started) * 1000)
        minutes = counts.pop("minutes")
        target = counts.pop("target")
        if timing is not None:
            timing.update(video=video_id, started=epoch_ms, ready=epoch_ms + elapsed, minutes=minutes, target=target)
        return {"status": "read", **counts, "first_cue_latency_ms": elapsed}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("page", type=Path)
    parser.add_argument("--lang", required=True)
    parser.add_argument("--kind", choices=["manual", "asr"], required=True)
    parser.add_argument("--yt-dlp", default="yt-dlp")
    parser.add_argument("--timing", type=Path, help="Ghi mốc đo local cho cùng máy với player")
    args = parser.parse_args()
    page = csv_gate.load_case_import(args.page)
    csv_gate.validate_case_import(page)
    if set(page["sources"]) != {"page"}:
        raise ValueError("Cần file JSON chỉ có nguồn page")
    videos, errors, _ = csv_gate.parse_videos(csv_gate.read_csv(args.directory / "videos.csv", csv_gate.VIDEO_FIELDS))
    if errors or page["case_id"] not in videos:
        raise ValueError("Danh sách video hoặc case_id không hợp lệ")
    video_id = csv_gate.canonical_video_id(videos[page["case_id"]].video_ref)
    if not video_id:
        raise ValueError("Chưa có video_ref")
    binary = str(Path(args.yt_dlp).resolve()) if Path(args.yt_dlp).is_file() else args.yt_dlp
    if args.timing and args.timing.exists():
        raise ValueError("File timing đã tồn tại, chọn đường dẫn mới")
    timing = {}
    result = measure(binary, video_id, args.lang, args.kind, timing)
    result["notes"] = f"yt-dlp={VERSION};track={args.lang};kind={args.kind}"
    page["sources"] = {"server": result}
    if timing and args.timing:
        with args.timing.open("x", encoding="utf-8") as output:
            json.dump({**timing, "payload": page}, output)
    print(json.dumps(page, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except (csv_gate.UsageError, ValueError, OSError, subprocess.TimeoutExpired) as error:
        raise SystemExit(str(error)) from None
