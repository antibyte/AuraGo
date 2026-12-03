# opto_4n35 — 4N25 / 4N35 phototransistor optocoupler with base connection (DIP-6) / 4N25 / 4N35 Fototransistor-Optokoppler mit Basisanschluss (DIP-6)

Kind: authoritative maker documents (Vishay, two datasheets of the two families); one maker read
Pins: 6; types: signal 5, nc 1

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | `Anode` | Anode of the infrared LED (input +) | Anode der Infrarot-LED (Eingang +) | signal |
| 2 | `Cathode` | Cathode of the infrared LED (input −) | Kathode der Infrarot-LED (Eingang −) | signal |
| 3 | `NC` | Not connected | Nicht angeschlossen | nc |
| 4 | `Emitter` | Emitter of the output phototransistor | Emitter des Ausgangs-Fototransistors | signal |
| 5 | `Collector` | Collector of the output phototransistor | Kollektor des Ausgangs-Fototransistors | signal |
| 6 | `Base` | Base of the output phototransistor, usually left open | Basis des Ausgangs-Fototransistors, meist offen gelassen | signal |

## View
Shape `dip`, 6 pins: seen from above, notch at the top, pin 1 at the top left. Basis: the pin figure on page 1 of both sheets, drawn with A 1, C 2, NC 3 down the left and B 6, C 5, E 4 down the right (4 at the bottom right), which is the standard DIP order. PDF page 1 of both sheets was rendered to an image (Windows.Data.Pdf) and looked at; the tables were read from the text layer (pdftotext -raw).

## Sources
1. Vishay Semiconductors, "4N35, 4N36, 4N37 Optocoupler, Phototransistor Output, with Base Connection", document number 81181, Rev. 1.2, 07-Jan-10. Page 1 pin figure, order information (CTR > 100 %), absolute maximum ratings (VR 6 V, IF 50 mA, VCEO 70 V, VEBO 7 V, IC 50 mA, VISO 5000 VRMS, creepage and clearance at least 7 mm). https://www.vishay.com/docs/81181/4n35.pdf — accessed 2026-11-29.
2. Vishay Semiconductors, "4N25, 4N26, 4N27, 4N28 Optocoupler, Phototransistor Output, with Base Connection", document number 83725, Rev. 1.8, 07-Jan-10. Page 1 pin figure, order information (CTR > 20 % and > 10 %), absolute maximum ratings (VR 5 V, IF 60 mA, VCEO 70 V). https://www.vishay.com/docs/83725/4n25.pdf — accessed 2026-11-29.

## Cross-check
The two Vishay sheets (two families, two document numbers) draw the identical pin figure: 1 A, 2 C, 3 NC, 4 E, 5 C, 6 B. They differ in the ratings and the CTR classes, which the notes give per family. onsemi's datasheets could not be fetched (HTML page returned), so no second maker was read.

## Choices
- The sheets print the cathode and the collector both as C; the names Anode, Cathode, Emitter, Collector, Base follow the `pc817` item. NC is `nc`.
- Types: all five connected pins are `signal` (LED and transistor terminals, as in `pc817`); there is no supply pin.
- Parts named: 4N25, 4N26, 4N27, 4N28 (sheet 83725) and 4N35, 4N36, 4N37 (sheet 81181), each of which appears in one of the two sheets read.
- The advice on the base (leave open or tie to the emitter with a resistor) is general application practice and not a sentence of the sheets.
- Left out: the SMD options.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| 1 | `Anode` | signal | Vishay 81181 Rev. 1.2 (4N35) and 83725 Rev. 1.8 (4N25) page 1 pin figure: pin 1 A (both sheets) |
| 2 | `Cathode` | signal | Vishay 81181 Rev. 1.2 (4N35) and 83725 Rev. 1.8 (4N25) page 1 pin figure: pin 2 C, drawn at the LED (both sheets) |
| 3 | `NC` | nc | Vishay 81181 Rev. 1.2 (4N35) and 83725 Rev. 1.8 (4N25) page 1 pin figure: pin 3 NC (both sheets) |
| 4 | `Emitter` | signal | Vishay 81181 Rev. 1.2 (4N35) and 83725 Rev. 1.8 (4N25) page 1 pin figure: pin 4 E, drawn at the emitter arrow (both sheets) |
| 5 | `Collector` | signal | Vishay 81181 Rev. 1.2 (4N35) and 83725 Rev. 1.8 (4N25) page 1 pin figure: pin 5 C, drawn at the collector (both sheets) |
| 6 | `Base` | signal | Vishay 81181 Rev. 1.2 (4N35) and 83725 Rev. 1.8 (4N25) page 1 pin figure: pin 6 B (both sheets) |

UNVERIFIED: a second maker's datasheet (onsemi, Lite-On) was not read; the base-resistor advice is not from the sheets.

## Specs

Key data (Kenndaten) for the item's `specs`, added 2026-12. Every value is from the datasheet(s) below; page numbers are PDF/printed pages of that revision. Limits have no typ.

Datasheet used:
- Vishay Semiconductors, 4N35, 4N36, 4N37 Optocoupler, Phototransistor Output, with Base Connection, document number 81181 Rev. 1.2 (07-Jan-10). https://www.vishay.com/docs/81181/4n35.pdf, accessed 2026-12.

| Param | Value | Condition | Page/table |
| --- | --- | --- | --- |
| type | Phototransistor optocoupler with base connection (4N35, 4N36, 4N37) |  | p. 1, title and description |
| vceo | max 70 V | absolute maximum rating of the sheet (JEDEC breakdown test minimum below) | p. 1, ABSOLUTE MAXIMUM RATINGS, VCEO |
| vceo | min 30 V | breakdown voltage BVCEO, IC = 1 mA, test minimum | p. 2, ELECTRICAL CHARACTERISTICS, BVCEO |
| vebo | max 7 V |  | p. 1, ABSOLUTE MAXIMUM RATINGS, VEBO |
| ic | max 50 mA |  | p. 1, ABSOLUTE MAXIMUM RATINGS, IC |
| vr | max 6 V | LED reverse voltage | p. 1, ABSOLUTE MAXIMUM RATINGS, VR |
| if_dc | max 50 mA | continuous forward current IF of the LED | p. 1, ABSOLUTE MAXIMUM RATINGS, IF |
| viso | max 5000 V | isolation test voltage, rms | p. 1, ABSOLUTE MAXIMUM RATINGS, VISO |
| tj | max 100 °C |  | p. 2, ABSOLUTE MAXIMUM RATINGS, Tj |
| tstg | min -55 °C; max 150 °C |  | p. 2, ABSOLUTE MAXIMUM RATINGS, Tstg |
| vf | typ 1.3 V; max 1.5 V | LED, IF = 10 mA | p. 2, ELECTRICAL CHARACTERISTICS, VF |
| ctr | min 100 % | 4N35, 4N36, 4N37, VCE = 10 V, IF = 10 mA | p. 3, CURRENT TRANSFER RATIO |
| ctr | min 40 %; typ 50 % | 4N35, 4N36, 4N37, VCE = 10 V, IF = 10 mA, TA = -55 °C to +100 °C | p. 3, CURRENT TRANSFER RATIO |
| top | min -55 °C; max 100 °C |  | p. 2, ABSOLUTE MAXIMUM RATINGS, Tamb |

Further datasheet values without a dictionary param (not in the YAML):

| Quantity | Value | Condition | Page/table |
| --- | --- | --- | --- |
| ton, toff switching time | typ 10 µs | VCC = 10 V, IC = 2 mA, RL = 100 Ω | p. 3, SWITCHING CHARACTERISTICS |
| ICEO leakage | typ 5 nA, max 50 nA | VCE = 10 V, IF = 0 | p. 2 |

Notes, choices and open points:
- Specs are for the 4N35 family (4N35/4N36/4N37, sheet 81181). The item also covers the 4N25 to 4N28 (sheet 83725), which was NOT read for specs: CTR 20 % (4N25/4N26) and 10 % (4N27/4N28) and IF 60 mA appear only in the item text. No 4N25 values are mixed in.
- Inside the sheet: the absolute maximum VCEO is 70 V (p. 1) while the guaranteed breakdown BVCEO is only 30 V minimum (p. 2, JEDEC value; BVCBO min 70 V). Both are stored with their conditions, and the item notes now say 70 V is a rating, not a guaranteed breakdown voltage.
- VISO 5000 VRMS is called 'isolation test voltage' (p. 1), a type test and not a working voltage (the item already says so).
- Switching time ton, toff typ 10 µs (VCC = 10 V, IC = 2 mA, RL = 100 Ω, p. 3): no dictionary param (record only).
