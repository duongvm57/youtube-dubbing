import unittest
from importlib.util import find_spec
from unittest.mock import patch

if find_spec("numpy"):
    import numpy as np
    import mlx_adapter


@unittest.skipUnless(find_spec("numpy"), "Requires NumPy")
class MlxTest(unittest.TestCase):
    def test_non_mac_rejected_before_loading_weights(self):
        with patch("platform.system", return_value="Linux"), self.assertRaises(RuntimeError):
            mlx_adapter.load({})

    def test_preserve_stereo_and_reject_partial_output(self):
        names = ["drums", "vocals", "bass"]
        stems = np.array([[[1, 2], [3, 4]], [[9, 9], [9, 9]], [[1, 1], [2, 2]]], dtype=np.float32)
        result = mlx_adapter.mix_stems(names, stems, (2, 2))
        np.testing.assert_array_equal(result, [[2, 3], [5, 6]])
        with self.assertRaises(ValueError):
            mlx_adapter.mix_stems(names, stems[:, :, :1], (2, 2))
        stems[0, 0, 0] = np.nan
        with self.assertRaises(ValueError):
            mlx_adapter.mix_stems(names, stems, (2, 2))
