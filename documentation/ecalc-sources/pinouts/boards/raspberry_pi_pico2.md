# raspberry_pi_pico2 — Raspberry Pi Pico 2

Pico 2 with forty edge contacts and three debug pads. USB at the top.

Component side. Rows follow the header positions in the top view. D1–D3 identify the separate SWD row at the bottom. RUN resets the RP2350 when held low.

## References

- [Raspberry Pi Pico 2 Datasheet, Figures 2 and 4, section 3.1](https://datasheets.raspberrypi.com/pico/pico-2-datasheet.pdf)

## Contacts

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | GP0 | I²C0 SDA · SPI0 RX · UART0 TX | I²C0 SDA · SPI0 RX · UART0 TX | io |
| 2 | GP1 | I²C0 SCL · SPI0 CSn · UART0 RX | I²C0 SCL · SPI0 CSn · UART0 RX | io |
| 3 | GND | Ground | Masse | ground |
| 4 | GP2 | I²C1 SDA · SPI0 SCK | I²C1 SDA · SPI0 SCK | io |
| 5 | GP3 | I²C1 SCL · SPI0 TX | I²C1 SCL · SPI0 TX | io |
| 6 | GP4 | I²C0 SDA · SPI0 RX · UART1 TX | I²C0 SDA · SPI0 RX · UART1 TX | io |
| 7 | GP5 | I²C0 SCL · SPI0 CSn · UART1 RX | I²C0 SCL · SPI0 CSn · UART1 RX | io |
| 8 | GND | Ground | Masse | ground |
| 9 | GP6 | I²C1 SDA · SPI0 SCK | I²C1 SDA · SPI0 SCK | io |
| 10 | GP7 | I²C1 SCL · SPI0 TX | I²C1 SCL · SPI0 TX | io |
| 11 | GP8 | I²C0 SDA · SPI1 RX · UART1 TX | I²C0 SDA · SPI1 RX · UART1 TX | io |
| 12 | GP9 | I²C0 SCL · SPI1 CSn · UART1 RX | I²C0 SCL · SPI1 CSn · UART1 RX | io |
| 13 | GND | Ground | Masse | ground |
| 14 | GP10 | I²C1 SDA · SPI1 SCK | I²C1 SDA · SPI1 SCK | io |
| 15 | GP11 | I²C1 SCL · SPI1 TX | I²C1 SCL · SPI1 TX | io |
| 16 | GP12 | I²C0 SDA · SPI1 RX · UART0 TX | I²C0 SDA · SPI1 RX · UART0 TX | io |
| 17 | GP13 | I²C0 SCL · SPI1 CSn · UART0 RX | I²C0 SCL · SPI1 CSn · UART0 RX | io |
| 18 | GND | Ground | Masse | ground |
| 19 | GP14 | I²C1 SDA · SPI1 SCK | I²C1 SDA · SPI1 SCK | io |
| 20 | GP15 | I²C1 SCL · SPI1 TX | I²C1 SCL · SPI1 TX | io |
| 21 | GP16 | I²C0 SDA · SPI0 RX · UART0 TX | I²C0 SDA · SPI0 RX · UART0 TX | io |
| 22 | GP17 | I²C0 SCL · SPI0 CSn · UART0 RX | I²C0 SCL · SPI0 CSn · UART0 RX | io |
| 23 | GND | Ground | Masse | ground |
| 24 | GP18 | I²C1 SDA · SPI0 SCK | I²C1 SDA · SPI0 SCK | io |
| 25 | GP19 | I²C1 SCL · SPI0 TX | I²C1 SCL · SPI0 TX | io |
| 26 | GP20 | I²C0 SDA | I²C0 SDA | io |
| 27 | GP21 | I²C0 SCL | I²C0 SCL | io |
| 28 | GND | Ground | Masse | ground |
| 29 | GP22 | GPIO | GPIO | io |
| 30 | RUN | RP2350 enable, pull low to reset | Freigabe des RP2350, Low zum Rücksetzen | signal |
| 31 | GP26 | ADC0 · I²C1 SDA | ADC0 · I²C1 SDA | io |
| 32 | GP27 | ADC1 · I²C1 SCL | ADC1 · I²C1 SCL | io |
| 33 | AGND | Analogue ground | Analogmasse | ground |
| 34 | GP28 | ADC2 | ADC2 | io |
| 35 | ADC_VREF | ADC supply and reference voltage | Versorgung und Referenzspannung des ADC | power |
| 36 | 3V3(OUT) | 3.3 V regulator output | 3,3-V-Reglerausgang | power |
| 37 | 3V3_EN | Regulator enable, low disables the supply | Reglerfreigabe, Low schaltet die Versorgung ab | signal |
| 38 | GND | Ground | Masse | ground |
| 39 | VSYS | System supply | Systemversorgung | power |
| 40 | VBUS | USB supply | USB-Versorgung | power |
| D1 | SWCLK | Serial Wire Debug clock | Takt für Serial Wire Debug | signal |
| D2 | GND | Ground | Masse | ground |
| D3 | SWDIO | Bidirectional debug data | Bidirektionale Debugdaten | data |

## Key data

- type — RP2350A
- interface — Micro-USB / GPIO / SWD
