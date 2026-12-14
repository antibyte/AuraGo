# ATmega128 (TQFP-64)

AVR with external memory bus and 128 KB flash. TQFP-64, top view.

Serial programming uses PE0 and PE1 for data and PB1 for the clock. PB2 and PB3 belong to the application SPI port.

## Evidence

- [Atmel ATmega128 2467X, p. 2, Fig. 1, TQFP and serial programming section](https://ww1.microchip.com/downloads/en/DeviceDoc/doc2467.pdf)

## Pin assignment

Top view with pin 1 at the upper left. Numbering proceeds counter-clockwise.

| Pin | Signal | Function |
| --- | --- | --- |
| 1 | PEN | Serial programming enable |
| 2 | PE0/RXD0 | Port E bit 0, UART receive 0 |
| 3 | PE1/TXD0 | Port E bit 1, UART transmit 0 |
| 4 | PE2 | Port E bit 2 |
| 5 | PE3 | Port E bit 3 |
| 6 | PE4 | Port E bit 4 |
| 7 | PE5 | Port E bit 5 |
| 8 | PE6 | Port E bit 6 |
| 9 | PE7 | Port E bit 7 |
| 10 | PB0/SS | Port B bit 0, SPI select |
| 11 | PB1/SCK | Port B bit 1, SPI clock |
| 12 | PB2/MOSI | Port B bit 2, SPI controller data out |
| 13 | PB3/MISO | Port B bit 3, SPI controller data in |
| 14 | PB4 | Port B bit 4 |
| 15 | PB5 | Port B bit 5 |
| 16 | PB6 | Port B bit 6 |
| 17 | PB7 | Port B bit 7 |
| 18 | PG3/TOSC2 | Port G bit 3, TOSC2 |
| 19 | PG4/TOSC1 | Port G bit 4, TOSC1 |
| 20 | RESET | Active-low reset input |
| 21 | VCC | Positive supply |
| 22 | GND | Ground |
| 23 | XTAL2 | Oscillator output |
| 24 | XTAL1 | Oscillator input |
| 25 | PD0/SCL | Port D bit 0, I²C clock |
| 26 | PD1/SDA | Port D bit 1, I²C data |
| 27 | PD2/RXD1 | Port D bit 2, UART receive 1 |
| 28 | PD3/TXD1 | Port D bit 3, UART transmit 1 |
| 29 | PD4 | Port D bit 4 |
| 30 | PD5 | Port D bit 5 |
| 31 | PD6 | Port D bit 6 |
| 32 | PD7 | Port D bit 7 |
| 33 | PG0/WR | Port G bit 0, External memory write |
| 34 | PG1/RD | Port G bit 1, External memory read |
| 35 | PC0/A8 | Port C bit 0, address bit 8 |
| 36 | PC1/A9 | Port C bit 1, address bit 9 |
| 37 | PC2/A10 | Port C bit 2, address bit 10 |
| 38 | PC3/A11 | Port C bit 3, address bit 11 |
| 39 | PC4/A12 | Port C bit 4, address bit 12 |
| 40 | PC5/A13 | Port C bit 5, address bit 13 |
| 41 | PC6/A14 | Port C bit 6, address bit 14 |
| 42 | PC7/A15 | Port C bit 7, address bit 15 |
| 43 | PG2/ALE | Port G bit 2, ALE |
| 44 | PA7/AD7 | Port A bit 7, multiplexed address/data bit 7 |
| 45 | PA6/AD6 | Port A bit 6, multiplexed address/data bit 6 |
| 46 | PA5/AD5 | Port A bit 5, multiplexed address/data bit 5 |
| 47 | PA4/AD4 | Port A bit 4, multiplexed address/data bit 4 |
| 48 | PA3/AD3 | Port A bit 3, multiplexed address/data bit 3 |
| 49 | PA2/AD2 | Port A bit 2, multiplexed address/data bit 2 |
| 50 | PA1/AD1 | Port A bit 1, multiplexed address/data bit 1 |
| 51 | PA0/AD0 | Port A bit 0, multiplexed address/data bit 0 |
| 52 | VCC | Positive supply |
| 53 | GND | Ground |
| 54 | PF7/ADC7 | Port F bit 7, analog input 7 |
| 55 | PF6/ADC6 | Port F bit 6, analog input 6 |
| 56 | PF5/ADC5 | Port F bit 5, analog input 5 |
| 57 | PF4/ADC4 | Port F bit 4, analog input 4 |
| 58 | PF3/ADC3 | Port F bit 3, analog input 3 |
| 59 | PF2/ADC2 | Port F bit 2, analog input 2 |
| 60 | PF1/ADC1 | Port F bit 1, analog input 1 |
| 61 | PF0/ADC0 | Port F bit 0, analog input 0 |
| 62 | AREF | ADC reference voltage |
| 63 | GND | Ground |
| 64 | AVCC | Analog supply |
