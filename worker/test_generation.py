import tempfile
from pathlib import Path
import unittest
from unittest.mock import patch, Mock
import shot


class Creation(unittest.TestCase):
    def test_direction_budget_includes_one_start_token(self):
        tokenizer = Mock(bos_token_id=1, return_value={"input_ids": [2] * 1023})
        self.assertTrue(shot.fits_direction(tokenizer, " wave ", 1024))
        tokenizer.assert_called_once_with("wave", padding=False, truncation=False)
        tokenizer.return_value = {"input_ids": [2] * 1024}
        self.assertFalse(shot.fits_direction(tokenizer, "wave", 1024))
        tokenizer.return_value = {"input_ids": [1] + [2] * 1023}
        self.assertTrue(shot.fits_direction(tokenizer, "wave", 1024))

    def test_reference_frames(self):
        with tempfile.TemporaryDirectory() as folder:
            source = Path(folder, "clip.mkv")
            frame = Path(folder, "reference.png")
            shot.ff("-f", "lavfi", "-i", "testsrc=size=64x64:rate=15:duration=5",
                    "-c:v", "ffv1", source)

            def extract(start, end, last=True):
                shot.reference_frame(source, frame, start, end, 64, 64, last)
                return frame.read_bytes()

            self.assertEqual(extract(0, 5), extract(4.92, 5))
            before = extract(0, 2)
            self.assertNotEqual(before, extract(0, 2.001))
            self.assertEqual(extract(0, 2.001), extract(2, 3, False))
            with self.assertRaises(RuntimeError):
                extract(1.99, 2)
            self.assertFalse(frame.exists())

            # A long gap before the next frame forces the end search to widen.
            shot.ff("-f", "lavfi", "-i", "testsrc=size=64x64:rate=10:duration=5",
                    "-vf", "select='lte(t,1)+gte(t,4)'", "-fps_mode", "vfr", "-c:v", "ffv1", source)
            self.assertEqual(extract(0, 4), extract(1, 1.1))
            self.assertNotEqual(extract(0, 4), extract(0, 4.01))

    def weight_dirs(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        volume = Path(folder.name, "weights")
        cache = Path(folder.name, "cache")
        for context in (patch.object(shot, "WEIGHT_ROOT", volume),
                        patch.dict("os.environ", STUDIO_LOCAL_WEIGHTS=str(cache))):
            context.start()
            self.addCleanup(context.stop)
        return volume, cache

    def test_weight_cache(self):
        volume, cache = self.weight_dirs()
        volume.mkdir()
        source = volume / "test.safetensors"
        source.write_bytes(b"weights")
        target = shot.stage_weight(source)
        self.assertEqual(target, cache / source.name)
        self.assertEqual(target.read_bytes(), b"weights")
        with patch("shot.shutil.copyfileobj") as copy:
            self.assertEqual(shot.stage_weight(source), target)
            copy.assert_not_called()
        target.write_bytes(b"old")
        with patch("shot.shutil.copyfileobj", side_effect=OSError), self.assertRaises(OSError):
            shot.stage_weight(source)
        self.assertEqual(list(cache.iterdir()), [target])
        self.assertEqual(target.read_bytes(), b"old")
        self.assertEqual(shot.stage_weight(source).read_bytes(), b"weights")

    def test_image_checkpoint(self):
        volume, cache = self.weight_dirs()
        with self.assertRaisesRegex(RuntimeError, "Missing SDXL checkpoint"):
            shot.generate_image({})
        name = "checkpoints/sd_xl_base_1.0.safetensors"
        (volume / name).parent.mkdir(parents=True)
        (volume / name).write_bytes(b"sdxl")
        with patch("shot.Path.cwd", return_value=volume.parent), \
                patch("shot.subprocess.Popen", side_effect=OSError("stop at launch")), \
                self.assertRaisesRegex(OSError, "stop at launch"):
            shot.generate_image({})
        self.assertEqual((cache / name).read_bytes(), b"sdxl")
        self.assertIn(f'base_path: "{cache}"', (volume.parent / "models.yaml").read_text())

    def test_video_conditioning(self):
        volume, cache = self.weight_dirs()
        with self.assertRaisesRegex(RuntimeError, "Incomplete weight volume"):
            shot.generate(dict(seconds=5, hd=False))
        for name in shot.WEIGHTS.values():
            source = volume / (name + ".safetensors")
            source.parent.mkdir(parents=True, exist_ok=True)
            source.write_bytes(name.encode())
        for action, inputs in [("TextVideo", []), ("ImageVideo", [{"start": 0, "end": 1}])]:
            with patch("shot.run") as run:
                shot.generate(dict(action=action, inputs=inputs, seconds=5, hd=False, prompt="A wave"))
                args = run.call_args.args
                for flag, name in shot.WEIGHTS.items():
                    path = args[args.index(f"--{flag}-path") + 1]
                    self.assertEqual(path, cache / (name + ".safetensors"))
                    self.assertEqual(path.read_bytes(), name.encode())
                self.assertEqual("--image" in args, bool(inputs))
                self.assertEqual(args[args.index("--num-frames") + 1], 121)
                self.assertEqual(args[args.index("--prompt") + 1], "A wave")

    def test_image_payload(self):
        graph = shot.image_graph("A wave")["prompt"]
        self.assertEqual(graph["2"]["inputs"]["text"], "A wave")
        self.assertEqual(graph["4"]["inputs"]["batch_size"], 1)
        self.assertEqual(graph["7"]["class_type"], "SaveImage")

    def test_local_image_outputs_only(self):
        for name in ["studio_00001_.png", "../../file.png", "studio_1_.mp4"]:
            record = {"status": {"completed": True, "status_str": "success"},
                      "outputs": {"7": {"images": [{"filename": name, "type": "output", "subfolder": ""}]}}}
            with patch("shot.api", side_effect=[{}, {"prompt_id": "job"}, {"job": record}]):
                server = Mock()
                server.poll.return_value = None
                job = {"action": "TextImage", "prompt": "A wave"}
                if name == "studio_00001_.png":
                    self.assertEqual(shot.wait_render(job, server), name)
                else:
                    with self.assertRaises(RuntimeError):
                        shot.wait_render(job, server)


if __name__ == "__main__":
    unittest.main()
