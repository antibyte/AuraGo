# smbj — SMBJ…A (SMB, unidirectional) / SMBJ…A (SMB, unidirectional)

Kind: authoritative maker document (pins and key data)
Pins: 2 per variant; types: signal 2

## View
Shape `to`, package `smb`, key right: top view, pads left to right `1` anode, `2` cathode (band side).

## Sources
1. Vishay, SMBJ5.0A thru SMBJ188A Surface-Mount TRANSZORB Transient Voltage Suppressors, document 88392, Revision 09-Jan-2024. https://www.vishay.com/docs/88392/smbj.pdf. Read: pages 1 to 3 (polarity statement, ratings, electrical table with the marking codes UNI and BI). Accessed 2026-12.

## Cross-check
Single maker document. IFSM and VF are for unidirectional types only (notes in the sheet).

## Choices
- The shape key is item-level, so unidirectional (key right) and bidirectional (key none) types are two items: `smbj` and `smbj_ca`.
- Six variants of the 46 types in the sheet (5.0, 12, 15, 24, 33, 58 V); same pins for all.
- Marking codes are Vishay's UNI/BI columns, marked (Vishay) in the value.
- New spec parameters used: `ppk`, `ippm`, `vwm`, `vbr`, `vc` (see NOTES.md).

## Specs
Page and table references are those of the first cited document unless the cell names another. Values are the maker's numbers; a limit is a maximum, a `typ` is typical.

| variant | param | value | page/table |
| --- | --- | --- | --- |
| smbj5v0a | type | Unidirectional TVS diode, 600 W | p. 1, title |
| smbj5v0a | marking | KE (Vishay) | p. 2, electrical characteristics (device marking code) |
| smbj5v0a | ppk | max 600 W (10/1000 µs waveform) | p. 1, maximum ratings |
| smbj5v0a | ippm | max 65.2 A (10/1000 µs waveform) | p. 2, electrical characteristics |
| smbj5v0a | vwm | max 5 V | p. 2, electrical characteristics |
| smbj5v0a | ifsm | max 100 A (8.3 ms half sine-wave) | p. 1, maximum ratings |
| smbj5v0a | ptot | max 5 W (Infinite heat sink, TA = 50 °C) | p. 1, maximum ratings |
| smbj5v0a | tj | max 150 °C (Operating junction and storage temperature range −55 … +150 °C) | p. 1, maximum ratings |
| smbj5v0a | tstg | min -55 °C, max 150 °C | p. 1, maximum ratings |
| smbj5v0a | vbr | min 6.4 V, max 7.07 V (IT = 10 mA) | p. 2, electrical characteristics |
| smbj5v0a | vc | max 9.2 V (At IPPM) | p. 2, electrical characteristics |
| smbj5v0a | ir | max 800 µA (VR = VWM) | p. 2, electrical characteristics (note 3) |
| smbj5v0a | vf | max 3.5 V (IF = 50 A) | p. 2, note 6 |
| smbj12a | type | Unidirectional TVS diode, 600 W | p. 1, title |
| smbj12a | marking | LE (Vishay) | p. 2, electrical characteristics (device marking code) |
| smbj12a | ppk | max 600 W (10/1000 µs waveform) | p. 1, maximum ratings |
| smbj12a | ippm | max 30.2 A (10/1000 µs waveform) | p. 2, electrical characteristics |
| smbj12a | vwm | max 12 V | p. 2, electrical characteristics |
| smbj12a | ifsm | max 100 A (8.3 ms half sine-wave) | p. 1, maximum ratings |
| smbj12a | ptot | max 5 W (Infinite heat sink, TA = 50 °C) | p. 1, maximum ratings |
| smbj12a | tj | max 150 °C (Operating junction and storage temperature range −55 … +150 °C) | p. 1, maximum ratings |
| smbj12a | tstg | min -55 °C, max 150 °C | p. 1, maximum ratings |
| smbj12a | vbr | min 13.3 V, max 14.7 V (IT = 1 mA) | p. 2, electrical characteristics |
| smbj12a | vc | max 19.9 V (At IPPM) | p. 2, electrical characteristics |
| smbj12a | ir | max 5 µA (VR = VWM) | p. 2, electrical characteristics (note 3) |
| smbj12a | vf | max 3.5 V (IF = 50 A) | p. 2, note 6 |
| smbj15a | type | Unidirectional TVS diode, 600 W | p. 1, title |
| smbj15a | marking | LM (Vishay) | p. 2, electrical characteristics (device marking code) |
| smbj15a | ppk | max 600 W (10/1000 µs waveform) | p. 1, maximum ratings |
| smbj15a | ippm | max 24.6 A (10/1000 µs waveform) | p. 2, electrical characteristics |
| smbj15a | vwm | max 15 V | p. 2, electrical characteristics |
| smbj15a | ifsm | max 100 A (8.3 ms half sine-wave) | p. 1, maximum ratings |
| smbj15a | ptot | max 5 W (Infinite heat sink, TA = 50 °C) | p. 1, maximum ratings |
| smbj15a | tj | max 150 °C (Operating junction and storage temperature range −55 … +150 °C) | p. 1, maximum ratings |
| smbj15a | tstg | min -55 °C, max 150 °C | p. 1, maximum ratings |
| smbj15a | vbr | min 16.7 V, max 18.5 V (IT = 1 mA) | p. 2, electrical characteristics |
| smbj15a | vc | max 24.4 V (At IPPM) | p. 2, electrical characteristics |
| smbj15a | ir | max 1 µA (VR = VWM) | p. 2, electrical characteristics (note 3) |
| smbj15a | vf | max 3.5 V (IF = 50 A) | p. 2, note 6 |
| smbj24a | type | Unidirectional TVS diode, 600 W | p. 1, title |
| smbj24a | marking | LZ (Vishay) | p. 2, electrical characteristics (device marking code) |
| smbj24a | ppk | max 600 W (10/1000 µs waveform) | p. 1, maximum ratings |
| smbj24a | ippm | max 15.4 A (10/1000 µs waveform) | p. 2, electrical characteristics |
| smbj24a | vwm | max 24 V | p. 2, electrical characteristics |
| smbj24a | ifsm | max 100 A (8.3 ms half sine-wave) | p. 1, maximum ratings |
| smbj24a | ptot | max 5 W (Infinite heat sink, TA = 50 °C) | p. 1, maximum ratings |
| smbj24a | tj | max 150 °C (Operating junction and storage temperature range −55 … +150 °C) | p. 1, maximum ratings |
| smbj24a | tstg | min -55 °C, max 150 °C | p. 1, maximum ratings |
| smbj24a | vbr | min 26.7 V, max 29.5 V (IT = 1 mA) | p. 2, electrical characteristics |
| smbj24a | vc | max 38.9 V (At IPPM) | p. 2, electrical characteristics |
| smbj24a | ir | max 1 µA (VR = VWM) | p. 2, electrical characteristics (note 3) |
| smbj24a | vf | max 3.5 V (IF = 50 A) | p. 2, note 6 |
| smbj33a | type | Unidirectional TVS diode, 600 W | p. 1, title |
| smbj33a | marking | MM (Vishay) | p. 2, electrical characteristics (device marking code) |
| smbj33a | ppk | max 600 W (10/1000 µs waveform) | p. 1, maximum ratings |
| smbj33a | ippm | max 11.3 A (10/1000 µs waveform) | p. 2, electrical characteristics |
| smbj33a | vwm | max 33 V | p. 2, electrical characteristics |
| smbj33a | ifsm | max 100 A (8.3 ms half sine-wave) | p. 1, maximum ratings |
| smbj33a | ptot | max 5 W (Infinite heat sink, TA = 50 °C) | p. 1, maximum ratings |
| smbj33a | tj | max 150 °C (Operating junction and storage temperature range −55 … +150 °C) | p. 1, maximum ratings |
| smbj33a | tstg | min -55 °C, max 150 °C | p. 1, maximum ratings |
| smbj33a | vbr | min 36.7 V, max 40.6 V (IT = 1 mA) | p. 2, electrical characteristics |
| smbj33a | vc | max 53.3 V (At IPPM) | p. 2, electrical characteristics |
| smbj33a | ir | max 1 µA (VR = VWM) | p. 2, electrical characteristics (note 3) |
| smbj33a | vf | max 3.5 V (IF = 50 A) | p. 2, note 6 |
| smbj58a | type | Unidirectional TVS diode, 600 W | p. 1, title |
| smbj58a | marking | NG (Vishay) | p. 2, electrical characteristics (device marking code) |
| smbj58a | ppk | max 600 W (10/1000 µs waveform) | p. 1, maximum ratings |
| smbj58a | ippm | max 6.4 A (10/1000 µs waveform) | p. 2, electrical characteristics |
| smbj58a | vwm | max 58 V | p. 2, electrical characteristics |
| smbj58a | ifsm | max 100 A (8.3 ms half sine-wave) | p. 1, maximum ratings |
| smbj58a | ptot | max 5 W (Infinite heat sink, TA = 50 °C) | p. 1, maximum ratings |
| smbj58a | tj | max 150 °C (Operating junction and storage temperature range −55 … +150 °C) | p. 1, maximum ratings |
| smbj58a | tstg | min -55 °C, max 150 °C | p. 1, maximum ratings |
| smbj58a | vbr | min 64.4 V, max 71.2 V (IT = 1 mA) | p. 2, electrical characteristics |
| smbj58a | vc | max 93.6 V (At IPPM) | p. 2, electrical characteristics |
| smbj58a | ir | max 1 µA (VR = VWM) | p. 2, electrical characteristics (note 3) |
| smbj58a | vf | max 3.5 V (IF = 50 A) | p. 2, note 6 |
