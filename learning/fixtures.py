"""Original measurement plots. Labels are derived separately from the rendered geometry."""

import base64, random
from PIL import Image, ImageDraw
import numpy as np


def chart(family, seed, label, decor=0):
    rng = random.Random(seed)
    img = Image.new("L", (128, 128), 249 - decor * 12)
    d = ImageDraw.Draw(img)
    a, b = rng.randint(12, 44), rng.randint(63, 86)
    if label == 1:
        a, b = b, a
    if label == 2:
        if seed % 2:
            b = None
        else:
            a = None
    for idx, y in enumerate([a, b]):
        if y is None:
            continue
        x = 32 + 64 * idx + rng.randint(-6, 6)
        tone = rng.randint(5, 55)
        if family == "bars":
            d.rectangle((x - 11, y, x + 11, 110), tone)
        elif family == "pins":
            d.ellipse((x - 9, y, x + 9, y + 18), tone)
            d.line((x, y + 9, x, 111), tone, width=3)
        elif family == "blocks":
            d.rectangle((x - 13, y, x + 13, y + 19), tone)
        elif family == "peaks":
            d.polygon([(x, y), (x - 18, 110), (x + 18, 110)], tone)
        else:
            d.ellipse((x - 11, y, x + 11, y + 22), tone)
    if decor:
        d.line((0, 119, 127, 119), 180, width=2)
    evidence = {"image": base64.b64encode(img.tobytes()).decode()}
    pix = np.asarray(img)
    peaks = [np.where((region < 96).any(axis=1))[0] for region in np.hsplit(pix, 2)]
    actual = 2 if any(len(v) == 0 for v in peaks) else int(peaks[1][0] < peaks[0][0])
    assert actual == label
    return evidence
