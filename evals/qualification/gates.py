"""Prepare only the visible inputs. Compute exact reference values outside the application."""

from fractions import Fraction as F
import json, sys, hashlib, zipfile, csv, io
from pathlib import Path

root = Path(sys.argv[1])
root.mkdir(exist_ok=True, parents=True)
archive = Path(sys.argv[2])
assert (
    hashlib.sha256(archive.read_bytes()).hexdigest()
    == "3c4bf684161180937043a9fb65701a83d44b740b0d42f0492b6e7aec57ddbbfe"
)
with zipfile.ZipFile(archive) as z:
    rows = list(
        csv.reader(io.TextIOWrapper(z.open("Tetuan City power consumption.csv")))
    )[1:]
inputs = {}
answers = {}


def build(name, title, unit, ids, values, conditions, correction, period, credit):
    def source(role, text):
        return dict(
            kind="Table",
            label=credit,
            locator="|".join(
                [
                    "OE1",
                    role,
                    name,
                    title,
                    period,
                    "Samples",
                    unit,
                    "2" if role == "patch" else "1",
                ]
            ),
            text=text,
        )

    group = lambda i: "A" if i < 6 else "B"
    inputs[name] = [
        source(
            "measure",
            "Key,Group,"
            + unit
            + "\n"
            + "\n".join(f"{k},{group(i)},{values[i]}" for i, k in enumerate(ids)),
        ),
        source(
            "condition",
            "Key,Condition\n"
            + "\n".join(
                f"{ids[i]},{conditions[i]}"
                for i in [9, 4, 2, 1, 3, 6, 10, 0, 11, 5, 7, 8]
            ),
        ),
        source("patch", "Key," + unit + "\n" + ids[6] + "," + str(correction)),
    ]
    answers[name] = []
    for step in range(3):
        if step == 2:
            values[6] = correction

        def avg(g, c):
            a = [
                F(str(v))
                for i, v in enumerate(values)
                if group(i) == g and (not c or conditions[i] == c)
            ]
            return sum(a) / len(a)

        answers[name].append(
            {
                c or "overall": str(avg("A", c) - avg("B", c))
                for c in [None] + (sorted(set(conditions)) if step else [])
            }
        )


build(
    "press",
    "Print shop",
    "Minutes",
    [f"P{i:02}" for i in range(1, 13)],
    [18, 19, 20, 19, 5, 7, 20, 22, 7, 8, 9, 8],
    ["Large" if i in [0, 1, 2, 3, 6, 7] else "Small" for i in range(12)],
    12,
    "Batch 1",
    "Synthetic print jobs",
)
# Prespecified, non-training time slots in the public power archive. First B entry is deliberately mistranscribed.
indices = [144 * 128 + 6 * h for h in [1, 2, 3, 13, 14, 15]]
obs = [rows[i][c] for c in [6, 7] for i in indices]
correct = obs[6]
obs[6] = str(float(correct) + 50000)
build(
    "load",
    "Tetouan",
    "Reported units",
    [f"T{i:02}" for i in range(1, 13)],
    obs,
    ["AM"] * 3 + ["PM"] * 3 + ["AM"] * 3 + ["PM"] * 3,
    correct,
    rows[indices[0]][0].split()[0],
    "UCI 849 · zones 1 and 2 · simulated transcription error in first B row",
)
for key, data in [("inputs", inputs), ("oracle", answers)]:
    (root / (key + ".json")).write_text(json.dumps(data, indent=2))
print(answers)
