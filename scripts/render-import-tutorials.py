"""Render captioned, illustrative SpiceStrong tutorials, not device recordings.

Uses Pillow and a workspace-local imageio-ffmpeg encoder; never runs the app.
Run with the bundled Python after installing imageio-ffmpeg to output/tutorial-tools.
"""
import json
import math
import subprocess
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'output/tutorial-tools'))
from imageio_ffmpeg import get_ffmpeg_exe

W, H, FPS, SECONDS = 720, 1100, 15, 4.5
BG, CARD, INK, MUTED, COPPER, BORDER = '#0D0B09', '#1D1814', '#F8F1E8', '#D8C8B8', '#A94724', '#44352B'
FONT = Path('C:/Windows/Fonts')
GLYPHS = json.loads((ROOT / 'node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json').read_text())
ICON_FONT = ROOT / 'node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/Ionicons.ttf'
PHOTO = ImageOps.fit(Image.open(ROOT / 'assets/images/recipes/pepper-chicken/final.jpg').convert('RGB'), (550, 310))
LOGO = ImageOps.fit(Image.open(ROOT / 'assets/images/icon_resized.png').convert('RGB'), (56, 56))

def font(size, bold=False):
    return ImageFont.truetype(str(FONT / ('segoeuib.ttf' if bold else 'segoeui.ttf')), size)

def words(d, value, xy, width, size=24, fill=INK, bold=False, spacing=7):
    x, y = xy
    line = ''
    for word in value.split():
        candidate = f'{line} {word}'.strip()
        if d.textlength(candidate, font=font(size, bold)) > width and line:
            d.text((x, y), line, font=font(size, bold), fill=fill)
            y += size + spacing
            line = word
        else:
            line = candidate
    if line:
        d.text((x, y), line, font=font(size, bold), fill=fill)
    return y + size + spacing

def icon(d, name, xy, size=30, color=INK):
    d.text(xy, chr(GLYPHS[name]), font=ImageFont.truetype(str(ICON_FONT), size), fill=color)

def box(d, rect, fill=CARD, radius=20, outline=BORDER):
    d.rounded_rectangle(rect, radius, fill=fill, outline=outline, width=2)

def label(d, text, xy, size=24, color=INK, bold=False):
    d.text(xy, text, font=font(size, bold), fill=color)

def app_screen(kind, phase):
    im = Image.new('RGB', (W, H), BG)
    d = ImageDraw.Draw(im)
    box(d, (42, 151, 678, 815), '#100D0B', 30)
    target = (598, 660)
    if phase in ('post', 'share_menu', 'system', 'more'):
        icon(d, 'chevron-back', (68, 179), 26)
        label(d, 'Public recipe post', (110, 176), 25, bold=True)
        label(d, 'Recipe creator', (85, 232), 20, MUTED)
        im.paste(PHOTO, (85, 272))
        icon(d, 'heart-outline', (88, 606), 30)
        icon(d, 'chatbubble-outline', (139, 606), 30)
        icon(d, 'share-outline', (580, 606), 34)
        label(d, 'Pepper chicken', (85, 661), 26, bold=True)
        words(d, 'A public recipe with ingredients, directions and servings.', (85, 710), 530, 21, MUTED)
        target = (598, 625)
        if phase != 'post':
            box(d, (64, 432, 656, 795), '#28211D', 28)
            label(d, 'Share recipe', (89, 455), 25, bold=True)
            if phase == 'share_menu':
                for y, title, glyph in [(521, 'Copy link', 'copy-outline'), (605, 'Share to…', 'share-outline'), (689, 'More', 'ellipsis-horizontal')]:
                    box(d, (86, y, 634, y + 66), '#3A2C22', 15)
                    icon(d, glyph, (104, y + 17), 27)
                    label(d, title, (153, y + 15), 23)
                target = (560, 552) if kind == 'copy' else (560, 638)
            else:
                label(d, 'Send a recipe link', (90, 509), 20, MUTED)
                for x, name, glyph, fill in [(92, 'Messages', 'chatbubble', '#29854A'), (265, 'Mail', 'mail', '#2871C1')]:
                    box(d, (x, 563, x + 78, 641), fill, 18, fill)
                    icon(d, glyph, (x + 20, 583), 36)
                    label(d, name, (x - 2, 657), 18)
                if phase == 'system':
                    box(d, (484, 563, 562, 641), '#5A504B', 18)
                    icon(d, 'ellipsis-horizontal', (505, 584), 35)
                    label(d, 'More', (498, 657), 18)
                    target = (524, 603)
                else:
                    im.paste(LOGO.resize((78, 78)), (484, 563))
                    label(d, 'SpiceStrong', (467, 657), 18, bold=True)
                    target = (524, 603)
    elif phase == 'review':
        label(d, 'SpiceStrong', (85, 180), 27, bold=True)
        label(d, 'Review your import', (85, 233), 32, bold=True)
        im.paste(PHOTO.resize((550, 240)), (85, 295))
        label(d, 'Pepper chicken', (85, 555), 27, bold=True)
        icon(d, 'checkmark-circle', (85, 604), 29, '#5CBD7A')
        label(d, 'SpiceStrong Approved', (126, 607), 23, '#79D596', True)
        words(d, 'Save is available only for approved recipes.', (85, 654), 535, 21, MUTED)
        box(d, (85, 728, 635, 790), COPPER, 18, COPPER)
        label(d, 'Save Recipe', (274, 741), 24, bold=True)
        target = (565, 759)
    else:
        icon(d, 'arrow-back', (72, 181), 25)
        label(d, 'Social Media Imports', (116, 179), 26, bold=True)
        label(d, 'Import from Social Media', (83, 240), 30, bold=True)
        box(d, (82, 298, 638, 452), '#352116', 22)
        for x, y, name, glyph, fill in [(98, 313, 'Instagram', 'logo-instagram', '#D83F70'), (368, 313, 'TikTok', 'logo-tiktok', '#151515'), (98, 384, 'YouTube', 'logo-youtube', '#F00016'), (368, 384, 'Facebook', 'logo-facebook', '#1877F2')]:
            box(d, (x, y, x + 254, y + 57), CARD, 13)
            box(d, (x + 10, y + 9, x + 49, y + 48), fill, 9, fill)
            icon(d, glyph, (x + 17, y + 16), 25)
            label(d, name, (x + 61, y + 15), 20, bold=True)
        for y, text in [(480, 'Watch how to copy a link'), (544, 'Watch how to share to SpiceStrong')]:
            box(d, (82, y, 638, y + 51), CARD, 24)
            icon(d, 'play-circle', (96, y + 11), 28, COPPER)
            label(d, text, (137, y + 13), 19, bold=True)
        label(d, 'RECIPE LINK', (85, 623), 18, '#DF8D63', True)
        box(d, (82, 655, 638, 721), CARD, 18)
        filled = phase in ('filled', 'import')
        label(d, 'https://www.instagram.com/reel/…' if filled else 'Paste a recipe link here', (100, 676), 21, INK if filled else MUTED)
        box(d, (82, 741, 638, 800), COPPER, 18, COPPER)
        icon(d, 'sparkles', (234, 756), 25)
        label(d, 'Import Recipe', (272, 754), 23, bold=True)
        target = (480, 689)
        if phase == 'paste':
            box(d, (108, 593, 273, 644), '#F8F1E8', 10, '#F8F1E8')
            label(d, 'Paste', (150, 603), 23, '#1D1814', True)
            target = (198, 618)
        if phase == 'import':
            target = (571, 772)
    return im, target

COPY = [('post', 'Open a public recipe', 'Open a recipe post in your social app.'),
        ('share_menu', 'Copy the recipe link', 'Tap Share or the menu, then choose Copy link.'),
        ('empty', 'Open SpiceStrong', 'Go to Create a Recipe → Import from Social Media.'),
        ('paste', 'Paste your link', 'Touch and hold Recipe link, then tap Paste.'),
        ('import', 'Start your import', 'Tap Import Recipe. Wait for the recipe review.'),
        ('review', 'Review before saving', 'Check the result. Tap Save Recipe if approved.')]
SHARE = [('post', 'Open the recipe post', 'Choose a public recipe in your social app.'),
         ('share_menu', 'Open sharing options', 'Tap Share, then Share to… or the system share sheet.'),
         ('system', 'Find more apps', 'Scroll the app row or tap More to find SpiceStrong.'),
         ('more', 'Choose SpiceStrong', 'Tap SpiceStrong. Sign in if prompted.'),
         ('import', 'Your link is ready', 'SpiceStrong fills in the link. Tap Import Recipe.'),
         ('review', 'Review and save', 'Check the imported recipe. Save it if approved.')]

def render(kind, scenes, filename):
    out = ROOT / 'assets/videos' / filename
    out.parent.mkdir(parents=True, exist_ok=True)
    encoder = subprocess.Popen([get_ffmpeg_exe(), '-y', '-loglevel', 'error', '-f', 'rawvideo', '-vcodec', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-', '-an', '-c:v', 'libx264', '-preset', 'fast', '-crf', '23', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', str(out)], stdin=subprocess.PIPE)
    previous = None
    try:
        for step, (phase, title, caption) in enumerate(scenes):
            frame, target = app_screen(kind, phase)
            d = ImageDraw.Draw(frame)
            frame.paste(LOGO, (44, 35))
            label(d, 'SpiceStrong', (116, 35), 28, bold=True)
            label(d, 'COPY A LINK' if kind == 'copy' else 'SHARE TO SPICESTRONG', (116, 74), 17, '#DF8D63', True)
            label(d, f'{step + 1} / {len(scenes)}', (592, 52), 21, MUTED, True)
            label(d, title, (48, 855), 32, bold=True)
            words(d, caption, (48, 906), 624, 26)
            label(d, 'Illustrated guide • Share menus vary by app and device', (48, 1040), 18, MUTED)
            for f in range(round(SECONDS * FPS)):
                t = f / FPS
                current = frame.copy()
                if previous is not None and t < 0.3:
                    current = Image.blend(previous, frame, t / 0.3)
                draw = ImageDraw.Draw(current)
                if 0.8 < t < 3.5:
                    radius = 18 + int(9 * (1 + math.sin(t * 5)))
                    x, y = target
                    draw.ellipse((x-radius, y-radius, x+radius, y+radius), outline='#FFC79F', width=4)
                    draw.ellipse((x-7, y-7, x+7, y+7), fill='#FFAE76')
                progress = (step + f / (SECONDS * FPS)) / len(scenes)
                draw.rounded_rectangle((48, 1004, 672, 1010), 3, fill=BORDER)
                draw.rounded_rectangle((48, 1004, 48 + max(6, 624 * progress), 1010), 3, fill='#E47C47')
                encoder.stdin.write(current.tobytes())
            previous = frame
    finally:
        encoder.stdin.close()
    if encoder.wait() != 0:
        raise RuntimeError('Video encoding failed')
    print(f'{out.relative_to(ROOT)}: {out.stat().st_size:,} bytes, {len(scenes) * round(SECONDS * FPS) / FPS:.1f}s, {W}x{H}', flush=True)

if __name__ == '__main__':
    render('copy', COPY, 'import-copy-link.mp4')
    render('share', SHARE, 'import-share-to-spicestrong.mp4')
