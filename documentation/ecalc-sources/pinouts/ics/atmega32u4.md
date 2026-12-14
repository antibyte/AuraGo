# ATmega32U4 / ATmega16U4 (TQFP-44)

USB AVR used in the Arduino Leonardo and Pro Micro. TQFP-44, top view.

USB uses pins 3 and 4. The separate hardware UART uses PD2 and PD3. These are IC numbers, independent of board header labels.

## Evidence

- [Atmel ATmega16U4/32U4 7766J, p. 3, Fig. 1-1, TQFP-44](https://ww1.microchip.com/downloads/en/DeviceDoc/Atmel-7766-8-bit-AVR-ATmega16U4-32U4_Datasheet.pdf)

## Pin assignment

Top view with pin 1 at the upper left. Numbering proceeds counter-clockwise.

| Pin | Signal | Function |
| --- | --- | --- |
| 1 | PE6/INT6 | Port E bit 6, INT6 |
| 2 | UVCC | USB supply |
| 3 | D- | USB differential data line D− |
| 4 | D+ | USB differential data line D+ |
| 5 | UGND | USB ground |
| 6 | UCAP | USB regulator capacitor |
| 7 | VBUS | USB bus voltage |
| 8 | PB0/SS | Port B bit 0, SPI select |
| 9 | PB1/SCK | Port B bit 1, SPI clock |
| 10 | PB2/MOSI | Port B bit 2, SPI controller data out |
| 11 | PB3/MISO | Port B bit 3, SPI controller data in |
| 12 | PB7 | Port B bit 7 |
| 13 | RESET | Active-low reset input |
| 14 | VCC | Positive supply |
| 15 | GND | Ground |
| 16 | XTAL2 | Oscillator output |
| 17 | XTAL1 | Oscillator input |
| 18 | PD0/SCL | Port D bit 0, I²C clock |
| 19 | PD1/SDA | Port D bit 1, I²C data |
| 20 | PD2/RXD1 | Port D bit 2, UART receive 1 |
| 21 | PD3/TXD1 | Port D bit 3, UART transmit 1 |
| 22 | PD5 | Port D bit 5 |
| 23 | GND | Ground |
| 24 | AVCC | Analog supply |
| 25 | PD4/ADC8 | Port D bit 4, analog input 8 |
| 26 | PD6/ADC9 | Port D bit 6, analog input 9 |
| 27 | PD7/ADC10 | Port D bit 7, analog input 10 |
| 28 | PB4/ADC11 | Port B bit 4, analog input 11 |
| 29 | PB5/ADC12 | Port B bit 5, analog input 12 |
| 30 | PB6/ADC13 | Port B bit 6, analog input 13 |
| 31 | PC6 | Port C bit 6 |
| 32 | PC7 | Port C bit 7 |
| 33 | PE2/HWB | Port E bit 2, HWB |
| 34 | VCC | Positive supply |
| 35 | GND | Ground |
| 36 | PF7/ADC7 | Port F bit 7, analog input 7 |
| 37 | PF6/ADC6 | Port F bit 6, analog input 6 |
| 38 | PF5/ADC5 | Port F bit 5, analog input 5 |
| 39 | PF4/ADC4 | Port F bit 4, analog input 4 |
| 40 | PF1/ADC1 | Port F bit 1, analog input 1 |
| 41 | PF0/ADC0 | Port F bit 0, analog input 0 |
| 42 | AREF | ADC reference voltage |
| 43 | GND | Ground |
| 44 | AVCC | Analog supply |
