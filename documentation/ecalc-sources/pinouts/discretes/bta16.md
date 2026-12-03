# bta16 — BTA16 triac (TO-220, insulated tab) / BTA16 Triac (TO-220, isolierte Fahne)

Kind: authoritative maker document (ST)
Pins: 3; types: signal 3

## View
Shape `to`, package `to220`: label side towards the viewer, leads pointing down, positions `1`, `2`, `3` from the left. Basis: DS2114 page 1, the isometric pictures `TO-220AB` and `TO-220AB Ins.`: the marked face towards the viewer, tab at the top left labelled A2 on the non-insulated package, leads pointing down and labelled A1, A2, G from the left. The sheet prints no pin numbers; the numbers are positions. I rendered page 1 and looked at it.

## Sources
1. STMicroelectronics, T1610, T1635, T1650, BTA16, BTB16 Snubberless, logic level and standard 16 A Triacs, datasheet DS2114 Rev 11, May 2018. https://www.st.com/resource/en/datasheet/bta16.pdf - page 1 (pictures, product summary), page 2 (Table 1 absolute maximum ratings, Table 3), page 3 (Table 4), page 13 (ordering information scheme), accessed 2026-12.

## Cross-check
One maker document. Pin order A1, A2, G agrees with the WeEn BT136/BT137/BT138 sheets (T1, T2, G from the left) read for this batch, but those are different parts.

## Choices
- Variants: the 600 and 800 V parts with suffix B (standard) and CW (Snubberless); C, SW and BW are in the sheet but not drawn here.
- it_rms is given for the insulated package (TC = 86 °C), because the BTA16 is the insulated one; the non-insulated BTB16 is not covered.
- igt: B has 50 mA (quadrants I-II-III) and 100 mA (IV); CW has 35 mA (I-II-III only, three quadrants); the typical values are not given. ih is a maximum, as printed.
- vgt max 1.3 V holds for all quadrants (Tables 3 and 4); stored once at item level.

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | A1 | Main terminal A1 (MT1), the reference for the gate | Hauptanschluss A1 (MT1), Bezug für das Gate | signal |
| 2 | A2 | Main terminal A2 (MT2); the tab of the insulated BTA is not connected to it | Hauptanschluss A2 (MT2); die Fahne des isolierten BTA ist nicht damit verbunden | signal |
| 3 | G | Gate | Gate | signal |

Variants (same pins, other key data): bta16_600b, bta16_800b, bta16_600cw, bta16_800cw.

## Specs
Values as written in the YAML (limits are maxima; PNP values are magnitudes). Dictionary: `specparams.yaml`.

### Variant `bta16_600b`

| Param | Value | Condition | Page / table |
| --- | --- | --- | --- |
| Type | Four-quadrant triac, standard gate (B) |  | ST BTA16 / BTB16 / T1610 / T1635 / T1650 DS2114 Rev 11 (May 2018), page 1, Product summary; Table 3 |
| V_DRM | max. 600 V |  | ST BTA16 / BTB16 / T1610 / T1635 / T1650 DS2114 Rev 11 (May 2018), page 1, Product summary (VDRM/VRRM 600, 800 V) and page 13, ordering scheme |
| I_T(RMS) | max. 16 A | full sine wave, TO-220AB insulated, Tc = 86 °C | ST BTA16 / BTB16 / T1610 / T1635 / T1650 DS2114 Rev 11 (May 2018), page 2, Table 1 Absolute maximum ratings |
| I_TSM | max. 160 A | full cycle, F = 50 Hz, tp = 20 ms, Tj initial = 25 °C | ST BTA16 / BTB16 / T1610 / T1635 / T1650 DS2114 Rev 11 (May 2018), page 2, Table 1 Absolute maximum ratings |
| T_j | max. 125 °C | operating range -40 to +125 °C | ST BTA16 / BTB16 / T1610 / T1635 / T1650 DS2114 Rev 11 (May 2018), page 2, Table 1 Absolute maximum ratings |
| I_GT | max. 50 mA | VD = 12 V, RL = 33 Ω, quadrants I-II-III | ST BTA16 / BTB16 / T1610 / T1635 / T1650 DS2114 Rev 11 (May 2018), page 2, Table 3 (standard, 4 quadrants), column B |
| I_GT | max. 100 mA | VD = 12 V, RL = 33 Ω, quadrant IV | ST BTA16 / BTB16 / T1610 / T1635 / T1650 DS2114 Rev 11 (May 2018), page 2, Table 3 (standard, 4 quadrants), column B |
| V_GT | max. 1.3 V | VD = 12 V, all quadrants | ST BTA16 / BTB16 / T1610 / T1635 / T1650 DS2114 Rev 11 (May 2018), page 2, Table 3 / page 3, Table 4 |
| I_H | max. 50 mA | IT = 500 mA | ST BTA16 / BTB16 / T1610 / T1635 / T1650 DS2114 Rev 11 (May 2018), page 2, Table 3, column B |

### Variant `bta16_800b`

| Param | Value | Condition | Page / table |
| --- | --- | --- | --- |
| Type | Four-quadrant triac, standard gate (B) |  | ST BTA16 / BTB16 / T1610 / T1635 / T1650 DS2114 Rev 11 (May 2018), page 1, Product summary; Table 3 |
| V_DRM | max. 800 V |  | ST BTA16 / BTB16 / T1610 / T1635 / T1650 DS2114 Rev 11 (May 2018), page 1, Product summary (VDRM/VRRM 600, 800 V) and page 13, ordering scheme |
| I_T(RMS) | max. 16 A | full sine wave, TO-220AB insulated, Tc = 86 °C | ST BTA16 / BTB16 / T1610 / T1635 / T1650 DS2114 Rev 11 (May 2018), page 2, Table 1 Absolute maximum ratings |
| I_TSM | max. 160 A | full cycle, F = 50 Hz, tp = 20 ms, Tj initial = 25 °C | ST BTA16 / BTB16 / T1610 / T1635 / T1650 DS2114 Rev 11 (May 2018), page 2, Table 1 Absolute maximum ratings |
| T_j | max. 125 °C | operating range -40 to +125 °C | ST BTA16 / BTB16 / T1610 / T1635 / T1650 DS2114 Rev 11 (May 2018), page 2, Table 1 Absolute maximum ratings |
| I_GT | max. 50 mA | VD = 12 V, RL = 33 Ω, quadrants I-II-III | ST BTA16 / BTB16 / T1610 / T1635 / T1650 DS2114 Rev 11 (May 2018), page 2, Table 3 (standard, 4 quadrants), column B |
| I_GT | max. 100 mA | VD = 12 V, RL = 33 Ω, quadrant IV | ST BTA16 / BTB16 / T1610 / T1635 / T1650 DS2114 Rev 11 (May 2018), page 2, Table 3 (standard, 4 quadrants), column B |
| V_GT | max. 1.3 V | VD = 12 V, all quadrants | ST BTA16 / BTB16 / T1610 / T1635 / T1650 DS2114 Rev 11 (May 2018), page 2, Table 3 / page 3, Table 4 |
| I_H | max. 50 mA | IT = 500 mA | ST BTA16 / BTB16 / T1610 / T1635 / T1650 DS2114 Rev 11 (May 2018), page 2, Table 3, column B |

### Variant `bta16_600cw`

| Param | Value | Condition | Page / table |
| --- | --- | --- | --- |
| Type | Three-quadrant Snubberless triac, 35 mA gate (CW) |  | ST BTA16 / BTB16 / T1610 / T1635 / T1650 DS2114 Rev 11 (May 2018), page 1, Product summary; Table 4 |
| V_DRM | max. 600 V |  | ST BTA16 / BTB16 / T1610 / T1635 / T1650 DS2114 Rev 11 (May 2018), page 1, Product summary (VDRM/VRRM 600, 800 V) and page 13, ordering scheme |
| I_T(RMS) | max. 16 A | full sine wave, TO-220AB insulated, Tc = 86 °C | ST BTA16 / BTB16 / T1610 / T1635 / T1650 DS2114 Rev 11 (May 2018), page 2, Table 1 Absolute maximum ratings |
| I_TSM | max. 160 A | full cycle, F = 50 Hz, tp = 20 ms, Tj initial = 25 °C | ST BTA16 / BTB16 / T1610 / T1635 / T1650 DS2114 Rev 11 (May 2018), page 2, Table 1 Absolute maximum ratings |
| T_j | max. 125 °C | operating range -40 to +125 °C | ST BTA16 / BTB16 / T1610 / T1635 / T1650 DS2114 Rev 11 (May 2018), page 2, Table 1 Absolute maximum ratings |
| I_GT | max. 35 mA | VD = 12 V, RL = 30 Ω, quadrants I-II-III | ST BTA16 / BTB16 / T1610 / T1635 / T1650 DS2114 Rev 11 (May 2018), page 3, Table 4 (Snubberless, 3 quadrants), column BTA16-CW |
| V_GT | max. 1.3 V | VD = 12 V, all quadrants | ST BTA16 / BTB16 / T1610 / T1635 / T1650 DS2114 Rev 11 (May 2018), page 2, Table 3 / page 3, Table 4 |
| I_H | max. 35 mA | IT = 500 mA | ST BTA16 / BTB16 / T1610 / T1635 / T1650 DS2114 Rev 11 (May 2018), page 3, Table 4, column BTA16-CW |

### Variant `bta16_800cw`

| Param | Value | Condition | Page / table |
| --- | --- | --- | --- |
| Type | Three-quadrant Snubberless triac, 35 mA gate (CW) |  | ST BTA16 / BTB16 / T1610 / T1635 / T1650 DS2114 Rev 11 (May 2018), page 1, Product summary; Table 4 |
| V_DRM | max. 800 V |  | ST BTA16 / BTB16 / T1610 / T1635 / T1650 DS2114 Rev 11 (May 2018), page 1, Product summary (VDRM/VRRM 600, 800 V) and page 13, ordering scheme |
| I_T(RMS) | max. 16 A | full sine wave, TO-220AB insulated, Tc = 86 °C | ST BTA16 / BTB16 / T1610 / T1635 / T1650 DS2114 Rev 11 (May 2018), page 2, Table 1 Absolute maximum ratings |
| I_TSM | max. 160 A | full cycle, F = 50 Hz, tp = 20 ms, Tj initial = 25 °C | ST BTA16 / BTB16 / T1610 / T1635 / T1650 DS2114 Rev 11 (May 2018), page 2, Table 1 Absolute maximum ratings |
| T_j | max. 125 °C | operating range -40 to +125 °C | ST BTA16 / BTB16 / T1610 / T1635 / T1650 DS2114 Rev 11 (May 2018), page 2, Table 1 Absolute maximum ratings |
| I_GT | max. 35 mA | VD = 12 V, RL = 30 Ω, quadrants I-II-III | ST BTA16 / BTB16 / T1610 / T1635 / T1650 DS2114 Rev 11 (May 2018), page 3, Table 4 (Snubberless, 3 quadrants), column BTA16-CW |
| V_GT | max. 1.3 V | VD = 12 V, all quadrants | ST BTA16 / BTB16 / T1610 / T1635 / T1650 DS2114 Rev 11 (May 2018), page 2, Table 3 / page 3, Table 4 |
| I_H | max. 35 mA | IT = 500 mA | ST BTA16 / BTB16 / T1610 / T1635 / T1650 DS2114 Rev 11 (May 2018), page 3, Table 4, column BTA16-CW |

## UNVERIFIED
- Pin numbers 1, 2, 3 are the page's positions; the maker sheet labels A1, A2, G only.
