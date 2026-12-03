# db3 — DB3 and DB4 diac (DO-35) / DB3 und DB4 Diac (DO-35)

Kind: authoritative maker document (ST)
Pins: 2; types: signal 2

## View
Shape `to`, package `do35`, key `none`: side view with the leads horizontal, list [left, right]; the two ends are equivalent. Basis: ST DS2125 page 1, the DO-35 picture (a glass body with leads at both ends, no band) and the description `Functioning as a trigger diode`; the voltage-current curve (Figure 1) is symmetric. Rendered page 1 and looked at it. The sheet names no terminal designations.

## Sources
1. STMicroelectronics, DB3, DB4, SMDB3 Diac, datasheet DS2125 Rev 3, December 2018. https://www.st.com/resource/en/datasheet/db3.pdf - page 1 (picture, product summary), page 2 (Table 1 absolute maximum ratings, Table 2 electrical characteristics), page 3 (Figure 1), accessed 2026-12.

## Cross-check
One maker document. The symmetry of the part (breakover voltage symmetry |VBO1 - VBO2| max 3 V in Table 2) confirms that no lead is special.

## Choices
- Pin names `1` and `2` (the sheet gives no names); both `signal`; key `none` as the plan prescribes for the bidirectional DO-35.
- Variants DB3 and DB4 (same DO-35 case, other VBO); headline DB3. SMDB3 (SOT-23) is left out.
- The dictionary has no breakover-voltage parameter: `vbo` (char section, symbol `V_BO`) is a proposed addition; ir is the leakage at 0.5 x VBO max (10 microamperes for DB3 and DB4).
- VBO min/typ/max at C = 10 nF, applicable to both directions (note 1 of Table 2).

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | 1 | Terminal 1 (either end; the diac has no polarity) | Anschluss 1 (beide Enden gleichwertig; der Diac hat keine Polarität) | signal |
| 2 | 2 | Terminal 2 (either end) | Anschluss 2 (beide Enden gleichwertig) | signal |

Variants (same pins, other key data): db3, db4.

## Specs
Values as written in the YAML (limits are maxima; PNP values are magnitudes). Dictionary: `specparams.yaml`.

### Variant `db3`

| Param | Value | Condition | Page / table |
| --- | --- | --- | --- |
| Type | Diac (bidirectional trigger diode) |  | ST DB3, DB4, SMDB3 DS2125 Rev 3 (December 2018), page 1, Description |
| T_j | max. 125 °C | operating range -40 to +125 °C | ST DB3, DB4, SMDB3 DS2125 Rev 3 (December 2018), page 2, Table 1 Absolute maximum ratings |
| T_stg | -40 °C ... 125 °C |  | ST DB3, DB4, SMDB3 DS2125 Rev 3 (December 2018), page 2, Table 1 Absolute maximum ratings |
| I_R | max. 10 µA | VR = 0.5 x VBO max | ST DB3, DB4, SMDB3 DS2125 Rev 3 (December 2018), page 2, Table 2 Electrical characteristics |
| V_BO | 28 V ... 36 V; typ. 32 V | C = 10 nF, both directions | ST DB3, DB4, SMDB3 DS2125 Rev 3 (December 2018), page 2, Table 2 Electrical characteristics |

### Variant `db4`

| Param | Value | Condition | Page / table |
| --- | --- | --- | --- |
| Type | Diac (bidirectional trigger diode) |  | ST DB3, DB4, SMDB3 DS2125 Rev 3 (December 2018), page 1, Description |
| T_j | max. 125 °C | operating range -40 to +125 °C | ST DB3, DB4, SMDB3 DS2125 Rev 3 (December 2018), page 2, Table 1 Absolute maximum ratings |
| T_stg | -40 °C ... 125 °C |  | ST DB3, DB4, SMDB3 DS2125 Rev 3 (December 2018), page 2, Table 1 Absolute maximum ratings |
| I_R | max. 10 µA | VR = 0.5 x VBO max | ST DB3, DB4, SMDB3 DS2125 Rev 3 (December 2018), page 2, Table 2 Electrical characteristics |
| V_BO | 35 V ... 45 V; typ. 40 V | C = 10 nF, both directions | ST DB3, DB4, SMDB3 DS2125 Rev 3 (December 2018), page 2, Table 2 Electrical characteristics |
