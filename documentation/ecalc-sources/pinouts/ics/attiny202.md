# ATtiny202 / ATtiny402 (SOIC-8)

tinyAVR 0-series MCU with single-wire programming. SOIC-8, top view.

PA0 shares UPDI with the configurable reset function. TWI uses PA1 and PA2.

## Evidence

- [Microchip ATtiny202/204/402/404/406 DS40002318A, pp. 13–15 and 17, SOIC-8 and multiplexing table](https://ww1.microchip.com/downloads/en/DeviceDoc/ATtiny202-204-402-404-406-DataSheet-DS40002318A.pdf)

## Pin assignment

Top view with pin 1 at the upper left. Numbering proceeds counter-clockwise.

| Pin | Signal | Function |
| --- | --- | --- |
| 1 | VDD | Positive supply |
| 2 | PA6 | Port A bit 6 |
| 3 | PA7 | Port A bit 7 |
| 4 | PA1/SDA | Port A bit 1, I²C data |
| 5 | PA2/SCL | Port A bit 2, I²C clock |
| 6 | PA0/UPDI | Port A bit 0, Programming and debugging |
| 7 | PA3/EXTCLK | Port A bit 3, External clock input |
| 8 | GND | Ground |
