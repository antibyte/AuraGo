# ATmega1284P / ATmega644PA (DIP-40)

40-pin AVR with two serial ports. DIP-40, top view.

The serial ports are on PD0 to PD3. With JTAG enabled, PC2 to PC5 serve as debug pins.

## Evidence

- [Microchip megaAVR DS40002070B, p. 11, Fig. 1-1, 40-pin PDIP](https://ww1.microchip.com/downloads/aemDocuments/documents/MCU08/ProductDocuments/DataSheets/ATmega164A_PA-324A_PA-644A_PA-1284_P_Data-Sheet-40002070B.pdf)

## Pin assignment

Top view with pin 1 at the upper left. Numbering proceeds counter-clockwise.

| Pin | Signal | Function |
| --- | --- | --- |
| 1 | PB0 | Port B bit 0 |
| 2 | PB1 | Port B bit 1 |
| 3 | PB2/INT2 | Port B bit 2, INT2 |
| 4 | PB3 | Port B bit 3 |
| 5 | PB4/SS | Port B bit 4, SPI select |
| 6 | PB5/MOSI | Port B bit 5, SPI controller data out |
| 7 | PB6/MISO | Port B bit 6, SPI controller data in |
| 8 | PB7/SCK | Port B bit 7, SPI clock |
| 9 | RESET | Active-low reset input |
| 10 | VCC | Positive supply |
| 11 | GND | Ground |
| 12 | XTAL2 | Oscillator output |
| 13 | XTAL1 | Oscillator input |
| 14 | PD0/RXD0 | Port D bit 0, UART receive 0 |
| 15 | PD1/TXD0 | Port D bit 1, UART transmit 0 |
| 16 | PD2/RXD1 | Port D bit 2, UART receive 1 |
| 17 | PD3/TXD1 | Port D bit 3, UART transmit 1 |
| 18 | PD4 | Port D bit 4 |
| 19 | PD5 | Port D bit 5 |
| 20 | PD6 | Port D bit 6 |
| 21 | PD7 | Port D bit 7 |
| 22 | PC0/SCL | Port C bit 0, I²C clock |
| 23 | PC1/SDA | Port C bit 1, I²C data |
| 24 | PC2/TCK | Port C bit 2, TCK |
| 25 | PC3/TMS | Port C bit 3, TMS |
| 26 | PC4/TDO | Port C bit 4, TDO |
| 27 | PC5/TDI | Port C bit 5, TDI |
| 28 | PC6/TOSC1 | Port C bit 6, TOSC1 |
| 29 | PC7/TOSC2 | Port C bit 7, TOSC2 |
| 30 | AVCC | Analog supply |
| 31 | GND | Ground |
| 32 | AREF | ADC reference voltage |
| 33 | PA7/ADC7 | Port A bit 7, analog input 7 |
| 34 | PA6/ADC6 | Port A bit 6, analog input 6 |
| 35 | PA5/ADC5 | Port A bit 5, analog input 5 |
| 36 | PA4/ADC4 | Port A bit 4, analog input 4 |
| 37 | PA3/ADC3 | Port A bit 3, analog input 3 |
| 38 | PA2/ADC2 | Port A bit 2, analog input 2 |
| 39 | PA1/ADC1 | Port A bit 1, analog input 1 |
| 40 | PA0/ADC0 | Port A bit 0, analog input 0 |
