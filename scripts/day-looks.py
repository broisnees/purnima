#!/usr/bin/env python3
"""Builds every look of the "Today" launcher icon from the number outlines in drawable/.

The outlines (1 to 32, three fonts, Nepali and Latin digits) come from scripts/day-icons.swift. This
script fits each number to the icon and writes the colour looks, the themed (monochrome) layers, the
adaptive icons, the manifest aliases and the picker's images. It needs only Python and, for the
picker's PNGs, Chrome. Running it twice changes nothing.

    python3 scripts/day-looks.py [path to chrome]
"""
import math
import re
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / 'android/app/src/main/res'
MANIFEST = ROOT / 'android/app/src/main/AndroidManifest.xml'
SPRITES = ROOT / 'src/assets/launcher'

INK, WHITE = '#111111', '#FFFFFF'
# The outline sets: resource tag for Nepali digits, then for Latin ones.
ROUND, CLASSIC, CLEAN = ('', '_l_'), ('_s_', '_sl_'), ('_m_', '_ml_')

FULL = 'M0 0L108 0L108 108L0 108Z'


def circle(cx, cy, r):
    k = r * .5523
    curve = lambda *a: 'C' + ' '.join(map(fmt, a))
    return ('M' + fmt(cx + r) + ' ' + fmt(cy) + curve(cx + r, cy + k, cx + k, cy + r, cx, cy + r)
            + curve(cx - k, cy + r, cx - r, cy + k, cx - r, cy) + curve(cx - r, cy - k, cx - k, cy - r, cx, cy - r)
            + curve(cx + k, cy - r, cx + r, cy - k, cx + r, cy) + 'Z')


def fmt(v):
    s = f'{v:.2f}'.rstrip('0').rstrip('.')
    return '0' if s in ('-0', '') else s


def slope(a, b):
    """A top-left to bottom-right gradient across the visible part of the icon."""
    return ('linear', 24, 14, 84, 94, a, b)


# Launchers show the middle 72 of the 108 units through their own mask, so every ground bleeds past it.
# id: digits, number colour, ground layers, share of the full number size.
LOOKS = {
    '': (ROUND, INK, [(FULL, WHITE)], 1),
    'S': (CLASSIC, INK, [(FULL, WHITE)], 1),
    'M': (CLEAN, INK, [(FULL, WHITE)], 1),
    'N': (ROUND, WHITE, [(FULL, slope('#2E2E33', '#0C0C0E'))], 1),
    'C': (ROUND, WHITE, [(FULL, slope('#E5344B', '#B00D2C'))], 1),
    'B': (ROUND, WHITE, [(FULL, slope('#3E7BFF', '#1440C4'))], 1),
    'G': (ROUND, WHITE, [(FULL, slope('#1C9A78', '#075440'))], 1),
    'Y': (ROUND, INK, [(FULL, slope('#FFD04A', '#FF9F1C'))], 1),
    'P': (ROUND, INK, [
        (FULL, slope('#26356B', '#0B1026')),
        (circle(54, 54, 30.5), ('radial', 46, 44, 43, '#FFF9E6', '#E9D9AE')),
        (circle(37.5, 39.5, 5), '#E6D6AC'), (circle(71, 70, 6), '#DCCB9C'),
        (circle(70.5, 36.5, 3), '#E8D9B2'), (circle(40.5, 73.5, 3.4), '#DFCFA2'),
    ], .78),
}

# MARK: Outlines

COMMAND = re.compile(r'([MLQCZ])([^MLQCZ]*)')


def commands(path):
    return [(c, [float(x) for x in a.split()]) for c, a in COMMAND.findall(path)]


def bounds(path):
    """True bounds: curves are sampled, since control points sit outside the ink."""
    xs, ys, cur = [], [], (0, 0)
    for c, a in commands(path):
        p = list(zip(a[::2], a[1::2]))
        if not p:
            continue
        for k in range(1, 13):
            t, w = k / 12, [cur] + p
            while len(w) > 1:
                w = [(u[0] * (1 - t) + v[0] * t, u[1] * (1 - t) + v[1] * t) for u, v in zip(w, w[1:])] if c != 'M' else [p[0]]
            xs.append(w[0][0])
            ys.append(w[0][1])
        cur = p[-1]
    return min(xs), min(ys), max(xs), max(ys)


def fitted(path, n, latin):
    """The number at its own proportions, centred, as large as a circle mask allows."""
    x0, y0, x1, y1 = bounds(path)
    w, h = x1 - x0, y1 - y0
    # A lone digit would otherwise outgrow a pair; Latin digits have no tails and may stand taller.
    tallest = (39.5 if latin else 46) if n < 10 else 46
    s = min(53 / w, tallest / h, 64.5 / math.hypot(w, h))
    out = ''
    for c, a in commands(path):
        out += c + ' '.join(fmt((v - (y0 + y1 if i % 2 else x0 + x1) / 2) * s + 54) for i, v in enumerate(a))
    return out


def outline(tag, n):
    text = (RES / f'drawable/ic_day{tag}{n}_foreground.xml').read_text()
    return fitted(re.findall(r'pathData="([^"]+)"', text)[-1], n, 'l' in tag)


# MARK: Android

def vector(layers):
    body = ''
    for path, fill in layers:
        if isinstance(fill, str):
            body += f'  <path android:fillColor="{fill}" android:fillType="evenOdd" android:pathData="{path}"/>\n'
            continue
        kind, *at, start, end = fill
        names = ('startX', 'startY', 'endX', 'endY') if kind == 'linear' else ('centerX', 'centerY', 'gradientRadius')
        place = ' '.join(f'android:{k}="{v}"' for k, v in zip(names, at))
        body += (f'  <path android:pathData="{path}">\n    <aapt:attr name="android:fillColor">\n'
                 f'      <gradient android:type="{kind}" {place} android:startColor="{start}" android:endColor="{end}"/>\n'
                 '    </aapt:attr>\n  </path>\n')
    aapt = ' xmlns:aapt="http://schemas.android.com/aapt"' if 'aapt:attr' in body else ''
    return (f'<vector xmlns:android="http://schemas.android.com/apk/res/android"{aapt} android:width="108dp" '
            f'android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">\n{body}</vector>\n')


def write(name, text):
    (RES / name).write_text(text)


def android(numbers):
    for (tag, n), path in numbers.items():
        write(f'drawable/ic_day{tag}{n}_foreground.xml', vector([(path, INK)]))
        write(f'drawable/ic_day{tag}{n}_monochrome.xml', vector([(path, '#000000')]))
        if tag in ROUND:
            write(f'drawable/ic_day_w{tag or "_"}{n}_foreground.xml', vector([(path, WHITE)]))
    aliases = ''
    for look, (tags, color, ground, share) in LOOKS.items():
        paper = ground == [(FULL, WHITE)]
        back = 'ic_day_background' if paper else f'ic_day_{look.lower()}_background'
        write(f'drawable/{back}.xml', vector(ground))
        for latin, tag in enumerate(tags):
            style = look + ('L' if latin else '')
            for n in range(1, 33):
                name = f'ic_day{f"_{style.lower()}_" if style else ""}{n}'
                fore = f'@drawable/ic_day{"_w" + (tag or "_") if color == WHITE else tag}{n}_foreground'
                layer = f'  <foreground android:drawable="{fore}" />\n' if share == 1 else (
                    f'  <foreground>\n    <inset android:drawable="{fore}" android:inset="{fmt((1 - share) * 50)}%" />\n  </foreground>\n')
                write(f'mipmap-anydpi-v26/{name}.xml',
                      '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
                      f'  <background android:drawable="@drawable/{back}" />\n{layer}'
                      f'  <monochrome android:drawable="@drawable/ic_day{tag}{n}_monochrome" />\n</adaptive-icon>\n')
                aliases += (f'    <activity-alias android:name=".IconDay{style}{n}" android:targetActivity=".MainActivity"\n'
                            f'        android:icon="@mipmap/{name}" android:roundIcon="@mipmap/{name}"\n'
                            '        android:exported="true" android:enabled="false">\n      <intent-filter>\n'
                            '        <action android:name="android.intent.action.MAIN" />\n'
                            '        <category android:name="android.intent.category.LAUNCHER" />\n'
                            '      </intent-filter>\n    </activity-alias>\n')
    text = MANIFEST.read_text()
    found = list(re.finditer(r'    <activity-alias android:name="\.IconDay\w+".*?</activity-alias>\n', text, re.S))
    between = text[found[0].start():found[-1].end()]
    assert re.sub(r'    <activity-alias android:name="\.IconDay\w+".*?</activity-alias>\n', '', between, flags=re.S).strip() == '', \
        'the IconDay aliases must stay in one block'
    MANIFEST.write_text(text[:found[0].start()] + aliases + text[found[-1].end():])


# MARK: Picker images

CELL = 124
SQUIRCLE = 'M' + 'L'.join(
    f'{54 + 36 * math.copysign(abs(math.cos(a)) ** .4, math.cos(a)):.2f} {54 + 36 * math.copysign(abs(math.sin(a)) ** .4, math.sin(a)):.2f}'
    for a in (i / 128 * math.pi for i in range(256))) + 'Z'


def svg(layers, x=0, y=0, clip=False):
    defs = body = ''
    for i, (path, fill) in enumerate(layers):
        if not isinstance(fill, str):
            kind, *at, start, end = fill
            names = ('x1', 'y1', 'x2', 'y2') if kind == 'linear' else ('cx', 'cy', 'r')
            defs += (f'<{kind}Gradient id="f{i}" gradientUnits="userSpaceOnUse" {" ".join(f"{k}=\"{v}\"" for k, v in zip(names, at))}>'
                     f'<stop stop-color="{start}"/><stop offset="1" stop-color="{end}"/></{kind}Gradient>')
            fill = f'url(#f{i})'
        body += f'<path fill="{fill}" fill-rule="evenodd" d="{path}"/>'
    if clip:
        body = f'<clipPath id="q"><path d="{SQUIRCLE}"/></clipPath><g clip-path="url(#q)">{body}</g>'
    return f'<svg style="position:absolute;left:{x}px;top:{y}px" viewBox="18 18 72 72" width="{CELL}" height="{CELL}">{defs}{body}</svg>'


def pngs(numbers, chrome):
    """Number sprites (all 32 days, 8 by 4, transparent) and one ground per colour; the picker stacks them."""
    pages = {}
    for color, sets, prefix in ((INK, (ROUND, CLASSIC, CLEAN), 'Day'), (WHITE, (ROUND,), 'DayWhite')):
        for tags, font in zip(sets, ('', 'S', 'M')):
            for tag, script in zip(tags, ('', 'L')):
                cells = ''.join(svg([(numbers[tag, n], color)], (n - 1) % 8 * CELL, (n - 1) // 8 * CELL) for n in range(1, 33))
                pages[prefix + font + script] = (CELL * 8, CELL * 4, cells)
    for look, (_, _, ground, _) in LOOKS.items():
        if look not in ('S', 'M'):
            pages['Ground' + (look or 'W')] = (CELL, CELL, svg(ground, clip=True))
    with tempfile.TemporaryDirectory() as tmp:
        jobs = []
        for name, (w, h, body) in pages.items():
            page = Path(tmp) / f'{name}.html'
            page.write_text(f'<body style="margin:0">{body}')
            jobs.append(subprocess.Popen([chrome, '--headless', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
                                          f'--user-data-dir={tmp}/{name}', '--default-background-color=00000000',
                                          f'--window-size={w},{h}', f'--screenshot={SPRITES}/{name}.png', page.as_uri()],
                                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
        assert all(j.wait(90) == 0 for j in jobs), 'Chrome could not draw the picker images'


if __name__ == '__main__':
    numbers = {(tag, n): outline(tag, n) for tags in (ROUND, CLASSIC, CLEAN) for tag in tags for n in range(1, 33)}
    android(numbers)
    if len(sys.argv) > 1:
        pngs(numbers, sys.argv[1])
