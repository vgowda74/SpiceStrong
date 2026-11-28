"""Compose the scan tutorial from reviewed person footage and pose photographs.

The photograph cuts make the tracking arm poses unambiguous. The three turns
come from the generated video; held video frames make room for the existing
spoken instructions and countdown. This is an instructional edit, not a live
tracking or capture result. No cartoon subject is rendered.
"""

from __future__ import annotations

import math
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw

from body_scan_demo import (
    WIDTH, HEIGHT, _BG, _TEAL, _WHITE,
    _background, _captions, _center, _progress, _turn_arrow,
)


_FPS = 24
_PHOTO_SIZE = (452, 738)
_PHOTO_POSITION = (134, 267)
_SOURCE_SECONDS = 8
_FRONT_PHASES = frozenset(('front', 'frontHold', 'lower'))
_HOLD_TIMES = {'rightHold': 1.65, 'backHold': 3.55, 'leftHold': 6.35, 'done': 6.35}
_TURN_TIMES = {
    'rightTurn': (0.9, 1.65),
    'backTurn': (1.65, 3.55),
    'leftTurn': (4.5, 6.35),
}


def _photo(path: Path) -> Image.Image:
    """Match the reviewed source video's crop without changing its body shape."""
    with Image.open(path) as original:
        image = original.convert('RGB')
    width, height = image.size
    # These supplied reference frames retain clear hand/head/shoe margins even
    # after removing the unused ceiling and floor at the outer four percent.
    image = image.crop((0, round(height * .04), width, round(height * .96)))
    return image.resize(_PHOTO_SIZE, Image.Resampling.LANCZOS)


def _video_frames(encoder: str, video: Path) -> tuple[Image.Image, ...]:
    """Decode the bounded eight-second source once, not once per output frame."""
    frame_bytes = _PHOTO_SIZE[0] * _PHOTO_SIZE[1] * 3
    command = [
        encoder, '-nostdin', '-hide_banner', '-loglevel', 'error',
        '-i', str(video), '-t', str(_SOURCE_SECONDS),
        '-vf', f'crop=iw:ih*0.92:0:ih*0.04,scale={_PHOTO_SIZE[0]}:{_PHOTO_SIZE[1]},fps={_FPS}',
        '-frames:v', str(_FPS * _SOURCE_SECONDS), '-an',
        '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-',
    ]
    frames: list[Image.Image] = []
    # A file-backed error sink avoids blocking a raw-video pipe on stderr.
    with tempfile.TemporaryFile() as errors:
        process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=errors)
        try:
            assert process.stdout is not None
            for _ in range(_FPS * _SOURCE_SECONDS):
                pixels = process.stdout.read(frame_bytes)
                if not pixels:
                    break
                if len(pixels) != frame_bytes:
                    raise RuntimeError('The person demonstration contains an incomplete video frame.')
                frames.append(Image.frombytes('RGB', _PHOTO_SIZE, pixels))
            process.stdout.close()
            if process.wait(timeout=90) != 0:
                raise RuntimeError('Could not decode the person demonstration video.')
        except BaseException:
            process.kill()
            process.wait()
            raise
    if len(frames) <= math.ceil(6.35 * _FPS):
        raise RuntimeError('The person demonstration is too short for all reviewed views.')
    return tuple(frames)


class PersonDemoRenderer:
    """Render 720×1280 RGB frames using append-local narration timeline times.

    The mapped source frames were reviewed as anatomical right side, full back,
    and anatomical left side. The turns continue in the same direction. They
    must be reviewed again if the supplied video is replaced with another take.
    Front arm instructions use matched photographic poses, with clear cuts;
    they do not pretend the insufficient arm gesture in the video passed.
    """

    def __init__(self, encoder: str, video: Path, raised_photo: Path, front_photo: Path):
        paths = tuple(Path(value).resolve() for value in (video, raised_photo, front_photo))
        if not all(path.is_file() for path in paths):
            raise FileNotFoundError('The reviewed person video and both pose references are required.')
        self.frames = _video_frames(encoder, paths[0])
        self.raised = _photo(paths[1])
        self.front = _photo(paths[2])
        self.background = _background()
        self.mask = Image.new('L', _PHOTO_SIZE)
        ImageDraw.Draw(self.mask).rounded_rectangle(
            (0, 0, _PHOTO_SIZE[0] - 1, _PHOTO_SIZE[1] - 1), radius=18, fill=255,
        )

    def _source(self, seconds: float) -> Image.Image:
        index = min(len(self.frames) - 1, max(0, round(seconds * _FPS)))
        return self.frames[index]

    def _person(self, phase: str, u: float) -> Image.Image:
        if phase == 'raise':
            return self.raised
        if phase in _FRONT_PHASES:
            return self.front
        if phase in _TURN_TIMES:
            start, end = _TURN_TIMES[phase]
            return self._source(start + (end - start) * min(1.0, max(0.0, u)))
        if phase in _HOLD_TIMES:
            return self._source(_HOLD_TIMES[phase])
        return self.front

    def __call__(self, t: float, timeline: list[dict]) -> Image.Image:
        if not math.isfinite(t) or not timeline:
            raise ValueError('A finite frame time and narration timeline are required.')
        item = timeline[0]
        for candidate in timeline:
            if float(candidate['start']) <= t:
                item = candidate
            if float(candidate['start']) <= t < float(candidate['end']):
                item = candidate
                break
        start, end = float(item['start']), float(item['end'])
        if not math.isfinite(start) or not math.isfinite(end) or end <= start:
            raise ValueError('The narration segment must have a positive finite duration.')
        phase = str(item['phase'])
        u = (t - start) / (end - start)
        image = self.background.copy()
        image.paste(self._person(phase, u), _PHOTO_POSITION, self.mask)
        draw = ImageDraw.Draw(image)
        # Keep this label off the raised hands and their clear upper margin.
        draw.rounded_rectangle((84, 280, 255, 311), radius=12, fill=_BG)
        _center(draw, 'DEMONSTRATION', 169.5, 288, 14, _WHITE, True)
        view = min(3, max(0, int(item.get('view', 0))))
        _progress(draw, view, phase == 'done')
        if phase in _TURN_TIMES:
            _turn_arrow(draw)
        countdown = None
        events = item.get('countdown', [])
        for event in events:
            if 0 <= t - float(event['at']) < 1:
                countdown = str(event['value'])
        if countdown is not None:
            draw.ellipse((536, 469, 614, 547), fill=_TEAL)
            _center(draw, countdown, 575, 477, 43 if len(countdown) < 3 else 22, _BG, True)
            _center(draw, 'HOLD STILL', 575, 561, 13, _TEAL, True)
        if events and end - .4 <= t < end:
            draw.rounded_rectangle((434, 884, 640, 932), radius=24, fill=_TEAL)
            _center(draw, 'PHOTO CAPTURED', 537, 899, 16, _BG, True)
        _captions(draw, str(item.get('title', 'Follow the voice cues')), str(item.get('caption', '')))
        return image.convert('RGB')
