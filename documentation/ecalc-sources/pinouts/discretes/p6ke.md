# p6ke — P6KE…A (DO-15, unidirectional) / P6KE…A (DO-15, unidirectional)

Kind: authoritative maker document (pins and key data)
Pins: 2 per variant; types: signal 2

## View
Shape `to`, package `do15`, key right: side view, leads horizontal, pins left to right `1` anode, `2` cathode (band on the right).

## Sources
1. Vishay, P6KE6.8A thru P6KE540A TRANSZORB Transient Voltage Suppressors, document 88369, Revision 27-Sep-2021. https://www.vishay.com/docs/88369/p6ke.pdf. Read: pages 1 to 3 (polarity: "for unidirectional types the color band denotes cathode end, no marking on bidirectional types"; electrical table of all types). Accessed 2026-12.

## Cross-check
Single maker document. IFSM (100 A) and VF (3.5 V at 50 A, up to P6KE220A) are given for unidirectional types only.

## Choices
- The shape key is item-level, so the unidirectional (key right) and bidirectional (key none) types are two items: `p6ke` and `p6ke_ca`. Variant ids p6ke6v8a, p6ke12a ... (CA: p6ke6v8ca ...).
- Eight variants of the 40+ types in the sheet (6.8, 12, 15, 18, 24, 33, 51, 100); the others have the same pins.
- New spec parameters used: `ppk`, `ippm`, `vwm`, `vbr`, `vc` (see NOTES.md). `vwm` is stored as `max` (the highest continuous working voltage).
- Pin names for the bidirectional item are `T1`, `T2` (neutral).

## Specs
Page and table references are those of the first cited document unless the cell names another. Values are the maker's numbers; a limit is a maximum, a `typ` is typical.

| variant | param | value | page/table |
| --- | --- | --- | --- |
| p6ke6v8a | type | Unidirectional TVS diode, 600 W | p. 1, title |
| p6ke6v8a | ppk | max 600 W (10/1000 µs waveform) | p. 1, maximum ratings |
| p6ke6v8a | ippm | max 57.1 A (10/1000 µs waveform) | p. 2, electrical characteristics |
| p6ke6v8a | vwm | max 5.8 V | p. 2, electrical characteristics |
| p6ke6v8a | ifsm | max 100 A (8.3 ms half sine-wave) | p. 1, maximum ratings |
| p6ke6v8a | ptot | max 5 W (Infinite heat sink, TL = 75 °C) | p. 1, maximum ratings |
| p6ke6v8a | tj | max 175 °C (Operating junction and storage temperature range −55 … +175 °C) | p. 1, maximum ratings |
| p6ke6v8a | tstg | min -55 °C, max 175 °C | p. 1, maximum ratings |
| p6ke6v8a | vbr | min 6.45 V, max 7.14 V (IT = 10 mA) | p. 2, electrical characteristics |
| p6ke6v8a | vc | max 10.5 V (At IPPM) | p. 2, electrical characteristics |
| p6ke6v8a | ir | max 1000 µA (VR = VWM) | p. 2, electrical characteristics (note 3) |
| p6ke6v8a | vf | max 3.5 V (IF = 50 A (P6KE220A and below)) | p. 1, maximum ratings (note 3) |
| p6ke12a | type | Unidirectional TVS diode, 600 W | p. 1, title |
| p6ke12a | ppk | max 600 W (10/1000 µs waveform) | p. 1, maximum ratings |
| p6ke12a | ippm | max 35.9 A (10/1000 µs waveform) | p. 2, electrical characteristics |
| p6ke12a | vwm | max 10.2 V | p. 2, electrical characteristics |
| p6ke12a | ifsm | max 100 A (8.3 ms half sine-wave) | p. 1, maximum ratings |
| p6ke12a | ptot | max 5 W (Infinite heat sink, TL = 75 °C) | p. 1, maximum ratings |
| p6ke12a | tj | max 175 °C (Operating junction and storage temperature range −55 … +175 °C) | p. 1, maximum ratings |
| p6ke12a | tstg | min -55 °C, max 175 °C | p. 1, maximum ratings |
| p6ke12a | vbr | min 11.4 V, max 12.6 V (IT = 1 mA) | p. 2, electrical characteristics |
| p6ke12a | vc | max 16.7 V (At IPPM) | p. 2, electrical characteristics |
| p6ke12a | ir | max 5 µA (VR = VWM) | p. 2, electrical characteristics (note 3) |
| p6ke12a | vf | max 3.5 V (IF = 50 A (P6KE220A and below)) | p. 1, maximum ratings (note 3) |
| p6ke15a | type | Unidirectional TVS diode, 600 W | p. 1, title |
| p6ke15a | ppk | max 600 W (10/1000 µs waveform) | p. 1, maximum ratings |
| p6ke15a | ippm | max 28.3 A (10/1000 µs waveform) | p. 2, electrical characteristics |
| p6ke15a | vwm | max 12.8 V | p. 2, electrical characteristics |
| p6ke15a | ifsm | max 100 A (8.3 ms half sine-wave) | p. 1, maximum ratings |
| p6ke15a | ptot | max 5 W (Infinite heat sink, TL = 75 °C) | p. 1, maximum ratings |
| p6ke15a | tj | max 175 °C (Operating junction and storage temperature range −55 … +175 °C) | p. 1, maximum ratings |
| p6ke15a | tstg | min -55 °C, max 175 °C | p. 1, maximum ratings |
| p6ke15a | vbr | min 14.3 V, max 15.8 V (IT = 1 mA) | p. 2, electrical characteristics |
| p6ke15a | vc | max 21.2 V (At IPPM) | p. 2, electrical characteristics |
| p6ke15a | ir | max 1 µA (VR = VWM) | p. 2, electrical characteristics (note 3) |
| p6ke15a | vf | max 3.5 V (IF = 50 A (P6KE220A and below)) | p. 1, maximum ratings (note 3) |
| p6ke18a | type | Unidirectional TVS diode, 600 W | p. 1, title |
| p6ke18a | ppk | max 600 W (10/1000 µs waveform) | p. 1, maximum ratings |
| p6ke18a | ippm | max 23.8 A (10/1000 µs waveform) | p. 2, electrical characteristics |
| p6ke18a | vwm | max 15.3 V | p. 2, electrical characteristics |
| p6ke18a | ifsm | max 100 A (8.3 ms half sine-wave) | p. 1, maximum ratings |
| p6ke18a | ptot | max 5 W (Infinite heat sink, TL = 75 °C) | p. 1, maximum ratings |
| p6ke18a | tj | max 175 °C (Operating junction and storage temperature range −55 … +175 °C) | p. 1, maximum ratings |
| p6ke18a | tstg | min -55 °C, max 175 °C | p. 1, maximum ratings |
| p6ke18a | vbr | min 17.1 V, max 18.9 V (IT = 1 mA) | p. 2, electrical characteristics |
| p6ke18a | vc | max 25.2 V (At IPPM) | p. 2, electrical characteristics |
| p6ke18a | ir | max 1 µA (VR = VWM) | p. 2, electrical characteristics (note 3) |
| p6ke18a | vf | max 3.5 V (IF = 50 A (P6KE220A and below)) | p. 1, maximum ratings (note 3) |
| p6ke24a | type | Unidirectional TVS diode, 600 W | p. 1, title |
| p6ke24a | ppk | max 600 W (10/1000 µs waveform) | p. 1, maximum ratings |
| p6ke24a | ippm | max 18.1 A (10/1000 µs waveform) | p. 2, electrical characteristics |
| p6ke24a | vwm | max 20.5 V | p. 2, electrical characteristics |
| p6ke24a | ifsm | max 100 A (8.3 ms half sine-wave) | p. 1, maximum ratings |
| p6ke24a | ptot | max 5 W (Infinite heat sink, TL = 75 °C) | p. 1, maximum ratings |
| p6ke24a | tj | max 175 °C (Operating junction and storage temperature range −55 … +175 °C) | p. 1, maximum ratings |
| p6ke24a | tstg | min -55 °C, max 175 °C | p. 1, maximum ratings |
| p6ke24a | vbr | min 22.8 V, max 25.2 V (IT = 1 mA) | p. 2, electrical characteristics |
| p6ke24a | vc | max 33.2 V (At IPPM) | p. 2, electrical characteristics |
| p6ke24a | ir | max 1 µA (VR = VWM) | p. 2, electrical characteristics (note 3) |
| p6ke24a | vf | max 3.5 V (IF = 50 A (P6KE220A and below)) | p. 1, maximum ratings (note 3) |
| p6ke33a | type | Unidirectional TVS diode, 600 W | p. 1, title |
| p6ke33a | ppk | max 600 W (10/1000 µs waveform) | p. 1, maximum ratings |
| p6ke33a | ippm | max 13.1 A (10/1000 µs waveform) | p. 2, electrical characteristics |
| p6ke33a | vwm | max 28.2 V | p. 2, electrical characteristics |
| p6ke33a | ifsm | max 100 A (8.3 ms half sine-wave) | p. 1, maximum ratings |
| p6ke33a | ptot | max 5 W (Infinite heat sink, TL = 75 °C) | p. 1, maximum ratings |
| p6ke33a | tj | max 175 °C (Operating junction and storage temperature range −55 … +175 °C) | p. 1, maximum ratings |
| p6ke33a | tstg | min -55 °C, max 175 °C | p. 1, maximum ratings |
| p6ke33a | vbr | min 31.4 V, max 34.7 V (IT = 1 mA) | p. 2, electrical characteristics |
| p6ke33a | vc | max 45.7 V (At IPPM) | p. 2, electrical characteristics |
| p6ke33a | ir | max 1 µA (VR = VWM) | p. 2, electrical characteristics (note 3) |
| p6ke33a | vf | max 3.5 V (IF = 50 A (P6KE220A and below)) | p. 1, maximum ratings (note 3) |
| p6ke51a | type | Unidirectional TVS diode, 600 W | p. 1, title |
| p6ke51a | ppk | max 600 W (10/1000 µs waveform) | p. 1, maximum ratings |
| p6ke51a | ippm | max 8.6 A (10/1000 µs waveform) | p. 2, electrical characteristics |
| p6ke51a | vwm | max 43.6 V | p. 2, electrical characteristics |
| p6ke51a | ifsm | max 100 A (8.3 ms half sine-wave) | p. 1, maximum ratings |
| p6ke51a | ptot | max 5 W (Infinite heat sink, TL = 75 °C) | p. 1, maximum ratings |
| p6ke51a | tj | max 175 °C (Operating junction and storage temperature range −55 … +175 °C) | p. 1, maximum ratings |
| p6ke51a | tstg | min -55 °C, max 175 °C | p. 1, maximum ratings |
| p6ke51a | vbr | min 48.5 V, max 53.6 V (IT = 1 mA) | p. 2, electrical characteristics |
| p6ke51a | vc | max 70.1 V (At IPPM) | p. 2, electrical characteristics |
| p6ke51a | ir | max 1 µA (VR = VWM) | p. 2, electrical characteristics (note 3) |
| p6ke51a | vf | max 3.5 V (IF = 50 A (P6KE220A and below)) | p. 1, maximum ratings (note 3) |
| p6ke100a | type | Unidirectional TVS diode, 600 W | p. 1, title |
| p6ke100a | ppk | max 600 W (10/1000 µs waveform) | p. 1, maximum ratings |
| p6ke100a | ippm | max 4.4 A (10/1000 µs waveform) | p. 2, electrical characteristics |
| p6ke100a | vwm | max 85.5 V | p. 2, electrical characteristics |
| p6ke100a | ifsm | max 100 A (8.3 ms half sine-wave) | p. 1, maximum ratings |
| p6ke100a | ptot | max 5 W (Infinite heat sink, TL = 75 °C) | p. 1, maximum ratings |
| p6ke100a | tj | max 175 °C (Operating junction and storage temperature range −55 … +175 °C) | p. 1, maximum ratings |
| p6ke100a | tstg | min -55 °C, max 175 °C | p. 1, maximum ratings |
| p6ke100a | vbr | min 95 V, max 105 V (IT = 1 mA) | p. 2, electrical characteristics |
| p6ke100a | vc | max 137 V (At IPPM) | p. 2, electrical characteristics |
| p6ke100a | ir | max 1 µA (VR = VWM) | p. 2, electrical characteristics (note 3) |
| p6ke100a | vf | max 3.5 V (IF = 50 A (P6KE220A and below)) | p. 1, maximum ratings (note 3) |
