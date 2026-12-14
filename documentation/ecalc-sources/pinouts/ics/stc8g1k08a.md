# STC8G1K08A (SOP-8)

Compact STC 1T MCU with ADC inputs. SOP-8, top view.

P5.4 defaults to GPIO and can be set to reset. ADC0 to ADC3 are on P3.0 to P3.3. ADC4 and ADC5 use P5.4 and P5.5.

## Evidence

- [STC8G1K08A Series Features, pp. 4–5, section 2.1, SOP8](https://www.stcmicro.com/datasheet/STC8G1K08A_Features.pdf)

## Pin assignment

Top view with pin 1 at the upper left. Numbering proceeds counter-clockwise.

| Pin | Signal | Function |
| --- | --- | --- |
| 1 | P5.4/RST | Port 5 bit 4, Active-low reset |
| 2 | VCC/AVCC | Digital and analog supply |
| 3 | P5.5/ADC5 | Port 5 bit 5, analog input 5 |
| 4 | GND/AGND | Digital and analog ground |
| 5 | P3.0/RXD | Port 3 bit 0, UART receive |
| 6 | P3.1/TXD | Port 3 bit 1, UART transmit |
| 7 | P3.2/SCL | Port 3 bit 2, I²C clock |
| 8 | P3.3/SDA | Port 3 bit 3, I²C data |
