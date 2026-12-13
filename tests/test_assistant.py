import base64
import io
import json
import sys
import tempfile
import unittest
import uuid
from email import policy
from email.parser import BytesParser
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import assistant_service as assistant


class KeyframeJobs(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.folder = Path(directory.name)
        jobs_setting = patch.object(assistant, "JOBS", self.folder)
        jobs_setting.start()
        self.addCleanup(jobs_setting.stop)
        self.jpeg = b"\xff\xd8\xff\xe0sample-image\xff\xd9"
        source = "data:image/jpeg;base64," + base64.b64encode(self.jpeg).decode()
        self.job = dict(id=str(uuid.uuid4()), projectId="sample", shotId="one", target="target",
                        signature="test", mode="api", kind="both", context="荒漠上远眺",
                        instruction="尾帧将远山改为绿洲", apiKey="local-test-credential",
                        assets=[dict(name=name, src=source) for name in ["start.jpg", "end.jpg"]])
        self.text = dict(action="远眺绿洲", end="目光停在水面", imagePrompt="逆光中的绿洲")
        self.calls = []

    def provider(self, req, timeout):
        self.calls.append(req)
        if req.full_url.endswith("/responses"):
            payload = json.loads(req.data)
            self.assertFalse(payload["store"])
            self.assertTrue(payload["text"]["format"]["strict"])
            self.assertEqual(len([p for p in payload["input"][0]["content"] if p["type"] == "input_image"]), 2)
            value = {"output":[{"content":[{"type":"output_text", "text":json.dumps(self.text)}]}]}
        else:
            value = {"data":[{"b64_json":base64.b64encode(self.jpeg).decode()}]}
        return io.BytesIO(json.dumps(value).encode())

    def execute(self):
        # Run the worker on the calling thread after create() releases its lock.
        with patch.object(assistant.threading, "Thread") as thread, patch.object(
                assistant.request, "urlopen", side_effect=self.provider):
            assistant.create(self.job)
            assistant.generate(*thread.call_args.kwargs["args"])
            return assistant.status(self.job["id"])

    def test_real_request_shapes_and_file_order(self):
        result = self.execute()
        self.assertEqual(result["state"], "ready")
        self.assertEqual(result["draft"]["imagePrompt"], self.text["imagePrompt"])
        req = self.calls[1]
        self.assertTrue(req.full_url.endswith("/images/edits"))
        message = BytesParser(policy=policy.default).parsebytes(
            f'Content-Type: {req.get_header("Content-type")}\r\n\r\n'.encode() + req.data)
        image_parts = [part for part in message.iter_parts() if part.get_param(
            "name", header="content-disposition") == "image[]"]
        self.assertEqual([p.get_filename() for p in image_parts], ["end.jpg", "start.jpg"])
        self.assertTrue(all(p.get_payload(decode=True) == self.jpeg for p in image_parts))
        self.assertIn(self.text["imagePrompt"].encode(), req.data)
        self.assertNotIn(self.job["apiKey"], (self.folder/self.job["id"]/"request.json").read_text("utf-8"))
        with patch.object(assistant.threading, "Thread") as thread:
            assistant.create(self.job)
            thread.assert_not_called()

    def test_empty_shot_generates_image_without_text_request(self):
        self.job.update(assets=[], kind="image")
        self.assertEqual(self.execute()["state"], "ready")
        self.assertEqual(len(self.calls), 1)
        request = self.calls[0]
        self.assertTrue(request.full_url.endswith("/images/generations"))
        self.assertEqual(json.loads(request.data)["size"], "1536x1024")

    def test_prompt_only_and_legacy_target(self):
        self.job.pop("target")
        self.job.update(kind="text")
        self.assertEqual(self.execute()["draft"], self.text)
        self.assertEqual(len(self.calls), 1)
        self.assertEqual(assistant.clean_input(self.job)[0]["target"], "guide")

    def test_bad_target(self):
        self.job["target"] = "all"
        with self.assertRaises(ValueError):
            assistant.create(self.job)

    def test_recover_text_when_edit_fails(self):
        self.job.update(kind="both")
        provider = self.provider
        def fail_image(req, timeout):
            if req.full_url.endswith("/images/edits"):
                raise OSError("offline")
            return provider(req, timeout)
        self.provider = fail_image
        result = self.execute()
        self.assertEqual(result["draft"], self.text)
        self.assertIn("图片生成失败", result["warning"])

if __name__ == "__main__":
    unittest.main()
