#!/usr/bin/env python3
"""Stage Masquerade Manor audio locally from the authored manifests."""

import argparse
import csv
import fcntl
import hashlib
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, replace
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "docs/assets"
API = "https://api.elevenlabs.io"
FORMAT = "mp3_44100_128"
SFX_MODEL = "eleven_text_to_sound_v3"
SPEECH_RATES = {"eleven_multilingual_v2": Decimal("1"), "eleven_flash_v2_5": Decimal("0.5")}
ROLES = {"narrator", "official", "hurried", "charmer", "friendly", "distressed", "elder", "menace"}
NARRATOR = "Low, dry, gravelly; slow measured pace; close-mic whisper quality; adult, gender-neutral"
MAX_RESPONSE = 4 * 1024 * 1024


class AudioError(Exception):
    pass


@dataclass(frozen=True)
class Asset:
    id: str
    filename: str
    text: str
    priority: int
    role: str = ""
    seconds: float = 0
    loop: bool = False
    character_id: str = ""


@dataclass(frozen=True)
class Job:
    asset: Asset
    path: str
    endpoint: str
    body: dict
    credits: int
    edit: str
    voice_slot: str = ""

    def signature(self):
        return digest([self.asset.id, self.asset.role, self.path, self.endpoint, FORMAT, self.body,
                       self.asset.seconds, self.edit])


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def rows(name):
    with (ASSETS / name).open(encoding="utf-8", newline="") as stream:
        yield from csv.DictReader(stream, strict=True)


def load_assets(mapping):
    labels = {mapping[key]["role"]: key for key in ROLES}
    assets = []
    for row in rows("AUDIO_MANIFEST.csv"):
        description = row["voice_characteristics"]
        role = "narrator" if description == NARRATOR else labels.get(description.partition(":")[0])
        asset = Asset(row["line_id"], row["expected_filename"], row["dialogue"], int(row["priority"]), role,
                      character_id=row["character_id"])
        if role not in ROLES or not re.fullmatch(r"voice/[a-z0-9-]+/[a-z0-9_.-]+\.mp3", asset.filename):
            raise AudioError(f"{asset.id}: unknown voice role or invalid manifest path")
        assets.append(asset)

    for row in rows("SFX_MANIFEST.csv"):
        asset = Asset(row["sfx_id"], row["expected_filename"], row["description"], int(row["priority"]),
                      seconds=float(row["duration_seconds"]), loop=row["loop"] == "yes")
        if (not re.fullmatch(r"sfx/[a-z0-9_]+\.mp3", asset.filename)
                or not math.isfinite(asset.seconds) or asset.seconds <= 0 or row["loop"] not in {"yes", "no"}
                or (asset.seconds > 30 and not asset.loop)):
            raise AudioError(f"{asset.id}: invalid SFX duration, loop or manifest path")
        assets.append(asset)

    for field in ("id", "filename"):
        if len({getattr(asset, field) for asset in assets}) != len(assets):
            raise AudioError(f"Duplicate manifest {field}")
    if any(asset.priority not in {1, 2, 3} or not asset.text.strip()
           or not re.fullmatch(r"[a-z0-9_.-]+", asset.id) or asset.id in {".", ".."} for asset in assets):
        raise AudioError("Manifests require safe IDs, nonempty text and priorities 1 through 3")
    return assets


def load_mapping(path):
    mapping = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(mapping, dict) or mapping.keys() - {"character_overrides"} != ROLES:
        raise AudioError("Voice map must contain the eight role keys from ELEVENLABS_VOICES.json")
    voices = {key: voice for key, voice in mapping.items() if key in ROLES}
    for key, voice in voices.items():
        if not re.fullmatch(r"[A-Za-z0-9]{20}", voice["voice_id"]):
            raise AudioError(f"{key}: invalid ElevenLabs voice ID")
        if not all(isinstance(voice[field], str) and voice[field].strip()
                   for field in ("role", "name", "sample_line_id")):
            raise AudioError(f"{key}: missing role, name or sample line")
        settings = voice["voice_settings"]
        if settings.keys() != {"stability", "similarity_boost", "speed"}:
            raise AudioError(f"{key}: supply stability, similarity_boost and speed")
        for name, value in settings.items():
            low, high = (0.7, 1.2) if name == "speed" else (0, 1)
            if type(value) not in {int, float} or not low <= value <= high:
                raise AudioError(f"{key}: {name} must be between {low} and {high}")
    if any(len({voice[field] for voice in voices.values()}) != len(ROLES)
           for field in ("voice_id", "role", "sample_line_id")):
        raise AudioError("Voice IDs, role labels and audition line IDs must each be unique")
    overrides = mapping.get("character_overrides", {})
    if not isinstance(overrides, dict) or any(
            not isinstance(voice_id, str) or not re.fullmatch(r"[A-Za-z0-9]{20}", voice_id)
            for voice_id in overrides.values()):
        raise AudioError("character_overrides must map manifest character IDs to ElevenLabs voice IDs")
    return mapping


def make_plan(args, assets, mapping):
    overrides = mapping.get("character_overrides", {})
    guest_ids = {asset.character_id for asset in assets if asset.role and asset.role != "narrator"}
    if overrides.keys() - guest_ids:
        raise AudioError(f"Character voice override is outside the manifest guest roster: "
                         f"{', '.join(sorted(overrides.keys() - guest_ids))}")
    if args.phase == "A":
        by_id = {asset.id: asset for asset in assets if asset.role}
        selected = []
        for role, voice in mapping.items():
            if role not in ROLES:
                continue
            source = by_id.get(voice["sample_line_id"])
            if source is None or (source.role != role and not (
                    role == "menace" and source.role == "narrator" and source.id.endswith(".closing"))):
                raise AudioError(f"{role}: audition must use a matching authored line (a closing line for The Unmasked)")
            selected.append(replace(source, role=role))
    elif args.phase == "B":
        selected = [a for a in assets if a.role and a.priority == 1]
    elif args.phase == "C":
        selected = [a for a in assets if a.role and 2 <= a.priority <= (args.max_priority or 3)]
    else:
        selected = [a for a in assets if not a.role and a.priority <= (args.max_priority or 1)]

    if args.ids:
        unknown = set(args.ids) - {asset.id for asset in selected}
        if unknown:
            raise AudioError(f"IDs outside the selected phase or priority: {', '.join(sorted(unknown))}")
        selected = [a for a in selected if a.id in args.ids]
    if not selected:
        raise AudioError("No assets selected")

    jobs = []
    stage = "auditions" if args.phase == "A" else "production"
    for asset in sorted(selected, key=lambda item: item.priority):
        path = f"{stage}/public/assets/{asset.filename}"
        if asset.role:
            voice = mapping[asset.role]
            override = overrides.get(asset.character_id) if args.phase in "BC" and asset.role != "narrator" else None
            voice_id = override or voice["voice_id"]
            voice_slot = f"{asset.role}/{asset.character_id}" if override else asset.role
            endpoint = f"/v1/text-to-speech/{voice_id}"
            body = {"text": asset.text, "model_id": args.speech_model, "voice_settings": voice["voice_settings"]}
            rate = args.speech_rate or SPEECH_RATES[args.speech_model]
            jobs.append(Job(asset, path, endpoint, body, math.ceil(len(asset.text) * rate), "none", voice_slot))
        else:
            seconds = min(30, max(0.5, asset.seconds))
            edit = "repeat" if seconds < asset.seconds else "trim" if seconds > asset.seconds else "none"
            body = {"text": asset.text, "model_id": SFX_MODEL, "loop": asset.loop, "duration_seconds": seconds}
            credits = math.ceil(Decimal(str(seconds)) * args.sfx_rate)
            jobs.append(Job(asset, path, "/v1/sound-generation", body, credits, edit))

    plan_id = digest([args.workspace, args.phase, [[j.asset.id, j.signature(), j.credits] for j in jobs]])
    return plan_id, jobs


def safe_path(root, relative):
    path = root / relative
    if path.resolve() != path or not path.is_relative_to(root):
        raise AudioError(f"Unsafe local path: {path}")
    return path


def media_command(command):
    result = subprocess.run(command, capture_output=True, text=True, timeout=60)
    if result.returncode:
        raise AudioError(f"{command[0]} failed: {result.stderr.strip()[:400]}")
    return result.stdout


def validate(path, target_seconds=0):
    if not path.is_file() or not 0 < path.stat().st_size <= MAX_RESPONSE:
        raise AudioError("Expected a nonempty local MP3 under 4 MiB")
    info = json.loads(media_command(["ffprobe", "-v", "error", "-show_format", "-show_streams",
                                     "-of", "json", str(path)]))
    streams = info.get("streams", [])
    if len(streams) != 1 or info.get("format", {}).get("format_name") != "mp3":
        raise AudioError("Expected a single MP3 stream")
    audio = streams[0]
    if (audio.get("codec_name") != "mp3" or audio.get("sample_rate") not in {"44100", "48000"}
            or audio.get("channels") not in {1, 2}):
        raise AudioError("Expected MP3 at 44.1 or 48 kHz with one or two channels")
    seconds = float(info["format"].get("duration", "nan"))
    if target_seconds:
        tolerance = max(0.07, min(0.5, target_seconds * 0.04))
        acceptable = abs(seconds - target_seconds) <= tolerance
    else:
        acceptable = 0.3 <= seconds <= 30
    if not acceptable:
        expected = f"{target_seconds:g} s" if target_seconds else "0.3–30 s"
        raise AudioError(f"Duration {seconds:.3f} s outside tolerance for {expected}")
    media_command(["ffmpeg", "-nostdin", "-v", "error", "-xerror", "-i", str(path), "-f", "null", "-"])
    return {"seconds": round(seconds, 3), "sample_rate": int(audio["sample_rate"]), "channels": audio["channels"],
            "bytes": path.stat().st_size, "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}


def validate_asset(path, asset):
    info = validate(path, asset.seconds)
    target_kib, max_kib = (200, 600) if asset.role else (1536, 4096) if asset.loop else (300, 1536)
    if info["bytes"] > max_kib * 1024:
        raise AudioError(f"File exceeds the game intake limit of {max_kib} KiB")
    warnings = []
    if info["bytes"] > target_kib * 1024:
        warnings.append(f"File exceeds the handoff target of {target_kib} KiB")
    if asset.role:
        expected = max(0.8, len(asset.text.split()) / 2.7)
        if not expected * 0.4 <= info["seconds"] <= expected * 2.5:
            warnings.append("Duration is unusual for the authored word count")
    return {**info, "warnings": warnings}


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class Client:
    def __init__(self, interval):
        self.key = os.environ.get("ELEVENLABS_API_KEY")
        if not self.key:
            raise AudioError("Set ELEVENLABS_API_KEY in the environment")
        self.last_request = float("-inf")
        self.interval = interval
        self.opener = urllib.request.build_opener(NoRedirect())

    def request(self, path, body=None):
        time.sleep(max(0, self.interval - (time.monotonic() - self.last_request)))
        headers = {"xi-api-key": self.key}
        data = None
        if body is not None:
            headers.update({"Content-Type": "application/json", "Accept": "audio/mpeg"})
            path += "?" + urllib.parse.urlencode({"output_format": FORMAT})
            data = json.dumps(body, ensure_ascii=False).encode()
        request = urllib.request.Request(API + path, data=data, headers=headers)
        self.last_request = time.monotonic()
        try:
            with self.opener.open(request, timeout=90) as response:
                result = response.read(MAX_RESPONSE + 1)
                if len(result) > MAX_RESPONSE:
                    raise AudioError("ElevenLabs response exceeded the local size limit")
                metadata = {header: response.headers.get(header) for header in ("request-id", "character-cost")}
                return result, metadata
        except urllib.error.HTTPError as error:
            retry_after = error.headers.get("Retry-After")
            request_id = error.headers.get("request-id")
            error.close()
            hint = f" Retry-After: {retry_after}." if retry_after else ""
            if request_id:
                hint += f" Request ID: {request_id}."
            raise AudioError(f"ElevenLabs returned HTTP {error.code}.{hint}") from None
        except (OSError, TimeoutError) as error:
            raise AudioError(f"ElevenLabs connection failed ({type(error).__name__})") from None

    def voices(self, search=None):
        params = {"page_size": 100}
        if search:
            params["search"] = search
        seen = set()
        while True:
            payload, _ = self.request("/v2/voices?" + urllib.parse.urlencode(params))
            page = json.loads(payload)
            yield from page["voices"]
            if not page["has_more"]:
                break
            token = page.get("next_page_token")
            if not token or token in seen:
                raise AudioError("Invalid ElevenLabs voice pagination token")
            seen.add(token)
            params["next_page_token"] = token


def journal(root):
    runs = safe_path(root, "runs")
    for path in sorted(runs.glob("*/events.jsonl")):
        safe_path(root, path.relative_to(root))
        with path.open(encoding="utf-8") as stream:
            for line in stream:
                yield json.loads(line)


def latest(events, kinds):
    return {event["path"]: event for event in events if event["event"] in kinds}


def log(run, job, event, **details):
    row = {"event": event, "timestamp": datetime.now(timezone.utc).isoformat(), "id": job.asset.id,
           "path": job.path, "signature": job.signature(), **details}
    with (run / "events.jsonl").open("a", encoding="utf-8") as stream:
        stream.write(json.dumps(row, ensure_ascii=False) + "\n")
        stream.flush()
        os.fsync(stream.fileno())
    return row["timestamp"]


def file_status(root, job, attempts, receipts):
    destination = safe_path(root, job.path)
    receipt = receipts.get(job.path)
    attempt = attempts.get(job.path)
    if destination.exists():
        try:
            info = validate_asset(destination, job.asset)
        except AudioError as error:
            return f"blocked: existing file invalid ({error})"
        if receipt and (receipt["signature"] != job.signature() or receipt["sha256"] != info["sha256"]):
            return "blocked: existing file differs from the recorded generation or approved recipe"
        return "skip: verified" if receipt else "skip: valid, no generation receipt"
    if receipt and receipt["signature"] == job.signature():
        staged = safe_path(root, receipt["staged"])
        if staged.is_file() and validate_asset(staged, job.asset)["sha256"] == receipt["sha256"]:
            return "recover"
    if attempt:
        return "review: previous request; check provider history before retry"
    return "pending"


def render_plan(jobs, plan_id, statuses, events):
    total = sum(job.credits for job in jobs)
    remaining = sum(job.credits for job in jobs if statuses[job.path] == "pending"
                    or statuses[job.path].startswith("review"))
    reserved = sum(e["credits"] for e in events if e["event"] == "request" and e["plan"] == plan_id)
    for job in jobs:
        asset = job.asset
        detail = (f"voice={job.endpoint.rsplit('/', 1)[-1]}" if asset.role
                  else f"request={job.body['duration_seconds']:g}s target={asset.seconds:g}s")
        print(f"P{asset.priority} {asset.id} -> {job.path} [{asset.role or 'sfx'} {detail}, "
              f"{job.body['model_id']}, {job.credits} credits, {job.edit}; {statuses[job.path]}]")
    print(f"Plan SHA-256: {plan_id}")
    print(f"{len(jobs)} assets | {total} credits for a fresh plan | {remaining} estimated for outstanding requests"
          f" | {reserved} reserved from earlier runs under this plan")
    return reserved


def produce(root, run, job, client, plan_id, args):
    voice_id = job.endpoint.rsplit("/", 1)[-1] if job.asset.role else None
    started = log(run, job, "request", plan=plan_id, credits=job.credits, account_plan=args.account_plan,
                  terms_ref=args.terms_ref, budget=args.budget, role=job.asset.role, model=job.body["model_id"],
                  voice_id=voice_id, voice_slot=job.voice_slot)
    staged = run / f"{job.asset.id}.mp3"
    try:
        audio, metadata = client.request(job.endpoint, job.body)
        log(run, job, "response", **metadata)
        raw = run / f"{job.asset.id}.response.mp3"
        raw.write_bytes(audio)
        if job.edit == "none":
            raw.rename(staged)
        else:
            validate(raw, job.body["duration_seconds"])
            # FFmpeg repeats the decoded source before a single final MP3 encode.
            media_command(["ffmpeg", "-nostdin", "-v", "error", "-xerror", "-stream_loop",
                           "-1" if job.edit == "repeat" else "0", "-i", str(raw), "-t", str(job.asset.seconds),
                           "-map", "0:a:0", "-c:a", "libmp3lame", "-b:a", "128k", str(staged)])
        info = validate_asset(staged, job.asset)
        log(run, job, "validated", **info, **metadata, staged=str(staged.relative_to(root)), started=started,
            edit=job.edit, role=job.asset.role, model=job.body["model_id"], loop=job.asset.loop,
            voice_id=voice_id,
            account_plan=args.account_plan, terms_ref=args.terms_ref)
        install_staged(root, job, staged)
        print(f"Saved {job.asset.id} ({info['seconds']:.3f} s)", flush=True)
        for warning in info["warnings"]:
            print(f"{job.asset.id}: {warning}", file=sys.stderr)
    except (AudioError, OSError, KeyboardInterrupt, subprocess.TimeoutExpired) as error:
        log(run, job, "error", reason=str(error) or type(error).__name__)
        raise


def install_staged(root, job, staged):
    destination = safe_path(root, job.path)
    destination.parent.mkdir(parents=True, exist_ok=True)
    # A hard link publishes the validated file atomically and fails if the destination appeared.
    staged.chmod(0o444)
    os.link(staged, destination)
    staged.unlink()


def run_plan(root, jobs, plan_id, args):
    events = list(journal(root))
    attempts = latest(events, {"request"})
    receipts = latest(events, {"validated"})
    statuses = {job.path: file_status(root, job, attempts, receipts) for job in jobs}
    reserved = render_plan(jobs, plan_id, statuses, events)
    if args.dry_run:
        return
    if not args.approved_plan or args.approved_plan.lower() != plan_id or args.budget is None:
        raise AudioError("Generation requires the current --approved-plan digest and approved --budget")
    if not args.account_plan or not args.terms_ref:
        raise AudioError("Record the applicable --account-plan and --terms-ref before generating")
    previous_cast = [event for event in events if event["event"] == "request"
                     and event["path"].startswith("production/") and event["voice_id"]]
    cast = {event.get("voice_slot", event["role"]): event["voice_id"] for event in previous_cast}
    characters = {(event["role"], event["path"].split("/")[-2]): event["voice_id"] for event in previous_cast}
    for job in jobs:
        if job.path.startswith("production/") and job.asset.role:
            prior_voices = {cast.get(job.voice_slot), characters.get((job.asset.role, job.asset.character_id))}
            if prior_voices - {None, job.endpoint.rsplit("/", 1)[-1]}:
                raise AudioError(f"{job.asset.id}: this production workspace already used a different voice")
    retryable = {job.asset.id for job in jobs if statuses[job.path].startswith("review")}
    retries = set(args.retry_uncertain)
    if retries - retryable:
        raise AudioError("--retry-uncertain must name an asset flagged for review in this plan")
    pending = []
    for job in jobs:
        status = statuses[job.path]
        if status.startswith("blocked") or (status.startswith("review") and job.asset.id not in retries):
            raise AudioError(f"{job.asset.id}: {status}")
        if status == "recover":
            install_staged(root, job, safe_path(root, receipts[job.path]["staged"]))
            print(f"Recovered {job.asset.id} from its validated receipt")
        if status == "pending" or job.asset.id in retries:
            pending.append(job)
    batch = []
    for job in pending[:args.batch_size]:
        if reserved + job.credits > args.budget:
            break
        reserved += job.credits
        batch.append(job)
    if not batch:
        if pending:
            raise AudioError("Approved budget has no room for the next request")
        print("Selected files are already staged.")
        return
    client = Client(args.interval)
    voice_ids = {job.endpoint.rsplit("/", 1)[-1] for job in batch if job.asset.role}
    if voice_ids:
        missing = voice_ids - {voice["voice_id"] for voice in client.voices()}
        if missing:
            raise AudioError(f"Add these voices to My Voices before generation: {', '.join(sorted(missing))}")
    runs = safe_path(root, "runs")
    runs.mkdir(exist_ok=True)
    run = Path(tempfile.mkdtemp(prefix=datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ-"), dir=runs))
    print(f"Run log: {run / 'events.jsonl'}", flush=True)
    for job in batch:
        produce(root, run, job, client, plan_id, args)
    if len(batch) < len(pending):
        print(f"Paused after {len(batch)} request(s). {len(pending) - len(batch)} selected assets remain.")


def provenance(root):
    receipts = latest(list(journal(root)), {"validated"})
    with (ASSETS / "PROVENANCE.csv").open(encoding="utf-8", newline="") as stream:
        registry = csv.DictReader(stream)
        columns = registry.fieldnames
        registered = {row["filename"] for row in registry}
    draft = []
    for path, event in sorted(receipts.items()):
        if not path.startswith("production/"):
            continue
        filename = path.removeprefix("production/")
        local = safe_path(root, path)
        if not local.is_file() or hashlib.sha256(local.read_bytes()).hexdigest() != event["sha256"]:
            print(f"Review required, file missing or changed: {filename}", file=sys.stderr)
            continue
        asset_type = "voice" if event["voice_id"] else "sfx"
        notes = [f"model={event['model']}", f"sha256={event['sha256']}", f"duration={event['seconds']}s"]
        if event["voice_id"]:
            notes.append(f"voice_id={event['voice_id']}")
        if event["request-id"]:
            notes.append(f"request_id={event['request-id']}")
        if event["edit"] != "none":
            notes.append(f"local audio edit={event['edit']}")
        if event["loop"]:
            notes.append("Listen for the loop seam")
        if filename in registered or any(
                entry.endswith("/*") and filename.startswith(entry[:-1]) for entry in registered):
            notes.append("Review against existing registry coverage")
        notes.extend(event["warnings"])
        notes.append("Commercial use, public playback and file redistribution pending review")
        draft.append(dict(asset_id=event["id"], filename=filename, type=asset_type,
                          source_service=f"ElevenLabs ({event['account_plan']})",
                          generation_date=event["started"][:10],
                          prompt_or_input_ref=f"{'AUDIO' if asset_type == 'voice' else 'SFX'}_MANIFEST.csv#{event['id']}",
                          license_or_terms=event["terms_ref"], redistribution_permitted="no",
                          approved_for_public="no", approved_by="", notes=". ".join(notes)))

    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", newline="", dir=root,
                                     prefix="provenance-review-", suffix=".csv", delete=False) as stream:
        writer = csv.DictWriter(stream, fieldnames=columns)
        writer.writeheader()
        writer.writerows(draft)
        print(f"{len(draft)} production rows for review: {stream.name}")


def positive_rate(value):
    try:
        rate = Decimal(value)
    except InvalidOperation:
        raise argparse.ArgumentTypeError("expected a positive credit rate") from None
    if not rate.is_finite() or rate <= 0:
        raise argparse.ArgumentTypeError("expected a positive credit rate")
    return rate


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workspace", default="default", help="name under local-data/elevenlabs/")
    parser.add_argument("--interval", type=float, default=1, help="minimum seconds between API requests (default: 1)")
    commands = parser.add_subparsers(dest="command", required=True)
    voices = commands.add_parser("voices", help="list account-accessible voices without generating audio")
    voices.add_argument("--search")
    for command in ("plan", "run"):
        selection = commands.add_parser(command)
        selection.add_argument("--phase", choices="ABCD", required=True)
        selection.add_argument("--max-priority", type=int, choices=(1, 2, 3), help="only for C and D")
        selection.add_argument("--id", action="append", dest="ids", help="include this exact asset ID; repeat to select more")
        selection.add_argument("--voice-map", type=Path, default=ASSETS / "ELEVENLABS_VOICES.json")
        selection.add_argument("--speech-model", choices=SPEECH_RATES, default="eleven_multilingual_v2")
        selection.add_argument("--speech-rate", type=positive_rate, help="override estimated credits per character")
        selection.add_argument("--sfx-rate", type=positive_rate, default=Decimal("40"),
                               help="estimated credits per requested second (default: 40)")
    run = commands.choices["run"]
    run.add_argument("--dry-run", action="store_true")
    run.add_argument("--approved-plan")
    run.add_argument("--budget", type=int, help="approved cumulative estimated credit cap for this plan in this workspace")
    run.add_argument("--batch-size", type=int, default=8, help="maximum requests for this invocation (default: 8)")
    run.add_argument("--account-plan", help="plan and applicable offer label; exclude private details")
    run.add_argument("--terms-ref", help="applicable terms URL or local reference and review date; exclude secrets")
    run.add_argument("--retry-uncertain", action="append", default=[], metavar="ID",
                     help="allow a new charged attempt for this ID after reconciling provider history")
    commands.add_parser("provenance", help="export a new local draft of generated production assets")
    args = parser.parse_args()

    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]{0,63}", args.workspace):
        parser.error("invalid workspace name")
    if not math.isfinite(args.interval) or args.interval <= 0:
        parser.error("--interval must be finite and positive")
    if args.command == "voices":
        for voice in Client(args.interval).voices(args.search):
            print(f"{voice['voice_id']}\t{voice['name']}\t{voice.get('category', '')}")
        return

    root = safe_path(ROOT, f"local-data/elevenlabs/{args.workspace}")
    if args.command == "provenance":
        root.mkdir(parents=True, exist_ok=True)
        with safe_path(root, ".lock").open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            provenance(root)
        return

    if args.max_priority is not None and (args.phase not in "CD" or args.phase == "C" and args.max_priority < 2):
        parser.error("--max-priority is for phases C (2–3) and D (1–3)")
    if args.command == "run" and (args.batch_size < 1 or args.budget is not None and args.budget < 0):
        parser.error("--batch-size must be positive and --budget must be nonnegative")
    mapping = load_mapping(args.voice_map)
    plan_id, jobs = make_plan(args, load_assets(mapping), mapping)
    if args.command == "plan":
        args.dry_run = True
    if args.dry_run:
        run_plan(root, jobs, plan_id, args)
        return
    for executable in ("ffprobe", "ffmpeg"):
        if not shutil.which(executable):
            raise AudioError(f"Install {executable} before generation")
    root.mkdir(parents=True, exist_ok=True)
    with safe_path(root, ".lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        run_plan(root, jobs, plan_id, args)


if __name__ == "__main__":
    try:
        main()
    except BlockingIOError:
        sys.exit("Audio production workspace is already in use")
    except (AudioError, OSError, ValueError, KeyError, TypeError, subprocess.TimeoutExpired) as error:
        sys.exit(f"Audio production: {error}")
    except KeyboardInterrupt:
        sys.exit("Interrupted; check the local run log before retrying")
