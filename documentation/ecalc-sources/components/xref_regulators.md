# xref_regulators — Replacement types: voltage regulators / Ersatztypen: Spannungsregler

Kind: derived from catalog data (no new measurements): every number restates a key datum of the pinout page named in the Rows table; the comparison itself is by the authors
Guide-value note needed: yes (ratings of different parts are stated under different conditions; always check the data sheet of the actual part)

## Columns
| id | meaning (en) | Bedeutung (de) | unit | numeric? |
|---|---|---|---|---|
| part | Part | Bauteil | – | no (text) |
| type | Kind | Art | – | no (text) |
| package | Case | Gehäuse | – | no (text) |
| pins | Pins, left to right | Pins, von links nach rechts | – | no (text) |
| vmax | Max. input voltage (VIN) | Max. Eingangsspannung (VIN) | V | yes (dim voltage) |
| imax | Max. output current (IOUT) | Max. Ausgangsstrom (IOUT) | A | yes (dim current) |
| vout | Output voltage VOUT (typ.; range: min.) | Ausgangsspannung VOUT (typ.; Bereich: min.) | V | yes (dim voltage) |
| vout_max | Range up to (VOUT max.) | Bereich bis (VOUT max.) | V | yes (dim voltage) |
| vdo | Dropout or min. differential (max., else typ.) | Dropout bzw. Mindestdifferenz (max., sonst typ.) | V | yes (dim voltage) |
| vdo_at | Test current of the dropout (IOUT) | Messstrom des Dropouts (IOUT) | – | no (text) |
| iq | Quiescent current IQ (max., else typ.) | Ruhestrom IQ (max., sonst typ.) | A | yes (dim current) |
| substitutes | Substitutes (own comparison) | Ersatztypen (eigener Vergleich) | – | no (text) |
| remark | Remark | Hinweis | – | no (text) |

## How the cells are derived
Each row is one part (a pinout item, or one variant of an item). `vmax`, `imax` and `ptot` are the first spec of the parameters vceo | vds | vrrm | vin_max | vdrm (voltage), ic | id | if_av | if_dc | it_rms | iout (current) and ptot (power) of the part's effective specs (variant specs merged over the item specs), value = max, else typ, else min; where the page lists a parameter under several conditions the first listed one counts (for example Ptot of the SOT-23 transistors on FR-5, not on alumina). `pins` are the pin names in the order of the drawing list of the page (`shape.pins`), the pin `case` of the TO-3 written as `case`; `package` is the case named in the item name.
`vmax` is the first vin_max spec, `imax` the first iout spec (max, else typ, else min; negative values stay negative and only their magnitude is compared); `vout` is the typical value of the first vout spec, or its minimum when the spec has no typical value (adjustable range, selectable versions) and `vout_max` then its maximum; `vdo` is the first vdo spec (max, else typ) with `vdo_at` its test current from the condition (empty where the condition names none, as for the adjustable types, whose cell is a recommended minimum differential); `iq` the first iq spec (max, else typ). Pin names are shortened (INPUT, VIN, IN to IN; OUTPUT, VOUT to OUT; GROUND, COMMON to GND; ADJUST, ADJUSTMENT to ADJ; FEEDBACK to FB). The type labels are editorial and follow the type text of the page; MCP1700 and AP2112K are labelled Fixed because their pages do not state a polarity. For the L78xx the row shows the first listed version (5 V); the page also covers 12 V and 15 V.

## Substitutes
Generated from the columns, then ordered by closeness of the ratings; the other-package pairs and the first entries of pins differ are curated. Vocabulary (fixed, en / de): pin-compatible / pinkompatibel = same case, same pin order, same polarity or class, every rating (vmax, imax, ptot) at least as high where both are known; pins differ / andere Pinfolge = same case and class but another pin order, both orders named; other package / anderes Gehäuse = other case (curated pairs, vmax and imax at least as high), case and pin order named; lower rating / geringerer Grenzwert = same case and pin order with at least one rating lower, none below 40 %, the lower value named. At most two pin-compatible parts, two pin-differ parts, one other-package part and one lower-rating part per row. Only parts that are rows of the same table are named. For transistors a part with more than three times the voltage rating is not listed as pin-compatible.

## Rows
| part | pinout item | variant | pins | substitutes (en) |
|---|---|---|---|---|
| L78xx | l78xx | – | IN-GND-OUT | LM2940-5.0 – lower rating (1 A instead of 1.5 A) |
| L79xx / LM79xx | l79xx | – | GND-IN-OUT | – |
| L78L05 | l78l05 | – | OUT-GND-IN | L78xx – other package (TO-220, IN-GND-OUT) |
| LM317 | lm317 | – | ADJ-OUT-IN | LM338 – pin-compatible |
| LM317L | lm317l | – | ADJ-OUT-IN | LM317 – other package (TO-220, ADJ-OUT-IN) |
| LM338 | lm338 | – | ADJ-OUT-IN | – |
| LM337 | lm337 | – | ADJ-IN-OUT | – |
| LM1117 | lm1117 | – | ADJ/GND-OUT-IN | – |
| AMS1117-3.3 | ams1117 | ams1117_33 | ADJ/GND-OUT-IN-OUT | – |
| AMS1117-5.0 | ams1117 | ams1117_50 | ADJ/GND-OUT-IN-OUT | – |
| AMS1117 (adjustable) | ams1117 | ams1117_adj | ADJ/GND-OUT-IN-OUT | – |
| LM2940-5.0 | lm2940 | lm2940_5 | IN-GND-OUT | – |
| LM2940-8.0 | lm2940 | lm2940_8 | IN-GND-OUT | – |
| LM2940-12 | lm2940 | lm2940_12 | IN-GND-OUT | – |
| LM2940-15 | lm2940 | lm2940_15 | IN-GND-OUT | – |
| MCP1700 (SOT-23) | mcp1700 | – | GND-OUT-IN | MCP1700 (TO-92) – other package (TO-92, GND-IN-OUT) |
| MCP1700 (TO-92) | mcp1700_to92 | – | GND-IN-OUT | MCP1700 (SOT-23) – other package (SOT-23, GND-OUT-IN) |
| AP2112K | ap2112k | – | IN-GND-EN-NC-OUT | – |
| LM2576 | lm2576 | lm2576 | IN-OUT-GND-FB-ON/OFF | LM2596 – pin-compatible |
| LM2596 | lm2596 | – | IN-OUT-GND-FB-ON/OFF | LM2576 – pin-compatible |

## Sources
1. Pinout item `l78xx` (L78xx (TO-220)), record `documentation/ecalc-sources/pinouts/discretes/l78xx.md`, maker documents: STMicroelectronics L78 datasheet DS0422 Rev 38 (February 2025), Figure 2 Pin connections (top view); earlier revisions DocID2143 Rev 34 (November 2016) and L78xx datasheet Rev 19 (March 2008)
2. Pinout item `l79xx` (L79xx / LM79xx (TO-220)), record `documentation/ecalc-sources/pinouts/discretes/l79xx.md`, maker documents: STMicroelectronics L79 datasheet DS0428 Rev 24 (January 2019; Rev 22 of June 2014 read earlier), Figure 2 Pin connections (top view); Texas Instruments LM79XX datasheet SNOSBQ7C (May 2013), Figure 1 TO-220 Package Front View; cross-checked against onsemi MC7900/D Rev. 21 (October 2021), page 1
3. Pinout item `l78l05` (L78L05 (TO-92)), record `documentation/ecalc-sources/pinouts/discretes/l78l05.md`, maker documents: ST DS0424 Rev 30 (August 2024) Figure 2 (pin connections, bottom view for TO-92) and Tables 1, 2 and 4 (L78L05C); Texas Instruments UA78L SLVS010X (June 2023) Figure 5-2 and Table 5-1; onsemi MC78L00A/D Rev. 21 (July 2025) page 1
4. Pinout item `lm317` (LM317 (TO-220)), record `documentation/ecalc-sources/pinouts/discretes/lm317.md`, maker documents: Texas Instruments LM317 datasheet SLVS044Z (April 2025), section 5, Figure 5-2 and table Pin Functions
5. Pinout item `lm317l` (LM317L (TO-92)), record `documentation/ecalc-sources/pinouts/discretes/lm317l.md`, maker documents: ST LM217L/LM317L DocID2168 Rev 7 (September 2015), section 2, Figure 2 (pin connections, bottom view for TO-92); Texas Instruments LM317L datasheet SLCS144G (August 2026), section 4, LP package figure and Table 4-1
6. Pinout item `lm338` (LM338 (TO-220)), record `documentation/ecalc-sources/pinouts/discretes/lm338.md`, maker documents: Texas Instruments LM138, LM338 datasheet SNVS771D (May 2025), section 4, Figure 4-2 (NDE package, TO-220, front view) and Table 4-1; sections 5.1 to 5.5
7. Pinout item `lm337` (LM337 (TO-220)), record `documentation/ecalc-sources/pinouts/discretes/lm337.md`, maker documents: Texas Instruments LM237, LM337 datasheet SLVS047L (January 2015), section 6, figure LM337 KCS (TO-220) package (top view) and table Pin Functions; cross-checked against onsemi LM337/D Rev. 11 (October 2021), page 1
8. Pinout item `lm1117` (LM1117 (TO-220)), record `documentation/ecalc-sources/pinouts/discretes/lm1117.md`, maker documents: Texas Instruments LM1117 datasheet SNOS412Q (January 2023), section 6, Figure 6-2 (NDE package, TO-220) and Table 6-1 Pin Functions
9. Pinout item `ams1117` (AMS1117 (SOT-223)), record `documentation/ecalc-sources/pinouts/discretes/ams1117.md`, maker documents: Advanced Monolithic Systems AMS1117 datasheet (undated, 9 pages), page 1 (Pin Connections, SOT-223 Top View; ordering information), page 2 (absolute maximum ratings, output voltage) and page 3 (dropout, current limit, quiescent current, thermal resistance)
10. Pinout item `lm2940` (LM2940 (TO-220)), record `documentation/ecalc-sources/pinouts/discretes/lm2940.md`, maker documents: Texas Instruments LM2940-N, LM2940C datasheet SNVS769J (December 2014), section 5, NDE package figure (TO-220, front view) and Pin Functions table; sections 6.1 to 6.7
11. Pinout item `mcp1700` (MCP1700 (SOT-23)), record `documentation/ecalc-sources/pinouts/discretes/mcp1700.md`, maker documents: Microchip MCP1700 datasheet DS20001826E (2018), page 1 (package types: 3-Pin SOT-23) and Table 3-1 pin function table, page 11; section 1.0 (page 3)
12. Pinout item `mcp1700_to92` (MCP1700 (TO-92)), record `documentation/ecalc-sources/pinouts/discretes/mcp1700_to92.md`, maker documents: Microchip MCP1700 datasheet DS20001826E (2018), page 1 (package types: 3-Pin TO-92) and Table 3-1 pin function table, page 11; section 1.0 (page 3) and page 5 (TO-92 thermal resistance)
13. Pinout item `ap2112k` (AP2112K (SOT-23-5)), record `documentation/ecalc-sources/pinouts/discretes/ap2112k.md`, maker documents: Diodes Incorporated AP2112 datasheet DS39724 Rev. 2-2 (June 2017), page 1 (pin assignments, SOT25 top view), page 2 (pin descriptions), pages 3 and 8 (ratings, AP2112-3.3 electrical characteristics)
14. Pinout item `lm2576` (LM2576 (TO-220-5)), record `documentation/ecalc-sources/pinouts/discretes/lm2576.md`, maker documents: Texas Instruments LM2576, LM2576HV datasheet SNVS107G (March 2023), section 5, Figure 5-1 (KC package, 5-pin TO-220, top view) and Table 5-1 Pin Functions; sections 6.1 to 6.10
15. Pinout item `lm2596` (LM2596 (TO-220-5)), record `documentation/ecalc-sources/pinouts/discretes/lm2596.md`, maker documents: Texas Instruments LM2596 datasheet SNVS124G (March 2023), section 6, Figure 6-1 (5-pin TO-220 NDH package, top view) and Table 6-1 Pin Functions; cross-checked against onsemi LM2596/D Rev. 2 (November 2026), page 1 and Pin Function Description

## Choices and omissions
Not in the table: the XL4015 and MT3608 modules' chips (no pin or rating comparison with linear regulators), TL431 (shunt reference), TP4056 (charger), and the L78xx / L79xx versions other than the first listed one (their rows would need variants on the pinout page). The LM2940 versions 9.0 and 10 are left out to keep the table short.
