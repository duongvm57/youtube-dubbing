"""Offline VieNeu streaming adapter for the spike, not a model installer."""
import os
import sys
import time
from contextlib import redirect_stdout
from importlib.metadata import version
from pathlib import Path

import numpy as np

from adapterlib import cpu_time_s, peak_rss_bytes, read_message, write_message


MODES = {
    "vieneu-v3-turbo-fp32": ("v3turbo", "onnx_update", 48000),
    "vieneu-v3-turbo-int8": ("v3turbo", "onnx_int8", 48000),
    "vieneu-v3-nano": ("v3nano", ".", 24000),
    "vieneu-0p3b": ("standard", ".", 24000),
    "vieneu-0p5b": ("standard", ".", 24000),
}


def load(config, factory):
    if config["type"] != "configure" or config["kind"] != "tts":
        raise ValueError("Expected TTS configuration")
    mode, folder, rate = MODES[config["modelId"]]
    threads = config["threads"]
    root = Path(config["modelDir"]).resolve(strict=True)
    graphs = root / folder
    if not config["modelDir"] or not graphs.is_dir() or threads <= 0 or not config["voiceId"]:
        raise ValueError("Invalid model directory, thread count or voice")
    if mode == "standard":
        import torch

        if "gguf" in str(root).lower() or not (root / "model.safetensors").is_file():
            raise ValueError("Expected a local safetensors snapshot")
        torch.set_num_threads(threads)
        model = factory(mode=mode, backbone_repo=str(root), backbone_device="cpu", gguf_filename=None,
                        codec_repo="neuphonic/neucodec-onnx-decoder-int8", codec_device="cpu")
        # SDK 3.8.7 infers the prompt format from the Hub repository name, not local snapshots.
        model.use_chat_format = config["modelId"] == "vieneu-0p5b"
        if model.sample_rate != rate or torch.get_num_threads() != threads or model._is_quantized_model:
            raise ValueError("Unexpected legacy backend, rate or thread count")
        return model, model.get_preset_voice(config["voiceId"])
    options = dict(mode=mode, backbone_repo=str(root), onnx_dir=str(graphs), threads=threads)
    if mode == "v3turbo":
        options.update(backend="onnx", device="cpu", precision=config["modelId"].split("-")[-1])
    model = factory(**options)
    if model.sample_rate != rate or model.engine.ort_intra_op_threads != threads:
        raise ValueError("Unexpected sample rate or thread count")
    return model, model.get_preset_voice(config["voiceId"])


def synthesize(model, voice, request, emit):
    request_id = request["requestId"]
    emit({"type": "start", "requestId": request_id})
    start = cpu_time_s()
    samples = 0
    audible = False
    try:
        if request["type"] != "tts" or not request["text"].strip():
            raise ValueError("Invalid TTS input")
        for chunk in model.infer_stream(text=request["text"], voice=voice):
            if chunk.ndim != 1 or chunk.dtype != np.float32 or not np.isfinite(chunk).all():
                raise ValueError("Invalid float32 PCM")
            if not chunk.size:
                continue
            if not samples:
                emit({"type": "first_audio", "requestId": request_id})
            samples += chunk.size
            audible = audible or bool(np.any(chunk))
        if not audible:
            raise ValueError("No signal")
    except Exception as error:
        emit({"type": "error", "requestId": request_id, "error": type(error).__name__})
        return
    emit({"type": "done", "requestId": request_id, "audioDurationS": samples / model.sample_rate,
          "audioBytes": samples * 4, "cpuS": cpu_time_s() - start, "peakRssBytes": peak_rss_bytes()})


def main():
    stream = sys.stdout

    def emit(event):
        write_message(event, stream)

    with redirect_stdout(sys.stderr):
        started = time.monotonic()
        try:
            config = read_message(sys.stdin)
            os.environ["HF_HUB_OFFLINE"] = "1"
            os.environ["VIENEU_TRUST_REMOTE_CODE"] = "0"
            if version("vieneu") != "3.8.7":
                raise ValueError("Unsupported SDK")
            # Import only after enabling offline mode; the SDK reads it on import.
            from vieneu import Vieneu

            model, voice = load(config, Vieneu)
        except Exception as error:
            emit({"type": "error", "error": f"VieNeu configuration: {type(error).__name__}"})
            return 1
        emit({"type": "ready", "kind": "tts", "loadS": time.monotonic() - started,
              "peakRssBytes": peak_rss_bytes()})
        while (request := read_message(sys.stdin)) is not None:
            if request["type"] == "stop":
                break
            synthesize(model, voice, request, emit)
    return 0


if __name__ == "__main__":
    sys.exit(main())
