# rpi_csi_22 — Raspberry Pi CSI-2 (22 pin)

Mini camera connector with four data lanes at 0.5 mm pitch.

Board connector, pin 1 on the left Align the drawing with the pin 1 mark. The cable contact side depends on the connector. CAM_IO functions vary by module.

## References

- [Raspberry Pi Camera documentation, 22-pin connector pinout](https://www.raspberrypi.com/documentation/accessories/camera.html)

## Contacts

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | GND | Ground | Masse | ground |
| 2 | CAM_DN0 | D-PHY data lane 0 (−) | D-PHY-Datenspur 0 (−) | data |
| 3 | CAM_DP0 | D-PHY data lane 0 (+) | D-PHY-Datenspur 0 (+) | data |
| 4 | GND | Ground | Masse | ground |
| 5 | CAM_DN1 | D-PHY data lane 1 (−) | D-PHY-Datenspur 1 (−) | data |
| 6 | CAM_DP1 | D-PHY data lane 1 (+) | D-PHY-Datenspur 1 (+) | data |
| 7 | GND | Ground | Masse | ground |
| 8 | CAM_CN | D-PHY clock (−) | D-PHY-Takt (−) | signal |
| 9 | CAM_CP | D-PHY clock (+) | D-PHY-Takt (+) | signal |
| 10 | GND | Ground | Masse | ground |
| 11 | CAM_DN2 | D-PHY data lane 2 (−) | D-PHY-Datenspur 2 (−) | data |
| 12 | CAM_DP2 | D-PHY data lane 2 (+) | D-PHY-Datenspur 2 (+) | data |
| 13 | GND | Ground | Masse | ground |
| 14 | CAM_DN3 | D-PHY data lane 3 (−) | D-PHY-Datenspur 3 (−) | data |
| 15 | CAM_DP3 | D-PHY data lane 3 (+) | D-PHY-Datenspur 3 (+) | data |
| 16 | GND | Ground | Masse | ground |
| 17 | CAM_IO0 | Camera control, module dependent | Kamerasteuerung, modulabhängig | io |
| 18 | CAM_IO1 | Camera control, module dependent | Kamerasteuerung, modulabhängig | io |
| 19 | GND | Ground | Masse | ground |
| 20 | SCL | I²C serial clock | I²C-Takt | signal |
| 21 | SDA | I²C serial data | I²C-Daten | data |
| 22 | 3V3 | 3.3 V supply rail | 3,3-V-Schiene | power |

## Key data

- type — Camera connector
- interface — MIPI CSI-2
