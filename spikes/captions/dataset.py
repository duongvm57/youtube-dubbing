"""Đọc lịch đo từ CSV qua cùng bộ kiểm tra với báo cáo."""
import hashlib
import json
import sys
from pathlib import Path

import captions_spike as gate


def check_selection(directory):
    expected = directory / "videos.sha256"
    if not expected.is_file() or expected.read_text() != hashlib.sha256((directory / "videos.csv").read_bytes()).hexdigest():
        raise ValueError("Thiếu hoặc sai danh sách video đã chốt")


def schedule(directory, *, initialize=True):
    video_file = directory / "videos.csv"
    rows_file = directory / "measurements.csv"
    if initialize and not video_file.exists() and not rows_file.exists():
        gate.write_templates(directory, False)
    videos, errors, missing = gate.parse_videos(gate.read_csv(video_file, gate.VIDEO_FIELDS))
    rows, invalid, _ = gate.parse_measurements(gate.read_csv(rows_file, gate.MEASUREMENT_FIELDS), videos)
    if errors or invalid or len(rows) != 120:
        raise ValueError("CSV không hợp lệ hoặc thiếu hàng")
    lock = directory / "videos.sha256"
    if initialize and not lock.exists() and not any(v.video_ref for v in videos.values()) and not any(
        row.status for row in rows.values()
    ):
        return None
    if missing or not all(v.video_ref for v in videos.values()):
        raise ValueError("Danh sách video thiếu ID hoặc nhóm bắt buộc")
    if initialize and not lock.exists():
        if any(row.status for row in rows.values()):
            raise ValueError("Có số đo nhưng thiếu danh sách đã chốt")
        with lock.open("x") as stream:
            stream.write(hashlib.sha256(video_file.read_bytes()).hexdigest())
    check_selection(directory)
    result = []
    for browser in ("chrome", "edge"):
        for auth in ("signed_out", "signed_in"):
            cases = []
            for video in videos.values():
                pair = [rows[video.case_id, browser, auth, source] for source in gate.SOURCES]
                done = all(not gate.missing_fields(video, row) for row in pair)
                if not done and any(row.status for row in pair):
                    raise ValueError(f"{video.case_id} có dữ liệu dở dang, không ghi đè")
                cases.append(dict(caseId=video.case_id, videoId=gate.canonical_video_id(video.video_ref),
                                  tags=sorted(video.tags), done=done))
            version = next((r.browser_version for r in rows.values() if r.browser == browser and r.browser_version), "")
            result.append(dict(browser=browser, auth=auth, version=version, cases=cases))
    return result


if __name__ == "__main__":
    try:
        root = Path(sys.argv[1])
        if sys.argv[2:] == ["--report"]:
            schedule(root, initialize=False)
            print(gate.summarize(root))
        elif sys.argv[2:] == ["--import"]:
            check_selection(root)
            gate.import_case(root, root / "case.json")
        else:
            print(json.dumps(schedule(root)))
    except (ValueError, gate.UsageError) as error:
        sys.exit(str(error))
