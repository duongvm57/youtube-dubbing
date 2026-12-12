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


def failure(kind="other", note=""):
    result = {"status": "track_error", "error_kind": kind}
    if note:
        result["notes"] = note
    return result


def bot_block(stderr):
    text = stderr.decode("utf-8", "replace").lower()
    if "not a bot" in text or "captcha" in text or "unusual traffic" in text:
        return "bot"
    return ""


def printed_metadata(stdout):
    for line in reversed(stdout.decode("utf-8", "replace").splitlines()):
        if not line.strip():
            continue
        try:
            return json.loads(line)
        except ValueError:
            continue
    return None


def original_asr_lang(lang):
    if lang.startswith("a-"):
        lang = lang[2:]
    return lang if lang.endswith("-orig") else f"{lang}-orig"


def subtitle_lang_request(lang, kind):
    return original_asr_lang(lang) if kind == "asr" else lang


def choose_requested_track(requested, lang, kind):
    if not isinstance(requested, dict):
        return None, None
    keys = [original_asr_lang(lang), lang] if kind == "asr" else [lang]
    for key in dict.fromkeys(keys):
        track_info = requested.get(key)
        if isinstance(track_info, dict):
            return key, track_info
    return None, None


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
            "--sub-format", "json3", "--sub-langs", subtitle_lang_request(lang, kind),
            "--print", "%(.{id,requested_subtitles})j", "-o", "track.%(ext)s",
            f"https://www.youtube.com/watch?v={video_id}",
        ]
        epoch_ms = time.time_ns() // 1_000_000
        started = time.monotonic()
        try:
            proc = subprocess.run(command, cwd=work, capture_output=True, timeout=90)
        except subprocess.TimeoutExpired:
            return failure(note="ytdlp_timeout=90s")
        for code in ("429", "403"):
            if f"HTTP Error {code}".encode() in proc.stderr:
                return failure(code)
        if bot_block(proc.stderr):
            return failure(note="block=bot")
        if proc.returncode:
            return failure()
        metadata = printed_metadata(proc.stdout)
        if metadata is None:
            return failure()
        if not isinstance(metadata, dict) or metadata.get("id") != video_id:
            return failure()
        requested = metadata.get("requested_subtitles")
        track_key, track_info = choose_requested_track(requested, lang, kind)
        path = Path(work) / f"track.{track_key or lang}.json3"
        if requested is None or requested == {}:
            if proc.stderr.strip() or path.exists() or list(Path(work).glob("track.*.json3")):
                return failure()
            return {"status": "no_track"}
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
        return {"status": "read", **counts, "first_cue_latency_ms": elapsed, "notes": f"server_track={track_key}"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("page", type=Path)
    parser.add_argument("--lang", required=True)
    parser.add_argument("--kind", choices=["manual", "asr"], required=True)
    parser.add_argument("--yt-dlp", default="yt-dlp")
    parser.add_argument("--timing", type=Path, help="Ghi mốc đo local cho cùng máy với player")
    parser.add_argument("--expect-video-id", help="Bắt buộc video_ref của case khớp video id này")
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
    if args.expect_video_id and args.expect_video_id != video_id:
        raise ValueError("video_ref của case không khớp video đang mở")
    binary = str(Path(args.yt_dlp).resolve()) if Path(args.yt_dlp).is_file() else args.yt_dlp
    if args.timing and args.timing.exists():
        raise ValueError("File timing đã tồn tại, chọn đường dẫn mới")
    timing = {}
    result = measure(binary, video_id, args.lang, args.kind, timing)
    measure_notes = result.pop("notes", "")
    notes = [f"yt-dlp={VERSION};track={args.lang};kind={args.kind}"]
    if measure_notes:
        notes.append(measure_notes)
    result["notes"] = ";".join(notes)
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
