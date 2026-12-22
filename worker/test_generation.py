import tempfile
from pathlib import Path
import unittest
from unittest.mock import patch, Mock
import shot


class Creation(unittest.TestCase):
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

    def test_video_conditioning(self):
        for action, inputs in [("TextVideo", []), ("ImageVideo", [{"start": 0, "end": 1}])]:
            with patch("shot.Path.is_file", return_value=True), patch("shot.run") as run:
                shot.generate(dict(action=action, inputs=inputs, seconds=5, hd=False, prompt="A wave"))
                args = run.call_args.args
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
