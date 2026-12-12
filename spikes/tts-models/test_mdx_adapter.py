import tempfile
import unittest
from importlib.util import find_spec
from pathlib import Path

HAS_ONNX = find_spec("onnx") and find_spec("onnxruntime")
if HAS_ONNX:
    import numpy as np
    import onnx
    from onnx import helper

    import mdx_adapter as adapter


@unittest.skipUnless(HAS_ONNX, "Requires onnx and onnxruntime")
class MdxTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        path = Path(tmp.name) / "fixture.onnx"
        ports = [helper.make_tensor_value_info(name, onnx.TensorProto.FLOAT, [1, 4, 33, 16])
                 for name in ("x", "y")]
        gain = helper.make_tensor("gain", onnx.TensorProto.FLOAT, [1, 4, 1, 1], [.25, .25, .5, .5])
        graph = helper.make_graph([helper.make_node("Mul", ["x", "gain"], ["y"])],
                                  "stereo", ports[:1], ports[1:], [gain])
        onnx.save(helper.make_model(graph, ir_version=9, opset_imports=[helper.make_opsetid("", 17)]), path)
        self.config = dict(modelId="mdx-net-onnx", threads=1, modelPath=str(path), nFft=64,
                           hop=16, steps=16, bins=33, sampleRate=44100, stem="instrumental")

    def test_stereo_gain_and_last_partial_window(self):
        rng = np.random.default_rng(8)
        for stem, gain in (("instrumental", [.25, .5]), ("vocals", [.75, .5])):
            model = adapter.load(dict(self.config, stem=stem))
            for length in (1, 176, 177, 44100):
                pcm = rng.uniform(-1, 1, size=(2, length)).astype(np.float32)
                result = adapter.background(model, pcm)
                np.testing.assert_allclose(result, pcm * np.array(gain)[:, None], atol=1e-6)

    def test_reject_wrong_graph_settings(self):
        for change in (dict(bins=32), dict(steps=4), dict(stem="unknown")):
            with self.assertRaises(ValueError):
                adapter.load(dict(self.config, **change))
