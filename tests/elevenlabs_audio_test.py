"""Offline regression checks for the standalone audio production utility."""
import argparse
import contextlib
import csv
import io
import json
import runpy
import shutil
import subprocess
import tempfile
import unittest
from decimal import Decimal
from pathlib import Path
from unittest.mock import Mock, patch
from urllib.parse import parse_qs, urlparse

SCRIPTS = Path(__file__).resolve().parents[1] / "scripts"
audio = runpy.run_path(str(SCRIPTS / "elevenlabs-audio.py"))
# Function globals are the namespace used by the script, which runpy returns as a copy.
namespace = audio["run_plan"].__globals__


def options(**kwargs):
    defaults = dict(phase="B", max_priority=None, ids=None, workspace="test",
                    speech_model="eleven_multilingual_v2", speech_rate=None, sfx_rate=Decimal(40),
                    dry_run=False, interval=1, batch_size=1, retry_uncertain=[],
                    account_plan="offline fixture", terms_ref="offline fixture")
    return argparse.Namespace(**{**defaults, **kwargs})


class PlanTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.mapping = audio["load_mapping"](audio["ASSETS"] / "ELEVENLABS_VOICES.json")
        cls.assets = audio["load_assets"](cls.mapping)

    def plan(self, **kwargs):
        return audio["make_plan"](options(**kwargs), self.assets, self.mapping)

    def test_manifest_selection_and_exact_tts_payload(self):
        authored = {row["line_id"]: row for row in audio["rows"]("AUDIO_MANIFEST.csv")}
        for phase, count, credits in (("A", 8, 755), ("B", 32, 3304), ("C", 267, 16913)):
            _, jobs = self.plan(phase=phase)
            self.assertEqual(len(jobs), count)
            self.assertEqual(sum(job.credits for job in jobs), credits)
            for job in jobs:
                row = authored[job.asset.id]
                self.assertEqual(job.body["text"], row["dialogue"])
                self.assertTrue(job.path.endswith(f"/public/assets/{row['expected_filename']}"))
            self.assertEqual([job.asset.priority for job in jobs], sorted(job.asset.priority for job in jobs))
        _, auditions = self.plan(phase="A")
        self.assertEqual({job.asset.role for job in auditions}, audio["ROLES"])
        self.assertEqual(auditions[-1].asset.role, "menace")
        _, closing = self.plan(phase="C", ids=[auditions[-1].asset.id])
        self.assertEqual(closing[0].asset.role, "narrator")

    def test_sfx_duration_adaptations(self):
        _, jobs = self.plan(phase="D", max_priority=3)
        self.assertEqual((len(jobs), sum(j.credits for j in jobs)), (26, 8856))
        sfx = {job.asset.id: job for job in jobs}
        self.assertEqual((sfx["ambient_warm"].body["duration_seconds"], sfx["ambient_warm"].edit), (30, "repeat"))
        self.assertEqual((sfx["ui_click"].body["duration_seconds"], sfx["ui_click"].edit), (0.5, "trim"))

    def test_approval_fingerprint_changes_when_voice_settings_change(self):
        before, _ = self.plan()
        edited = {**self.mapping, "narrator": {**self.mapping["narrator"],
                  "voice_settings": {**self.mapping["narrator"]["voice_settings"], "speed": 0.91}}}
        after, _ = audio["make_plan"](options(), self.assets, edited)
        self.assertNotEqual(before, after)

    def test_character_override_only_applies_to_guest_speech_in_production(self):
        guest = "familiar-lord-valmont"
        custom_id = "X" * 20
        mapping = {**self.mapping, "character_overrides": {guest: custom_id}}
        _, auditions = audio["make_plan"](options(phase="A"), self.assets, mapping)
        _, arrivals = audio["make_plan"](options(phase="B"), self.assets, mapping)
        _, replies = audio["make_plan"](options(phase="C"), self.assets, mapping)
        custom_jobs = [job for job in arrivals + replies if job.endpoint.endswith(f"/{custom_id}")]
        self.assertEqual(len(custom_jobs), 11)
        self.assertTrue(all(job.asset.character_id == guest and job.asset.role == "charmer" for job in custom_jobs))
        self.assertTrue(all(job.voice_slot == f"charmer/{guest}" for job in custom_jobs))
        closing = next(job for job in replies if job.asset.id == f"{guest}.closing")
        self.assertTrue(closing.endpoint.endswith(f"/{mapping['narrator']['voice_id']}"))
        self.assertTrue(all(not job.endpoint.endswith(f"/{custom_id}") for job in auditions))


class VoiceListingTests(unittest.TestCase):
    def test_pages_account_voices_with_env_auth_and_search(self):
        opener = Mock()
        pages = ({"voices": [{"voice_id": "first"}], "has_more": True, "next_page_token": "new page"},
                 {"voices": [{"voice_id": "second"}], "has_more": False})
        responses = []
        for page in pages:
            response = Mock()
            response.read.return_value = json.dumps(page).encode()
            response.headers = {}
            context = contextlib.nullcontext(response)
            responses.append(context)
        opener.open.side_effect = responses
        with patch.dict("os.environ", ELEVENLABS_API_KEY="offline-test-key"), patch(
                "urllib.request.build_opener", return_value=opener):
            client = audio["Client"](0.001)
            self.assertEqual([voice["voice_id"] for voice in client.voices("Search term")], ["first", "second"])
        first, second = [call.args[0] for call in opener.open.call_args_list]
        self.assertEqual(first.get_method(), "GET")
        self.assertEqual(first.get_header("Xi-api-key"), "offline-test-key")
        self.assertEqual(parse_qs(urlparse(first.full_url).query)["search"], ["Search term"])
        self.assertEqual(parse_qs(urlparse(second.full_url).query)["next_page_token"], ["new page"])


@unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "requires ffmpeg/ffprobe")
class GenerationTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name).resolve()
        self.output = io.StringIO()
        mapping = audio["load_mapping"](audio["ASSETS"] / "ELEVENLABS_VOICES.json")
        self.assets = audio["load_assets"](mapping)
        self.mapping = mapping
        self.client = Mock()
        self.client.voices.return_value = list(mapping.values())
        self.client.request.side_effect = self.stub_audio
        self.client_patch = patch.dict(namespace, {"Client": Mock(return_value=self.client)})
        self.client_patch.start()
        self.addCleanup(self.client_patch.stop)

    def stub_audio(self, endpoint, body):
        duration = body.get("duration_seconds", 2.5)
        payload = subprocess.check_output(["ffmpeg", "-v", "error", "-f", "lavfi",
                                           "-i", "sine=frequency=300:sample_rate=44100",
                                           "-t", str(duration), "-c:a", "libmp3lame", "-b:a", "128k",
                                           "-f", "mp3", "pipe:1"])
        return payload, {"request-id": "mock-request", "character-cost": "1"}

    def plan(self, **kwargs):
        args = options(**kwargs)
        plan_id, jobs = audio["make_plan"](args, self.assets, self.mapping)
        args.approved_plan = plan_id
        args.budget = sum(job.credits for job in jobs)
        return args, plan_id, jobs

    def run_plan(self, *parts):
        args, plan_id, jobs = parts
        with contextlib.redirect_stdout(self.output):
            audio["run_plan"](self.root, jobs, plan_id, args)

    def test_character_override_keeps_separate_voice_across_batches(self):
        guest = "familiar-lord-valmont"
        custom_id = "X" * 20
        default_mapping = self.mapping
        self.mapping = {**default_mapping, "character_overrides": {guest: custom_id}}
        self.client.voices.return_value = [*default_mapping.values(), {"voice_id": custom_id}]
        self.run_plan(*self.plan(ids=[f"{guest}.arrival"]))
        self.run_plan(*self.plan(ids=["reward-lady-fortuna.arrival"]))
        reply = next(asset for asset in self.assets if asset.character_id == guest and asset.priority == 3)
        self.mapping = default_mapping
        with self.assertRaisesRegex(audio["AudioError"], "already used a different voice"):
            self.run_plan(*self.plan(phase="C", ids=[reply.id]))
        self.assertEqual(self.client.request.call_count, 2)

    def test_dry_run_budget_and_resume(self):
        args, plan_id, jobs = self.plan(ids=["narrator.act.dusk", "narrator.act.midnight"])
        args.dry_run = True
        self.run_plan(args, plan_id, jobs)
        self.assertEqual(list(self.root.iterdir()), [])
        args.dry_run = False
        args.approved_plan = "unapproved"
        with self.assertRaisesRegex(audio["AudioError"], "approved-plan"):
            self.run_plan(args, plan_id, jobs)
        args.approved_plan = plan_id
        approved_budget = args.budget
        args.budget = jobs[0].credits
        self.run_plan(args, plan_id, jobs)
        self.assertEqual(self.client.request.call_count, 1)
        with self.assertRaisesRegex(audio["AudioError"], "budget"):
            self.run_plan(args, plan_id, jobs)
        args.budget = approved_budget
        self.run_plan(args, plan_id, jobs)
        self.run_plan(args, plan_id, jobs)
        self.assertEqual(self.client.request.call_count, 2)
        with contextlib.redirect_stdout(self.output):
            audio["provenance"](self.root)
        with next(self.root.glob("provenance-review-*")).open(newline="") as stream:
            rows = list(csv.DictReader(stream))
        self.assertEqual({row["asset_id"] for row in rows}, {"narrator.act.dusk", "narrator.act.midnight"})
        self.assertTrue(all(row["approved_for_public"] == "no" for row in rows))

    def test_ambiguous_failure_cannot_recharge_without_review_and_budget(self):
        parts = self.plan(ids=["narrator.act.dusk"])
        args, _, jobs = parts
        self.client.request.side_effect = audio["AudioError"]("simulated timeout")
        with self.assertRaisesRegex(audio["AudioError"], "timeout"):
            self.run_plan(*parts)
        self.client.request.side_effect = self.stub_audio
        with self.assertRaisesRegex(audio["AudioError"], "previous request"):
            self.run_plan(*parts)
        args.retry_uncertain = [jobs[0].asset.id]
        with self.assertRaisesRegex(audio["AudioError"], "budget"):
            self.run_plan(*parts)
        self.assertEqual(self.client.request.call_count, 1)
        args.budget *= 2
        self.run_plan(*parts)
        self.assertEqual(self.client.request.call_count, 2)

    def test_recovers_validated_audio_if_install_interrupted(self):
        parts = self.plan(ids=["narrator.act.dusk"])
        with patch.dict(namespace, {"install_staged": Mock(side_effect=OSError("simulated interruption"))}):
            with self.assertRaisesRegex(OSError, "interruption"):
                self.run_plan(*parts)
        self.run_plan(*parts)
        self.assertEqual(self.client.request.call_count, 1)
        self.assertTrue((self.root / parts[2][0].path).is_file())

    def test_invalid_existing_file_is_preserved(self):
        parts = self.plan(ids=["narrator.act.dusk"])
        destination = self.root / parts[2][0].path
        destination.parent.mkdir(parents=True)
        destination.write_bytes(b"not MP3")
        with self.assertRaisesRegex(audio["AudioError"], "existing file invalid"):
            self.run_plan(*parts)
        self.assertEqual(destination.read_bytes(), b"not MP3")
        self.client.request.assert_not_called()

    def test_local_sfx_repeat_and_trim(self):
        parts = self.plan(phase="D", max_priority=3, ids=["ambient_warm", "ui_click"], batch_size=2)
        self.run_plan(*parts)
        self.assertEqual(self.client.request.call_count, 2)
        for job in parts[2]:
            result = audio["validate_asset"](self.root / job.path, job.asset)
            self.assertAlmostEqual(result["seconds"], job.asset.seconds, delta=0.08)


if __name__ == "__main__":
    unittest.main()
