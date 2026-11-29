# ft232rl — FTDI FT232RL USB to serial UART (SSOP-28) / FTDI FT232RL USB-Seriell-UART (SSOP-28)

Kind: authoritative maker documents (FTDI, the only maker; two versions of its datasheet, read on third-party hosts because ftdichip.com answered HTTP 403). Part: FT232RL in the 28-lead SSOP.
Pins: 28; types: power 3, ground 4, signal 15, data 4, nc 2

## Pins
Names are FTDI's; `#` marks active low, as the datasheet's own convention says.

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | `TXD` | Transmit asynchronous data output | Asynchroner Sendedaten-Ausgang | data |
| 2 | `DTR#` | Data terminal ready, control output, active low | Endgerät bereit (DTR), Steuerausgang, aktiv low | signal |
| 3 | `RTS#` | Request to send, control output, active low | Sendeanforderung (RTS), Steuerausgang, aktiv low | signal |
| 4 | `VCCIO` | Supply of the UART and CBUS pins, 1.8 V to 5.25 V: to 3V3OUT for 3.3 V levels, to VCC for 5 V levels | Versorgung der UART- und CBUS-Pins, 1,8 V bis 5,25 V: an 3V3OUT für 3,3-V-Pegel, an VCC für 5-V-Pegel | power |
| 5 | `RXD` | Receive asynchronous data input | Asynchroner Empfangsdaten-Eingang | data |
| 6 | `RI#` | Ring indicator, control input, active low; can wake the USB host when enabled in the EEPROM | Rufanzeige (RI), Steuereingang, aktiv low; kann den USB-Host wecken, wenn im EEPROM freigegeben | signal |
| 7 | `GND` | Ground | Masse | ground |
| 8 | `NC` | No internal connection | Intern nicht verbunden | nc |
| 9 | `DSR#` | Data set ready, control input, active low | Betriebsbereitschaft (DSR), Steuereingang, aktiv low | signal |
| 10 | `DCD#` | Data carrier detect, control input, active low | Trägererkennung (DCD), Steuereingang, aktiv low | signal |
| 11 | `CTS#` | Clear to send, control input, active low | Sendebereitschaft (CTS), Steuereingang, aktiv low | signal |
| 12 | `CBUS4` | Configurable control bus pin; function set in the internal EEPROM, factory default SLEEP#; output only | Konfigurierbarer Steuerbus-Pin; Funktion im internen EEPROM festgelegt, Werkseinstellung SLEEP#; nur Ausgang | signal |
| 13 | `CBUS2` | Configurable control bus pin; function set in the internal EEPROM, factory default TXDEN | Konfigurierbarer Steuerbus-Pin; Funktion im internen EEPROM festgelegt, Werkseinstellung TXDEN | signal |
| 14 | `CBUS3` | Configurable control bus pin; function set in the internal EEPROM, factory default PWREN#; PWREN# should get a 10 kΩ pull-up | Konfigurierbarer Steuerbus-Pin; Funktion im internen EEPROM festgelegt, Werkseinstellung PWREN#; PWREN# sollte einen 10-kΩ-Pull-up bekommen | signal |
| 15 | `USBDP` | USB data plus; series resistor and 1.5 kΩ pull-up are inside | USB Daten plus; Serienwiderstand und 1,5-kΩ-Pull-up sind eingebaut | data |
| 16 | `USBDM` | USB data minus; series resistor is inside | USB Daten minus; Serienwiderstand ist eingebaut | data |
| 17 | `3V3OUT` | 3.3 V output of the internal regulator, up to 50 mA; decouple with 100 nF to ground | 3,3-V-Ausgang des internen Reglers, bis 50 mA; mit 100 nF nach Masse abblocken | power |
| 18 | `GND` | Ground | Masse | ground |
| 19 | `RESET#` | Reset input, active low; may stay open or be pulled up to VCC | Reset-Eingang, aktiv low; darf offen bleiben oder nach VCC hochgezogen werden | signal |
| 20 | `VCC` | Supply of the device core, 3.3 V to 5.25 V (at least 4.0 V with the internal oscillator) | Versorgung des Bausteinkerns, 3,3 V bis 5,25 V (mit internem Oszillator mindestens 4,0 V) | power |
| 21 | `GND` | Ground | Masse | ground |
| 22 | `CBUS1` | Configurable control bus pin; function set in the internal EEPROM, factory default RXLED# | Konfigurierbarer Steuerbus-Pin; Funktion im internen EEPROM festgelegt, Werkseinstellung RXLED# | signal |
| 23 | `CBUS0` | Configurable control bus pin; function set in the internal EEPROM, factory default TXLED# | Konfigurierbarer Steuerbus-Pin; Funktion im internen EEPROM festgelegt, Werkseinstellung TXLED# | signal |
| 24 | `NC` | No internal connection | Intern nicht verbunden | nc |
| 25 | `AGND` | Analogue ground of the internal clock multiplier | Analoge Masse des internen Taktvervielfachers | ground |
| 26 | `TEST` | IC test mode input; must be tied to ground for normal operation | Eingang für den IC-Testmodus; muss im Betrieb an Masse liegen | signal |
| 27 | `OSCI` | Input of the 12 MHz oscillator cell; optional, leave open with the internal oscillator | Eingang der 12-MHz-Oszillatorzelle; optional, mit internem Oszillator offen lassen | signal |
| 28 | `OSCO` | Output of the 12 MHz oscillator cell; optional, leave open with the internal oscillator | Ausgang der 12-MHz-Oszillatorzelle; optional, mit internem Oszillator offen lassen | signal |

Pin notes in the catalog:
- Pin 7, 18, 21, 25: "Connect all ground pins (7, 18, 21 and AGND 25)." / "Alle Massepins anschließen (7, 18, 21 und AGND 25)."

## View
Shape `dip`, 28 pins, used for the SSOP: seen from above, pin 1 at the top left (the dot), numbers counter-clockwise. Basis: Figure 3.1 of version 2.07 draws the package from above with the marking, a dot at pin 1, the numbers 1, 14, 15 and 28 at the corners, TXD to CBUS3 down the left and OSCO to USBDP down the right; the schematic symbol beside it prints every pin number next to its name. I rendered pages 7 to 9 to images and read the figure and the four tables there (the text layer of the tables is scrambled). The figure has no "top view" caption; it shows the marked side.

## Sources
1. Future Technology Devices International, "FT232R USB UART IC Datasheet", document FT_000053, version 2.07 (© 2010). Page 7: Figure 3.1 "SSOP Package Pin Out and Schematic Symbol", Table 3.1 (USB interface group) and the first rows of Table 3.2 (VCCIO, GND); page 8: Table 3.2 (3V3OUT, VCC, AGND), Table 3.3 (NC 8 and 24, RESET#, TEST, OSCI, OSCO) and Table 3.4 (UART and CBUS group); page 9: end of Table 3.4 and notes 1 to 3 (4.0 V minimum with the internal clock generator, 200 kΩ pull-ups to VCCIO). Copy hosted by Adafruit: https://cdn-shop.adafruit.com/datasheets/DS_FT232R.pdf (pages 7 to 9 rendered to images and read there; text layer for the rest). Accessed 2026-11-29.
2. Future Technology Devices International, "FT232R USB UART I.C." datasheet version 1.04 (© 2005). Page 7: Figure 2 "28 Pin SSOP Package Pin Out" and Figure 3 (schematic symbol with pin numbers). Copy hosted by SparkFun: https://www.sparkfun.com/datasheets/IC/FT232R_v104.pdf (text layer). Accessed 2026-11-29.

## Cross-check
Inside version 2.07 the package drawing, the schematic symbol and the four tables agree on all 28 pins. Version 1.04 gives the same order in its package figure and the same numbers in its symbol. There is no second maker; clones of the chip exist but were not read.

## Choices
- TXD, RXD, USBDP and USBDM are `data`; the modem lines, the CBUS pins, RESET#, TEST and the oscillator pins are `signal`; VCCIO, VCC and 3V3OUT are `power`; AGND is `ground`.
- The CBUS pins are `signal`, not `io`: by default they are status outputs, and their use as bit-bang I/O is an EEPROM option.
- "VCCIO must never be left open" follows from Table 3.2 (it is the supply of the UART and CBUS pins); the datasheet gives the three ways to feed it and none is open.
- "Connect all ground pins" is ordinary practice; the table lists pins 7, 18 and 21 as device ground supply pins and 25 as analogue ground.
- Whether the UART inputs tolerate 5 V when VCCIO is 3.3 V was not read and is not stated.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| 1 | `TXD` | data | FTDI FT_000053 v2.07, Figure 3.1 and Tables 3.1 to 3.4 (pages 7 to 9); FTDI FT232R datasheet v1.04, Figures 2 and 3 |
| 4 | `VCCIO` | power | FTDI FT_000053 v2.07, Figure 3.1 and Tables 3.1 to 3.4 (pages 7 to 9); FTDI FT232R datasheet v1.04, Figures 2 and 3 |
| 5 | `RXD` | data | FTDI FT_000053 v2.07, Figure 3.1 and Tables 3.1 to 3.4 (pages 7 to 9); FTDI FT232R datasheet v1.04, Figures 2 and 3 |
| 7 | `GND` | ground | FTDI FT_000053 v2.07, Figure 3.1 and Tables 3.1 to 3.4 (pages 7 to 9); FTDI FT232R datasheet v1.04, Figures 2 and 3 |
| 8 | `NC` | nc | FTDI FT_000053 v2.07, Figure 3.1 and Tables 3.1 to 3.4 (pages 7 to 9); FTDI FT232R datasheet v1.04, Figures 2 and 3 |
| 12 | `CBUS4` | signal | FTDI FT_000053 v2.07, Figure 3.1 and Tables 3.1 to 3.4 (pages 7 to 9); FTDI FT232R datasheet v1.04, Figures 2 and 3 |
| 15 | `USBDP` | data | FTDI FT_000053 v2.07, Figure 3.1 and Tables 3.1 to 3.4 (pages 7 to 9); FTDI FT232R datasheet v1.04, Figures 2 and 3 |
| 16 | `USBDM` | data | FTDI FT_000053 v2.07, Figure 3.1 and Tables 3.1 to 3.4 (pages 7 to 9); FTDI FT232R datasheet v1.04, Figures 2 and 3 |
| 17 | `3V3OUT` | power | FTDI FT_000053 v2.07, Figure 3.1 and Tables 3.1 to 3.4 (pages 7 to 9); FTDI FT232R datasheet v1.04, Figures 2 and 3 |
| 19 | `RESET#` | signal | FTDI FT_000053 v2.07, Figure 3.1 and Tables 3.1 to 3.4 (pages 7 to 9); FTDI FT232R datasheet v1.04, Figures 2 and 3 |
| 20 | `VCC` | power | FTDI FT_000053 v2.07, Figure 3.1 and Tables 3.1 to 3.4 (pages 7 to 9); FTDI FT232R datasheet v1.04, Figures 2 and 3 |
| 25 | `AGND` | ground | FTDI FT_000053 v2.07, Figure 3.1 and Tables 3.1 to 3.4 (pages 7 to 9); FTDI FT232R datasheet v1.04, Figures 2 and 3 |
| 26 | `TEST` | signal | FTDI FT_000053 v2.07, Figure 3.1 and Tables 3.1 to 3.4 (pages 7 to 9); FTDI FT232R datasheet v1.04, Figures 2 and 3 |
| 27 | `OSCI` | signal | FTDI FT_000053 v2.07, Figure 3.1 and Tables 3.1 to 3.4 (pages 7 to 9); FTDI FT232R datasheet v1.04, Figures 2 and 3 |
| 28 | `OSCO` | signal | FTDI FT_000053 v2.07, Figure 3.1 and Tables 3.1 to 3.4 (pages 7 to 9); FTDI FT232R datasheet v1.04, Figures 2 and 3 |

Counts for the vector: power 3, ground 4, signal 15, data 4, nc 2.

UNVERIFIED: whether FTDI has a datasheet version newer than 2.07 (ftdichip.com answered HTTP 403); the 5 V tolerance of the inputs. Every pin number and name above was read in version 2.07 (image) and matches version 1.04.
