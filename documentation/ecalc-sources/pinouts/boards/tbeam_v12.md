# LILYGO T-Beam V1.2 · SX1262

Header map of the ESP32 T-Beam with the ESP32 end up. L follows U12 and R follows U14 on the V1.2 schematic.

Component side, oriented as described. GPIO32 and 33 also appear as radio signals. Supply pads are named by schematic net. Check actual voltage and PMU configuration before powering an accessory.

## Evidence

LILYGO T-Beam V1.2 schematic, sheet 4, U12/U14 · T-Beam hardware guide · Chiptron header cross-check

- <https://raw.githubusercontent.com/Xinyuan-LilyGO/LilyGo-LoRa-Series/master/schematic/LilyGo_TBeam_V1.2.pdf>
- <https://raw.githubusercontent.com/Xinyuan-LilyGO/LilyGo-LoRa-Series/master/docs/en/t_beam/t_beam_hw.md>
- <https://chiptron.eu/pinouts/lilygo-t-beam-pinout/>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| L1 | VSYS | System power rail | power |
| L2 | GND | Ground | ground |
| L3 | GPIO2 | Digital I/O 2 | io |
| L4 | GPIO13 | Digital I/O 13 | io |
| L5 | GPIO14 | Digital I/O 14 | io |
| L6 | GPIO25 | Digital I/O 25 | io |
| L7 | GPIO33 | Digital I/O 33 | io |
| L8 | GPIO32 | Digital I/O 32 | io |
| L9 | IO35/IRQ | Power management interrupt | signal |
| L10 | GPIO15 | Digital I/O 15 | io |
| L11 | EN | ESP32 chip enable and reset | signal |
| L12 | GPIO39 | Input-only GPIO 39 | signal |
| L13 | GPIO36 | Input-only GPIO 36 | signal |
| R1 | IO1/TX | UART transmit data | data |
| R2 | IO3/RX | UART receive data | data |
| R3 | IO23/RST | Radio reset | signal |
| R4 | IO4/LED | On-board LED and GPIO | io |
| R5 | IO0/BOOT | Boot strap and button input | io |
| R6 | GND | Ground | ground |
| R7 | VCC_2_5V | Expansion supply, check fitted option | power |
| R8 | GND | Ground | ground |
| R9 | IO22/SCL | I²C serial clock | signal |
| R10 | IO21/SDA | I²C serial data | data |
| R11 | VCC_2_5V | Expansion supply, check fitted option | power |
| R12 | IO32/BUSY | SX1262 busy indication | signal |
| R13 | IO33/DIO1 | SX1262 interrupt | signal |

## Key data

- type — U12 / U14 · 2 × 13
- interface — ESP32 · AXP2101 · GNSS
