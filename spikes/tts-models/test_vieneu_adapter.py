import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

try:
    import numpy as np
except ModuleNotFoundError:
    np = None


@unittest.skipIf(np is None, "Run with uv run --with numpy")
class VieNeuTests(unittest.TestCase):
    def test_local_graph_selection(self):
        from vieneu_adapter import load

        with tempfile.TemporaryDirectory() as root:
            for suffix, folder, rate in (("turbo-fp32", "onnx_update", 48000),
                                         ("turbo-int8", "onnx_int8", 48000), ("nano", ".", 24000)):
                path = Path(root) / folder
                path.mkdir(exist_ok=True)

                def factory(**kwargs):
                    self.assertEqual(Path(kwargs["onnx_dir"]), path.resolve())
                    return SimpleNamespace(sample_rate=rate, engine=SimpleNamespace(ort_intra_op_threads=2),
                                           get_preset_voice=lambda name: name)

                config = dict(type="configure", kind="tts", threads=2, modelDir=root,
                              modelId="vieneu-v3-" + suffix, voiceId="preset")
                self.assertEqual(load(config, factory)[1], "preset")
                config["threads"] = 3
                with self.assertRaises(ValueError):
                    load(config, factory)

    def run_chunks(self, chunks):
        from vieneu_adapter import synthesize

        events = []

        def stream(text, voice):
            self.assertEqual((text, voice), ("fixture", "preset"))
            yield from chunks

        model = SimpleNamespace(infer_stream=stream, sample_rate=24000)
        synthesize(model, "preset", dict(type="tts", text="fixture", requestId="a"), events.append)
        return events

    def test_stream_counts_real_pcm(self):
        events = self.run_chunks([np.ones(n, np.float32) for n in (0, 240, 480)])
        self.assertEqual([e["type"] for e in events], ["start", "first_audio", "done"])
        self.assertEqual(events[-1]["audioBytes"], 2880)
        self.assertEqual(events[-1]["audioDurationS"], 0.03)

    def test_no_success_on_silence_or_corrupt_tail(self):
        for chunks in ([], [np.zeros(100, np.float32)],
                       [np.ones(10, np.float32), np.array([np.nan], np.float32)]):
            events = self.run_chunks(chunks)
            self.assertEqual(events[-1]["type"], "error")
            self.assertNotIn("done", [e["type"] for e in events])
