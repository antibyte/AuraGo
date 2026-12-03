# zener_bzx79 — BZX79-C (DO-35) / BZX79-C (DO-35)

Kind: authoritative maker document (pins and key data)
Pins: 2 per variant; types: signal 2

## View
Shape `to`, package `do35`, key right: side view, leads horizontal, pins left to right `1` anode, `2` cathode (band on the right).

## Sources
1. onsemi, BZX79C2V4 - BZX79C18 Zener Diodes, BZX79C2V4/D, Rev. 5, December 2023. https://www.onsemi.com/pdf/datasheet/bzx79c2v4-d.pdf. Read: pages 1 to 4 (axial lead case 017AG, ratings, electrical table, marking, ordering). Accessed 2026-12.
2. Vishay, BZX55-Series, document 85604, Rev. 2.0, 07-Nov-2024. https://www.vishay.com/docs/85604/bzx55.pdf. Downloaded and only used for the pointer in the notes (not for values or pins). Accessed 2026-12.

## Cross-check
Single maker document (onsemi), which names the case as AXIAL LEAD and shows the marking. UNVERIFIED: the cathode band is not spelled out in the text of the onsemi sheet; it is the universal axial Zener convention and is stated by Vishay for the sister series BZX55 and 1N47xx ("Cathode Identification" in the package drawing), which is why it is used. No second BZX79 sheet was read (Nexperia's was blocked, 403).

## Choices
- The brief offered a vz range or variants for common voltages: variants were chosen because each voltage is a different orderable part with its own VZ band, impedance and leakage; 13 variants (headline C5V1, then 2V4 ... 18) of the 23 types in the sheet, listed in the notes. The full voltage table (23 rows) is not in the notes: too long.
- `vz` is the min and max of the table at the test current IZ (5 mA for all types); `izt` the test current. `ir` is the maximum leakage at the VR of the table row.
- Variant ids bzx79_c5v1, bzx79_c2v4 ... follow the ordering code; the dot of 5.1 V is a v.
- Only BZX79C2V4 - C18 are in the sheet; BZX79C20 and above (Nexperia and others) are not covered and are not claimed.

## Specs
Page and table references are those of the first cited document unless the cell names another. Values are the maker's numbers; a limit is a maximum, a `typ` is typical.

| variant | param | value | page/table |
| --- | --- | --- | --- |
| bzx79_c5v1 | type | Zener diode, 500 mW | p. 1, title |
| bzx79_c5v1 | marking | Logo, 79C, 5V1 (onsemi marking diagram) | p. 1 (marking diagram), p. 2-3 (marking information) |
| bzx79_c5v1 | ptot | max 500 mW (TL ≤ 75 °C, lead length 3/8") | p. 1, maximum ratings |
| bzx79_c5v1 | tj | max 200 °C (Operating and storage temperature range −65 … +200 °C) | p. 1, maximum ratings |
| bzx79_c5v1 | tstg | min -65 °C, max 200 °C | p. 1, maximum ratings |
| bzx79_c5v1 | vz | min 4.8 V, max 5.4 V (IZ = 5 mA) | p. 2, electrical characteristics |
| bzx79_c5v1 | izt | typ 5 mA | p. 2, electrical characteristics (IZ column) |
| bzx79_c5v1 | vf | max 1.2 V (IF = 200 mA) | p. 2, electrical characteristics (footnote below the table) |
| bzx79_c5v1 | ir | max 2 µA (VR = 2 V) | p. 2, electrical characteristics |
| bzx79_c2v4 | type | Zener diode, 500 mW | p. 1, title |
| bzx79_c2v4 | marking | Logo, 79C, 2V4 (onsemi marking diagram) | p. 1 (marking diagram), p. 2-3 (marking information) |
| bzx79_c2v4 | ptot | max 500 mW (TL ≤ 75 °C, lead length 3/8") | p. 1, maximum ratings |
| bzx79_c2v4 | tj | max 200 °C (Operating and storage temperature range −65 … +200 °C) | p. 1, maximum ratings |
| bzx79_c2v4 | tstg | min -65 °C, max 200 °C | p. 1, maximum ratings |
| bzx79_c2v4 | vz | min 2.2 V, max 2.6 V (IZ = 5 mA) | p. 2, electrical characteristics |
| bzx79_c2v4 | izt | typ 5 mA | p. 2, electrical characteristics (IZ column) |
| bzx79_c2v4 | vf | max 1.2 V (IF = 200 mA) | p. 2, electrical characteristics (footnote below the table) |
| bzx79_c2v4 | ir | max 100 µA (VR = 1 V) | p. 2, electrical characteristics |
| bzx79_c3v3 | type | Zener diode, 500 mW | p. 1, title |
| bzx79_c3v3 | marking | Logo, 79C, 3V3 (onsemi marking diagram) | p. 1 (marking diagram), p. 2-3 (marking information) |
| bzx79_c3v3 | ptot | max 500 mW (TL ≤ 75 °C, lead length 3/8") | p. 1, maximum ratings |
| bzx79_c3v3 | tj | max 200 °C (Operating and storage temperature range −65 … +200 °C) | p. 1, maximum ratings |
| bzx79_c3v3 | tstg | min -65 °C, max 200 °C | p. 1, maximum ratings |
| bzx79_c3v3 | vz | min 3.1 V, max 3.5 V (IZ = 5 mA) | p. 2, electrical characteristics |
| bzx79_c3v3 | izt | typ 5 mA | p. 2, electrical characteristics (IZ column) |
| bzx79_c3v3 | vf | max 1.2 V (IF = 200 mA) | p. 2, electrical characteristics (footnote below the table) |
| bzx79_c3v3 | ir | max 25 µA (VR = 1 V) | p. 2, electrical characteristics |
| bzx79_c3v9 | type | Zener diode, 500 mW | p. 1, title |
| bzx79_c3v9 | marking | Logo, 79C, 3V9 (onsemi marking diagram) | p. 1 (marking diagram), p. 2-3 (marking information) |
| bzx79_c3v9 | ptot | max 500 mW (TL ≤ 75 °C, lead length 3/8") | p. 1, maximum ratings |
| bzx79_c3v9 | tj | max 200 °C (Operating and storage temperature range −65 … +200 °C) | p. 1, maximum ratings |
| bzx79_c3v9 | tstg | min -65 °C, max 200 °C | p. 1, maximum ratings |
| bzx79_c3v9 | vz | min 3.7 V, max 4.1 V (IZ = 5 mA) | p. 2, electrical characteristics |
| bzx79_c3v9 | izt | typ 5 mA | p. 2, electrical characteristics (IZ column) |
| bzx79_c3v9 | vf | max 1.2 V (IF = 200 mA) | p. 2, electrical characteristics (footnote below the table) |
| bzx79_c3v9 | ir | max 10 µA (VR = 1 V) | p. 2, electrical characteristics |
| bzx79_c4v7 | type | Zener diode, 500 mW | p. 1, title |
| bzx79_c4v7 | marking | Logo, 79C, 4V7 (onsemi marking diagram) | p. 1 (marking diagram), p. 2-3 (marking information) |
| bzx79_c4v7 | ptot | max 500 mW (TL ≤ 75 °C, lead length 3/8") | p. 1, maximum ratings |
| bzx79_c4v7 | tj | max 200 °C (Operating and storage temperature range −65 … +200 °C) | p. 1, maximum ratings |
| bzx79_c4v7 | tstg | min -65 °C, max 200 °C | p. 1, maximum ratings |
| bzx79_c4v7 | vz | min 4.4 V, max 5 V (IZ = 5 mA) | p. 2, electrical characteristics |
| bzx79_c4v7 | izt | typ 5 mA | p. 2, electrical characteristics (IZ column) |
| bzx79_c4v7 | vf | max 1.2 V (IF = 200 mA) | p. 2, electrical characteristics (footnote below the table) |
| bzx79_c4v7 | ir | max 3 µA (VR = 2 V) | p. 2, electrical characteristics |
| bzx79_c5v6 | type | Zener diode, 500 mW | p. 1, title |
| bzx79_c5v6 | marking | Logo, 79C, 5V6 (onsemi marking diagram) | p. 1 (marking diagram), p. 2-3 (marking information) |
| bzx79_c5v6 | ptot | max 500 mW (TL ≤ 75 °C, lead length 3/8") | p. 1, maximum ratings |
| bzx79_c5v6 | tj | max 200 °C (Operating and storage temperature range −65 … +200 °C) | p. 1, maximum ratings |
| bzx79_c5v6 | tstg | min -65 °C, max 200 °C | p. 1, maximum ratings |
| bzx79_c5v6 | vz | min 5.2 V, max 6 V (IZ = 5 mA) | p. 2, electrical characteristics |
| bzx79_c5v6 | izt | typ 5 mA | p. 2, electrical characteristics (IZ column) |
| bzx79_c5v6 | vf | max 1.2 V (IF = 200 mA) | p. 2, electrical characteristics (footnote below the table) |
| bzx79_c5v6 | ir | max 1 µA (VR = 2 V) | p. 2, electrical characteristics |
| bzx79_c6v2 | type | Zener diode, 500 mW | p. 1, title |
| bzx79_c6v2 | marking | Logo, 79C, 6V2 (onsemi marking diagram) | p. 1 (marking diagram), p. 2-3 (marking information) |
| bzx79_c6v2 | ptot | max 500 mW (TL ≤ 75 °C, lead length 3/8") | p. 1, maximum ratings |
| bzx79_c6v2 | tj | max 200 °C (Operating and storage temperature range −65 … +200 °C) | p. 1, maximum ratings |
| bzx79_c6v2 | tstg | min -65 °C, max 200 °C | p. 1, maximum ratings |
| bzx79_c6v2 | vz | min 5.8 V, max 6.6 V (IZ = 5 mA) | p. 2, electrical characteristics |
| bzx79_c6v2 | izt | typ 5 mA | p. 2, electrical characteristics (IZ column) |
| bzx79_c6v2 | vf | max 1.2 V (IF = 200 mA) | p. 2, electrical characteristics (footnote below the table) |
| bzx79_c6v2 | ir | max 3 µA (VR = 4 V) | p. 2, electrical characteristics |
| bzx79_c6v8 | type | Zener diode, 500 mW | p. 1, title |
| bzx79_c6v8 | marking | Logo, 79C, 6V8 (onsemi marking diagram) | p. 1 (marking diagram), p. 2-3 (marking information) |
| bzx79_c6v8 | ptot | max 500 mW (TL ≤ 75 °C, lead length 3/8") | p. 1, maximum ratings |
| bzx79_c6v8 | tj | max 200 °C (Operating and storage temperature range −65 … +200 °C) | p. 1, maximum ratings |
| bzx79_c6v8 | tstg | min -65 °C, max 200 °C | p. 1, maximum ratings |
| bzx79_c6v8 | vz | min 6.4 V, max 7.2 V (IZ = 5 mA) | p. 2, electrical characteristics |
| bzx79_c6v8 | izt | typ 5 mA | p. 2, electrical characteristics (IZ column) |
| bzx79_c6v8 | vf | max 1.2 V (IF = 200 mA) | p. 2, electrical characteristics (footnote below the table) |
| bzx79_c6v8 | ir | max 2 µA (VR = 4 V) | p. 2, electrical characteristics |
| bzx79_c9v1 | type | Zener diode, 500 mW | p. 1, title |
| bzx79_c9v1 | marking | Logo, 79C, 9V1 (onsemi marking diagram) | p. 1 (marking diagram), p. 2-3 (marking information) |
| bzx79_c9v1 | ptot | max 500 mW (TL ≤ 75 °C, lead length 3/8") | p. 1, maximum ratings |
| bzx79_c9v1 | tj | max 200 °C (Operating and storage temperature range −65 … +200 °C) | p. 1, maximum ratings |
| bzx79_c9v1 | tstg | min -65 °C, max 200 °C | p. 1, maximum ratings |
| bzx79_c9v1 | vz | min 8.5 V, max 9.6 V (IZ = 5 mA) | p. 2, electrical characteristics |
| bzx79_c9v1 | izt | typ 5 mA | p. 2, electrical characteristics (IZ column) |
| bzx79_c9v1 | vf | max 1.2 V (IF = 200 mA) | p. 2, electrical characteristics (footnote below the table) |
| bzx79_c9v1 | ir | max 0.5 µA (VR = 6 V) | p. 2, electrical characteristics |
| bzx79_c10 | type | Zener diode, 500 mW | p. 1, title |
| bzx79_c10 | marking | Logo, 79C, 10 (onsemi marking diagram) | p. 1 (marking diagram), p. 2-3 (marking information) |
| bzx79_c10 | ptot | max 500 mW (TL ≤ 75 °C, lead length 3/8") | p. 1, maximum ratings |
| bzx79_c10 | tj | max 200 °C (Operating and storage temperature range −65 … +200 °C) | p. 1, maximum ratings |
| bzx79_c10 | tstg | min -65 °C, max 200 °C | p. 1, maximum ratings |
| bzx79_c10 | vz | min 9.4 V, max 10.6 V (IZ = 5 mA) | p. 2, electrical characteristics |
| bzx79_c10 | izt | typ 5 mA | p. 2, electrical characteristics (IZ column) |
| bzx79_c10 | vf | max 1.2 V (IF = 200 mA) | p. 2, electrical characteristics (footnote below the table) |
| bzx79_c10 | ir | max 0.2 µA (VR = 7 V) | p. 2, electrical characteristics |
| bzx79_c12 | type | Zener diode, 500 mW | p. 1, title |
| bzx79_c12 | marking | Logo, 79C, 12 (onsemi marking diagram) | p. 1 (marking diagram), p. 2-3 (marking information) |
| bzx79_c12 | ptot | max 500 mW (TL ≤ 75 °C, lead length 3/8") | p. 1, maximum ratings |
| bzx79_c12 | tj | max 200 °C (Operating and storage temperature range −65 … +200 °C) | p. 1, maximum ratings |
| bzx79_c12 | tstg | min -65 °C, max 200 °C | p. 1, maximum ratings |
| bzx79_c12 | vz | min 11.4 V, max 12.7 V (IZ = 5 mA) | p. 2, electrical characteristics |
| bzx79_c12 | izt | typ 5 mA | p. 2, electrical characteristics (IZ column) |
| bzx79_c12 | vf | max 1.2 V (IF = 200 mA) | p. 2, electrical characteristics (footnote below the table) |
| bzx79_c12 | ir | max 0.1 µA (VR = 8 V) | p. 2, electrical characteristics |
| bzx79_c15 | type | Zener diode, 500 mW | p. 1, title |
| bzx79_c15 | marking | Logo, 79C, 15 (onsemi marking diagram) | p. 1 (marking diagram), p. 2-3 (marking information) |
| bzx79_c15 | ptot | max 500 mW (TL ≤ 75 °C, lead length 3/8") | p. 1, maximum ratings |
| bzx79_c15 | tj | max 200 °C (Operating and storage temperature range −65 … +200 °C) | p. 1, maximum ratings |
| bzx79_c15 | tstg | min -65 °C, max 200 °C | p. 1, maximum ratings |
| bzx79_c15 | vz | min 13.8 V, max 15.6 V (IZ = 5 mA) | p. 2, electrical characteristics |
| bzx79_c15 | izt | typ 5 mA | p. 2, electrical characteristics (IZ column) |
| bzx79_c15 | vf | max 1.2 V (IF = 200 mA) | p. 2, electrical characteristics (footnote below the table) |
| bzx79_c15 | ir | max 0.05 µA (VR = 10.5 V) | p. 2, electrical characteristics |
| bzx79_c18 | type | Zener diode, 500 mW | p. 1, title |
| bzx79_c18 | marking | Logo, 79C, 18 (onsemi marking diagram) | p. 1 (marking diagram), p. 2-3 (marking information) |
| bzx79_c18 | ptot | max 500 mW (TL ≤ 75 °C, lead length 3/8") | p. 1, maximum ratings |
| bzx79_c18 | tj | max 200 °C (Operating and storage temperature range −65 … +200 °C) | p. 1, maximum ratings |
| bzx79_c18 | tstg | min -65 °C, max 200 °C | p. 1, maximum ratings |
| bzx79_c18 | vz | min 16.8 V, max 19.1 V (IZ = 5 mA) | p. 2, electrical characteristics |
| bzx79_c18 | izt | typ 5 mA | p. 2, electrical characteristics (IZ column) |
| bzx79_c18 | vf | max 1.2 V (IF = 200 mA) | p. 2, electrical characteristics (footnote below the table) |
| bzx79_c18 | ir | max 0.05 µA (VR = 12.6 V) | p. 2, electrical characteristics |
