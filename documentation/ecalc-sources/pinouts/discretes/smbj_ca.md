# smbj_ca — SMBJ…CA (SMB, bidirectional) / SMBJ…CA (SMB, bidirectional)

Kind: authoritative maker document (pins and key data)
Pins: 2 per variant; types: signal 2

## View
Shape `to`, package `smb`, key none: top view, pads left to right `1`, `2` (no polarity, no band drawn).

## Sources
1. Vishay, SMBJ5.0A thru SMBJ188A Surface-Mount TRANSZORB Transient Voltage Suppressors, document 88392, Revision 09-Jan-2024. https://www.vishay.com/docs/88392/smbj.pdf. Read: pages 1 to 3 (polarity statement, ratings, electrical table with the marking codes UNI and BI). Accessed 2026-12.

## Cross-check
Single maker document. Bidirectional types: the sheet notes that the characteristics apply in both directions; the SMBJ5.0CA maximum VBR is 7.25 V (note 5), used for that variant.

## Choices
- The shape key is item-level, so unidirectional (key right) and bidirectional (key none) types are two items: `smbj` and `smbj_ca`.
- Six variants of the 46 types in the sheet (5.0, 12, 15, 24, 33, 58 V); same pins for all.
- Marking codes are Vishay's UNI/BI columns, marked (Vishay) in the value.
- New spec parameters used: `ppk`, `ippm`, `vwm`, `vbr`, `vc` (see NOTES.md).
- `ir` of bidirectional types with VWM of 10 V and less is twice the table value (note 3: doubled limit).

## Specs
Page and table references are those of the first cited document unless the cell names another. Values are the maker's numbers; a limit is a maximum, a `typ` is typical.

| variant | param | value | page/table |
| --- | --- | --- | --- |
| smbj5v0ca | type | Bidirectional TVS diode, 600 W | p. 1, title |
| smbj5v0ca | marking | KE (Vishay) | p. 2, electrical characteristics (device marking code) |
| smbj5v0ca | ppk | max 600 W (10/1000 µs waveform) | p. 1, maximum ratings |
| smbj5v0ca | ippm | max 65.2 A (10/1000 µs waveform) | p. 2, electrical characteristics |
| smbj5v0ca | vwm | max 5 V | p. 2, electrical characteristics |
| smbj5v0ca | ptot | max 5 W (Infinite heat sink, TA = 50 °C) | p. 1, maximum ratings |
| smbj5v0ca | tj | max 150 °C (Operating junction and storage temperature range −55 … +150 °C) | p. 1, maximum ratings |
| smbj5v0ca | tstg | min -55 °C, max 150 °C | p. 1, maximum ratings |
| smbj5v0ca | vbr | min 6.4 V, max 7.25 V (IT = 10 mA) | p. 2, electrical characteristics |
| smbj5v0ca | vc | max 9.2 V (At IPPM) | p. 2, electrical characteristics |
| smbj5v0ca | ir | max 1600 µA (VR = VWM) | p. 2, electrical characteristics (note 3) |
| smbj12ca | type | Bidirectional TVS diode, 600 W | p. 1, title |
| smbj12ca | marking | BE (Vishay) | p. 2, electrical characteristics (device marking code) |
| smbj12ca | ppk | max 600 W (10/1000 µs waveform) | p. 1, maximum ratings |
| smbj12ca | ippm | max 30.2 A (10/1000 µs waveform) | p. 2, electrical characteristics |
| smbj12ca | vwm | max 12 V | p. 2, electrical characteristics |
| smbj12ca | ptot | max 5 W (Infinite heat sink, TA = 50 °C) | p. 1, maximum ratings |
| smbj12ca | tj | max 150 °C (Operating junction and storage temperature range −55 … +150 °C) | p. 1, maximum ratings |
| smbj12ca | tstg | min -55 °C, max 150 °C | p. 1, maximum ratings |
| smbj12ca | vbr | min 13.3 V, max 14.7 V (IT = 1 mA) | p. 2, electrical characteristics |
| smbj12ca | vc | max 19.9 V (At IPPM) | p. 2, electrical characteristics |
| smbj12ca | ir | max 5 µA (VR = VWM) | p. 2, electrical characteristics (note 3) |
| smbj15ca | type | Bidirectional TVS diode, 600 W | p. 1, title |
| smbj15ca | marking | BM (Vishay) | p. 2, electrical characteristics (device marking code) |
| smbj15ca | ppk | max 600 W (10/1000 µs waveform) | p. 1, maximum ratings |
| smbj15ca | ippm | max 24.6 A (10/1000 µs waveform) | p. 2, electrical characteristics |
| smbj15ca | vwm | max 15 V | p. 2, electrical characteristics |
| smbj15ca | ptot | max 5 W (Infinite heat sink, TA = 50 °C) | p. 1, maximum ratings |
| smbj15ca | tj | max 150 °C (Operating junction and storage temperature range −55 … +150 °C) | p. 1, maximum ratings |
| smbj15ca | tstg | min -55 °C, max 150 °C | p. 1, maximum ratings |
| smbj15ca | vbr | min 16.7 V, max 18.5 V (IT = 1 mA) | p. 2, electrical characteristics |
| smbj15ca | vc | max 24.4 V (At IPPM) | p. 2, electrical characteristics |
| smbj15ca | ir | max 1 µA (VR = VWM) | p. 2, electrical characteristics (note 3) |
| smbj24ca | type | Bidirectional TVS diode, 600 W | p. 1, title |
| smbj24ca | marking | BZ (Vishay) | p. 2, electrical characteristics (device marking code) |
| smbj24ca | ppk | max 600 W (10/1000 µs waveform) | p. 1, maximum ratings |
| smbj24ca | ippm | max 15.4 A (10/1000 µs waveform) | p. 2, electrical characteristics |
| smbj24ca | vwm | max 24 V | p. 2, electrical characteristics |
| smbj24ca | ptot | max 5 W (Infinite heat sink, TA = 50 °C) | p. 1, maximum ratings |
| smbj24ca | tj | max 150 °C (Operating junction and storage temperature range −55 … +150 °C) | p. 1, maximum ratings |
| smbj24ca | tstg | min -55 °C, max 150 °C | p. 1, maximum ratings |
| smbj24ca | vbr | min 26.7 V, max 29.5 V (IT = 1 mA) | p. 2, electrical characteristics |
| smbj24ca | vc | max 38.9 V (At IPPM) | p. 2, electrical characteristics |
| smbj24ca | ir | max 1 µA (VR = VWM) | p. 2, electrical characteristics (note 3) |
| smbj33ca | type | Bidirectional TVS diode, 600 W | p. 1, title |
| smbj33ca | marking | CM (Vishay) | p. 2, electrical characteristics (device marking code) |
| smbj33ca | ppk | max 600 W (10/1000 µs waveform) | p. 1, maximum ratings |
| smbj33ca | ippm | max 11.3 A (10/1000 µs waveform) | p. 2, electrical characteristics |
| smbj33ca | vwm | max 33 V | p. 2, electrical characteristics |
| smbj33ca | ptot | max 5 W (Infinite heat sink, TA = 50 °C) | p. 1, maximum ratings |
| smbj33ca | tj | max 150 °C (Operating junction and storage temperature range −55 … +150 °C) | p. 1, maximum ratings |
| smbj33ca | tstg | min -55 °C, max 150 °C | p. 1, maximum ratings |
| smbj33ca | vbr | min 36.7 V, max 40.6 V (IT = 1 mA) | p. 2, electrical characteristics |
| smbj33ca | vc | max 53.3 V (At IPPM) | p. 2, electrical characteristics |
| smbj33ca | ir | max 1 µA (VR = VWM) | p. 2, electrical characteristics (note 3) |
| smbj58ca | type | Bidirectional TVS diode, 600 W | p. 1, title |
| smbj58ca | marking | NG (Vishay) | p. 2, electrical characteristics (device marking code) |
| smbj58ca | ppk | max 600 W (10/1000 µs waveform) | p. 1, maximum ratings |
| smbj58ca | ippm | max 6.4 A (10/1000 µs waveform) | p. 2, electrical characteristics |
| smbj58ca | vwm | max 58 V | p. 2, electrical characteristics |
| smbj58ca | ptot | max 5 W (Infinite heat sink, TA = 50 °C) | p. 1, maximum ratings |
| smbj58ca | tj | max 150 °C (Operating junction and storage temperature range −55 … +150 °C) | p. 1, maximum ratings |
| smbj58ca | tstg | min -55 °C, max 150 °C | p. 1, maximum ratings |
| smbj58ca | vbr | min 64.4 V, max 71.2 V (IT = 1 mA) | p. 2, electrical characteristics |
| smbj58ca | vc | max 93.6 V (At IPPM) | p. 2, electrical characteristics |
| smbj58ca | ir | max 1 µA (VR = VWM) | p. 2, electrical characteristics (note 3) |
