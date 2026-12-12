"""CPU separation benchmark using a trusted, local Demucs repository."""
import sys
import threading
import time
import wave
from contextlib import redirect_stdout
from importlib.metadata import version
from pathlib import Path

import numpy as np
import torch
from demucs.apply import apply_model
from demucs.pretrained import get_model

from adapterlib import cpu_time_s, peak_rss_bytes, read_message, write_message


def load(config):
    if (config["type"] != "configure" or config["kind"] != "separation"
            or config["modelId"] != "demucs-cpu" or version("demucs") != "4.0.1"):
        raise ValueError("Unsupported Demucs configuration")
    root = Path(config["modelDir"]).resolve(strict=True)
    if not config["modelDir"] or not root.is_dir() or not config["modelName"]:
        raise ValueError("Missing local model")
    torch.set_num_threads(config["threads"])
    torch.set_num_interop_threads(1)
    model = get_model(name=config["modelName"], repo=root).cpu().eval()
    if model.sources.count("vocals") != 1 or len(model.sources) < 2:
        raise ValueError("Expected separate vocal and background stems")
    return model


@torch.no_grad()
def background(model, pcm):
    # Normalize the mixture before inference, as in the Demucs CLI.
    ref = pcm.mean(dim=0)
    scale = ref.std(unbiased=False)
    if scale == 0:
        if pcm.any():
            raise ValueError("Cannot normalize a constant mono reference")
        return torch.zeros_like(pcm)
    mean = ref.mean()
    stems = apply_model(model, ((pcm - mean) / scale)[None], device="cpu",
                        shifts=0, split=True, num_workers=0)[0]
    if stems.shape != (len(model.sources), *pcm.shape) or not torch.isfinite(stems).all():
        raise ValueError("Invalid stem output")
    indices = [i for i, name in enumerate(model.sources) if name != "vocals"]
    return (stems[indices] * scale + mean).sum(dim=0)


def separate(model, job, running, stop, emit):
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
                result = background(model, torch.from_numpy(pcm) / 32768)
                if not torch.isfinite(result).all():
                    raise ValueError("Non-finite background")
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


def serve(model, stream, emit):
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
                worker = threading.Thread(target=separate, args=(model, message, running, stop, emit))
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


if __name__ == "__main__":
    output = sys.stdout

    def send(event):
        write_message(event, output)

    with redirect_stdout(sys.stderr):
        start = time.monotonic()
        try:
            engine = load(read_message(sys.stdin))
        except Exception as exc:
            send(dict(type="error", error=f"Demucs configuration: {type(exc).__name__}"))
            sys.exit(1)
        send(dict(type="ready", kind="separation", loadS=time.monotonic() - start, peakRssBytes=peak_rss_bytes()))
        serve(engine, sys.stdin, send)
