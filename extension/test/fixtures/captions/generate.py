#!/usr/bin/env python3
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def write_json3(name, events):
    payload = {"wireMagic": "pb3", "events": events}
    (ROOT / name).write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


def write_expected(name, rows):
    cues = [
        {"id": f"cue-{i:04d}", "startS": float(start), "endS": float(end), "text": text}
        for i, (start, end, text) in enumerate(rows)
    ]
    (ROOT / name).write_text(json.dumps(cues, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def edge_events():
    return [
        {"tStartMs": 0, "dDurationMs": 5000, "segs": [{"utf8": "Câu một"}]},
        {"tStartMs": 1200, "dDurationMs": 700, "segs": [{"utf8": "\n"}]},
        {"tStartMs": 2000, "dDurationMs": 5000, "segs": [{"utf8": "Câu hai"}]},
        {"tStartMs": 4500, "dDurationMs": 1000, "segs": [{"utf8": "Câu ba"}]},
    ]


def main():
    write_json3("edge-cases.json3", edge_events())
    write_expected("edge-cases.expected.json", [
        (0, 2, "Câu một"), (2, 4.5, "Câu hai"), (4.5, 5.5, "Câu ba"),
    ])

    # Tạo cả hai từ lịch cố định, không dùng lại phép chuyển json3 để tính đáp án.
    standard, expected = [], []
    for i in range(200):
        start = i * 3
        text = f"Câu tổng hợp {i:03d} cho video mười phút."
        if i % 40 == 19:
            text = "\n"
        else:
            length = 2.5 if i == 199 else 4.2 if i % 40 == 18 else 3
            expected.append((start, start + length, text))
        standard.append({"tStartMs": start * 1000, "dDurationMs": 2500 if i == 199 else 4200, "segs": [{"utf8": text}]})
    write_json3("standard-10min.json3", standard)
    write_expected("standard-10min.expected.json", expected)
    (ROOT / "empty-track.json3").write_bytes(b"")


if __name__ == "__main__":
    main()
