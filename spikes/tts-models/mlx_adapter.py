"""Apple Silicon separation adapter, restricted to prevalidated local MLX weights."""
import platform
import re
from importlib.metadata import version
from pathlib import Path

import numpy as np

from separation_adapter import main


def load(config):
    if platform.system() != "Darwin" or platform.machine() != "arm64":
        raise RuntimeError("Requires Apple Silicon")
    if config["modelId"] != "demucs-mlx" or version("demucs-mlx") != "1.6.1":
        raise ValueError("Unsupported MLX configuration")
    if config["threads"] != 1 or not re.fullmatch(r"[\w-]+", config["modelName"]):
        raise ValueError("Expected a single MLX job and local registry name")
    cache = Path(config["modelDir"]).resolve(strict=True)
    if not config["modelDir"] or not cache.is_dir():
        raise ValueError("Missing MLX cache")

    import mlx.core as mx
    from demucs_mlx.mlx_convert import load_mlx_model_from_safetensors

    model = load_mlx_model_from_safetensors(config["modelName"], cache_dir=str(cache))
    if list(model.sources).count("vocals") != 1 or len(model.sources) < 2:
        raise ValueError("Expected vocals and at least one background stem")
    # Materialize lazy weights on the loading thread before the worker takes over.
    for sub in getattr(model, "models", [model]):
        sub.eval()
        mx.eval(sub.parameters())
    return model


def mix_stems(names, stems, shape):
    if stems.shape != (len(names), *shape) or not np.isfinite(stems).all():
        raise ValueError("Invalid MLX output")
    return stems[[i for i, name in enumerate(names) if name != "vocals"]].sum(axis=0)


def background(model, pcm):
    import mlx.core as mx
    from demucs_mlx.apply_mlx import apply_model

    outputs = apply_model(model, mx.asarray(np.ascontiguousarray(pcm))[None],
                          shifts=0, split=True, batch_size=1, num_workers=0)
    mx.eval(outputs)
    return mix_stems(model.sources, np.asarray(outputs[0]), pcm.shape)


if __name__ == "__main__":
    main(load, background)
