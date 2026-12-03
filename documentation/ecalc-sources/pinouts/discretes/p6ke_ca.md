# p6ke_ca — P6KE…CA (DO-15, bidirectional) / P6KE…CA (DO-15, bidirectional)

Kind: authoritative maker document (pins and key data)
Pins: 2 per variant; types: signal 2

## View
Shape `to`, package `do15`, key none: side view, leads horizontal, pins left to right `1`, `2` (no polarity, no band drawn).

## Sources
1. Vishay, P6KE6.8A thru P6KE540A TRANSZORB Transient Voltage Suppressors, document 88369, Revision 27-Sep-2021. https://www.vishay.com/docs/88369/p6ke.pdf. Read: pages 1 to 3 (polarity: "for unidirectional types the color band denotes cathode end, no marking on bidirectional types"; electrical table of all types). Accessed 2026-12.

## Cross-check
Single maker document. Bidirectional (CA) types: Vishay says the electrical characteristics apply in both directions; no IFSM or VF is given for them (unidirectional only).

## Choices
- The shape key is item-level, so the unidirectional (key right) and bidirectional (key none) types are two items: `p6ke` and `p6ke_ca`. Variant ids p6ke6v8a, p6ke12a ... (CA: p6ke6v8ca ...).
- Eight variants of the 40+ types in the sheet (6.8, 12, 15, 18, 24, 33, 51, 100); the others have the same pins.
- New spec parameters used: `ppk`, `ippm`, `vwm`, `vbr`, `vc` (see NOTES.md). `vwm` is stored as `max` (the highest continuous working voltage).
- Pin names for the bidirectional item are `T1`, `T2` (neutral).
- `ir` of bidirectional types with VWM of 10 V and less is twice the table value, as note (3) of the sheet says (doubled limit).

## Specs
Page and table references are those of the first cited document unless the cell names another. Values are the maker's numbers; a limit is a maximum, a `typ` is typical.

| variant | param | value | page/table |
| --- | --- | --- | --- |
| p6ke6v8ca | type | Bidirectional TVS diode, 600 W | p. 1, title |
| p6ke6v8ca | ppk | max 600 W (10/1000 µs waveform) | p. 1, maximum ratings |
| p6ke6v8ca | ippm | max 57.1 A (10/1000 µs waveform) | p. 2, electrical characteristics |
| p6ke6v8ca | vwm | max 5.8 V | p. 2, electrical characteristics |
| p6ke6v8ca | ptot | max 5 W (Infinite heat sink, TL = 75 °C) | p. 1, maximum ratings |
| p6ke6v8ca | tj | max 175 °C (Operating junction and storage temperature range −55 … +175 °C) | p. 1, maximum ratings |
| p6ke6v8ca | tstg | min -55 °C, max 175 °C | p. 1, maximum ratings |
| p6ke6v8ca | vbr | min 6.45 V, max 7.14 V (IT = 10 mA) | p. 2, electrical characteristics |
| p6ke6v8ca | vc | max 10.5 V (At IPPM) | p. 2, electrical characteristics |
| p6ke6v8ca | ir | max 2000 µA (VR = VWM) | p. 2, electrical characteristics (note 3) |
| p6ke12ca | type | Bidirectional TVS diode, 600 W | p. 1, title |
| p6ke12ca | ppk | max 600 W (10/1000 µs waveform) | p. 1, maximum ratings |
| p6ke12ca | ippm | max 35.9 A (10/1000 µs waveform) | p. 2, electrical characteristics |
| p6ke12ca | vwm | max 10.2 V | p. 2, electrical characteristics |
| p6ke12ca | ptot | max 5 W (Infinite heat sink, TL = 75 °C) | p. 1, maximum ratings |
| p6ke12ca | tj | max 175 °C (Operating junction and storage temperature range −55 … +175 °C) | p. 1, maximum ratings |
| p6ke12ca | tstg | min -55 °C, max 175 °C | p. 1, maximum ratings |
| p6ke12ca | vbr | min 11.4 V, max 12.6 V (IT = 1 mA) | p. 2, electrical characteristics |
| p6ke12ca | vc | max 16.7 V (At IPPM) | p. 2, electrical characteristics |
| p6ke12ca | ir | max 5 µA (VR = VWM) | p. 2, electrical characteristics (note 3) |
| p6ke15ca | type | Bidirectional TVS diode, 600 W | p. 1, title |
| p6ke15ca | ppk | max 600 W (10/1000 µs waveform) | p. 1, maximum ratings |
| p6ke15ca | ippm | max 28.3 A (10/1000 µs waveform) | p. 2, electrical characteristics |
| p6ke15ca | vwm | max 12.8 V | p. 2, electrical characteristics |
| p6ke15ca | ptot | max 5 W (Infinite heat sink, TL = 75 °C) | p. 1, maximum ratings |
| p6ke15ca | tj | max 175 °C (Operating junction and storage temperature range −55 … +175 °C) | p. 1, maximum ratings |
| p6ke15ca | tstg | min -55 °C, max 175 °C | p. 1, maximum ratings |
| p6ke15ca | vbr | min 14.3 V, max 15.8 V (IT = 1 mA) | p. 2, electrical characteristics |
| p6ke15ca | vc | max 21.2 V (At IPPM) | p. 2, electrical characteristics |
| p6ke15ca | ir | max 1 µA (VR = VWM) | p. 2, electrical characteristics (note 3) |
| p6ke18ca | type | Bidirectional TVS diode, 600 W | p. 1, title |
| p6ke18ca | ppk | max 600 W (10/1000 µs waveform) | p. 1, maximum ratings |
| p6ke18ca | ippm | max 23.8 A (10/1000 µs waveform) | p. 2, electrical characteristics |
| p6ke18ca | vwm | max 15.3 V | p. 2, electrical characteristics |
| p6ke18ca | ptot | max 5 W (Infinite heat sink, TL = 75 °C) | p. 1, maximum ratings |
| p6ke18ca | tj | max 175 °C (Operating junction and storage temperature range −55 … +175 °C) | p. 1, maximum ratings |
| p6ke18ca | tstg | min -55 °C, max 175 °C | p. 1, maximum ratings |
| p6ke18ca | vbr | min 17.1 V, max 18.9 V (IT = 1 mA) | p. 2, electrical characteristics |
| p6ke18ca | vc | max 25.2 V (At IPPM) | p. 2, electrical characteristics |
| p6ke18ca | ir | max 1 µA (VR = VWM) | p. 2, electrical characteristics (note 3) |
| p6ke24ca | type | Bidirectional TVS diode, 600 W | p. 1, title |
| p6ke24ca | ppk | max 600 W (10/1000 µs waveform) | p. 1, maximum ratings |
| p6ke24ca | ippm | max 18.1 A (10/1000 µs waveform) | p. 2, electrical characteristics |
| p6ke24ca | vwm | max 20.5 V | p. 2, electrical characteristics |
| p6ke24ca | ptot | max 5 W (Infinite heat sink, TL = 75 °C) | p. 1, maximum ratings |
| p6ke24ca | tj | max 175 °C (Operating junction and storage temperature range −55 … +175 °C) | p. 1, maximum ratings |
| p6ke24ca | tstg | min -55 °C, max 175 °C | p. 1, maximum ratings |
| p6ke24ca | vbr | min 22.8 V, max 25.2 V (IT = 1 mA) | p. 2, electrical characteristics |
| p6ke24ca | vc | max 33.2 V (At IPPM) | p. 2, electrical characteristics |
| p6ke24ca | ir | max 1 µA (VR = VWM) | p. 2, electrical characteristics (note 3) |
| p6ke33ca | type | Bidirectional TVS diode, 600 W | p. 1, title |
| p6ke33ca | ppk | max 600 W (10/1000 µs waveform) | p. 1, maximum ratings |
| p6ke33ca | ippm | max 13.1 A (10/1000 µs waveform) | p. 2, electrical characteristics |
| p6ke33ca | vwm | max 28.2 V | p. 2, electrical characteristics |
| p6ke33ca | ptot | max 5 W (Infinite heat sink, TL = 75 °C) | p. 1, maximum ratings |
| p6ke33ca | tj | max 175 °C (Operating junction and storage temperature range −55 … +175 °C) | p. 1, maximum ratings |
| p6ke33ca | tstg | min -55 °C, max 175 °C | p. 1, maximum ratings |
| p6ke33ca | vbr | min 31.4 V, max 34.7 V (IT = 1 mA) | p. 2, electrical characteristics |
| p6ke33ca | vc | max 45.7 V (At IPPM) | p. 2, electrical characteristics |
| p6ke33ca | ir | max 1 µA (VR = VWM) | p. 2, electrical characteristics (note 3) |
| p6ke51ca | type | Bidirectional TVS diode, 600 W | p. 1, title |
| p6ke51ca | ppk | max 600 W (10/1000 µs waveform) | p. 1, maximum ratings |
| p6ke51ca | ippm | max 8.6 A (10/1000 µs waveform) | p. 2, electrical characteristics |
| p6ke51ca | vwm | max 43.6 V | p. 2, electrical characteristics |
| p6ke51ca | ptot | max 5 W (Infinite heat sink, TL = 75 °C) | p. 1, maximum ratings |
| p6ke51ca | tj | max 175 °C (Operating junction and storage temperature range −55 … +175 °C) | p. 1, maximum ratings |
| p6ke51ca | tstg | min -55 °C, max 175 °C | p. 1, maximum ratings |
| p6ke51ca | vbr | min 48.5 V, max 53.6 V (IT = 1 mA) | p. 2, electrical characteristics |
| p6ke51ca | vc | max 70.1 V (At IPPM) | p. 2, electrical characteristics |
| p6ke51ca | ir | max 1 µA (VR = VWM) | p. 2, electrical characteristics (note 3) |
| p6ke100ca | type | Bidirectional TVS diode, 600 W | p. 1, title |
| p6ke100ca | ppk | max 600 W (10/1000 µs waveform) | p. 1, maximum ratings |
| p6ke100ca | ippm | max 4.4 A (10/1000 µs waveform) | p. 2, electrical characteristics |
| p6ke100ca | vwm | max 85.5 V | p. 2, electrical characteristics |
| p6ke100ca | ptot | max 5 W (Infinite heat sink, TL = 75 °C) | p. 1, maximum ratings |
| p6ke100ca | tj | max 175 °C (Operating junction and storage temperature range −55 … +175 °C) | p. 1, maximum ratings |
| p6ke100ca | tstg | min -55 °C, max 175 °C | p. 1, maximum ratings |
| p6ke100ca | vbr | min 95 V, max 105 V (IT = 1 mA) | p. 2, electrical characteristics |
| p6ke100ca | vc | max 137 V (At IPPM) | p. 2, electrical characteristics |
| p6ke100ca | ir | max 1 µA (VR = VWM) | p. 2, electrical characteristics (note 3) |
