# rpi_dsi_15 — Raspberry Pi 4 DSI (15 pin)

Display connector J4 on Raspberry Pi 4 Model B. Pin 1 is the end next to data lane 1.

Board connector, pin 1 on the left The clock is on pins 5 and 6. Pins 14 and 15 both supply 3.3 V. Check the DSI marking before connecting a flat cable.

## References

- [Raspberry Pi 4 Model B reduced schematics, J4 DISPLAY, contacts 1–15](https://pip-assets.raspberrypi.com/categories/545-raspberry-pi-4-model-b/documents/RP-008345-DS-1-raspberry-pi-4-reduced-schematics.pdf)

## Contacts

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | GND | Ground | Masse | ground |
| 2 | DSI1_DN1 | D-PHY data lane 1 (−) | D-PHY-Datenspur 1 (−) | data |
| 3 | DSI1_DP1 | D-PHY data lane 1 (+) | D-PHY-Datenspur 1 (+) | data |
| 4 | GND | Ground | Masse | ground |
| 5 | DSI1_CN | D-PHY clock (−) | D-PHY-Takt (−) | signal |
| 6 | DSI1_CP | D-PHY clock (+) | D-PHY-Takt (+) | signal |
| 7 | GND | Ground | Masse | ground |
| 8 | DSI1_DN0 | D-PHY data lane 0 (−) | D-PHY-Datenspur 0 (−) | data |
| 9 | DSI1_DP0 | D-PHY data lane 0 (+) | D-PHY-Datenspur 0 (+) | data |
| 10 | GND | Ground | Masse | ground |
| 11 | SCL0 | I²C0 clock | I²C0-Takt | signal |
| 12 | SDA0 | I²C0 serial data | I²C0-Daten | data |
| 13 | GND | Ground | Masse | ground |
| 14 | 3V3 | 3.3 V supply rail | 3,3-V-Schiene | power |
| 15 | 3V3 | 3.3 V supply rail | 3,3-V-Schiene | power |

## Key data

- type — Display connector
- interface — MIPI DSI
