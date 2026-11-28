"""Append the four-photo demonstration to the existing clothing intro.

This is a media renderer, not an application build. It uses the already-recorded
scan cues locally; it neither generates speech nor sends photos to a provider.
The candidate is written to output/ for review before replacing the bundled MP4.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts/lib"))

WIDTH, HEIGHT, FPS = 720, 1280, 24
ORIGINAL = ROOT / "_internal/design-reference/body-scan-guide/clothing-intro-original.mp4"
DESTINATION = ROOT / "output/body-scan-360-guide.mp4"


def encoder_path() -> str:
    available = shutil.which("ffmpeg")
    if available:
        return available
    bundled = list((ROOT / "output/tutorial-tools/imageio_ffmpeg/binaries").glob("ffmpeg*.exe"))
    if not bundled:
        raise RuntimeError("Install ffmpeg or the existing workspace-local imageio-ffmpeg media encoder.")
    return str(bundled[0])


def run(arguments: list[str]) -> None:
    subprocess.run(arguments, check=True)


def duration(encoder: str, path: Path) -> float:
    result = subprocess.run([encoder, "-hide_banner", "-i", str(path)], capture_output=True, text=True)
    match = re.search(r"Duration: (\d+):(\d+):(\d+\.\d+)", result.stderr)
    if not match:
        raise RuntimeError(f"Could not read duration for {path.name}")
    hours, minutes, seconds = map(float, match.groups())
    return hours * 3600 + minutes * 60 + seconds


def cue_sources() -> dict[str, Path]:
    source = (ROOT / "src/bodyScan/recordedCues.ts").read_text(encoding="utf-8")
    entries = re.findall(r'("(?:[^"\\]|\\.)*"):\s*require\(\x27(.*?)\x27\)', source)
    return {json.loads(text): (ROOT / "src/bodyScan" / path).resolve() for text, path in entries}


def make_timeline(encoder: str) -> tuple[list[dict], list[dict], float]:
    cues = cue_sources()
    timeline, sounds = [], []
    cursor = 0.0
    lengths = {}

    def speak(text: str, at: float) -> float:
        if text not in cues or not cues[text].is_file():
            raise RuntimeError(f"Missing recorded cue: {text}")
        path = cues[text]
        if path not in lengths:
            lengths[path] = duration(encoder, path)
        length = lengths[path]
        sounds.append({"text": text, "path": str(path), "start": round(at, 3), "duration": length})
        return length

    def section(phase: str, title: str, caption: str, text: str, view=0, extra=0.35) -> dict:
        nonlocal cursor
        start = cursor
        cursor += speak(text, start + 0.2) + 0.2 + extra
        item = {"start": round(start, 3), "end": round(cursor, 3), "phase": phase,
                "title": title, "caption": caption, "view": view}
        timeline.append(item)
        return item

    def countdown(item: dict) -> None:
        nonlocal cursor
        item["countdown"] = []
        for count in ("3", "2", "1"):
            item["countdown"].append({"at": round(cursor, 3), "value": count})
            length = speak(count, cursor)
            cursor += max(1.0, length + 0.12)
        cursor += 0.4
        item["end"] = round(cursor, 3)

    section("front", "1 / 4  Front", "Face the camera. Keep your head and feet in view.",
            "Face the camera. Keep your full body in the frame.")
    section("raise", "Follow the voice cues", "Raise both hands above your shoulders.",
            "Raise both hands above your shoulders.")
    section("lower", "Then lower your arms", "Leave a small gap beside your body.",
            "Lower both arms and leave a small gap beside your body.")
    item = section("frontHold", "1 / 4  Front", "Hold still. The photo is taken automatically.",
                   "Ready to take your front picture. Hold still for automatic capture.")
    countdown(item)
    turns = [
        ("right", 1, "2 / 4  Right side", "Your right side faces the camera. Look straight ahead.",
         "Make a quarter turn with your right arm toward the camera. Stand tall and look ahead."),
        ("back", 2, "3 / 4  Back", "Turn the same way. Your whole back faces the camera.",
         "Keep turning the same way for another quarter turn. Face away, stand tall and leave a small gap beside your arms."),
        ("left", 3, "4 / 4  Left side", "Turn the same way. Your left side faces the camera. Look ahead.",
         "Keep turning the same way for one more quarter turn with your left arm toward the camera. Stand tall and look ahead."),
    ]
    for name, view, title, caption, text in turns:
        start = cursor
        spoken_length = speak(text, start + 0.15)
        turn_end = start + 2.1
        timeline.append({"start": round(start, 3), "end": round(turn_end, 3),
                         "phase": f"{name}Turn", "title": title, "caption": caption, "view": view})
        cursor = max(start + spoken_length + 0.55, turn_end + 0.5)
        item = {"start": round(turn_end, 3), "end": round(cursor, 3), "phase": f"{name}Hold",
                "title": title, "caption": caption, "view": view}
        timeline.append(item)
        countdown(item)
    section("done", "All four views captured", "Listen to each cue and wait for the photo before turning.",
            "All four photos captured. Preparing your visual estimate.", view=3, extra=0.75)
    return timeline, sounds, math.ceil(cursor * FPS) / FPS


def render_video(encoder: str, timeline: list[dict], seconds: float, destination: Path, frame_renderer=None) -> None:
    if frame_renderer is None:
        from body_scan_demo import render_demo_frame
        frame_renderer = render_demo_frame

    command = [encoder, "-y", "-hide_banner", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24",
               "-s", f"{WIDTH}x{HEIGHT}", "-r", str(FPS), "-i", "-", "-an", "-c:v", "libx264",
               "-preset", "fast", "-crf", "22", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(destination)]
    process = subprocess.Popen(command, stdin=subprocess.PIPE)
    try:
        for index in range(math.ceil(seconds * FPS)):
            frame = frame_renderer(index / FPS, timeline)
            if frame.size != (WIDTH, HEIGHT):
                raise RuntimeError("Unexpected demo frame size")
            process.stdin.write(frame.convert("RGB").tobytes())
            if index % (FPS * 10) == 0:
                print(f"Tutorial animation: {index // FPS}/{math.ceil(seconds)} seconds", flush=True)
    finally:
        process.stdin.close()
    if process.wait() != 0:
        raise RuntimeError("Tutorial video encoding failed")


def render_audio(encoder: str, sounds: list[dict], seconds: float, destination: Path, work: Path) -> None:
    arguments = [encoder, "-y", "-hide_banner", "-loglevel", "error"]
    filters, streams = [], []
    # Every cue is delayed to its demonstrated movement, including each countdown.
    for index, sound in enumerate(sounds):
        arguments += ["-i", sound["path"]]
        delay = round(sound["start"] * 1000)
        filters.append(f"[{index}:a]aresample=48000,aformat=channel_layouts=stereo,adelay={delay}|{delay}[a{index}]")
        streams.append(f"[a{index}]")
    filters.append("".join(streams) + f"amix=inputs={len(streams)}:normalize=0:dropout_transition=0,apad,atrim=duration={seconds}[out]")
    filter_file = work / "audio-filter.txt"
    filter_file.write_text(";\n".join(filters), encoding="utf-8")
    run(arguments + ["-/filter_complex", str(filter_file), "-map", "[out]", "-c:a", "aac", "-b:a", "128k", str(destination)])


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--intro", type=Path, default=ORIGINAL)
    parser.add_argument("--output", type=Path, default=DESTINATION)
    parser.add_argument("--plan-only", action="store_true")
    parser.add_argument("--person-video", type=Path, help="Reviewed realistic four-view source clip")
    parser.add_argument("--raised-photo", type=Path, help="Matching arms-up instructional pose")
    parser.add_argument("--front-photo", type=Path, help="Matching front-facing arms-down pose")
    options = parser.parse_args()
    encoder = encoder_path()
    work = ROOT / "output/body-scan-guide-render"
    work.mkdir(parents=True, exist_ok=True)
    intro = options.intro.resolve()
    if not intro.is_file():
        raise RuntimeError("Original clothing intro is missing; do not append to an already-extended clip.")
    intro_length = duration(encoder, intro)
    if not 14.8 <= intro_length <= 15.2:
        raise RuntimeError("Expected the original 15-second clothing intro.")
    timeline, sounds, seconds = make_timeline(encoder)
    plan = {"intro": str(intro.relative_to(ROOT)), "introSha256": hashlib.sha256(intro.read_bytes()).hexdigest(),
            "introSeconds": intro_length, "demoSeconds": seconds, "width": WIDTH, "height": HEIGHT,
            "fps": FPS, "orientation": "unmirrored camera view; anatomical right then back then left; same turn direction",
            "timeline": timeline, "audio": [{**sound, "path": str(Path(sound["path"]).relative_to(ROOT))} for sound in sounds]}
    if options.person_video:
        if not options.raised_photo or not options.front_photo:
            raise RuntimeError("The realistic source needs both reviewed front pose photos.")
        for item in (options.person_video, options.raised_photo, options.front_photo):
            if not item.is_file():
                raise RuntimeError("A realistic demonstration source is missing.")
        plan.update(demoStyle="Photorealistic generated footage with instructional front-pose photographs",
                    personVideo=str(options.person_video.resolve().relative_to(ROOT)),
                    raisedHandsPhoto=str(options.raised_photo.resolve().relative_to(ROOT)),
                    frontPhoto=str(options.front_photo.resolve().relative_to(ROOT)))
    (work / "timeline.json").write_text(json.dumps(plan, indent=2) + "\n", encoding="utf-8")
    print(f"Original intro: {intro_length:.2f}s. Demonstration: {seconds:.2f}s. Combined: {intro_length + seconds:.2f}s.", flush=True)
    if options.plan_only:
        return
    frame_renderer = None
    if options.person_video:
        from body_scan_person_demo import PersonDemoRenderer
        frame_renderer = PersonDemoRenderer(encoder, options.person_video, options.raised_photo, options.front_photo)
    silent, audio, normalized = work / "demo-silent.mp4", work / "demo-audio.m4a", work / "intro-normalized.mp4"
    render_video(encoder, timeline, seconds, silent, frame_renderer)
    render_audio(encoder, sounds, seconds, audio, work)
    # The intro content and narration are retained; only codecs/rate are normalized
    # for a single seamless H.264/AAC stream compatible with the existing player.
    run([encoder, "-y", "-hide_banner", "-loglevel", "error", "-i", str(intro),
         "-vf", f"scale={WIDTH}:{HEIGHT},setsar=1,fps={FPS}", "-c:v", "libx264", "-preset", "fast", "-crf", "22",
         "-pix_fmt", "yuv420p", "-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", "128k", "-t", "15", str(normalized)])
    demo = work / "demo-with-audio.mp4"
    run([encoder, "-y", "-hide_banner", "-loglevel", "error", "-i", str(silent), "-i", str(audio),
         "-map", "0:v:0", "-map", "1:a:0", "-c", "copy", "-movflags", "+faststart", str(demo)])
    concat = work / "concat.txt"
    concat.write_text("".join(f"file '{path.as_posix()}'\n" for path in [normalized, demo]), encoding="utf-8")
    destination = options.output.resolve()
    destination.parent.mkdir(parents=True, exist_ok=True)
    # Independently encoded clips can carry different H.264 parameter sets even
    # at the same size/rate. Encode the entire result once so hardware players
    # receive one consistent stream across the intro/demonstration boundary.
    run([encoder, "-y", "-hide_banner", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(concat),
         "-map", "0:v:0", "-map", "0:a:0",
         "-vf", f"setsar=1,fps={FPS},format=yuv420p,setpts=PTS-STARTPTS",
         "-af", "aresample=48000:async=1:first_pts=0,asetpts=PTS-STARTPTS",
         "-c:v", "libx264", "-preset", "fast", "-crf", "22", "-profile:v", "main", "-level:v", "3.1",
         "-g", str(FPS * 2), "-keyint_min", str(FPS * 2), "-sc_threshold", "0", "-maxrate", "4M", "-bufsize", "8M",
         "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-ac", "2",
         "-video_track_timescale", "24000", "-movflags", "+faststart", str(destination)])
    run([encoder, "-hide_banner", "-loglevel", "error", "-i", str(destination), "-f", "null", "-"])
    plan["outputSeconds"] = duration(encoder, destination)
    plan["outputBytes"] = destination.stat().st_size
    plan["outputSha256"] = hashlib.sha256(destination.read_bytes()).hexdigest()
    (work / "timeline.json").write_text(json.dumps(plan, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"video": str(destination), "seconds": plan["outputSeconds"], "bytes": plan["outputBytes"]}), flush=True)


if __name__ == "__main__":
    main()
