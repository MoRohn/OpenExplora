# The same six items fit in two boxes. Heaviest first uses three.

Does packing the heaviest items first always use the fewest boxes? Find the smallest counterexample.

The rule puts each item in the first box with room. That early choice can leave usable space split across boxes.

**Heaviest first**

- [Box 1](#box-0-0) · A 6 + C 3 = 9 kg
- [Box 2](#box-0-1) · B 5 + D 2 + E 2 = 9 kg
- [Box 3](#box-0-2) · F 2 = 2 kg

**Optimal**

- [Box 1](#box-1-0) · A 6 + D 2 + E 2 = 10 kg
- [Box 2](#box-1-1) · B 5 + C 3 + F 2 = 10 kg

20 kg ÷ 10 kg per box gives a lower bound of two boxes. The optimal arrangement reaches it.

Testing whole weights from 1 to 10 kg, with repeats, we found no failures in the 3,002 shorter lists. There were 4 failures among 5,005 lists of this size.

## When does heaviest first waste space?

The rule uses an extra box in 2 of 10 settings for this list. Each bar counts excess boxes.

Keep the same items. Compare first-fit decreasing with the exact subset minimum under each constraint.

| Setting | Result | Calculation |
| --- | ---: | --- |
| [6 kg · any count](#minimum) | 0 | Heaviest first uses 4 \(6\) \(5\) \(3 + 2\) \(2 + 2\). The minimum is 4. |
| [7 kg · any count](#minimum) | 0 | Heaviest first uses 3 \(6\) \(5 + 2\) \(3 + 2 + 2\). The minimum is 3. |
| [8 kg · any count](#minimum) | 0 | Heaviest first uses 3 \(6 + 2\) \(5 + 3\) \(2 + 2\). The minimum is 3. |
| [9 kg · any count](#minimum) | 0 | Heaviest first uses 3 \(6 + 3\) \(5 + 2 + 2\) \(2\). The minimum is 3. |
| [10 kg · any count](#minimum) | 1 | Heaviest first uses 3 \(6 + 3\) \(5 + 2 + 2\) \(2\). The minimum is 2 \(6 + 2 + 2\) \(5 + 3 + 2\). |
| [11 kg · any count](#minimum) | 0 | Heaviest first uses 2 \(6 + 5\) \(3 + 2 + 2 + 2\). The minimum is 2. |
| [12 kg · any count](#minimum) | 0 | Heaviest first uses 2 \(6 + 5\) \(3 + 2 + 2 + 2\). The minimum is 2. |
| [10 kg · 1 max](#minimum) | 0 | Heaviest first uses 6 \(6\) \(5\) \(3\) \(2\) \(2\) \(2\). The minimum is 6. |
| [10 kg · 2 max](#minimum) | 0 | Heaviest first uses 3 \(6 + 3\) \(5 + 2\) \(2 + 2\). The minimum is 3. |
| [10 kg · 3 max](#minimum) | 1 | Heaviest first uses 3 \(6 + 3\) \(5 + 2 + 2\) \(2\). The minimum is 2 \(6 + 2 + 2\) \(5 + 3 + 2\). |

## Next test

What changes if only two items fit in each box?

## Decision trail

1. 0 failures in 10 1-item lists. The rule survived. Add one item and exhaust size 2.
2. 0 failures in 55 2-item lists. The rule survived. Add one item and exhaust size 3.
3. 0 failures in 220 3-item lists. The rule survived. Add one item and exhaust size 4.
4. 0 failures in 715 4-item lists. The rule survived. Add one item and exhaust size 5.
5. 0 failures in 2,002 5-item lists. The rule survived. Add one item and exhaust size 6.
6. 4 failures in 5,005 6-item lists. A smaller packing challenges the rule. Check every list again using subset dynamic programming.
7. The smallest failure needs 6 items. Heaviest first uses 3 boxes. Only 2 are needed. Change the item limit to test whether spare room still matters.

## Evidence

<a id="search"></a>

### Search record

Enumeration · Observations 1–6

    0 failures in 10 1-item lists.
    0 failures in 55 2-item lists.
    0 failures in 220 3-item lists.
    0 failures in 715 4-item lists.
    0 failures in 2,002 5-item lists.
    4 failures in 5,005 6-item lists.
    8007 total. Independently checked by subset dynamic programming.

Whole weights from 1 to 10 kg, with repeats. Every ordering gives the same sorted input.

<a id="box-0-0"></a>

### Heaviest first · box 1

Calculation · Observation 6

    A (6 kg) + C (3 kg) = 9 kg. 1 kg spare.

20 kg ÷ 10 kg per box gives a lower bound of two boxes. The optimal arrangement reaches it.

<a id="box-0-1"></a>

### Heaviest first · box 2

Calculation · Observation 6

    B (5 kg) + D (2 kg) + E (2 kg) = 9 kg. 1 kg spare.

20 kg ÷ 10 kg per box gives a lower bound of two boxes. The optimal arrangement reaches it.

<a id="box-0-2"></a>

### Heaviest first · box 3

Calculation · Observation 6

    F (2 kg) = 2 kg. 8 kg spare.

20 kg ÷ 10 kg per box gives a lower bound of two boxes. The optimal arrangement reaches it.

<a id="box-1-0"></a>

### Optimal · box 1

Calculation · Observation 6

    A (6 kg) + D (2 kg) + E (2 kg) = 10 kg. 0 kg spare.

20 kg ÷ 10 kg per box gives a lower bound of two boxes. The optimal arrangement reaches it.

<a id="box-1-1"></a>

### Optimal · box 2

Calculation · Observation 6

    B (5 kg) + C (3 kg) + F (2 kg) = 10 kg. 0 kg spare.

20 kg ÷ 10 kg per box gives a lower bound of two boxes. The optimal arrangement reaches it.

<a id="minimum"></a>

### Why this is optimal

Proof · Observation 7

    6 + 5 + 3 + 2 + 2 + 2 = 20 kg. 20 kg ÷ 10 kg per box gives a lower bound of two boxes. The optimal arrangement reaches it.

Testing whole weights from 1 to 10 kg, with repeats, we found no failures in the 3,002 shorter lists. There were 4 failures among 5,005 lists of this size.

Private snapshot · check rights before sharing · local

OpenExplora · f74ef2cd-3126-4e10-a334-fcc37f2e3316 · packing/1 · 2026-12-18T23:55:43.241Z

Record SHA-256 · `416fa891fb918145657e0320dfb47b71379cd5ff46ffcd0ff1f1bf7c947614a9`
