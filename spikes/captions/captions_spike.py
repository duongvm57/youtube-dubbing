#!/usr/bin/env python3
"""Tạo mẫu đo và tổng hợp kết quả spike phụ đề.

  captions_spike.py init <thư-mục> [--force]
  captions_spike.py summarize <thư-mục>
  captions_spike.py import-case <thư-mục> <case.json>
  captions_spike.py self-test
"""
import argparse
import csv
import errno
import json
import math
import os
import re
import subprocess
import sys
import tempfile
import time
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

try:
    import fcntl
except ImportError:
    fcntl = None

try:
    import msvcrt
except ImportError:
    msvcrt = None

BROWSERS = ("chrome", "edge")
AUTHS = ("signed_in", "signed_out")
SOURCES = ("page", "server")
STATUSES = ("read", "no_track", "track_error")
ERROR_KINDS = ("0_byte", "403", "429", "other")
REQUIRED_TAGS = {"manual", "asr", "multi_language", "has_vi", "shorts"}

VIDEO_FIELDS = ["case_id", "expected_track", "tags", "video_ref", "notes"]
MEASUREMENT_FIELDS = [
    "case_id",
    "browser",
    "browser_version",
    "auth",
    "source",
    "status",
    "error_kind",
    "first_cue_latency_ms",
    "next_minute_cue_ready",
    "seek_timestamp_error_ms",
    "text_cue_count",
    "segment_count",
    "notes",
]


class UsageError(Exception):
    pass


@dataclass(frozen=True)
class Video:
    case_id: str
    expected_track: bool
    tags: frozenset[str]
    video_ref: str
    notes: str


@dataclass(frozen=True)
class Measurement:
    case_id: str
    browser: str
    browser_version: str
    auth: str
    source: str
    status: str
    error_kind: str
    first_cue_latency_ms: float | None
    next_minute_cue_ready: str
    seek_timestamp_error_ms: float | None
    text_cue_count: int | None
    segment_count: int | None
    notes: str


def clean(row):
    return {key: (value or "").strip() for key, value in row.items()}


def template_videos():
    tags = [
        "manual",
        "manual;has_vi",
        "asr",
        "asr;has_vi",
        "manual;multi_language",
        "asr;multi_language",
        "manual;shorts",
        "asr;shorts",
        "manual;multi_language;has_vi",
        "asr;multi_language;has_vi",
        "manual",
        "asr",
        "manual;has_vi",
        "asr;multi_language",
        "no_captions",
    ]
    rows = []
    for index, tag_list in enumerate(tags, 1):
        rows.append(
            {
                "case_id": f"V{index:02d}",
                "expected_track": "no" if index == 15 else "yes",
                "tags": tag_list,
                "video_ref": "",
                "notes": "",
            }
        )
    return rows


def template_measurements(videos):
    rows = []
    for browser in BROWSERS:
        for auth in AUTHS:
            for video in videos:
                for source in SOURCES:
                    rows.append(
                        {
                            "case_id": video["case_id"],
                            "browser": browser,
                            "browser_version": "",
                            "auth": auth,
                            "source": source,
                            "status": "",
                            "error_kind": "",
                            "first_cue_latency_ms": "",
                            "next_minute_cue_ready": "",
                            "seek_timestamp_error_ms": "",
                            "text_cue_count": "",
                            "segment_count": "",
                            "notes": "",
                        }
                    )
    return rows


def write_csv(path, fields, rows):
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def write_csv_handle(handle, fields, rows):
    writer = csv.DictWriter(handle, fieldnames=fields, lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)


DATA_LOCK_NAME = ".captions.lock"
LOCK_CONFLICT_ERRNOS = {
    errno.EACCES,
    errno.EAGAIN,
    getattr(errno, "EDEADLK", errno.EACCES),
    getattr(errno, "EDEADLOCK", errno.EACCES),
}


def acquire_file_lock(fd):
    if fcntl is not None:
        fcntl.flock(fd, fcntl.LOCK_EX)
        return
    if msvcrt is not None:
        while True:
            try:
                os.lseek(fd, 0, os.SEEK_SET)
                msvcrt.locking(fd, msvcrt.LK_NBLCK, 1)
                return
            except OSError as error:
                if error.errno not in LOCK_CONFLICT_ERRNOS:
                    raise
                time.sleep(0.02)
    raise UsageError("nền tảng này không có cơ chế file lock được hỗ trợ")


def release_file_lock(fd):
    if fcntl is not None:
        fcntl.flock(fd, fcntl.LOCK_UN)
        return
    if msvcrt is not None:
        os.lseek(fd, 0, os.SEEK_SET)
        msvcrt.locking(fd, msvcrt.LK_UNLCK, 1)


@contextmanager
def dataset_lock(directory):
    if not directory.exists():
        raise UsageError(f"thiếu {directory}")
    flags = os.O_RDWR | os.O_CREAT | getattr(os, "O_BINARY", 0)
    fd = os.open(directory / DATA_LOCK_NAME, flags, 0o666)
    try:
        acquire_file_lock(fd)
        try:
            yield
        finally:
            release_file_lock(fd)
    finally:
        os.close(fd)


def write_templates(directory, force):
    directory.mkdir(parents=True, exist_ok=True)
    targets = {
        "videos.csv": (VIDEO_FIELDS, template_videos()),
        "measurements.csv": (MEASUREMENT_FIELDS, template_measurements(template_videos())),
    }
    with dataset_lock(directory):
        existing = [name for name in targets if (directory / name).exists()]
        if existing and not force:
            raise UsageError(f"đã có {', '.join(existing)} trong {directory}; dùng --force nếu muốn ghi đè")
        for name, (fields, rows) in targets.items():
            atomic_write_csv(directory / name, fields, rows)
    return sorted(targets)


def read_csv(path, fields):
    if not path.exists():
        raise UsageError(f"thiếu {path}")
    with path.open(encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        fieldnames = reader.fieldnames or []
        missing = [field for field in fields if field not in fieldnames]
        if missing:
            raise UsageError(f"{path} thiếu cột: {', '.join(missing)}")
        extra = [field for field in fieldnames if field not in fields]
        if extra:
            raise UsageError(f"{path} có cột ngoài schema: {', '.join(extra)}")
        rows = []
        for line, row in enumerate(reader, 2):
            if None in row:
                raise UsageError(f"{path}:{line} có nhiều ô hơn header")
            rows.append(clean(row))
        return rows


def parse_number(row, field, line, errors, integer=False, signed=True):
    text = row[field]
    if not text:
        return None
    try:
        value = int(text) if integer else float(text)
    except ValueError:
        errors.append(f"dòng {line}: {field} phải là số, nhận '{text}'")
        return None
    if isinstance(value, float) and not math.isfinite(value):
        errors.append(f"dòng {line}: {field} phải là số hữu hạn")
        return None
    if not signed and value < 0:
        errors.append(f"dòng {line}: {field} không được âm")
        return None
    return value


YOUTUBE_VIDEO_ID = re.compile(r"^[A-Za-z0-9_-]{11}$")


def canonical_video_id(text):
    if YOUTUBE_VIDEO_ID.fullmatch(text):
        return text
    try:
        parsed = urlsplit(text)
    except ValueError:
        return None
    if parsed.scheme not in ("http", "https"):
        return None
    host = (parsed.hostname or "").rstrip(".").lower()
    candidate = ""
    if host == "youtu.be":
        parts = [part for part in parsed.path.split("/") if part]
        candidate = parts[0] if parts else ""
    elif host == "youtube.com" or host.endswith(".youtube.com"):
        parts = [part for part in parsed.path.split("/") if part]
        if parsed.path == "/watch":
            candidate = parse_qs(parsed.query).get("v", [""])[0]
        elif len(parts) >= 2 and parts[0] in ("shorts", "embed", "live", "v"):
            candidate = parts[1]
    return candidate if YOUTUBE_VIDEO_ID.fullmatch(candidate) else None


def parse_videos(rows):
    errors = []
    videos = {}
    refs = {}
    for offset, row in enumerate(rows, 2):
        case_id = row["case_id"]
        if not case_id:
            errors.append(f"dòng {offset}: thiếu case_id")
            continue
        if case_id in videos:
            errors.append(f"dòng {offset}: case_id trùng {case_id}")
            continue
        expected = row["expected_track"].lower()
        if expected not in ("yes", "no"):
            errors.append(f"dòng {offset}: expected_track phải là yes hoặc no")
            continue
        video_ref = row["video_ref"]
        if video_ref:
            canonical = canonical_video_id(video_ref)
            if canonical is None:
                errors.append(f"dòng {offset}: video_ref không phải video YouTube hợp lệ")
                continue
            if canonical in refs:
                errors.append(f"dòng {offset}: trùng video với case {refs[canonical]}")
                continue
            refs[canonical] = case_id
        videos[case_id] = Video(
            case_id=case_id,
            expected_track=expected == "yes",
            tags=frozenset(tag for tag in (part.strip() for part in row["tags"].split(";")) if tag),
            video_ref=video_ref,
            notes=row["notes"],
        )
    if len(videos) != 15:
        errors.append(f"videos.csv phải có đúng 15 case khác nhau, hiện có {len(videos)}")
    yes_count = sum(video.expected_track for video in videos.values())
    if yes_count != 14 or len(videos) - yes_count != 1:
        errors.append(f"videos.csv phải có 14 case expected_track=yes và 1 case no, hiện có {yes_count}/15 yes")
    covered = set().union(*(video.tags for video in videos.values() if video.expected_track)) if videos else set()
    coverage_missing = sorted(REQUIRED_TAGS - covered)
    return videos, errors, coverage_missing


def parse_measurements(rows, videos):
    errors = []
    warnings = []
    measurements = {}
    for line, row in enumerate(rows, 2):
        case_id = row["case_id"]
        browser = row["browser"].lower()
        auth = row["auth"].lower()
        source = row["source"].lower()
        status = row["status"].lower()
        error_kind = row["error_kind"].lower()
        next_ready = row["next_minute_cue_ready"].lower()
        valid = True
        if case_id not in videos:
            errors.append(f"dòng {line}: case_id không có trong videos.csv: {case_id or '<trống>'}")
            valid = False
        for field, value, allowed in (
            ("browser", browser, BROWSERS),
            ("auth", auth, AUTHS),
            ("source", source, SOURCES),
        ):
            if value not in allowed:
                errors.append(f"dòng {line}: {field} phải là một trong {', '.join(allowed)}")
                valid = False
        if status and status not in STATUSES:
            errors.append(f"dòng {line}: status phải là một trong {', '.join(STATUSES)} hoặc để trống")
            valid = False
        if error_kind and error_kind not in ERROR_KINDS:
            errors.append(f"dòng {line}: error_kind phải là một trong {', '.join(ERROR_KINDS)} hoặc để trống")
            valid = False
        if next_ready and next_ready not in ("yes", "no"):
            errors.append(f"dòng {line}: next_minute_cue_ready phải là yes, no hoặc để trống")
            valid = False
        latency = parse_number(row, "first_cue_latency_ms", line, errors, signed=False)
        seek_error = parse_number(row, "seek_timestamp_error_ms", line, errors)
        cue_count = parse_number(row, "text_cue_count", line, errors, integer=True, signed=False)
        segment_count = parse_number(row, "segment_count", line, errors, integer=True, signed=False)
        if status == "read":
            if cue_count == 0 or segment_count == 0:
                errors.append(f"dòng {line}: text_cue_count và segment_count của read phải dương")
                valid = False
            if cue_count is not None and segment_count is not None and segment_count > cue_count:
                errors.append(f"dòng {line}: segment_count không được vượt text_cue_count")
                valid = False
        key = (case_id, browser, auth, source)
        if key in measurements:
            errors.append(f"dòng {line}: trùng measurement cho {case_id}/{browser}/{auth}/{source}")
            valid = False
        if status in ("read", "no_track") and error_kind:
            errors.append(f"dòng {line}: status {status} không được có error_kind")
            valid = False
        metric_values = [latency, seek_error, cue_count, segment_count]
        if status == "no_track" and (any(value is not None for value in metric_values) or next_ready):
            warnings.append(f"dòng {line}: no_track có metric đi kèm; metric này không tham gia tổng hợp")
        if not status and (error_kind or next_ready or any(value is not None for value in metric_values)):
            warnings.append(f"dòng {line}: có dữ liệu nhưng thiếu status; hàng này vẫn tính là thiếu")
        if valid:
            measurements[key] = Measurement(
                case_id=case_id,
                browser=browser,
                browser_version=row["browser_version"],
                auth=auth,
                source=source,
                status=status,
                error_kind=error_kind,
                first_cue_latency_ms=latency,
                next_minute_cue_ready=next_ready,
                seek_timestamp_error_ms=seek_error,
                text_cue_count=cue_count,
                segment_count=segment_count,
                notes=row["notes"],
            )
    versions = {}
    for measurement in measurements.values():
        if measurement.browser_version:
            versions.setdefault(measurement.browser, set()).add(measurement.browser_version)
    for browser, browser_versions in sorted(versions.items()):
        if len(browser_versions) > 1:
            errors.append(f"browser {browser} có nhiều browser_version: {', '.join(sorted(browser_versions))}")
    return measurements, errors, warnings


def missing_fields(video, measurement):
    if measurement is None:
        return ["row"]
    missing = []
    if not measurement.browser_version:
        missing.append("browser_version")
    if not measurement.status:
        missing.append("status")
    elif measurement.status == "track_error" and not measurement.error_kind:
        missing.append("error_kind")
    elif measurement.status == "read":
        required = (
            ("first_cue_latency_ms", measurement.first_cue_latency_ms),
            ("next_minute_cue_ready", measurement.next_minute_cue_ready),
            ("seek_timestamp_error_ms", measurement.seek_timestamp_error_ms),
            ("text_cue_count", measurement.text_cue_count),
            ("segment_count", measurement.segment_count),
        )
        missing.extend(name for name, value in required if value in (None, ""))
    if not video.video_ref:
        missing.append("video_ref")
    return missing


def evaluate_scope(videos, measurements, browser, auth, coverage_complete):
    results = []
    for video in sorted(videos.values(), key=lambda item: item.case_id):
        by_source = {}
        missing = []
        for source in SOURCES:
            measurement = measurements.get((video.case_id, browser, auth, source))
            by_source[source] = measurement
            fields = missing_fields(video, measurement)
            if fields:
                missing.append(f"{source}:{'+'.join(fields)}")
        statuses = [measurement.status for measurement in by_source.values() if measurement]
        if video.expected_track:
            if "read" in statuses:
                outcome = "read"
            elif missing:
                outcome = "incomplete"
            else:
                outcome = "not_read"
        else:
            if missing:
                outcome = "incomplete"
            elif "read" in statuses:
                outcome = "incorrect_read"
            elif "no_track" in statuses:
                outcome = "correct_no_track"
            else:
                outcome = "missed_no_track"
        results.append({"video": video, "by_source": by_source, "missing": missing, "outcome": outcome})
    yes_results = [result for result in results if result["video"].expected_track]
    control = next((result for result in results if not result["video"].expected_track), None)
    read_count = sum(result["outcome"] == "read" for result in yes_results)
    incomplete_cases = [result for result in results if result["missing"]]
    control_correct = control is not None and control["outcome"] == "correct_no_track"
    if incomplete_cases or not coverage_complete:
        gate = "INCONCLUSIVE"
    elif read_count >= 12 and control_correct:
        gate = "PASS"
    else:
        gate = "FAIL"
    return {
        "results": results,
        "read_count": read_count,
        "incomplete_cases": incomplete_cases,
        "control": control,
        "control_correct": control_correct,
        "gate": gate,
    }


def percentile(values, fraction):
    if not values:
        return None
    ordered = sorted(values)
    return ordered[max(0, math.ceil(len(ordered) * fraction) - 1)]


def fmt_number(value):
    if value is None:
        return "n/a"
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value)


def source_label(measurement):
    if measurement is None or not measurement.status:
        return "missing"
    if measurement.status == "track_error":
        return f"track_error/{measurement.error_kind or 'missing_kind'}"
    return measurement.status


def scoped_measurements(measurements, browser, auth, source):
    return [
        measurement
        for measurement in measurements.values()
        if measurement.browser == browser and measurement.auth == auth and measurement.source == source
    ]


def metric_lines(measurements):
    lines = ["## Thời gian tới cue đầu tiên", "", "| browser | auth | source | n read | p50 ms | p95 ms |", "|---|---|---|---:|---:|---:|"]
    for browser in BROWSERS:
        for auth in AUTHS:
            for source in SOURCES:
                rows = [row for row in scoped_measurements(measurements, browser, auth, source) if row.status == "read"]
                latencies = [row.first_cue_latency_ms for row in rows if row.first_cue_latency_ms is not None]
                lines.append(
                    f"| {browser} | {auth} | {source} | {len(rows)} | {fmt_number(percentile(latencies, 0.50))} | {fmt_number(percentile(latencies, 0.95))} |"
                )
    lines.extend(["", "## Sẵn sàng phút kế tiếp, cue và lệch timestamp", "", "| browser | auth | source | read | next-minute yes/read | cue p50 | segment p50 | seek abs p95 ms |", "|---|---|---|---:|---:|---:|---:|---:|"])
    for browser in BROWSERS:
        for auth in AUTHS:
            for source in SOURCES:
                rows = [row for row in scoped_measurements(measurements, browser, auth, source) if row.status == "read"]
                ready = sum(row.next_minute_cue_ready == "yes" for row in rows)
                cues = [row.text_cue_count for row in rows if row.text_cue_count is not None]
                segments = [row.segment_count for row in rows if row.segment_count is not None]
                seeks = [abs(row.seek_timestamp_error_ms) for row in rows if row.seek_timestamp_error_ms is not None]
                lines.append(
                    f"| {browser} | {auth} | {source} | {len(rows)} | {ready}/{len(rows)} | {fmt_number(percentile(cues, 0.50))} | {fmt_number(percentile(segments, 0.50))} | {fmt_number(percentile(seeks, 0.95))} |"
                )
    return lines


def overall_conclusion(evaluations, coverage_missing):
    signed_in_gates = {browser: evaluations[(browser, "signed_in")]["gate"] for browser in BROWSERS}
    incomplete_scopes = [
        f"{browser}/{auth} ({len(evaluations[(browser, auth)]['incomplete_cases'])} case)"
        for browser in BROWSERS
        for auth in AUTHS
        if evaluations[(browser, auth)]["incomplete_cases"]
    ]
    reasons = []
    if coverage_missing:
        reasons.append("Thiếu phủ nhóm video bắt buộc: " + ", ".join(coverage_missing))
    if incomplete_scopes:
        reasons.append("Thiếu dữ liệu bắt buộc ở " + ", ".join(incomplete_scopes))
    inconclusive_signed_in = [browser for browser, gate in signed_in_gates.items() if gate == "INCONCLUSIVE"]
    if inconclusive_signed_in:
        reasons.append("Gate signed_in chưa đủ ở " + ", ".join(inconclusive_signed_in))
    if reasons:
        return "INCONCLUSIVE", reasons
    if all(gate == "PASS" for gate in signed_in_gates.values()):
        return "PASS", ["Cả hai gate signed_in đều PASS và dữ liệu đối chiếu signed_out đã đủ"]
    failed = [browser for browser, gate in signed_in_gates.items() if gate != "PASS"]
    return "FAIL", ["Gate signed_in không đạt ở " + ", ".join(failed)]


def build_report(directory, videos, measurements, coverage_missing, warnings):
    evaluations = {
        (browser, auth): evaluate_scope(videos, measurements, browser, auth, not coverage_missing)
        for browser in BROWSERS
        for auth in AUTHS
    }
    overall, overall_reasons = overall_conclusion(evaluations, coverage_missing)
    lines = [
        "# Tổng hợp spike phụ đề",
        "",
        "## Kết luận tổng thể",
        "",
        f"**{overall}**. {'; '.join(overall_reasons)}.",
        "",
        f"Dữ liệu: `{directory}`",
        "",
        "Bảng ngưỡng bên dưới chỉ tính 12/14 và ca control trên `signed_in` của từng browser. Kết luận tổng thể là INCONCLUSIVE khi thiếu bất kỳ dữ liệu bắt buộc nào của ma trận 2 browser × 2 trạng thái × 2 nguồn trên 15 video, thiếu coverage, hoặc một gate `signed_in` chưa kết luận. Khi dữ liệu đã đủ, tỷ lệ đọc thấp hoặc control sai của `signed_out` không làm kết luận tổng thể FAIL. Lỗi tải không được tính là không có track. p50/p95 dùng nearest-rank trên các hàng `read`.",
        "",
        "## Ngưỡng signed_in theo browser",
        "",
        "| browser | đọc được | ca không track | case còn thiếu | gate |",
        "|---|---:|---|---:|---|",
    ]
    for browser in BROWSERS:
        evaluation = evaluations[(browser, "signed_in")]
        control = evaluation["control"]
        control_label = control["outcome"] if control else "missing_control_case"
        lines.append(
            f"| {browser} | {evaluation['read_count']}/14 | {control_label} | {len(evaluation['incomplete_cases'])} | {evaluation['gate']} |"
        )
    lines.extend(["", "## Phiên bản trình duyệt", "", "| browser | versions đã ghi |", "|---|---|"])
    for browser in BROWSERS:
        versions = sorted({row.browser_version for row in measurements.values() if row.browser == browser and row.browser_version})
        lines.append(f"| {browser} | {', '.join(versions) if versions else 'missing'} |")
    lines.extend(["", "## Đối chiếu không đăng nhập", "", "| browser | đọc được | ca không track | case còn thiếu |", "|---|---:|---|---:|"])
    for browser in BROWSERS:
        evaluation = evaluations[(browser, "signed_out")]
        control = evaluation["control"]
        control_label = control["outcome"] if control else "missing_control_case"
        lines.append(f"| {browser} | {evaluation['read_count']}/14 | {control_label} | {len(evaluation['incomplete_cases'])} |")
    lines.extend(["", "## Chi tiết theo case", ""])
    for browser in BROWSERS:
        for auth in AUTHS:
            evaluation = evaluations[(browser, auth)]
            lines.extend([f"### {browser} / {auth}", "", "| case | expected | page | server | outcome | thiếu |", "|---|---|---|---|---|---|"])
            for result in evaluation["results"]:
                video = result["video"]
                expected = "yes" if video.expected_track else "no"
                lines.append(
                    f"| {video.case_id} | {expected} | {source_label(result['by_source']['page'])} | {source_label(result['by_source']['server'])} | {result['outcome']} | {'; '.join(result['missing']) or 'none'} |"
                )
            lines.append("")
    lines.extend(metric_lines(measurements))
    if coverage_missing:
        lines.extend(["", "## Phủ loại video", "", "Còn thiếu tag trong 14 case có track: " + ", ".join(coverage_missing) + "; gate vì vậy là INCONCLUSIVE."])
    if warnings:
        lines.extend(["", "## Cảnh báo dữ liệu", ""])
        lines.extend(f"- {warning}" for warning in warnings)
    lines.append("")
    return "\n".join(lines)


def summarize(directory):
    video_rows = read_csv(directory / "videos.csv", VIDEO_FIELDS)
    measurement_rows = read_csv(directory / "measurements.csv", MEASUREMENT_FIELDS)
    videos, video_errors, coverage_missing = parse_videos(video_rows)
    measurements, measurement_errors, warnings = parse_measurements(measurement_rows, videos)
    errors = video_errors + measurement_errors
    if errors:
        for error in errors:
            print(f"lỗi dữ liệu: {error}", file=sys.stderr)
        raise UsageError(f"{len(errors)} lỗi dữ liệu; chưa tổng hợp")
    return build_report(directory, videos, measurements, coverage_missing, warnings)


IMPORT_SOURCE_FIELDS = MEASUREMENT_FIELDS[MEASUREMENT_FIELDS.index("status") :]
IMPORT_TOP_LEVEL_FIELDS = {"case_id", "browser", "browser_version", "auth", "sources"}


def json_cell(value, label):
    if value is None:
        return ""
    if isinstance(value, bool):
        raise UsageError(f"{label} phải là string hoặc number, không phải boolean")
    if isinstance(value, int):
        return str(value)
    if isinstance(value, float):
        if not math.isfinite(value):
            raise UsageError(f"{label} phải là số hữu hạn")
        return str(int(value)) if value.is_integer() else str(value)
    if isinstance(value, str):
        return value.strip()
    raise UsageError(f"{label} phải là string hoặc number")


def reject_duplicate_json_keys(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise UsageError(f"JSON có key trùng: {key}")
        result[key] = value
    return result


def load_case_import(path):
    if not path.exists():
        raise UsageError(f"thiếu {path}")
    try:
        payload = json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=reject_duplicate_json_keys)
    except json.JSONDecodeError as error:
        raise UsageError(f"{path} không phải JSON hợp lệ: {error}") from error
    except UsageError as error:
        raise UsageError(f"{path}: {error}") from error
    if not isinstance(payload, dict):
        raise UsageError(f"{path} phải chứa một JSON object")
    unknown = sorted(set(payload) - IMPORT_TOP_LEVEL_FIELDS)
    if unknown:
        raise UsageError(f"{path} có field ngoài schema: {', '.join(unknown)}")
    missing = sorted(field for field in IMPORT_TOP_LEVEL_FIELDS if field not in payload)
    if missing:
        raise UsageError(f"{path} thiếu field: {', '.join(missing)}")
    normalized = {}
    for field in ("case_id", "browser", "browser_version", "auth"):
        value = payload[field]
        if not isinstance(value, str) or not value.strip():
            raise UsageError(f"{path}: {field} phải là string không rỗng")
        normalized[field] = value.strip().lower() if field in ("browser", "auth") else value.strip()
    if not isinstance(payload["sources"], dict) or not payload["sources"]:
        raise UsageError(f"{path}: sources phải là object không rỗng")
    sources = {}
    for raw_source, raw_values in payload["sources"].items():
        source = raw_source.strip().lower() if isinstance(raw_source, str) else ""
        if source not in SOURCES:
            raise UsageError(f"{path}: source phải là một trong {', '.join(SOURCES)}")
        if source in sources:
            raise UsageError(f"{path}: source {source} bị lặp")
        if not isinstance(raw_values, dict):
            raise UsageError(f"{path}: sources.{source} phải là object")
        unknown_source_fields = sorted(set(raw_values) - set(IMPORT_SOURCE_FIELDS))
        if unknown_source_fields:
            raise UsageError(f"{path}: sources.{source} có field ngoài schema: {', '.join(unknown_source_fields)}")
        values = {
            field: json_cell(value, f"{path}: sources.{source}.{field}")
            for field, value in raw_values.items()
        }
        for field in ("status", "error_kind", "next_minute_cue_ready"):
            if field in values:
                values[field] = values[field].lower()
        if not values.get("status"):
            raise UsageError(f"{path}: sources.{source}.status là bắt buộc")
        sources[source] = values
    normalized["sources"] = sources
    return normalized


def validate_case_import(payload):
    rows = []
    for source, values in payload["sources"].items():
        row = {field: "" for field in MEASUREMENT_FIELDS}
        row.update(
            {
                "case_id": payload["case_id"],
                "browser": payload["browser"],
                "browser_version": payload["browser_version"],
                "auth": payload["auth"],
                "source": source,
            }
        )
        row.update(values)
        rows.append(row)
    _, errors, _ = parse_measurements(rows, {payload["case_id"]: True})
    if errors:
        raise UsageError("dữ liệu import không hợp lệ: " + "; ".join(errors))


def atomic_write_csv(path, fields, rows):
    fd, temporary_name = tempfile.mkstemp(prefix=f".{path.name}.", suffix=".tmp", dir=path.parent)
    temporary = Path(temporary_name)
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="") as handle:
            write_csv_handle(handle, fields, rows)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, path)
    finally:
        try:
            temporary.unlink()
        except FileNotFoundError:
            pass


def merge_cell(row, field, incoming, label, conflicts):
    if incoming == "":
        return 0
    current = row[field]
    if current == "":
        row[field] = incoming
        return 1
    if current != incoming:
        conflicts.append(f"{label}.{field}: hiện '{current}' khác import '{incoming}'")
    return 0


def import_case(directory, import_path):
    payload = load_case_import(import_path)
    validate_case_import(payload)
    with dataset_lock(directory):
        video_rows = read_csv(directory / "videos.csv", VIDEO_FIELDS)
        videos, video_errors, _ = parse_videos(video_rows)
        if video_errors:
            raise UsageError("videos.csv không hợp lệ: " + "; ".join(video_errors))
        if payload["case_id"] not in videos:
            raise UsageError(f"{payload['case_id']} không có trong videos.csv")
        measurement_rows = read_csv(directory / "measurements.csv", MEASUREMENT_FIELDS)
        conflicts = []
        updates = 0
        for source, values in payload["sources"].items():
            matches = [
                row
                for row in measurement_rows
                if row["case_id"] == payload["case_id"]
                and row["browser"] == payload["browser"]
                and row["auth"] == payload["auth"]
                and row["source"] == source
            ]
            if len(matches) != 1:
                raise UsageError(
                    f"không tìm thấy đúng một hàng cho {payload['case_id']}/{payload['browser']}/{payload['auth']}/{source}"
                )
            row = matches[0]
            label = f"{payload['case_id']}/{payload['browser']}/{payload['auth']}/{source}"
            updates += merge_cell(row, "browser_version", payload["browser_version"], label, conflicts)
            for field, incoming in values.items():
                updates += merge_cell(row, field, incoming, label, conflicts)
        if conflicts:
            raise UsageError("không ghi đè dữ liệu đã có: " + "; ".join(conflicts))
        _, merged_errors, _ = parse_measurements(measurement_rows, videos)
        if merged_errors:
            raise UsageError("kết quả merge vi phạm luật CSV: " + "; ".join(merged_errors))
        if updates:
            atomic_write_csv(directory / "measurements.csv", MEASUREMENT_FIELDS, measurement_rows)
        return updates


def synthetic_video_ref(index):
    video_id = f"synth{index:06d}"
    if index % 3 == 1:
        return f"https://www.youtube.com/watch?v={video_id}&t=30s"
    if index % 3 == 2:
        return f"https://www.youtube.com/shorts/{video_id}?feature=share"
    return f"https://youtu.be/{video_id}?si=synthetic"


def synthetic_videos():
    rows = template_videos()
    for index, row in enumerate(rows, 1):
        row["video_ref"] = synthetic_video_ref(index)
    return rows


def synthetic_measurements(read_count, omit_one=False, control_correct=True):
    rows = []
    case_numbers = {f"V{index:02d}": index for index in range(1, 16)}
    for browser_index, browser in enumerate(BROWSERS):
        for auth_index, auth in enumerate(AUTHS):
            for case_id, case_number in case_numbers.items():
                successful = case_number <= read_count
                for source_index, source in enumerate(SOURCES):
                    if omit_one and browser == "chrome" and auth == "signed_in" and case_id == "V14" and source == "server":
                        continue
                    row = {
                        "case_id": case_id,
                        "browser": browser,
                        "browser_version": f"synthetic-{browser_index + 1}",
                        "auth": auth,
                        "source": source,
                        "status": "",
                        "error_kind": "",
                        "first_cue_latency_ms": "",
                        "next_minute_cue_ready": "",
                        "seek_timestamp_error_ms": "",
                        "text_cue_count": "",
                        "segment_count": "",
                        "notes": "synthetic",
                    }
                    if case_number == 15:
                        if control_correct:
                            row["status"] = "no_track"
                        else:
                            row["status"] = "track_error"
                            row["error_kind"] = "0_byte"
                    elif successful:
                        row.update(
                            {
                                "status": "read",
                                "first_cue_latency_ms": str(400 + case_number * 17 + browser_index * 31 + auth_index * 11 + source_index * 7),
                                "next_minute_cue_ready": "yes",
                                "seek_timestamp_error_ms": str(case_number + source_index),
                                "text_cue_count": str(40 + case_number),
                                "segment_count": str(15 + case_number),
                            }
                        )
                    else:
                        row["status"] = "track_error"
                        row["error_kind"] = "0_byte" if source == "page" else "429"
                    rows.append(row)
    return rows


def copy_rows(rows):
    return [dict(row) for row in rows]


def zero_count_measurements():
    rows = copy_rows(synthetic_measurements(14))
    for row in rows:
        if row["status"] == "read":
            row["text_cue_count"] = "0"
            row["segment_count"] = "0"
    return rows


def segment_overrun_measurements():
    rows = copy_rows(synthetic_measurements(14))
    row = next(item for item in rows if item["status"] == "read")
    row["segment_count"] = str(int(row["text_cue_count"]) + 1)
    return rows


def mixed_version_measurements():
    rows = copy_rows(synthetic_measurements(14))
    row = next(item for item in rows if item["browser"] == "chrome")
    row["browser_version"] = "synthetic-other"
    return rows


def page_error_fallback_measurements():
    rows = copy_rows(synthetic_measurements(14))
    for row in rows:
        if row["case_id"] != "V15" and row["source"] == "page" and row["status"] == "read":
            row.update(
                {
                    "status": "track_error",
                    "error_kind": "0_byte",
                    "first_cue_latency_ms": "",
                    "next_minute_cue_ready": "",
                    "seek_timestamp_error_ms": "",
                    "text_cue_count": "",
                    "segment_count": "",
                }
            )
    return rows


def edge_fail_measurements():
    rows = copy_rows(synthetic_measurements(14))
    for row in rows:
        if row["browser"] == "edge" and row["case_id"] in ("V12", "V13", "V14"):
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
    return rows


def duplicate_ref_videos():
    rows = copy_rows(synthetic_videos())
    video_id = "synth000001"
    rows[0]["video_ref"] = f"https://www.youtube.com/watch?v={video_id}"
    rows[1]["video_ref"] = f"https://www.youtube.com/shorts/{video_id}?feature=share"
    rows[2]["video_ref"] = f"https://youtu.be/{video_id}?si=synthetic"
    rows[3]["video_ref"] = video_id
    return rows


def missing_required_group_videos():
    rows = copy_rows(synthetic_videos())
    for row in rows:
        if row["expected_track"] == "yes":
            row["tags"] = "manual"
    return rows


def write_synthetic_case(directory, videos, measurements):
    directory.mkdir(parents=True)
    write_csv(directory / "videos.csv", VIDEO_FIELDS, videos)
    write_csv(directory / "measurements.csv", MEASUREMENT_FIELDS, measurements)


def gate_lines(output):
    section = output.split("## Phiên bản trình duyệt", 1)[0]
    return {
        line.split("|")[1].strip(): line
        for line in section.splitlines()
        if line.startswith(("| chrome |", "| edge |"))
    }


def run_summarize(script, directory):
    return subprocess.run(
        [sys.executable, str(script), "summarize", str(directory)],
        check=False,
        capture_output=True,
        text=True,
    )


def assert_gate_result(script, directory, expected):
    completed = run_summarize(script, directory)
    if completed.returncode != 0:
        raise UsageError(f"self-test {directory.name}: summarize thoát {completed.returncode}: {completed.stderr.strip()}")
    lines = gate_lines(completed.stdout)
    for browser, gate in expected.items():
        line = lines.get(browser, "")
        if gate not in line:
            raise UsageError(f"self-test {directory.name}: mong {browser} {gate}, nhận dòng gate '{line}'")


def assert_data_error(script, directory, needle):
    completed = run_summarize(script, directory)
    if completed.returncode != 2 or needle not in completed.stderr:
        raise UsageError(
            f"self-test {directory.name}: mong exit 2 chứa '{needle}', nhận exit {completed.returncode}, stderr '{completed.stderr.strip()}'"
        )


def write_import_json(path, segment_count=17, case_id="V01", browser_version="synthetic-1"):
    payload = {
        "case_id": case_id,
        "browser": "chrome",
        "browser_version": browser_version,
        "auth": "signed_in",
        "sources": {
            "page": {
                "status": "track_error",
                "error_kind": "0_byte",
                "notes": "page synthetic",
            },
            "server": {
                "status": "read",
                "first_cue_latency_ms": 500,
                "next_minute_cue_ready": "yes",
                "seek_timestamp_error_ms": 8,
                "text_cue_count": 42,
                "segment_count": segment_count,
                "notes": "server synthetic",
            },
        },
    }
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def measurement_map(directory):
    with (directory / "measurements.csv").open(encoding="utf-8", newline="") as handle:
        return {
            (row["case_id"], row["browser"], row["auth"], row["source"]): row
            for row in csv.DictReader(handle)
        }


def assert_import_behavior(script, directory):
    write_synthetic_case(directory, synthetic_videos(), template_measurements(template_videos()))
    import_path = directory / "case.json"
    write_import_json(import_path)
    completed = subprocess.run(
        [sys.executable, str(script), "import-case", str(directory), str(import_path)],
        check=False,
        capture_output=True,
        text=True,
    )
    if completed.returncode != 0:
        raise UsageError(f"self-test import: import-case thoát {completed.returncode}: {completed.stderr.strip()}")
    rows = measurement_map(directory)
    page = rows[("V01", "chrome", "signed_in", "page")]
    server = rows[("V01", "chrome", "signed_in", "server")]
    if page["status"] != "track_error" or page["error_kind"] != "0_byte":
        raise UsageError("self-test import: page không được điền đúng")
    if server["status"] != "read" or server["text_cue_count"] != "42" or server["segment_count"] != "17":
        raise UsageError("self-test import: server không được điền đúng")
    before = (directory / "measurements.csv").read_text(encoding="utf-8")
    write_import_json(import_path, segment_count=18)
    conflict = subprocess.run(
        [sys.executable, str(script), "import-case", str(directory), str(import_path)],
        check=False,
        capture_output=True,
        text=True,
    )
    if conflict.returncode != 2 or "không ghi đè" not in conflict.stderr:
        raise UsageError(f"self-test import: mong conflict exit 2, nhận exit {conflict.returncode}: {conflict.stderr.strip()}")
    if (directory / "measurements.csv").read_text(encoding="utf-8") != before:
        raise UsageError("self-test import: conflict làm thay đổi measurements.csv")
    write_import_json(import_path, case_id="V02", browser_version="synthetic-other")
    mixed = subprocess.run(
        [sys.executable, str(script), "import-case", str(directory), str(import_path)],
        check=False,
        capture_output=True,
        text=True,
    )
    if mixed.returncode != 2 or "nhiều browser_version" not in mixed.stderr:
        raise UsageError(f"self-test import: mong mixed-version exit 2, nhận exit {mixed.returncode}: {mixed.stderr.strip()}")
    if (directory / "measurements.csv").read_text(encoding="utf-8") != before:
        raise UsageError("self-test import: mixed-version làm thay đổi measurements.csv")


def run_self_test():
    script = Path(__file__).resolve()
    checks = []
    with tempfile.TemporaryDirectory(prefix="captions-spike-selftest-") as temp:
        root = Path(temp)
        gate_cases = [
            ("pass", synthetic_videos(), synthetic_measurements(14), {"chrome": "PASS", "edge": "PASS"}),
            ("fail", synthetic_videos(), synthetic_measurements(11), {"chrome": "FAIL", "edge": "FAIL"}),
            ("control-miss", synthetic_videos(), synthetic_measurements(14, control_correct=False), {"chrome": "FAIL", "edge": "FAIL"}),
            ("missing", synthetic_videos(), synthetic_measurements(14, omit_one=True), {"chrome": "INCONCLUSIVE"}),
            ("empty", template_videos(), template_measurements(template_videos()), {"chrome": "INCONCLUSIVE", "edge": "INCONCLUSIVE"}),
            ("fallback", synthetic_videos(), page_error_fallback_measurements(), {"chrome": "PASS", "edge": "PASS"}),
            ("browser-independent", synthetic_videos(), edge_fail_measurements(), {"chrome": "PASS", "edge": "FAIL"}),
            ("missing-required-group", missing_required_group_videos(), synthetic_measurements(14), {"chrome": "INCONCLUSIVE", "edge": "INCONCLUSIVE"}),
        ]
        for name, videos, measurement_rows, expected in gate_cases:
            directory = root / name
            write_synthetic_case(directory, videos, measurement_rows)
            assert_gate_result(script, directory, expected)
            checks.append(f"{name}: " + ",".join(f"{browser}={gate}" for browser, gate in expected.items()))
        error_cases = [
            ("zero-counts", synthetic_videos(), zero_count_measurements(), "phải dương"),
            ("segment-overrun", synthetic_videos(), segment_overrun_measurements(), "segment_count không được vượt text_cue_count"),
            ("duplicate-video-refs", duplicate_ref_videos(), synthetic_measurements(14), "trùng video"),
            ("mixed-versions", synthetic_videos(), mixed_version_measurements(), "nhiều browser_version"),
        ]
        for name, videos, measurement_rows, needle in error_cases:
            directory = root / name
            write_synthetic_case(directory, videos, measurement_rows)
            assert_data_error(script, directory, needle)
            checks.append(f"{name}: rejected")
        assert_import_behavior(script, root / "import")
        checks.append("import-case: fill, chặn ghi đè và chặn trộn version")
    return checks


def main(argv):
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    init = commands.add_parser("init", help="tạo videos.csv và measurements.csv mẫu")
    init.add_argument("directory", type=Path)
    init.add_argument("--force", action="store_true")
    summary = commands.add_parser("summarize", help="tổng hợp videos.csv và measurements.csv")
    summary.add_argument("directory", type=Path)
    importer = commands.add_parser("import-case", help="merge kết quả một case từ JSON local vào CSV")
    importer.add_argument("directory", type=Path)
    importer.add_argument("json_file", type=Path)
    commands.add_parser("self-test", help="kiểm offline bằng dữ liệu tổng hợp")
    args = parser.parse_args(argv)
    try:
        if args.command == "init":
            names = write_templates(args.directory, args.force)
            print("đã tạo " + ", ".join(str(args.directory / name) for name in names))
        elif args.command == "summarize":
            print(summarize(args.directory))
        elif args.command == "import-case":
            updates = import_case(args.directory, args.json_file)
            print(f"đã import {updates} ô mới từ {args.json_file}")
        else:
            for check in run_self_test():
                print(f"self-test {check}")
    except UsageError as error:
        print(f"lỗi: {error}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
