# l79xx — L79xx / LM79xx negative fixed regulators (TO-220) / L79xx / LM79xx negative Festspannungsregler (TO-220)

Kind: authoritative maker documents (ST for the L79, TI for the LM79XX), cross-checked against a third maker (onsemi MC7900)
Pins: 3; types: power 2, ground 1

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | `GROUND` | Ground | Masse | ground |
| 2 | `INPUT` | Unregulated negative input voltage, also on the tab | Ungeregelte negative Eingangsspannung, auch an der Metallfahne | power |
| 3 | `OUTPUT` | Regulated negative fixed output | Geregelter negativer Festspannungsausgang | power |

## View
Shape `to`, package `to220`: label side towards the viewer, leads pointing down, pins left to right `1`, `2`, `3`. Basis: TI's Figure 1 is captioned "TO-220 Package Front View" and ST's Figure 2 "Pin connections (top view)". Both draw the package on its side, tab with the hole on the left and the leads to the right, with OUTPUT (OUT) at the top, INPUT (IN) in the middle and GROUND (GND) at the bottom; both print INPUT (IN) at the tab. Turning that drawing 90° clockwise, so that the leads point down, moves the bottom lead to the left: left to right GROUND, INPUT, OUTPUT. onsemi's page 1 shows the TO-220 in perspective from the plastic side with the leads numbered 1, 2, 3 from the left and the legend "Pin 1. Ground 2. Input 3. Output". The three figures were rendered to images (Windows.Data.Pdf) and looked at; the text layers were read with pdftotext.

## Sources
1. STMicroelectronics, "L79 Negative voltage regulators", DS0428 Rev 24 (January 2019; named DocID2149 up to Rev 22), section 2, Figure 2 "Pin connections (top view)" (PDF page 3: TO-220 OUT, IN, GND from top to bottom with IN at the tab); Table 1 absolute maximum ratings (page 4). Read at https://www.st.com/resource/en/datasheet/l79.pdf, accessed 2026-12 (earlier read of Rev 22 (June 2014) from a distributor copy gave the same figure).
2. Texas Instruments, "LM79XX Series 3-Terminal Negative Regulators" (LM7905, LM7912, LM7915), SNOSBQ7C (June 1999, revised May 2013), page 1, Figure 1 "TO-220 Package Front View, See Package Number NDE0003B" and Figure 2 "Fixed Regulator"; absolute maximum ratings (page 2); section Typical Applications (bypass capacitors, page 4). https://www.ti.com/lit/ds/symlink/lm79.pdf — accessed 2026-11-29.
3. onsemi, "MC7900 Series, Negative Voltage Regulators 1.0 A", MC7900/D Rev. 21 (October 2021), page 1: TO-220 T suffix, case 221AB, "Heatsink surface connected to Pin 2", "Pin 1. Ground 2. Input 3. Output"; maximum ratings (page 2). https://www.onsemi.com/pdf/datasheet/mc7900-d.pdf — accessed 2026-11-29.

Rev 24 was read at st.com; the earlier Rev 22 and Rev 23 copies are no longer needed.

## Cross-check
All three makers give the same lead order and the same tab connection:

| Position (front, leads down) | ST L79 | TI LM79XX | onsemi MC7900 |
| --- | --- | --- | --- |
| left | GND | GROUND | Pin 1 Ground |
| middle | IN | INPUT | Pin 2 Input |
| right | OUT | OUTPUT | Pin 3 Output |
| tab | IN | INPUT | connected to Pin 2 |

Difference: the input limits. ST gives −35 V for the whole series, onsemi −35 V (−40 V for the −24 V type), TI −25 V for the −5 V type and −35 V for the −12 V and −15 V types. The notes state −35 V and TI's lower figure for the LM7905.

## Choices
- Numbers `1`, `2`, `3` are positions from left to right in the front view: ST and TI name the leads without numbers, onsemi numbers them in the same direction. The notes say so.
- Names follow TI's figure (`GROUND`, `INPUT`, `OUTPUT`), the same words as the existing `l78xx` item; ST prints `GND`, `IN`, `OUT`.
- Types: `INPUT` and `OUTPUT` are `power` (supply rails, negative; the summary's rule that negative supply pins are `power`), `GROUND` is `ground`.
- The comparison with the 78xx (input, ground, output; tab at ground) refers to the existing `l78xx` item and its ST source.
- Capacitors: TI's text names 2.2 µF at the input and 1 µF at the output, ceramic or solid tantalum, 10 µF or more for aluminium electrolytics; the note under TI's Figure 2 says 25 µF aluminium instead. The notes use the text. TI's Figure 2 draws the plus side of both capacitors at ground.
- "Insulate the heat sink" is my conclusion from the tab connection, not a datasheet sentence.
- Left out: D²PAK, and the tab of the TO-220FP (ST prints no label on it).

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| 1 | `GROUND` | ground | TI SNOSBQ7C, Figure 1 (TO-220 front view), bottom lead GROUND, rotated to leads down; ST DS0428 Rev 24, Figure 2, GND; onsemi MC7900/D Rev. 21, page 1, Pin 1 Ground |
| 2 | `INPUT` | power | TI SNOSBQ7C, Figure 1, middle lead INPUT and tab INPUT; ST DS0428 Rev 24, Figure 2, IN on the middle lead and at the tab; onsemi MC7900/D, Pin 2 Input, heatsink surface connected to Pin 2 |
| 3 | `OUTPUT` | power | TI SNOSBQ7C, Figure 1, top lead OUTPUT, rotated to leads down; ST DS0428 Rev 24, Figure 2, OUT; onsemi MC7900/D, Pin 3 Output |

UNVERIFIED: nothing about the lead order or the tab. ST's Rev 24 (January 2019) was read at st.com.

## Specs

Key data (Kenndaten) for the item's `specs`, added 2026-12. Every value is from the datasheet(s) below; page numbers are PDF/printed pages of that revision. Limits have no typ.

Datasheet used:
- STMicroelectronics, L79 Negative voltage regulators, DS0428 Rev 24 (January 2019). https://www.st.com/resource/en/datasheet/l79.pdf, accessed 2026-12.

| Param | Value | Condition | Page/table |
| --- | --- | --- | --- |
| type | Fixed negative voltage regulator (L79xx series) |  | p. 1, title and features |
| vin_max | max -35 V | input is negative: down to -35 V | p. 4, Table 1, VI = -35 V |
| tj | max 150 °C | operating, L79xxC | p. 4, Table 1, TOP (0 to 150 °C) |
| tj | max 125 °C | operating, L79xxAC | p. 4, Table 1, TOP (0 to 125 °C) |
| tstg | min -65 °C; max 150 °C |  | p. 4, Table 1, TSTG |
| iq | max 3 mA | L7905C, L7912C, L7915C, TJ = 25 °C | p. 6, 8, 10, Tables 4, 7, 9, Id |
| vout | min -5.2 V; typ -5 V; max -4.8 V | L7905C, TJ = 25 °C, VI = -10 V, IO = 500 mA | p. 6, Table 4 (L7905C); ST lists Min -4.8 / Max -5.2 V |
| vout | min -12.5 V; typ -12 V; max -11.5 V | L7912C, TJ = 25 °C, VI = -19 V, IO = 500 mA | p. 8, Table 7 (L7912C); ST lists Min -11.5 / Max -12.5 V |
| vout | min -15.6 V; typ -15 V; max -14.4 V | L7915C, TJ = 25 °C, VI = -23 V, IO = 500 mA | p. 10, Table 9 (L7915C); ST lists Min -14.4 / Max -15.6 V |
| iout | max 1.5 A | with adequate heat sinking | p. 1, Features (output current up to 1.5 A) |
| vdo | typ 1.4 V | L7905C, IO = 1 A, TJ = 25 °C, ΔVO = 100 mV | p. 6/7, Table 4, Vd |
| vdo | typ 1.1 V | L7912C and L7915C, IO = 1 A, TJ = 25 °C, ΔVO = 100 mV | p. 9, 10, Tables 7 and 9, Vd |
| rth_ja | max 50 °C/W | TO-220 | p. 4, Table 2, RthJA |
| rth_jc | max 5 °C/W | TO-220 | p. 4, Table 2 Thermal data, RthJC |

Notes, choices and open points:
- Negative rails: ST prints output voltage Min -4.8 V / Max -5.2 V (Min is the smaller magnitude). Stored in numeric order (min = -5.2 V, max = -4.8 V) because the loader needs min <= typ <= max in SI; the display reads '-5.2 ... -4.8 V'. Same for 12 V and 15 V. vin_max is stored as '-35 V' in max (sign is the information).
- Item has pins only; series specs for the C types L7905C, L7912C, L7915C; the sheet also lists AC types and L7908C.
- Used ST DS0428 Rev 24 (January 2019); the item source and this record now cite it (earlier: DocID2149 Rev 22). Values agree.
- The item notes say TI: -25 V for the LM7905; not checked here (TI sheet not read in this pass).
