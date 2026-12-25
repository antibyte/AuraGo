# arduino_nano_r4 — Arduino Nano R4

Nano R4 with USB-C at the top. JP1 runs down the left side and JP2 up the right. Q.1–Q.4 are the Qwiic contacts.

Component side. Rows follow the header positions in the top view. Qwiic uses I²C0 at 3.3 V. A4 and A5 use I²C1. D4 and D5 need an external CAN transceiver to drive the bus.

JP numbers follow the two tabulated headers. Q numbers are the four indicated contact numbers of the Qwiic port. Separate solder pads such as VBATT are outside the scope of this drawing.

## References

- [Arduino Nano R4 ABX00142, full pinout and datasheet §4.1](https://docs.arduino.cc/resources/pinouts/ABX00142-full-pinout.pdf)
- [Arduino Nano R4 ABX00142, full pinout and datasheet §4.1](https://docs.arduino.cc/resources/datasheets/ABX00142-datasheet.pdf)

## Contacts

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| JP1.1 | D13 | SPI clock and on-board LED | SPI-Takt und Onboard-LED | io |
| JP1.2 | 3V3 | 3.3 V supply rail | 3,3-V-Schiene | power |
| JP1.3 | AREF | Analogue reference | Analoge Referenzspannung | power |
| JP1.4 | A0 | Analogue input 0 · D14 · DAC | Analogeingang 0 · D14 · DAC | io |
| JP1.5 | A1 | Analogue input 1 · D15 · OPAMP + | Analogeingang 1 · D15 · OPAMP + | io |
| JP1.6 | A2 | Analogue input 2 · D16 · OPAMP − | Analogeingang 2 · D16 · OPAMP − | io |
| JP1.7 | A3 | Analogue input 3 · D17 · OPAMP OUT | Analogeingang 3 · D17 · OPAMP OUT | io |
| JP1.8 | A4 | Analogue input 4 · D18 · I²C1 SDA | Analogeingang 4 · D18 · I²C1 SDA | io |
| JP1.9 | A5 | Analogue input 5 · D19 · I²C1 SCL | Analogeingang 5 · D19 · I²C1 SCL | io |
| JP1.10 | A6 | Analogue input 6 · D20 | Analogeingang 6 · D20 | io |
| JP1.11 | A7 | Analogue input 7 · D21 | Analogeingang 7 · D21 | io |
| JP1.12 | 5V | 5 V supply rail | 5-V-Schiene | power |
| JP1.13 | BOOT | Boot mode selection | Auswahl des Startmodus | signal |
| JP1.14 | GND | Ground | Masse | ground |
| JP1.15 | VIN | Supply input | Versorgungseingang | power |
| JP2.1 | D1 | UART TX | UART TX | io |
| JP2.2 | D0 | UART RX | UART RX | io |
| JP2.3 | RST# | Reset input, active low | Reset-Eingang, aktiv bei Low | signal |
| JP2.4 | GND | Ground | Masse | ground |
| JP2.5 | D2 | GPIO | GPIO | io |
| JP2.6 | D3 | PWM | PWM | io |
| JP2.7 | D4 | CAN TX | CAN TX | io |
| JP2.8 | D5 | PWM · CAN RX | PWM · CAN RX | io |
| JP2.9 | D6 | PWM | PWM | io |
| JP2.10 | D7 | GPIO | GPIO | io |
| JP2.11 | D8 | GPIO | GPIO | io |
| JP2.12 | D9 | PWM | PWM | io |
| JP2.13 | D10 | PWM · SPI CS | PWM · SPI CS | io |
| JP2.14 | D11 | PWM · SPI COPI | PWM · SPI COPI | io |
| JP2.15 | D12 | SPI CIPO | SPI CIPO | io |
| Q.1 | GND | Ground | Masse | ground |
| Q.2 | 3V3 | 3.3 V supply rail | 3,3-V-Schiene | power |
| Q.3 | SDA0 | I²C0 serial data | I²C0-Daten | data |
| Q.4 | SCL0 | I²C0 clock | I²C0-Takt | signal |

## Key data

- type — Renesas RA4M1
- interface — USB-C / I²C / SPI / UART
