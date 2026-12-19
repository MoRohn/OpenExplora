"""Small, exposed boundary tests. Compare the helper and final Glimmer choice on the same pixels."""

from pathlib import Path
from policy import *
from PIL import Image, ImageDraw
from bridge import Session

cases = [
    (30, 36),
    (36, 30),
    (31, 33),
    (33, 31),
    (48, 48),
    (13, 113),
    (113, 13),
    (None, 59),
    (59, None),
    (None, None),
    (65, 62),
    (62, 65),
]


def main(engine):
    records = []
    for i, (left, right) in enumerate(cases):
        drawing = Image.new("L", (128, 128), 245)
        pen = ImageDraw.Draw(drawing)
        for x, y in [(29, left), (91, right)]:
            if y is not None:
                pen.rounded_rectangle((x - 10, y, x + 10, y + 10), radius=4, fill=38)
        case = {"image": base64.b64encode(drawing.tobytes()).decode()}
        correct = (
            "C"
            if None in (left, right) or abs(left - right) < 4
            else ("A" if left < right else "B")
        )
        start = time.monotonic()
        try:
            answer = decide(engine, case, True)
            row = {k: answer[k] for k in ["first", "helper", "action", "outputTokens"]}
        except ValueError as exc:
            row = dict(error=str(exc))
        records.append(
            dict(
                left=left,
                right=right,
                expected=correct,
                ms=round((time.monotonic() - start) * 1000),
                **row,
            )
        )
        print(i, row, flush=True)
    return records


engine = Session(Path(sys.argv[1]))
try:
    results = main(engine)
    Path(sys.argv[2]).write_text(json.dumps(results, indent=2) + "\n")
finally:
    engine.close()
