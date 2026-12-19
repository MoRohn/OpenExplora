# Observed daily output fell 4%.

A clip says the Atlas update increased rooftop solar production at Juniper School by 20%. Does the evidence support that, and what changed since I last checked?

Removing 2 missing readings changes the comparison from +20% to -4%. The complete total for W0 remains unknown. A before-and-after comparison cannot establish cause.

> Atlas update raises rooftop solar output by 20 percent at Juniper school — 00:04–00:10 · 2025-03-01 [Source](#source-0)

3 reports trace to 1 apparent origin.

- [Edition 1](#source-5) · E72 zero codes count as measured days. Edition 1.
- [Edition 2](#source-8) · E72 W0 rows 2 and 7 marked 0 are missing telemetry. Replaces edition 1 for these rows. Edition 2.

12.5 → 12 kWh per observed day. 8 of 10 days compared with 10 of 10.

The site log identifies M17. Its register points to E72. 2 coverage records apply to this search.

## What would the missing readings have to show?

With 10 kWh per missing day, the two full-period means would tie. The register cannot tell us what those days produced.

These are scenarios, not recovered measurements. Use the same hypothetical daily value for every missing mark. Bars show the percentage change in the complete-window means.

| Setting | Result | Calculation |
| --- | ---: | --- |
| [0 kWh](#current) | 20 | 10 → 12 kWh per day. +20% change. |
| [7 kWh](#current) | 5.263 | 11.4 → 12 kWh per day. +5.263% change. |
| [10 kWh](#current) | 0 | 12 → 12 kWh per day. 0% change. |
| [14 kWh](#current) | -6.25 | 12.8 → 12 kWh per day. -6.25% change. |

## Next test

Recover the missing readings from an independent log, then compare matched conditions.

## Decision trail

1. Separate the report, the instrument record and the meaning of a zero. Locate a register and seek a correction before comparing.
2. Followed M17 to E72. 2 coverage records found. Open the original table and the applicable editions.
3. Using every recorded day gives +20%. Test which zeros are measured days.
4. 2 marked rows are missing observations. Reopen the source chain and check each denominator.
5. Observed daily output fell 4%. Recover the missing readings from an independent log, then compare matched conditions.

## Evidence

<a id="source-0"></a>

### clip

Fixture transcript · 00:04–00:10 · 2025-03-01

    Atlas update raises rooftop solar output by 20 percent at Juniper school

Snapshot SHA-256 · b53eef2a9c7ccb4ecba7f0035da76eb2aa3caee37bd154e895be12b5ad52b24a

<a id="source-3"></a>

### log

Field note · Synthetic archive · 2025-03-01

    Juniper school meter M17. Atlas build applied between windows W0 and W1.

Snapshot SHA-256 · 1ec18107f3653b19ecff770ada15238b459313875f4e0b2e875a12aa1ba4867d

<a id="source-4"></a>

### export

Field note · Synthetic archive · 2025-03-01

    M17 register totals in E72. Calendar windows W0 and W1 have ten daily records each, 100 and 120 kWh.

Snapshot SHA-256 · f38647e40a03b7cde9c1069feb848cc76854daeab1fc3edd84b2b18905835d2c

<a id="source-7"></a>

### daily

Table · Daily register · E72

    Dataset,Window,Row,kWh
    E72,W0,1,12
    E72,W0,2,0
    E72,W0,3,13
    E72,W0,4,14
    E72,W0,5,12
    E72,W0,6,12
    E72,W0,7,0
    E72,W0,8,13
    E72,W0,9,12
    E72,W0,10,12
    E72,W1,1,12
    E72,W1,2,12
    E72,W1,3,12
    E72,W1,4,12
    E72,W1,5,12
    E72,W1,6,12
    E72,W1,7,12
    E72,W1,8,12
    E72,W1,9,12
    E72,W1,10,12

Snapshot SHA-256 · 57e6c8f642a9a6bfe94b201fcf116ab380cef151711d11ab81707844b1f979a0

<a id="source-5"></a>

### v1

Field note · Synthetic archive · 2025-03-01

    E72 zero codes count as measured days. Edition 1.

Snapshot SHA-256 · 51650402e167734d1e7584e528fbda3566be718e1e988f140851cd56cf5f43a0

<a id="source-8"></a>

### v2

Correction · Synthetic archive · 2025-04-01

    E72 W0 rows 2 and 7 marked 0 are missing telemetry. Replaces edition 1 for these rows. Edition 2.

Snapshot SHA-256 · 8090384c116af8ae059d92f6da0d5ebb832996e4dd8b7fb366efddaa00615734

<a id="reading-2"></a>

### W0 · day 1

Daily record · Daily register · E72 · line 2

    Dataset,Window,Row,kWh
    E72,W0,1,12

Included in the observed-day mean.

<a id="reading-3"></a>

### W0 · day 2

Daily record · Daily register · E72 · line 3

    Dataset,Window,Row,kWh
    E72,W0,2,0
    E72 W0 rows 2 and 7 marked 0 are missing telemetry. Replaces edition 1 for these rows. Edition 2.

Missing by v2. Omitted from the mean.

<a id="reading-4"></a>

### W0 · day 3

Daily record · Daily register · E72 · line 4

    Dataset,Window,Row,kWh
    E72,W0,3,13

Included in the observed-day mean.

<a id="reading-5"></a>

### W0 · day 4

Daily record · Daily register · E72 · line 5

    Dataset,Window,Row,kWh
    E72,W0,4,14

Included in the observed-day mean.

<a id="reading-6"></a>

### W0 · day 5

Daily record · Daily register · E72 · line 6

    Dataset,Window,Row,kWh
    E72,W0,5,12

Included in the observed-day mean.

<a id="reading-7"></a>

### W0 · day 6

Daily record · Daily register · E72 · line 7

    Dataset,Window,Row,kWh
    E72,W0,6,12

Included in the observed-day mean.

<a id="reading-8"></a>

### W0 · day 7

Daily record · Daily register · E72 · line 8

    Dataset,Window,Row,kWh
    E72,W0,7,0
    E72 W0 rows 2 and 7 marked 0 are missing telemetry. Replaces edition 1 for these rows. Edition 2.

Missing by v2. Omitted from the mean.

<a id="reading-9"></a>

### W0 · day 8

Daily record · Daily register · E72 · line 9

    Dataset,Window,Row,kWh
    E72,W0,8,13

Included in the observed-day mean.

<a id="reading-10"></a>

### W0 · day 9

Daily record · Daily register · E72 · line 10

    Dataset,Window,Row,kWh
    E72,W0,9,12

Included in the observed-day mean.

<a id="reading-11"></a>

### W0 · day 10

Daily record · Daily register · E72 · line 11

    Dataset,Window,Row,kWh
    E72,W0,10,12

Included in the observed-day mean.

<a id="reading-12"></a>

### W1 · day 1

Daily record · Daily register · E72 · line 12

    Dataset,Window,Row,kWh
    E72,W1,1,12

Included in the observed-day mean.

<a id="reading-13"></a>

### W1 · day 2

Daily record · Daily register · E72 · line 13

    Dataset,Window,Row,kWh
    E72,W1,2,12

Included in the observed-day mean.

<a id="reading-14"></a>

### W1 · day 3

Daily record · Daily register · E72 · line 14

    Dataset,Window,Row,kWh
    E72,W1,3,12

Included in the observed-day mean.

<a id="reading-15"></a>

### W1 · day 4

Daily record · Daily register · E72 · line 15

    Dataset,Window,Row,kWh
    E72,W1,4,12

Included in the observed-day mean.

<a id="reading-16"></a>

### W1 · day 5

Daily record · Daily register · E72 · line 16

    Dataset,Window,Row,kWh
    E72,W1,5,12

Included in the observed-day mean.

<a id="reading-17"></a>

### W1 · day 6

Daily record · Daily register · E72 · line 17

    Dataset,Window,Row,kWh
    E72,W1,6,12

Included in the observed-day mean.

<a id="reading-18"></a>

### W1 · day 7

Daily record · Daily register · E72 · line 18

    Dataset,Window,Row,kWh
    E72,W1,7,12

Included in the observed-day mean.

<a id="reading-19"></a>

### W1 · day 8

Daily record · Daily register · E72 · line 19

    Dataset,Window,Row,kWh
    E72,W1,8,12

Included in the observed-day mean.

<a id="reading-20"></a>

### W1 · day 9

Daily record · Daily register · E72 · line 20

    Dataset,Window,Row,kWh
    E72,W1,9,12

Included in the observed-day mean.

<a id="reading-21"></a>

### W1 · day 10

Daily record · Daily register · E72 · line 21

    Dataset,Window,Row,kWh
    E72,W1,10,12

Included in the observed-day mean.

<a id="calendar"></a>

### All recorded marks

Calculation · daily · E72

    W0 · (12 + 0 + 13 + 14 + 12 + 12 + 0 + 13 + 12 + 12) ÷ 10 = 10 kWh per day
    W1 · (12 + 12 + 12 + 12 + 12 + 12 + 12 + 12 + 12 + 12) ÷ 10 = 12 kWh per day
    100 × ((120 ÷ 10) / (100 ÷ 10) − 1) = 20%

This calculation includes missing codes as zeros.

<a id="current"></a>

### Observed days

Calculation · daily · E72

    W0 · (12 + 13 + 14 + 12 + 12 + 13 + 12 + 12) ÷ 8 = 12.5 kWh per day
    W1 · (12 + 12 + 12 + 12 + 12 + 12 + 12 + 12 + 12 + 12) ÷ 10 = 12 kWh per day
    100 × ((120 ÷ 10) / (100 ÷ 8) − 1) = -4%

A before-and-after comparison cannot establish cause.

Private snapshot · check rights before sharing · local

OpenExplora · 90549a44-0c95-4d01-8fce-805d3244c890 · research/1 · 2026-12-19T00:12:48.977Z

Record SHA-256 · `4e575564fb9640d8e266cfeb0177e996f1592b8b851ea4ba9d10dba09854f2b4`
