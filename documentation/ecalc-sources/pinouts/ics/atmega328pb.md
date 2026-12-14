# ATmega328PB (TQFP-32)

AVR with a second set of serial interfaces and Port E. TQFP-32, top view.

This is the PB version. PE0 and PE1 occupy pins 3 and 6. The second USART uses PB3 and PB4.

## Evidence

- [Microchip ATmega328PB DS40001906C, p. 14, Fig. 5-1, 32 TQFP](https://ww1.microchip.com/downloads/aemDocuments/documents/MCU08/ProductDocuments/DataSheets/40001906C.pdf)

## Pin assignment

Top view with pin 1 at the upper left. Numbering proceeds counter-clockwise.

| Pin | Signal | Function |
| --- | --- | --- |
| 1 | PD3/INT1 | Port D bit 3, INT1 |
| 2 | PD4 | Port D bit 4 |
| 3 | PE0/SDA1 | Port E bit 0, I²C data 1 |
| 4 | VCC | Positive supply |
| 5 | GND | Ground |
| 6 | PE1/SCL1 | Port E bit 1, I²C clock 1 |
| 7 | PB6/XTAL1 | Port B bit 6, Oscillator input |
| 8 | PB7/XTAL2 | Port B bit 7, Oscillator output |
| 9 | PD5 | Port D bit 5 |
| 10 | PD6 | Port D bit 6 |
| 11 | PD7 | Port D bit 7 |
| 12 | PB0 | Port B bit 0 |
| 13 | PB1 | Port B bit 1 |
| 14 | PB2/SS0 | Port B bit 2, SS0 |
| 15 | PB3/MOSI0 | Port B bit 3, SPI controller data out 0 |
| 16 | PB4/MISO0 | Port B bit 4, SPI controller data in 0 |
| 17 | PB5/SCK0 | Port B bit 5, SPI clock 0 |
| 18 | AVCC | Analog supply |
| 19 | PE2/ADC6 | Port E bit 2, analog input 6 |
| 20 | AREF | ADC reference voltage |
| 21 | GND | Ground |
| 22 | PE3/ADC7 | Port E bit 3, analog input 7 |
| 23 | PC0/ADC0 | Port C bit 0, analog input 0 |
| 24 | PC1/ADC1 | Port C bit 1, analog input 1 |
| 25 | PC2/ADC2 | Port C bit 2, analog input 2 |
| 26 | PC3/ADC3 | Port C bit 3, analog input 3 |
| 27 | PC4/SDA0 | Port C bit 4, I²C data 0 |
| 28 | PC5/SCL0 | Port C bit 5, I²C clock 0 |
| 29 | PC6/RESET | Port C bit 6, Active-low reset |
| 30 | PD0/RXD0 | Port D bit 0, UART receive 0 |
| 31 | PD1/TXD0 | Port D bit 1, UART transmit 0 |
| 32 | PD2/INT0 | Port D bit 2, INT0 |
