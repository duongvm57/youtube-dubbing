import json
import queue
import tempfile
import threading
import unittest
import wave
from importlib.util import find_spec
from pathlib import Path
from types import SimpleNamespace

if find_spec("demucs"):
    import torch
    import demucs_adapter as adapter
    from separation_adapter import serve

    class Fixture(torch.nn.Module):
        sources = ["drums", "vocals", "other"]
        samplerate = 8000
        segment = 4
        audio_channels = 2

        def forward(self, mix):
            return torch.stack([mix * 0.25, mix * 2, mix * 0.75], dim=1)


@unittest.skipUnless(find_spec("demucs"), "Requires Demucs CPU dependencies")
class DemucsTest(unittest.TestCase):
    def test_real_demucs_split_excludes_vocals(self):
        pcm = torch.tensor([[0.5, -0.5] * 18000] * 2)
        torch.testing.assert_close(adapter.background(Fixture(), pcm.numpy()), pcm.numpy())
        with self.assertRaises(ValueError):
            adapter.background(Fixture(), torch.stack([pcm[0], -pcm[0]]).numpy())

    def test_pause_before_job_and_partial_last_segment(self):
        commands, events = queue.Queue(), queue.Queue()
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "fixture.wav"
            with wave.open(str(path), "wb") as wav:
                wav.setparams((2, 2, 8000, 0, "NONE", ""))
                wav.writeframes(b"\x00\x40\x00\x40\x00\xc0\x00\xc0" * (31 * 4000))
            reader = SimpleNamespace(readline=commands.get)
            thread = threading.Thread(target=serve, args=(Fixture(), reader, events.put, adapter.background))
            thread.start()
            try:
                commands.put(json.dumps(dict(type="control", command="pause")))
                commands.put(json.dumps(dict(type="separate", requestId="a", inputPath=str(path), segmentS=30)))
                with self.assertRaises(queue.Empty):
                    events.get(timeout=0.25)
                commands.put(json.dumps(dict(type="control", command="resume")))
                self.assertEqual(events.get(timeout=10)["type"], "first_segment")
                done = events.get(timeout=10)
                self.assertEqual(done["segmentCount"], 2)
                self.assertEqual(done["outputDurationS"], 31)
            finally:
                commands.put("")
                thread.join(timeout=5)
                self.assertFalse(thread.is_alive())
