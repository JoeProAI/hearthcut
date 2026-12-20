import unittest
from unittest.mock import patch, Mock
import shot


class Creation(unittest.TestCase):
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
