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
1. Vishay Semiconductors, "6N137, VO2601, VO2611, VO2630, VO2631, VO4661 High Speed Optocoupler, Single and Dual, 10 MBd", document number 84732, Rev. 2.2, 15-Mar-2023. Page 1 (pin figures, description), page 2 (truth table, absolute maximum ratings), page 3 (recommended operating conditions, electrical characteristics), safety and insulation ratings (VISO 5300 VRMS, VIORM 890 Vpeak). https://www.vishay.com/docs/84732/6n137.pdf — accessed 2026-11-29.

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
| 1 | `NC` | nc | Vishay 84732 Rev. 2.2, page 1 pin figure 'Single channel' (6N137, VO2601, VO2611): pin 1 NC |
| 2 | `A` | signal | Vishay 84732 Rev. 2.2, page 1 pin figure 'Single channel' (6N137, VO2601, VO2611): pin 2 A |
| 3 | `C` | signal | Vishay 84732 Rev. 2.2, page 1 pin figure 'Single channel' (6N137, VO2601, VO2611): pin 3 C |
| 4 | `NC` | nc | Vishay 84732 Rev. 2.2, page 1 pin figure 'Single channel' (6N137, VO2601, VO2611): pin 4 NC |
| 5 | `GND` | ground | Vishay 84732 Rev. 2.2, page 1 pin figure 'Single channel' (6N137, VO2601, VO2611): pin 5 GND; description: 0.1 µF bypass between pin 5 and 8 |
| 6 | `VO` | signal | Vishay 84732 Rev. 2.2, page 1 pin figure 'Single channel' (6N137, VO2601, VO2611): pin 6 VO; truth table page 2; recommended operating conditions RL 330 Ω to 4 kΩ |
| 7 | `VE` | signal | Vishay 84732 Rev. 2.2, page 1 pin figure 'Single channel' (6N137, VO2601, VO2611): pin 7 VE; description: enable function on pin 7; truth table page 2 (LED on: H -> L, L -> H, NC -> L) |
| 8 | `VCC` | power | Vishay 84732 Rev. 2.2, page 1 pin figure 'Single channel' (6N137, VO2601, VO2611): pin 8 VCC; recommended operating conditions page 3, absolute maximum 7 V on page 2 |

UNVERIFIED: a second maker's datasheet (onsemi, Broadcom) was not read; the notes' advice to leave pin 7 open or tie it to VCC follows the truth table and is not a sentence of the sheet.
