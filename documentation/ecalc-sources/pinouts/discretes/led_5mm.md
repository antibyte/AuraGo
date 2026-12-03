# led_5mm — LED 5 mm / LED 5 mm

Kind: authoritative maker document (pins and key data)
Pins: 2 per variant; types: signal 2

## View
Shape `to`, package `led5`, key right: front view, leads down, pins left to right `1` anode, `2` cathode; the flat side of the base is on the right.

## Sources
1. Vishay, TLHR540., TLHY540. High Efficiency LED, Ø 5 mm Tinted Diffused Package, document 83012, Rev. 2.7, 25-Jan-2024. https://www.vishay.com/docs/83012/tlhr540x_tlhy540x.pdf. Read: pages 1, 2 and 6 (page 6 rendered and the top-view drawing zoomed 6x: the lead marked A at the left, the lead marked C at the right, and the flat on the right edge of the base). Accessed 2026-12.

## Cross-check
Single maker document (Vishay). Pins: the drawing labels A and C and shows the flat at the C side. Dropped from the brief for lack of a maker datasheet that could be obtained: green, blue and white variants (Kingbright, Everlight and Cree URLs were tried and did not resolve; Vishay's own 5 mm green/blue/white sheets were not found among the documents reached; its TLHG4900 is 3 mm and TLPG5600 a side-view LED). The rest of the 5 mm LED research is therefore red and yellow only.  Lead length is deliberately not used as a marker: the Vishay sheet does not state it.

## Choices
- Variants red (TLHR5400 values: Iv min 1.6, typ 10 mcd at IF = 10 mA; the brighter TLHR5401/5405 are mentioned in the notes) and yellow (TLHY5400).
- VF typ 2 V / max 3 V (red) and typ 2.4 V / max 3 V (yellow) at IF = 20 mA; the sheet's "reverse voltage" row (VR, IR = 10 µA, min 6 V, typ 15 V) is stored as `vbr` and the limit VR 6 V as `vr`.
- New spec parameters used: `if_dc`, `vr`, `vbr`. Luminous intensity and the wavelengths are not specs (no unit changes); the dominant wavelength range is in the `colour` text (λd 612 … 630 nm red, 581 … 594 nm yellow, IF = 10 mA, Vishay p. 2); peak wavelength and luminous intensity are not in the catalog.
- `type` and `colour` text specs; typ and max/min as in the sheet; the half-intensity angle ±30° is in the doc only through the sheet (not a spec).

## Specs
Page and table references are those of the first cited document unless the cell names another. Values are the maker's numbers; a limit is a maximum, a `typ` is typical.

| variant | param | value | page/table |
| --- | --- | --- | --- |
| red | type | LED, 5 mm, red, tinted diffused | p. 1, title |
| red | colour | Red, λd 612 … 630 nm | p. 1, parts table; p. 2, dominant wavelength (IF = 10 mA) |
| red | if_dc | max 30 mA (Tamb ≤ 65 °C) | p. 2, absolute maximum ratings |
| red | ifsm | max 1 A (tp ≤ 10 µs) | p. 2, absolute maximum ratings |
| red | vr | max 6 V | p. 2, absolute maximum ratings |
| red | ptot | max 100 mW (Tamb ≤ 65 °C) | p. 2, absolute maximum ratings |
| red | tj | max 100 °C | p. 2, absolute maximum ratings |
| red | tstg | min -55 °C, max 100 °C | p. 2, absolute maximum ratings |
| red | vf | typ 2 V, max 3 V (IF = 20 mA) | p. 2, optical and electrical characteristics |
| red | vbr | min 6 V, typ 15 V (IR = 10 µA) | p. 2, optical and electrical characteristics (VR row) |
| yellow | type | LED, 5 mm, yellow, tinted diffused | p. 1, title |
| yellow | colour | Yellow, λd 581 … 594 nm | p. 1, parts table; p. 2, dominant wavelength (IF = 10 mA) |
| yellow | if_dc | max 30 mA (Tamb ≤ 65 °C) | p. 2, absolute maximum ratings |
| yellow | ifsm | max 1 A (tp ≤ 10 µs) | p. 2, absolute maximum ratings |
| yellow | vr | max 6 V | p. 2, absolute maximum ratings |
| yellow | ptot | max 100 mW (Tamb ≤ 65 °C) | p. 2, absolute maximum ratings |
| yellow | tj | max 100 °C | p. 2, absolute maximum ratings |
| yellow | tstg | min -55 °C, max 100 °C | p. 2, absolute maximum ratings |
| yellow | vf | typ 2.4 V, max 3 V (IF = 20 mA) | p. 2, optical and electrical characteristics |
| yellow | vbr | min 6 V, typ 15 V (IR = 10 µA) | p. 2, optical and electrical characteristics (VR row) |
