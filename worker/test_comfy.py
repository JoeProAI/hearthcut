"""Offline contract tests. No credentials, models or GPU required."""
import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import subprocess
import tempfile
import threading
import unittest
from unittest.mock import Mock, patch

import shot
import studio_nodes


class TestComfy(unittest.TestCase):
    def test_no_custom_nodes_or_external_paths(self):
        for name in ("Retake", "FlashVSR", "custom", "http://external"):
            with self.assertRaises(ValueError):
                shot.graph(name)
        for name in ("SeedVR2", "RIFE"):
            nodes = shot.graph(name)["prompt"]
            self.assertEqual({node["class_type"] for node in nodes.values()}, set(studio_nodes.NODE_CLASS_MAPPINGS))
            self.assertEqual(nodes["1"]["inputs"], {"recipe": name})
            self.assertEqual(nodes["3"]["inputs"]["video"], ["2", 0])

    def test_failed_or_unsafe_history(self):
        job = {"action": "RIFE"}
        success = {"completed": True, "status_str": "success"}
        server = Mock()
        server.poll.return_value = None
        for record in [{"status": {"status_str": "error"}}, {"status": success},
                       {"status": success, "outputs": {"3": {"studio": ["../private.mp4"]}}}]:
            with patch.object(shot, "api", side_effect=[{}, {"prompt_id": "abc"}, {"abc": record}]):
                with self.assertRaises(RuntimeError):
                    shot.wait_render(job, server)
        for answer in [{}, {"prompt_id": "../other"}, {"prompt_id": "abc", "node_errors": {"1": {}}}]:
            with patch.object(shot, "api", side_effect=[{}, answer]):
                with self.assertRaises(RuntimeError):
                    shot.wait_render(job, server)

    def test_hung_queue_and_stopped_server(self):
        server = Mock()
        server.poll.return_value = None
        with patch.object(shot, "api", side_effect=[{}, {"prompt_id": "job"}]), \
                patch.object(shot.time, "monotonic", side_effect=[0, 1, 2, 999]):
            with self.assertRaisesRegex(RuntimeError, "timed out"):
                shot.wait_render({"action": "SeedVR2"}, server)
        server.poll.return_value = 1
        with self.assertRaisesRegex(RuntimeError, "startup"):
            shot.wait_render({"action": "RIFE"}, server)

    def test_worker_transport_and_media(self):
        # Simulated ComfyUI HTTP queue and model; real trim, probe, mux, checkpoint and final encode.
        uploads = {}
        received = []
        reads = []

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def respond(self, payload):
                self.send_response(200)
                self.end_headers()
                self.wfile.write(json.dumps(payload).encode())

            def do_POST(self):
                received.append((self.path, json.loads(self.rfile.read(int(self.headers["content-length"])))))
                self.respond({"prompt_id": "test-id", "node_errors": {}})

            def do_GET(self):
                reads.append(self.path)
                if self.path == "/system_stats":
                    return self.respond({})
                if self.path == "/history/test-id":
                    if reads.count(self.path) == 1:
                        return self.respond({})
                    shot.ff("-i", "trim.mp4", "-vf", "fps=60", "-an", "enhanced.mp4")
                    return self.respond({"test-id": {"status": {"status_str": "success", "completed": True},
                        "outputs": {"3": studio_nodes.StudioOutput().save(Path("enhanced.mp4"))["ui"]}}})
                self.send_error(404)

            def do_PUT(self):
                uploads[self.path] = (self.headers.get("If-None-Match"), self.rfile.read(int(self.headers["content-length"])))
                self.respond({})

        old = Path.cwd()
        with tempfile.TemporaryDirectory() as d, ThreadingHTTPServer(("127.0.0.1", 0), Handler) as http:
            threading.Thread(target=http.serve_forever, daemon=True).start()
            try:
                os.chdir(d)
                Path("output").mkdir()
                shot.ff("-f", "lavfi", "-i", "testsrc2=size=160x90:rate=30", "-f", "lavfi", "-i",
                        "sine=frequency=440", "-t", "1", "-c:v", "libx264", "-c:a", "aac", "src.mp4")
                url = "http://127.0.0.1:" + str(http.server_port)
                job = {"action": "RIFE", "comfy": True, "seconds": .6, "mark": False, "resume": None,
                       "inputs": [{"url": Path("src.mp4").resolve().as_uri(), "start": .2}],
                       "put": url + "/final", "save": url + "/checkpoint"}
                server = Mock()
                server.poll.return_value = None
                with patch.object(shot, "COMFY", url), patch.object(shot.subprocess, "Popen", wraps=subprocess.Popen) as popen, \
                        patch.object(shot.os, "killpg") as stop:
                    original = popen._mock_wraps
                    popen.side_effect = lambda args, **kw: server if args[0].startswith("/opt/comfy/") else original(args, **kw)
                    shot.main(job)
                    stop.assert_called_once()
                self.assertEqual(received, [("/prompt", shot.graph("RIFE"))])
                self.assertEqual(reads, ["/system_stats", "/history/test-id", "/history/test-id"])
                self.assertEqual(set(uploads), {"/checkpoint", "/final"})
                self.assertEqual(uploads["/final"], ("*", Path("result.mp4").read_bytes()))
                self.assertTrue(json.loads(Path("output/result.json").read_text())["complete"])
                streams = json.loads(subprocess.check_output(["ffprobe", "-v", "error", "-show_streams",
                                                              "-of", "json", "result.mp4"]))["streams"]
                self.assertEqual([s["codec_name"] for s in streams], ["h264", "aac"])
                self.assertEqual(streams[0]["avg_frame_rate"], "60/1")
                with self.assertRaises(RuntimeError):
                    shot.validate_render({**job, "seconds": 4})
                with self.assertRaises(RuntimeError):
                    shot.validate_render({**job, "action": "SeedVR2"})
            finally:
                http.shutdown()
                os.chdir(old)


if __name__ == "__main__":
    unittest.main()
