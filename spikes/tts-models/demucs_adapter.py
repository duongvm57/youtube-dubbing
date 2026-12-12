"""CPU separation benchmark using a trusted, local Demucs repository."""
from importlib.metadata import version
from pathlib import Path

import torch
from demucs.apply import apply_model
from demucs.pretrained import get_model

from separation_adapter import main


def load(config):
    if config["modelId"] != "demucs-cpu" or version("demucs") != "4.0.1":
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
    pcm = torch.from_numpy(pcm)
    ref = pcm.mean(dim=0)
    scale = ref.std(unbiased=False)
    if scale == 0:
        if pcm.any():
            raise ValueError("Cannot normalize a constant mono reference")
        return torch.zeros_like(pcm).numpy()
    mean = ref.mean()
    stems = apply_model(model, ((pcm - mean) / scale)[None], device="cpu",
                        shifts=0, split=True, num_workers=0)[0]
    if stems.shape != (len(model.sources), *pcm.shape) or not torch.isfinite(stems).all():
        raise ValueError("Invalid stem output")
    indices = [i for i, name in enumerate(model.sources) if name != "vocals"]
    return (stems[indices] * scale + mean).sum(dim=0).numpy()


if __name__ == "__main__":
    main(load, background)
