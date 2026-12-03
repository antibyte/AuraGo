# tmp36 — TMP36 temperature sensor (TO-92) / TMP36 Temperatursensor (TO-92)

Kind: authoritative maker document (Analog Devices, the maker; fetched from a Sparkfun-hosted copy because analog.com timed out); same pin order as the `tmp36` variant of the catalog's `to92` item
Pins: 3; types: power 1, ground 1, signal 1

## Pins
Names are Analog Devices' (+VS, VOUT, GND); the numbers, names and types equal the `tmp36` variant of the `to92` item.

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | `+VS` | Positive supply, 2.7 V to 5.5 V | Positive Versorgung, 2,7 V bis 5,5 V | power |
| 2 | `VOUT` | Analogue temperature output: 10 mV/°C with a 0.5 V offset, 750 mV at 25 °C | Analoger Temperaturausgang: 10 mV/°C mit 0,5 V Offset, 750 mV bei 25 °C | signal |
| 3 | `GND` | Ground | Masse | ground |


## View
Shape `to`, package `to92`, 3 pins. Figure 4 (page 1 rendered and viewed) is a 'BOTTOM VIEW' of the T-3 (TO-92) with 1 2 3 and the caption 'PIN 1, +VS; PIN 2, VOUT; PIN 3, GND'. The catalog draws TO-92 from the front (flat side towards the viewer), left to right 1, 2, 3, as for the existing variant.

## Sources
1. Analog Devices, Low Voltage Temperature Sensors TMP35/TMP36/TMP37, Rev. F (©1996-2010), copy at https://dlnmh9ip6v2uc.cloudfront.net/datasheets/Sensors/Temp/TMP35_36_37.pdf (analog.com timed out; the copy is Sparkfun's host of the maker's PDF, printed 'Rev. F'). Pins: p. 1 Figure 4. Specs: p. 3 Table 1. Accessed 2026-12-02.

## Cross-check
One maker document (a mirror of it). The order equals the existing catalog variant and the LM35.

## Choices
- Accuracy: F grade at 25 °C: typical ±1 °C, maximum ±2 °C; over the rated temperature range typical ±2 °C, maximum ±3 °C (G grade is looser).
- Supply current 50 µA maximum is the 'Supply Current (ON)' row ('Unloaded').
- `iout` 50 µA is the 'Output Load Current' range (0 to 50 µA).
- The rated temperature range -40 °C to +125 °C is the TMP36's scale-factor row.

## Specs
| Param | Value | Condition | Source (page / table) |
| --- | --- | --- | --- |
| type | Low-voltage analogue Celsius temperature sensor |  | Analog Devices TMP35/TMP36/TMP37 Rev. F, p. 1 title |
| interface | Analogue voltage output, 10 mV/°C with 500 mV offset |  | Analog Devices TMP35/TMP36/TMP37 Rev. F, p. 3, Table 1: Scale Factor, TMP36; TMP36 Output Voltage |
| vsupply | min 2.7 V, max 5.5 V |  | Analog Devices TMP35/TMP36/TMP37 Rev. F, p. 3, Table 1: Power Supply, Supply Range |
| icc | max 50 µA | supply current, unloaded, shutdown off | Analog Devices TMP35/TMP36/TMP37 Rev. F, p. 3, Table 1: Supply Current (ON) |
| iout | max 50 µA | output load current range 0 µA to 50 µA | Analog Devices TMP35/TMP36/TMP37 Rev. F, p. 3, Table 1: Output Load Current IL |
| trange | min -40 °C, max 125 °C |  | Analog Devices TMP35/TMP36/TMP37 Rev. F, p. 3, Table 1: Scale Factor, TMP36 (-40 °C ≤ TA ≤ +125 °C) |
| accuracy | typ 1 °C, max 2 °C | ±, TA = 25 °C, F grade (G grade ±3 °C) | Analog Devices TMP35/TMP36/TMP37 Rev. F, p. 3, Table 1: Accuracy |
| accuracy | typ 2 °C, max 3 °C | ±, over the rated temperature range, F grade (G grade ±4 °C) | Analog Devices TMP35/TMP36/TMP37 Rev. F, p. 3, Table 1: Accuracy |

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| 1 | `+VS` | power | Analog Devices TMP35/TMP36/TMP37 Rev. F, page 1 Figure 4 T-3 (TO-92): 'PIN 1, +VS; PIN 2, VOUT; PIN 3, GND' (bottom view) |
| 2 | `VOUT` | signal | Analog Devices TMP35/TMP36/TMP37 Rev. F, page 1 Figure 4 T-3 (TO-92): 'PIN 1, +VS; PIN 2, VOUT; PIN 3, GND' (bottom view) |
| 3 | `GND` | ground | Analog Devices TMP35/TMP36/TMP37 Rev. F, page 1 Figure 4 T-3 (TO-92): 'PIN 1, +VS; PIN 2, VOUT; PIN 3, GND' (bottom view) |

Counts for the vector: power 1, ground 1, signal 1; spec_count 8.

UNVERIFIED: the mirror is not the maker's own host; the document identifies itself as Analog Devices Rev. F.
