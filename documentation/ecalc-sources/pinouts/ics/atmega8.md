# ATmega8 (DIP-28)

Classic megaAVR with 8 KB of flash memory. DIP-28, top view.

The serial programming lines use PB3 to PB5. The 28-pin package exposes six ADC channels.

## Evidence

- [Atmel ATmega8(L) 2486AA, p. 2, PDIP pin configuration](https://ww1.microchip.com/downloads/en/DeviceDoc/Atmel-2486-8-bit-AVR-microcontroller-ATmega8_L_datasheet.pdf)

## Pin assignment

Top view with pin 1 at the upper left. Numbering proceeds counter-clockwise.

| Pin | Signal | Function |
| --- | --- | --- |
| 1 | PC6/RESET | Port C bit 6, Active-low reset |
| 2 | PD0/RXD | Port D bit 0, UART receive |
| 3 | PD1/TXD | Port D bit 1, UART transmit |
| 4 | PD2/INT0 | Port D bit 2, INT0 |
| 5 | PD3/INT1 | Port D bit 3, INT1 |
| 6 | PD4 | Port D bit 4 |
| 7 | VCC | Positive supply |
| 8 | GND | Ground |
| 9 | PB6/XTAL1 | Port B bit 6, Oscillator input |
| 10 | PB7/XTAL2 | Port B bit 7, Oscillator output |
| 11 | PD5 | Port D bit 5 |
| 12 | PD6 | Port D bit 6 |
| 13 | PD7 | Port D bit 7 |
| 14 | PB0 | Port B bit 0 |
| 15 | PB1 | Port B bit 1 |
| 16 | PB2/SS | Port B bit 2, SPI select |
| 17 | PB3/MOSI | Port B bit 3, SPI controller data out |
| 18 | PB4/MISO | Port B bit 4, SPI controller data in |
| 19 | PB5/SCK | Port B bit 5, SPI clock |
| 20 | AVCC | Analog supply |
| 21 | AREF | ADC reference voltage |
| 22 | GND | Ground |
| 23 | PC0/ADC0 | Port C bit 0, analog input 0 |
| 24 | PC1/ADC1 | Port C bit 1, analog input 1 |
| 25 | PC2/ADC2 | Port C bit 2, analog input 2 |
| 26 | PC3/ADC3 | Port C bit 3, analog input 3 |
| 27 | PC4/SDA | Port C bit 4, I²C data |
| 28 | PC5/SCL | Port C bit 5, I²C clock |
