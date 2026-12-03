# opto_6n137 — 6N137 high-speed optocoupler (DIP-8) / 6N137 Hochgeschwindigkeits-Optokoppler (DIP-8)

Kind: authoritative maker document (Vishay); one maker read
Pins: 8; types: power 1, ground 1, signal 4, nc 2

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | `NC` | Not connected | Nicht angeschlossen | nc |
| 2 | `A` | LED anode (input +) | LED-Anode (Eingang +) | signal |
| 3 | `C` | LED cathode (input −) | LED-Kathode (Eingang −) | signal |
| 4 | `NC` | Not connected | Nicht angeschlossen | nc |
| 5 | `GND` | Output side ground | Masse der Ausgangsseite | ground |
| 6 | `VO` | Output, open drain, inverting: LED on = low | Ausgang, Open-Drain, invertierend: LED an = low | signal |
| 7 | `VE` | Enable input: high or open = output active, low = output forced high | Enable-Eingang: high oder offen = Ausgang aktiv, low = Ausgang auf high gezwungen | signal |
| 8 | `VCC` | Output side supply, 4.5 V to 5.5 V | Versorgung der Ausgangsseite, 4,5 V bis 5,5 V | power |

Pin notes in the catalog:
- 6 `VO`: "Needs a pull-up resistor to VCC, 330 Ω to 4 kΩ." / "Braucht einen Pull-up-Widerstand nach VCC, 330 Ω bis 4 kΩ."
- 7 `VE`: "Left open it counts as enabled (truth table, ENABLE NC)." / "Offen gilt er als aktiviert (Wahrheitstabelle, ENABLE NC)."

## View
Shape `dip`, 8 pins: seen from above, notch at the top, pin 1 at the top left. Basis: the single-channel pin figure on page 1 (drawn with 1 NC, 2 A, 3 C, 4 NC down the left and 8 VCC, 7 VE, 6 VO, 5 GND down the right, i.e. 5 at the bottom right and 8 at the top right, which is the standard DIP order). PDF page 1 was rendered to an image (Windows.Data.Pdf) and looked at; the tables were read from the text layer (pdftotext -layout and -raw, the latter for page 2).

## Sources
1. Vishay Semiconductors, "6N137, VO2601, VO2611 High Speed Optocoupler, 10 MBd", document number 84732, Rev. 2.3, 23-Apr-2024 (earlier read: Rev. 2.2, 15-Mar-2023, which also covered the dual-channel VO2630, VO2631, VO4661). Page 1 (pin figure, description), page 2 (absolute maximum ratings), page 3 (recommended operating conditions, truth table, electrical characteristics), page 5 (safety and insulation ratings: VISO 5000 VRMS, VIORM 630 Vpeak). https://www.vishay.com/docs/84732/6n137_vo2601_vo2611.pdf, accessed 2026-12. The old URL .../84732/6n137.pdf returns 404 now.

## Cross-check
Only one maker document was read. onsemi's and Broadcom's 6N137 datasheets could not be fetched (onsemi's server returned an HTML page for every address tried, Broadcom's document address returned HTML). The 6N137 pinout (NC, anode, cathode, NC, GND, VO, VE, VCC) is the long-standing one for the type, but that was not confirmed here against a second document.

## Choices
- Names as in Vishay's figure: NC, A, C, NC, GND, VO, VE, VCC.
- Types: VCC `power`, GND `ground`, A, C, VO, VE `signal`, pins 1 and 4 `nc` (printed NC). A and C are `signal` as the LED pins of the `pc817` item.
- The enable behaviour is the sheet's truth table (positive logic): LED on and ENABLE high gives low, LED off gives high, ENABLE low gives high, ENABLE open behaves like high.
- The open-drain remark is Vishay's description; the sheet itself contrasts it with an open collector Schottky-clamped stage, which other makers use. The 330 Ω to 4 kΩ and 4.5 V to 5.5 V figures are the recommended operating conditions.
- Left out: the dual-channel parts and the VDE option details.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| 1 | `NC` | nc | Vishay 84732 Rev. 2.3, page 1 pin figure 'Single channel' (6N137, VO2601, VO2611): pin 1 NC |
| 2 | `A` | signal | Vishay 84732 Rev. 2.3, page 1 pin figure 'Single channel' (6N137, VO2601, VO2611): pin 2 A |
| 3 | `C` | signal | Vishay 84732 Rev. 2.3, page 1 pin figure 'Single channel' (6N137, VO2601, VO2611): pin 3 C |
| 4 | `NC` | nc | Vishay 84732 Rev. 2.3, page 1 pin figure 'Single channel' (6N137, VO2601, VO2611): pin 4 NC |
| 5 | `GND` | ground | Vishay 84732 Rev. 2.3, page 1 pin figure 'Single channel' (6N137, VO2601, VO2611): pin 5 GND; description: 0.1 µF bypass between pin 5 and 8 |
| 6 | `VO` | signal | Vishay 84732 Rev. 2.3, page 1 pin figure 'Single channel' (6N137, VO2601, VO2611): pin 6 VO; truth table page 3; recommended operating conditions RL 330 Ω to 4 kΩ |
| 7 | `VE` | signal | Vishay 84732 Rev. 2.3, page 1 pin figure 'Single channel' (6N137, VO2601, VO2611): pin 7 VE; description: enable function on pin 7; truth table page 3 (LED on: H -> L, L -> H, NC -> L) |
| 8 | `VCC` | power | Vishay 84732 Rev. 2.3, page 1 pin figure 'Single channel' (6N137, VO2601, VO2611): pin 8 VCC; recommended operating conditions page 3, absolute maximum 7 V on page 2 |

UNVERIFIED: a second maker's datasheet (onsemi, Broadcom) was not read; the notes' advice to leave pin 7 open or tie it to VCC follows the truth table and is not a sentence of the sheet.

## Specs

Key data (Kenndaten) for the item's `specs`, added 2026-12. Every value is from the datasheet(s) below; page numbers are PDF/printed pages of that revision. Limits have no typ.

Datasheet used:
- Vishay Semiconductors, 6N137, VO2601, VO2611 High Speed Optocoupler, Single and Dual, 10 MBd, document number 84732 Rev. 2.3 (23-Apr-2024). https://www.vishay.com/docs/84732/6n137_vo2601_vo2611.pdf, accessed 2026-12.

| Param | Value | Condition | Page/table |
| --- | --- | --- | --- |
| type | High-speed logic-gate optocoupler, 10 MBd, single channel |  | p. 1, title |
| vr | max 5 V | LED reverse voltage | p. 2, ABSOLUTE MAXIMUM RATINGS, VR |
| if_dc | max 20 mA | input forward current IF of the LED | p. 2, ABSOLUTE MAXIMUM RATINGS, IF |
| vcc_max | max 7 V |  | p. 2, ABSOLUTE MAXIMUM RATINGS, VCC |
| viso | max 5000 V | rms, according to UL1577, t = 1 min | p. 5, SAFETY AND INSULATION RATINGS, VISO |
| tstg | min -55 °C; max 125 °C |  | p. 2, ABSOLUTE MAXIMUM RATINGS, Tstg |
| vsupply | min 4.5 V; max 5.5 V | recommended operating | p. 3, RECOMMENDED OPERATING CONDITIONS, VCC |
| icc | typ 3.5 mA; max 5 mA | low level (LED on), IF = 10 mA, VCC = 5.5 V, VE = 0.5 V | p. 3, ELECTRICAL CHARACTERISTICS, ICCL |
| icc | typ 3.7 mA; max 5 mA | high level (LED off), IF = 0 mA, VCC = 5.5 V, VE = 0.5 V | p. 3, ELECTRICAL CHARACTERISTICS, ICCH |
| iout | max 50 mA | output current IO (absolute maximum) | p. 2, ABSOLUTE MAXIMUM RATINGS, IO |
| vf | typ 1.38 V; max 1.7 V | LED, IF = 10 mA | p. 3, ELECTRICAL CHARACTERISTICS, VF |
| tpd | typ 50 ns; max 90 ns | low-to-high output, RL = 350 Ω, CL = 15 pF, IF = 7.5 mA, VCC = 5 V, Tamb = 25 °C (max 100 ns over temperature) | p. 4, SWITCHING CHARACTERISTICS, tPLH |
| tpd | typ 40 ns; max 90 ns | high-to-low output, RL = 350 Ω, CL = 15 pF, IF = 7.5 mA, VCC = 5 V, Tamb = 25 °C (max 100 ns over temperature) | p. 4, SWITCHING CHARACTERISTICS, tPHL |
| top | min -40 °C; max 100 °C |  | p. 2, ABSOLUTE MAXIMUM RATINGS, Tamb |

Further datasheet values without a dictionary param (not in the YAML):

| Quantity | Value | Condition | Page/table |
| --- | --- | --- | --- |
| tPLH propagation delay to high | min 25 ns, typ 50 ns, max 90 ns (100 ns over temp.) | RL = 350 Ω, CL = 15 pF, Tamb = 25 °C | p. 4 |
| tPHL propagation delay to low | min 25 ns, typ 40 ns, max 90 ns (100 ns over temp.) | RL = 350 Ω, CL = 15 pF, Tamb = 25 °C | p. 4 |
| tr / tf | typ 23 ns / 10 ns | RL = 350 Ω, CL = 15 pF | p. 4 |
| VOL low level output voltage | typ 0.20 V, max 0.60 V | VCC = 5.5 V, VE = 2 V, IF = 5 mA, IOL = 13 mA | p. 3 |
| IOH high level output current | typ 1 µA, max 10 µA | VCC = 5.5 V, VE = 2 V, VO = 5.5 V, IF = 250 µA | p. 3 |
| ITH input threshold current | typ 2 mA, max 5 mA | VE = 2 V, VO = 0.6 V, IOL = 13 mA | p. 3 |
| VIORM max repetitive peak isolation voltage | 630 Vpeak | DIN EN 60747-5-5 | p. 5 |
| Recommended LED current IFH | 5 mA to 15 mA |  | p. 3 |

Notes, choices and open points:
- Resolved: the item text and this record were updated to Rev. 2.3 (23-Apr-2024): VISO 5000 VRMS (UL1577, 1 min), VIORM 630 Vpeak, VIOTM 6000 Vpeak; Rev. 2.2 (15-Mar-2023) had been read as 5300 Vrms and 890 V peak.
- No ctr or vceo (logic-output part). Closest data: output VO max 7 V (abs. max), VOL typ 0.20 V / max 0.60 V at IOL = 13 mA, IOH max 10 µA.
- Propagation delay tPLH 25 min / 50 typ / 90 max ns (Tamb = 25 C; 100 ns max over temperature), tPHL 25 / 40 / 90 ns, tr 23 ns, tf 10 ns (RL = 350 Ω, CL = 15 pF, p. 4): tpd is stored as specs (the two propagation delays).
- Data rate 10 MBd is in the sheet title only (no Bd parameter).
