# ATmega2560 / ATmega1280 / ATmega640 (TQFP-100)

100-pin AVR family used on Arduino Mega boards. TQFP-100, top view.

USART0 to USART3 use ports E, D, H and J respectively. The sixteen ADC inputs span ports F and K. The numbers follow the IC package.

## Evidence

- [Atmel ATmega640/1280/2560 2549Q, p. 2, Fig. 1-1, TQFP-100](https://ww1.microchip.com/downloads/en/DeviceDoc/Atmel-2549-8-bit-AVR-Microcontroller-ATmega640-1280-1281-2560-2561_datasheet.pdf)

## Pin assignment

Top view with pin 1 at the upper left. Numbering proceeds counter-clockwise.

| Pin | Signal | Function |
| --- | --- | --- |
| 1 | PG5 | Port G bit 5 |
| 2 | PE0/RXD0 | Port E bit 0, UART receive 0 |
| 3 | PE1/TXD0 | Port E bit 1, UART transmit 0 |
| 4 | PE2 | Port E bit 2 |
| 5 | PE3 | Port E bit 3 |
| 6 | PE4 | Port E bit 4 |
| 7 | PE5 | Port E bit 5 |
| 8 | PE6 | Port E bit 6 |
| 9 | PE7 | Port E bit 7 |
| 10 | VCC | Positive supply |
| 11 | GND | Ground |
| 12 | PH0/RXD2 | Port H bit 0, UART receive 2 |
| 13 | PH1/TXD2 | Port H bit 1, UART transmit 2 |
| 14 | PH2 | Port H bit 2 |
| 15 | PH3 | Port H bit 3 |
| 16 | PH4 | Port H bit 4 |
| 17 | PH5 | Port H bit 5 |
| 18 | PH6 | Port H bit 6 |
| 19 | PB0/SS | Port B bit 0, SPI select |
| 20 | PB1/SCK | Port B bit 1, SPI clock |
| 21 | PB2/MOSI | Port B bit 2, SPI controller data out |
| 22 | PB3/MISO | Port B bit 3, SPI controller data in |
| 23 | PB4 | Port B bit 4 |
| 24 | PB5 | Port B bit 5 |
| 25 | PB6 | Port B bit 6 |
| 26 | PB7 | Port B bit 7 |
| 27 | PH7 | Port H bit 7 |
| 28 | PG3/TOSC2 | Port G bit 3, TOSC2 |
| 29 | PG4/TOSC1 | Port G bit 4, TOSC1 |
| 30 | RESET | Active-low reset input |
| 31 | VCC | Positive supply |
| 32 | GND | Ground |
| 33 | XTAL2 | Oscillator output |
| 34 | XTAL1 | Oscillator input |
| 35 | PL0 | Port L bit 0 |
| 36 | PL1 | Port L bit 1 |
| 37 | PL2 | Port L bit 2 |
| 38 | PL3 | Port L bit 3 |
| 39 | PL4 | Port L bit 4 |
| 40 | PL5 | Port L bit 5 |
| 41 | PL6 | Port L bit 6 |
| 42 | PL7 | Port L bit 7 |
| 43 | PD0/SCL | Port D bit 0, I²C clock |
| 44 | PD1/SDA | Port D bit 1, I²C data |
| 45 | PD2/RXD1 | Port D bit 2, UART receive 1 |
| 46 | PD3/TXD1 | Port D bit 3, UART transmit 1 |
| 47 | PD4 | Port D bit 4 |
| 48 | PD5 | Port D bit 5 |
| 49 | PD6 | Port D bit 6 |
| 50 | PD7 | Port D bit 7 |
| 51 | PG0/WR | Port G bit 0, External memory write |
| 52 | PG1/RD | Port G bit 1, External memory read |
| 53 | PC0/A8 | Port C bit 0, address bit 8 |
| 54 | PC1/A9 | Port C bit 1, address bit 9 |
| 55 | PC2/A10 | Port C bit 2, address bit 10 |
| 56 | PC3/A11 | Port C bit 3, address bit 11 |
| 57 | PC4/A12 | Port C bit 4, address bit 12 |
| 58 | PC5/A13 | Port C bit 5, address bit 13 |
| 59 | PC6/A14 | Port C bit 6, address bit 14 |
| 60 | PC7/A15 | Port C bit 7, address bit 15 |
| 61 | VCC | Positive supply |
| 62 | GND | Ground |
| 63 | PJ0/RXD3 | Port J bit 0, UART receive 3 |
| 64 | PJ1/TXD3 | Port J bit 1, UART transmit 3 |
| 65 | PJ2 | Port J bit 2 |
| 66 | PJ3 | Port J bit 3 |
| 67 | PJ4 | Port J bit 4 |
| 68 | PJ5 | Port J bit 5 |
| 69 | PJ6 | Port J bit 6 |
| 70 | PG2/ALE | Port G bit 2, ALE |
| 71 | PA7/AD7 | Port A bit 7, multiplexed address/data bit 7 |
| 72 | PA6/AD6 | Port A bit 6, multiplexed address/data bit 6 |
| 73 | PA5/AD5 | Port A bit 5, multiplexed address/data bit 5 |
| 74 | PA4/AD4 | Port A bit 4, multiplexed address/data bit 4 |
| 75 | PA3/AD3 | Port A bit 3, multiplexed address/data bit 3 |
| 76 | PA2/AD2 | Port A bit 2, multiplexed address/data bit 2 |
| 77 | PA1/AD1 | Port A bit 1, multiplexed address/data bit 1 |
| 78 | PA0/AD0 | Port A bit 0, multiplexed address/data bit 0 |
| 79 | PJ7 | Port J bit 7 |
| 80 | VCC | Positive supply |
| 81 | GND | Ground |
| 82 | PK7/ADC15 | Port K bit 7, analog input 15 |
| 83 | PK6/ADC14 | Port K bit 6, analog input 14 |
| 84 | PK5/ADC13 | Port K bit 5, analog input 13 |
| 85 | PK4/ADC12 | Port K bit 4, analog input 12 |
| 86 | PK3/ADC11 | Port K bit 3, analog input 11 |
| 87 | PK2/ADC10 | Port K bit 2, analog input 10 |
| 88 | PK1/ADC9 | Port K bit 1, analog input 9 |
| 89 | PK0/ADC8 | Port K bit 0, analog input 8 |
| 90 | PF7/ADC7 | Port F bit 7, analog input 7 |
| 91 | PF6/ADC6 | Port F bit 6, analog input 6 |
| 92 | PF5/ADC5 | Port F bit 5, analog input 5 |
| 93 | PF4/ADC4 | Port F bit 4, analog input 4 |
| 94 | PF3/ADC3 | Port F bit 3, analog input 3 |
| 95 | PF2/ADC2 | Port F bit 2, analog input 2 |
| 96 | PF1/ADC1 | Port F bit 1, analog input 1 |
| 97 | PF0/ADC0 | Port F bit 0, analog input 0 |
| 98 | AREF | ADC reference voltage |
| 99 | GND | Ground |
| 100 | AVCC | Analog supply |
