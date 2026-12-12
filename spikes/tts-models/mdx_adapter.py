"""Stereo MDX-Net graphs with real/imaginary channels and one predicted stem."""
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import onnxruntime as ort

from separation_adapter import main


def load(config):
    if config["modelId"] != "mdx-net-onnx" or config["stem"] not in ("vocals", "instrumental"):
        raise ValueError("Unsupported model or stem")
    fft, hop, bins, steps = (config[k] for k in ("nFft", "hop", "bins", "steps"))
    if not (0 < hop <= fft // 2 and fft % 2 == 0 and 0 < bins <= fft // 2 + 1
            and (steps - 1) * hop > fft and config["sampleRate"] > 0):
        raise ValueError("Invalid STFT parameters")
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = config["threads"]
    opts.inter_op_num_threads = 1
    session = ort.InferenceSession(str(Path(config["modelPath"]).resolve(strict=True)), opts,
                                   providers=["CPUExecutionProvider"])
    source, = session.get_inputs()
    target, = session.get_outputs()
    for node in (source, target):
        if node.type != "tensor(float)" or len(node.shape) != 4 or any(
            isinstance(dim, int) and dim != expected
            for dim, expected in zip(node.shape, (1, 4, bins, steps))
        ):
            raise ValueError("Expected float32 [1,4,bins,steps]")
    return SimpleNamespace(session=session, name=source.name, samplerate=config["sampleRate"],
                           audio_channels=2, fft=fft, hop=hop, bins=bins, steps=steps,
                           window=np.hanning(fft + 1)[:-1].astype(np.float32), stem=config["stem"])


def predict(model, chunk):
    half = model.fft // 2
    padded = np.pad(chunk, ((0, 0), (half, half)), mode="reflect")
    frames = np.lib.stride_tricks.sliding_window_view(padded, model.fft, axis=1)[:, ::model.hop]
    spec = np.fft.rfft(frames * model.window, axis=-1)[:, :, :model.bins]
    # ONNX channel order: left real, left imaginary, right real, right imaginary.
    packed = np.stack((spec.real, spec.imag), axis=1).reshape(1, 4, model.steps, model.bins)
    data = np.ascontiguousarray(packed.transpose(0, 1, 3, 2), dtype=np.float32)
    output, = model.session.run(None, {model.name: data})
    if output.shape != data.shape or not np.isfinite(output).all():
        raise ValueError("Invalid MDX output")
    parts = output[0].transpose(0, 2, 1)
    waves = np.fft.irfft(parts[::2] + 1j * parts[1::2], n=model.fft) * model.window
    restored = np.zeros_like(padded)
    weight = np.zeros(padded.shape[1], dtype=np.float32)
    squared = model.window ** 2
    for index in range(model.steps):
        start = index * model.hop
        restored[:, start:start + model.fft] += waves[:, index]
        weight[start:start + model.fft] += squared
    return restored[:, half:-half] / weight[half:-half]


def background(model, pcm):
    width = model.hop * (model.steps - 1)
    stride = width - model.fft
    trim = model.fft // 2
    padded = np.pad(pcm, ((0, 0), (trim, trim + (-pcm.shape[1] % stride))))
    result = np.empty_like(pcm)
    for start in range(0, pcm.shape[1], stride):
        block = predict(model, padded[:, start:start + width])
        size = min(stride, pcm.shape[1] - start)
        result[:, start:start + size] = block[:, trim:trim + size]
    return pcm - result if model.stem == "vocals" else result


if __name__ == "__main__":
    main(load, background)
