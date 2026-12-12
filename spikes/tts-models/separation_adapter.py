"""Shared WAV input and JSON-lines control loop for separation benchmarks."""
import sys
import threading
import time
import wave
from contextlib import redirect_stdout

import numpy as np

from adapterlib import cpu_time_s, peak_rss_bytes, read_message, write_message


def separate(model, job, running, stop, emit, background):
    request_id = job["requestId"]
    started = cpu_time_s()
    frames = count = 0
    signal = False
    try:
        with wave.open(job["inputPath"], "rb") as source:
            rate, channels = source.getframerate(), source.getnchannels()
            if (rate != model.samplerate or channels != model.audio_channels
                    or source.getsampwidth() != 2 or job["segmentS"] != 30):
                raise ValueError("Expected 16-bit WAV at model rate and channels")
            while frames < source.getnframes():
                running.wait()
                if stop.is_set():
                    return
                raw = source.readframes(30 * rate)
                if not raw:
                    raise ValueError("Truncated WAV")
                pcm = np.frombuffer(raw, dtype="<i2").reshape(-1, channels).T.astype(np.float32)
                result = background(model, pcm / 32768)
                if result.shape != pcm.shape or not np.isfinite(result).all():
                    raise ValueError("Invalid background shape or samples")
                signal = signal or bool(result.any())
                frames += result.shape[-1]
                if count == 0:
                    emit(dict(type="first_segment", requestId=request_id, segmentIndex=0))
                count += 1
            if not signal:
                raise ValueError("No background signal")
        emit(dict(type="done", requestId=request_id, outputDurationS=frames / rate,
                  segmentCount=count, cpuS=cpu_time_s() - started, peakRssBytes=peak_rss_bytes()))
    except Exception as error:
        emit(dict(type="error", requestId=request_id, error=type(error).__name__))


def serve(model, stream, emit, background):
    running, stop = threading.Event(), threading.Event()
    running.set()
    worker = None
    try:
        while (message := read_message(stream)) is not None:
            if message["type"] == "control" and message["command"] in ("pause", "resume"):
                if message["command"] == "pause":
                    running.clear()
                else:
                    running.set()
            elif message["type"] == "separate" and worker is None:
                worker = threading.Thread(target=separate, args=(model, message, running, stop, emit, background))
                worker.start()
            elif message["type"] == "stop":
                break
            else:
                raise ValueError("Expected one job per case")
    finally:
        stop.set()
        running.set()
        if worker:
            worker.join()


def main(load, background):
    output = sys.stdout

    def send(event):
        write_message(event, output)

    with redirect_stdout(sys.stderr):
        start = time.monotonic()
        try:
            config = read_message(sys.stdin)
            if config["type"] != "configure" or config["kind"] != "separation" or config["threads"] <= 0:
                raise ValueError("Invalid configuration")
            engine = load(config)
        except Exception as exc:
            send(dict(type="error", error=f"Separation configuration: {type(exc).__name__}"))
            sys.exit(1)
        send(dict(type="ready", kind="separation", loadS=time.monotonic() - start, peakRssBytes=peak_rss_bytes()))
        serve(engine, sys.stdin, send, background)
