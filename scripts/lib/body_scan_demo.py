"""Deterministic, camera-facing animation for the Body Scan 360 guide.

The caller supplies the narration timeline and encodes the returned RGB frames.
Times (including countdown ``at`` values) are seconds from the appended segment's
start. This renderer never reads photos, calls a service, or starts the app.

The demonstration is deliberately NOT a mirrored selfie: the subject's right
starts on screen-left. Positive yaw turns the nose toward screen-right and brings
that right side toward the camera: 0 / 90 / 180 / 270 = front / right / back / left.
"""

from __future__ import annotations

import math
from functools import lru_cache
from pathlib import Path
from typing import NamedTuple

from PIL import Image, ImageDraw, ImageFilter, ImageFont

WIDTH, HEIGHT = 720, 1280
FRAME = (64, 266, 656, 1005)
_SUBJECT_TOP, _SUBJECT_BOTTOM = 280, 994
_AA = 2
_SCALE, _FLOOR = 325.0, 960.0
_BG = (10, 16, 21)
_WHITE = (242, 245, 242)
_MUTED = (160, 180, 185)
_TEAL = (101, 231, 192)
_COPPER = (238, 152, 91)
_SKIN = (185, 132, 92)
_SHIRT = (223, 228, 219)
_SHORTS = (43, 71, 83)
_HAIR = (45, 36, 30)
_VIEW_LABELS = ('FRONT', 'RIGHT SIDE', 'BACK', 'LEFT SIDE')
_DEFAULT_TITLES = {
    'front': 'Start facing the camera',
    'raise': 'Raise both hands',
    'lower': 'Lower your arms',
    'frontHold': 'Front photo',
    'rightTurn': 'Turn to your right-side view',
    'rightHold': 'Right-side photo',
    'backTurn': 'Keep turning the same way',
    'backHold': 'Back photo',
    'leftTurn': 'One more quarter turn',
    'leftHold': 'Left-side photo',
    'done': 'All four views complete',
}

Point = tuple[float, float, float]
Color = tuple[int, int, int]


class _Face(NamedTuple):
    points: tuple[Point, ...]
    normal: Point
    center: Point
    color: Color


def _add(a: Point, b: Point) -> Point:
    return (a[0] + b[0], a[1] + b[1], a[2] + b[2])


def _sub(a: Point, b: Point) -> Point:
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def _mul(a: Point, v: float) -> Point:
    return (a[0] * v, a[1] * v, a[2] * v)


def _mix(a: Point, b: Point, u: float) -> Point:
    return _add(_mul(a, 1 - u), _mul(b, u))


def _dot(a: Point, b: Point) -> float:
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def _cross(a: Point, b: Point) -> Point:
    return (a[1] * b[2] - a[2] * b[1],
            a[2] * b[0] - a[0] * b[2],
            a[0] * b[1] - a[1] * b[0])


def _unit(a: Point) -> Point:
    length = math.sqrt(_dot(a, a)) or 1
    return _mul(a, 1 / length)


def _face(points: tuple[Point, ...], color: Color,
          shape_center: Point) -> _Face:
    center = tuple(sum(p[i] for p in points) / len(points) for i in range(3))
    normal = _unit(_cross(_sub(points[1], points[0]), _sub(points[2], points[0])))
    if _dot(normal, _sub(center, shape_center)) < 0:
        normal = _mul(normal, -1)
    return _Face(points, normal, center, color)


def _ellipsoid(center: Point, radius: Point, color: Color,
               longitude: int = 14, latitude: int = 9,
               hair: bool = False) -> list[_Face]:
    rings = []
    # Avoid zero-area polygons at the poles without leaving visible holes.
    for j in range(latitude + 1):
        lat = -math.pi / 2 + math.pi * (0.001 + 0.998 * j / latitude)
        rings.append([
            (center[0] + radius[0] * math.cos(lat) * math.sin(2 * math.pi * i / longitude),
             center[1] + radius[1] * math.sin(lat),
             center[2] + radius[2] * math.cos(lat) * math.cos(2 * math.pi * i / longitude))
            for i in range(longitude)
        ])
    faces = []
    for j in range(latitude):
        for i in range(longitude):
            k = (i + 1) % longitude
            points = (rings[j][i], rings[j][k], rings[j + 1][k], rings[j + 1][i])
            fill = color
            if hair:
                y = sum(p[1] for p in points) / 4
                z = sum(p[2] for p in points) / 4
                if y > 1.805 or (z < -0.024 and y > 1.66):
                    fill = _HAIR
            faces.append(_face(points, fill, center))
    return faces


def _tube(a: Point, b: Point, radius_a: float, radius_b: float,
          color: Color, depth: float = 1.0, sides: int = 12) -> list[_Face]:
    axis = _unit(_sub(b, a))
    tangent = _unit(_cross(axis, (0, 0, 1)))
    if abs(_dot(tangent, tangent)) < 0.5:
        tangent = _unit(_cross(axis, (0, 1, 0)))
    second = _unit(_cross(axis, tangent))
    rings = []
    for u in (0.0, 0.35, 0.7, 1.0):
        center = _mix(a, b, u)
        radius = radius_a * (1 - u) + radius_b * u
        rings.append([
            _add(center, _add(_mul(tangent, radius * math.cos(2 * math.pi * i / sides)),
                              _mul(second, radius * depth * math.sin(2 * math.pi * i / sides))))
            for i in range(sides)
        ])
    center = _mix(a, b, 0.5)
    faces = []
    for j in range(len(rings) - 1):
        for i in range(sides):
            k = (i + 1) % sides
            faces.append(_face((rings[j][i], rings[j][k], rings[j + 1][k], rings[j + 1][i]), color, center))
    # Caps matter when raised hands or the shoe tops face the camera.
    for ring, cap_center in ((rings[0], a), (rings[-1], b)):
        for i in range(sides):
            faces.append(_face((cap_center, ring[i], ring[(i + 1) % sides]), color, center))
    return faces


def _torso() -> list[_Face]:
    # Fitted T-shirt: shoulder slope, chest, waist, then a straight hem.
    levels = ((1.07, .198, .115), (1.13, .199, .12),
              (1.28, .215, .124), (1.43, .237, .124),
              (1.485, .219, .109), (1.535, .084, .074))
    rings = [[(w * math.sin(2 * math.pi * i / 20), y,
               d * math.cos(2 * math.pi * i / 20)) for i in range(20)]
             for y, w, d in levels]
    faces = []
    for j in range(len(rings) - 1):
        for i in range(20):
            k = (i + 1) % 20
            faces.append(_face((rings[j][i], rings[j][k], rings[j + 1][k], rings[j + 1][i]),
                               _SHIRT, (0, 1.3, 0)))
    # Small chest emblem and a back-neck accent make the two broad views clear.
    faces += _ellipsoid((0, 1.375, .126), (.028, .028, .004), _COPPER, 12, 6)
    faces += [_face(((-.045, 1.477, -.111), (.045, 1.477, -.111),
                     (.045, 1.464, -.115), (-.045, 1.464, -.115)),
                    (103, 136, 139), (0, 1.3, 0))]
    return faces


@lru_cache(maxsize=8)
def _human(arms_key: int) -> tuple[tuple[_Face, ...], dict[str, Point]]:
    arms = arms_key / 1000
    faces = _torso()
    joints: dict[str, Point] = {'neck': (0, 1.545, .035), 'nose': (0, 1.735, .145)}
    faces += _ellipsoid((0, 1.035, -.004), (.208, .139, .12), _SHORTS)
    faces += _tube((0, 1.495, 0), (0, 1.625, .004), .061, .055, _SKIN)
    faces += _ellipsoid((0, 1.735, .011), (.118, .151, .106), _SKIN, 20, 14, hair=True)
    for side, name in ((-1, 'right'), (1, 'left')):
        # Anatomical right is negative world X when facing an unmirrored camera.
        hip = (side * .102, 1.005, 0)
        knee = (side * .129, .515, .008)
        ankle = (side * .145, .135, -.005)
        joints[f'{name}Hip'] = hip
        joints[f'{name}Knee'] = knee
        joints[f'{name}Ankle'] = ankle
        faces += _tube(hip, knee, .102, .07, _SKIN, depth=1.02)
        faces += _tube((side * .105, 1.02, 0), (side * .12, .76, .008),
                       .116, .096, _SHORTS, depth=1.05)
        faces += _ellipsoid(knee, (.071, .072, .071), _SKIN, 12, 8)
        faces += _tube(knee, ankle, .071, .041, _SKIN, depth=1.02)
        faces += _ellipsoid((side * .138, .382, -.01), (.06, .13, .057), _SKIN, 12, 8)
        faces += _ellipsoid(ankle, (.042, .052, .043), _SKIN, 12, 7)
        # Actual shoes and a soft contact shadow, never placement markers.
        faces += _ellipsoid((side * .145, .069, .061), (.063, .058, .131), (225, 230, 227), 16, 8)
        faces += _ellipsoid((side * .145, .026, .063), (.066, .02, .134), (135, 157, 160), 16, 6)
        faces += _ellipsoid((side * .145, .10, .005), (.046, .06, .059), (213, 222, 219), 12, 7)

        shoulder = (side * .224, 1.475, .004)
        elbow = _mix((side * .295, 1.181, .02), (side * .4, 1.689, .005), arms)
        wrist = _mix((side * .326, .934, .052), (side * .356, 1.905, .018), arms)
        joints[f'{name}Shoulder'] = shoulder
        joints[f'{name}Elbow'] = elbow
        joints[f'{name}Wrist'] = wrist
        faces += _tube(shoulder, elbow, .066, .048, _SKIN)
        faces += _ellipsoid(elbow, (.051, .055, .05), _SKIN, 12, 8)
        faces += _tube(elbow, wrist, .05, .032, _SKIN)
        faces += _ellipsoid(wrist, (.034, .04, .032), _SKIN, 10, 7)
        hand_center = _add(wrist, _mul(_unit(_sub(wrist, elbow)), .054))
        faces += _ellipsoid(hand_center, (.043, .07, .032), _SKIN, 12, 8)
        # Short sleeves follow the upper arms when the hands rise.
        faces += _ellipsoid(shoulder, (.084, .087, .088), _SHIRT, 12, 8)
        faces += _tube(shoulder, _mix(shoulder, elbow, .39), .084, .069, _SHIRT)
        faces += _ellipsoid((side * .12, 1.731, .007), (.022, .04, .025), _SKIN, 10, 7)
        # Eyes, eyebrows and nose are physical front-face details. Depth sorting
        # hides them on the back view instead of drawing a face through the head.
        faces += _ellipsoid((side * .047, 1.763, .108), (.019, .009, .005), (233, 230, 214), 10, 6)
        faces += _ellipsoid((side * .045, 1.763, .113), (.0065, .008, .003), (41, 38, 32), 8, 6)
        faces += _ellipsoid((side * .047, 1.783, .105), (.023, .005, .007), _HAIR, 10, 6)
    faces += _ellipsoid((0, 1.73, .129), (.018, .03, .034), _SKIN, 12, 8)
    faces += _ellipsoid((0, 1.683, .111), (.03, .004, .003), (112, 65, 48), 12, 5)
    return tuple(faces), joints


def _rotate(point: Point, yaw: float) -> Point:
    c, s = math.cos(yaw), math.sin(yaw)
    return (point[0] * c + point[2] * s, point[1], -point[0] * s + point[2] * c)


def _project(point: Point, yaw: float, scale: float = 1,
             top: float = 0) -> tuple[float, float]:
    x, y, z = _rotate(point, yaw)
    perspective = 1 + z * .075
    return ((WIDTH / 2 + x * _SCALE * perspective) * scale,
            (_FLOOR - y * _SCALE * perspective - top) * scale)


@lru_cache(maxsize=8)
def _subject(yaw_key: int, arms_key: int) -> Image.Image:
    yaw = yaw_key / 1000
    faces, _ = _human(arms_key)
    image = Image.new('RGBA', (WIDTH * _AA, (_SUBJECT_BOTTOM - _SUBJECT_TOP) * _AA))
    draw = ImageDraw.Draw(image)
    light = _unit((-.35, .65, .85))
    # Far surfaces first. The visible side is therefore truly the right, back,
    # or left side of the same person, rather than a squeezed front silhouette.
    ordered = sorted(faces, key=lambda face: _rotate(face.center, yaw)[2])
    for face in ordered:
        normal = _rotate(face.normal, yaw)
        if normal[2] < -.12:
            continue
        shade = .63 + .37 * max(0, _dot(normal, light))
        fill = tuple(max(0, min(255, round(c * shade))) for c in face.color)
        polygon = [_project(p, yaw, _AA, _SUBJECT_TOP) for p in face.points]
        draw.polygon(polygon, fill=fill + (255,))
    return image.resize((WIDTH, _SUBJECT_BOTTOM - _SUBJECT_TOP), Image.Resampling.LANCZOS)


@lru_cache(maxsize=40)
def _font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    names = (('C:/Windows/Fonts/seguisb.ttf', 'C:/Windows/Fonts/segoeuib.ttf')
             if bold else ('C:/Windows/Fonts/segoeui.ttf',))
    names += (('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',)
              if bold else ('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',))
    for name in names:
        if Path(name).is_file():
            return ImageFont.truetype(name, size)
    return ImageFont.load_default(size=size)


def _center(draw: ImageDraw.ImageDraw, text: str, x: float, y: float,
            size: int, color: Color = _WHITE, bold: bool = False) -> None:
    font = _font(size, bold)
    box = draw.textbbox((0, 0), text, font=font)
    draw.text((x - (box[2] - box[0]) / 2, y - box[1]), text, font=font, fill=color)


@lru_cache(maxsize=1)
def _background() -> Image.Image:
    image = Image.new('RGB', (WIDTH, HEIGHT), _BG)
    draw = ImageDraw.Draw(image)
    for y in range(HEIGHT):
        middle = max(0, 1 - abs(y - 640) / 740)
        draw.line((0, y, WIDTH, y), fill=(10 + round(4 * middle), 16 + round(7 * middle), 21 + round(9 * middle)))
    glow = Image.new('RGBA', image.size)
    glow_draw = ImageDraw.Draw(glow)
    glow_draw.ellipse((-120, 220, 840, 1170), fill=(54, 103, 105, 22))
    glow = glow.filter(ImageFilter.GaussianBlur(70))
    image = Image.alpha_composite(image.convert('RGBA'), glow)
    draw = ImageDraw.Draw(image)
    _center(draw, 'SPICESTRONG', WIDTH / 2, 34, 18, _COPPER, True)
    _center(draw, 'Stand. Listen. Turn.', WIDTH / 2, 76, 43, _WHITE, True)
    _center(draw, 'FOUR PHOTOS  /  AUTOMATIC CAPTURE', WIDTH / 2, 132, 16, _MUTED)
    draw.rounded_rectangle(FRAME, radius=30, fill=(16, 30, 36, 255), outline=(58, 110, 109, 255), width=2)
    for left, top, sx, sy in ((64, 266, 1, 1), (656, 266, -1, 1),
                              (64, 1005, 1, -1), (656, 1005, -1, -1)):
        draw.line((left + 7 * sx, top + 39 * sy, left + 7 * sx, top + 20 * sy,
                   left + 20 * sx, top + 7 * sy, left + 39 * sx, top + 7 * sy), fill=_TEAL, width=4)
    _center(draw, 'DEMONSTRATION', WIDTH / 2, 286, 15, (139, 175, 175), True)
    shadow = Image.new('RGBA', image.size)
    ImageDraw.Draw(shadow).ellipse((243, 942, 477, 979), fill=(0, 0, 0, 110))
    image = Image.alpha_composite(image, shadow.filter(ImageFilter.GaussianBlur(12)))
    draw = ImageDraw.Draw(image)
    # Speaker pictogram, not a platform-dependent emoji glyph.
    x, y = 126, 1238
    draw.polygon(((x, y + 4), (x + 6, y + 4), (x + 13, y - 2),
                  (x + 13, y + 18), (x + 6, y + 12), (x, y + 12)), fill=_TEAL)
    draw.arc((x + 8, y - 2, x + 24, y + 18), -65, 65, fill=_TEAL, width=2)
    draw.text((162, 1234), 'Listen to each cue. Hold still for each photo.', font=_font(18), fill=_MUTED)
    return image


def _ease(value: float) -> float:
    u = min(1.0, max(0.0, value))
    return u * u * (3 - 2 * u)


def _pose(phase: str, u: float) -> tuple[float, float]:
    u = _ease(u)
    if phase == 'raise':
        return 0, u
    if phase == 'lower':
        return 0, 1 - u
    if phase == 'rightTurn':
        return math.pi * .5 * u, 0
    if phase == 'rightHold':
        return math.pi * .5, 0
    if phase == 'backTurn':
        return math.pi * .5 * (1 + u), 0
    if phase == 'backHold':
        return math.pi, 0
    if phase == 'leftTurn':
        return math.pi * (1 + .5 * u), 0
    if phase in ('leftHold', 'done'):
        return math.pi * 1.5, 0
    return 0, 0


def _progress(draw: ImageDraw.ImageDraw, view: int, complete: bool) -> None:
    positions = (129, 283, 437, 591)
    for i in range(3):
        color = (73, 136, 127) if complete or i < view else (47, 65, 72)
        draw.line((positions[i] + 22, 196, positions[i + 1] - 22, 196), fill=color, width=2)
    for i, x in enumerate(positions):
        done = complete or i < view
        active = not complete and i == view
        color = _TEAL if done else _COPPER if active else (71, 90, 97)
        draw.ellipse((x - 19, 177, x + 19, 215), fill=color if done or active else (17, 30, 37), outline=color, width=2)
        if done:
            draw.line((x - 8, 195, x - 2, 201, x + 9, 190), fill=_BG, width=3)
        else:
            _center(draw, str(i + 1), x, 183, 19, _BG if active else _MUTED, True)
        _center(draw, _VIEW_LABELS[i], x, 226, 15, color if done or active else _MUTED, True)


def _skeleton(image: Image.Image, arms: float) -> None:
    _, joints = _human(round(arms * 1000))
    connections = [('nose', 'neck'), ('rightShoulder', 'leftShoulder'),
                   ('neck', 'rightShoulder'), ('neck', 'leftShoulder'),
                   ('rightShoulder', 'rightElbow'), ('rightElbow', 'rightWrist'),
                   ('leftShoulder', 'leftElbow'), ('leftElbow', 'leftWrist'),
                   ('rightShoulder', 'rightHip'), ('leftShoulder', 'leftHip'),
                   ('rightHip', 'leftHip'), ('rightHip', 'rightKnee'),
                   ('rightKnee', 'rightAnkle'), ('leftHip', 'leftKnee'),
                   ('leftKnee', 'leftAnkle')]
    overlay = Image.new('RGBA', image.size)
    draw = ImageDraw.Draw(overlay)
    points = {name: _project(point, 0) for name, point in joints.items()}
    for a, b in connections:
        draw.line((points[a], points[b]), fill=(8, 50, 45, 120), width=7)
        draw.line((points[a], points[b]), fill=(121, 247, 211, 210), width=3)
    for name, (x, y) in points.items():
        radius = 4 if name in ('nose', 'neck') else 4.5
        draw.ellipse((x - radius - 1, y - radius - 1, x + radius + 1, y + radius + 1), fill=(10, 65, 57, 220))
        draw.ellipse((x - radius, y - radius, x + radius, y + radius), fill=(158, 255, 227, 245))
    image.alpha_composite(overlay)


def _turn_arrow(draw: ImageDraw.ImageDraw) -> None:
    # The actor supplies the exact turn direction. A quarter-circle arrow calls
    # attention to the turn without floor targets or mirrored left/right arrows.
    cx, cy = 575, 384
    draw.ellipse((cx - 35, cy - 35, cx + 35, cy + 35), fill=(23, 43, 48))
    draw.arc((cx - 23, cy - 23, cx + 23, cy + 23), 205, 295, fill=_COPPER, width=3)
    angle = math.radians(295)
    x, y = cx + 23 * math.cos(angle), cy + 23 * math.sin(angle)
    tangent = (-math.sin(angle), math.cos(angle))
    side = (math.cos(angle), math.sin(angle))
    draw.polygon(((x + tangent[0] * 4, y + tangent[1] * 4),
                  (x - tangent[0] * 8 + side[0] * 5, y - tangent[1] * 8 + side[1] * 5),
                  (x - tangent[0] * 8 - side[0] * 5, y - tangent[1] * 8 - side[1] * 5)), fill=_COPPER)
    _center(draw, '¼', cx, cy - 12, 26, _WHITE, True)
    _center(draw, 'TURN', cx, cy + 48, 14, _COPPER, True)


def _wrap(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.FreeTypeFont,
          width: int) -> list[str]:
    lines, line = [], ''
    for word in text.split():
        candidate = f'{line} {word}'.strip()
        if line and draw.textlength(candidate, font=font) > width:
            lines.append(line)
            line = word
        else:
            line = candidate
    if line:
        lines.append(line)
    return lines


def _captions(draw: ImageDraw.ImageDraw, title: str, caption: str) -> None:
    size = 33
    while size > 23 and draw.textlength(title, font=_font(size, True)) > 616:
        size -= 1
    _center(draw, title, WIDTH / 2, 1035, size, _WHITE, True)
    size = 24
    lines = _wrap(draw, caption, _font(size), 612)
    while len(lines) > 4 and size > 16:
        size -= 1
        lines = _wrap(draw, caption, _font(size), 612)
    # Long narration can use five short lines; the audio footer stays separate.
    line_height = size + 6
    start = 1092
    for i, line in enumerate(lines):
        _center(draw, line, WIDTH / 2, start + i * line_height, size, _MUTED)


def render_demo_frame(t: float, timeline: list[dict]) -> Image.Image:
    """Return one 720x1280 RGB frame for an append-local narration timeline.

    An item contains ``start``, ``end``, ``phase``, ``title``, ``caption``, and
    ``view`` (0..3). Optional ``countdown`` entries use absolute append-local
    ``at`` seconds and ``value`` strings; each appears for at most one second.
    Hold frames are cached; only arm gestures and whole-body turns need new
    antialiased character rendering. Calling order does not affect the output.
    """
    if not timeline:
        raise ValueError('The demonstration needs a narration timeline.')
    if not math.isfinite(t):
        raise ValueError('Frame time must be finite.')
    item = timeline[0]
    for candidate in timeline:
        if float(candidate['start']) <= t:
            item = candidate
        if float(candidate['start']) <= t < float(candidate['end']):
            item = candidate
            break
    start, end = float(item['start']), float(item['end'])
    u = (t - start) / max(.001, end - start)
    phase = str(item['phase'])
    yaw, arms = _pose(phase, u)
    image = _background().copy()
    image.alpha_composite(_subject(round(yaw * 1000), round(arms * 1000)), (0, _SUBJECT_TOP))
    if phase in ('front', 'raise', 'lower', 'frontHold'):
        _skeleton(image, arms)
    draw = ImageDraw.Draw(image)
    view = min(3, max(0, int(item.get('view', 0))))
    _progress(draw, view, phase == 'done')
    if phase.endswith('Turn'):
        _turn_arrow(draw)
    countdown = None
    for event in item.get('countdown', []):
        elapsed = t - float(event['at'])
        if 0 <= elapsed < 1:
            countdown = str(event['value'])
    if countdown is not None:
        draw.ellipse((536, 469, 614, 547), fill=_TEAL)
        _center(draw, countdown, 575, 477, 43 if len(countdown) < 3 else 22, _BG, True)
        _center(draw, 'HOLD STILL', 575, 561, 13, _TEAL, True)
    events = item.get('countdown', [])
    if events and end - 0.4 <= t < end:
        # The live capture completes after the final count, before the next turn.
        draw.rounded_rectangle((434, 884, 640, 932), radius=24, fill=_TEAL)
        _center(draw, 'PHOTO CAPTURED', 537, 899, 16, _BG, True)
    title = str(item.get('title') or _DEFAULT_TITLES.get(phase, 'Follow the audio cues'))
    _captions(draw, title, str(item.get('caption', '')))
    return image.convert('RGB')
