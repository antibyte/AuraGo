# teensy_40 — PJRC Teensy 4.0 / PJRC Teensy 4.0

Kind: authoritative maker document (PJRC pinout card front and back, PJRC product page, PJRC schematic, PJRC's Teensyduino core)
Pins: 33; types: power 4; ground 3; signal 2; data 0; io 24; nc 0
Status: complete for the 28 edge pads and the 5 end pads; the pads on the underside (pins 24 to 39, USB host) are described in the notes, not drawn

## Pins
| number | name | function en | function de | type |
|---|---|---|---|---|
| G1 | GND | Ground (silk G) | Masse (Aufdruck G) | ground |
| 0 | 0 | Serial1 RX (RX1); CAN2 RX (CRX2); PWM | Serial1 RX (RX1); CAN2 RX (CRX2); PWM | io |
| 1 | 1 | Serial1 TX (TX1); CAN2 TX (CTX2); PWM | Serial1 TX (TX1); CAN2 TX (CTX2); PWM | io |
| 2 | 2 | Audio OUT2; PWM | Audio OUT2; PWM | io |
| 3 | 3 | Audio LRCLK2; PWM | Audio LRCLK2; PWM | io |
| 4 | 4 | Audio BCLK2; PWM | Audio BCLK2; PWM | io |
| 5 | 5 | Audio IN2; PWM | Audio IN2; PWM | io |
| 6 | 6 | Audio OUT1D; PWM | Audio OUT1D; PWM | io |
| 7 | 7 | Serial2 RX (RX2); audio OUT1A; PWM | Serial2 RX (RX2); Audio OUT1A; PWM | io |
| 8 | 8 | Serial2 TX (TX2); audio IN1; PWM | Serial2 TX (TX2); Audio IN1; PWM | io |
| 9 | 9 | Audio OUT1C; PWM | Audio OUT1C; PWM | io |
| 10 | 10 | SPI CS; audio MQSR; PWM | SPI CS; Audio MQSR; PWM | io |
| 11 | 11 | SPI MOSI; CAN1 TX (alternate); PWM | SPI MOSI; CAN1 TX (Alternative); PWM | io |
| 12 | 12 | SPI MISO; audio MQSL; PWM | SPI MISO; Audio MQSL; PWM | io |
| 5V | VIN | Supply input 3.6–5.5 V; connected to USB 5 V (VUSB) | Versorgungseingang 3,6–5,5 V; mit USB-5 V (VUSB) verbunden | power |
| G2 | GND | Ground | Masse | ground |
| 3V | 3.3V | 3.3 V regulator output, 250 mA max for external circuits; not an input | 3,3-V-Reglerausgang, max. 250 mA für externe Schaltungen; kein Eingang | power |
| 23 | A9 | Analog A9; CAN1 RX (CRX1); audio MCLK1; PWM | Analog A9; CAN1 RX (CRX1); Audio MCLK1; PWM | io |
| 22 | A8 | Analog A8; CAN1 TX (CTX1); PWM | Analog A8; CAN1 TX (CTX1); PWM | io |
| 21 | A7 | Analog A7; Serial5 RX (RX5); audio BCLK1 | Analog A7; Serial5 RX (RX5); Audio BCLK1 | io |
| 20 | A6 | Analog A6; Serial5 TX (TX5); audio LRCLK1 | Analog A6; Serial5 TX (TX5); Audio LRCLK1 | io |
| 19 | A5 | Analog A5; I2C SCL (SCL0); PWM | Analog A5; I2C SCL (SCL0); PWM | io |
| 18 | A4 | Analog A4; I2C SDA (SDA0); PWM | Analog A4; I2C SDA (SDA0); PWM | io |
| 17 | A3 | Analog A3; Serial4 TX (TX4); I2C SDA1 | Analog A3; Serial4 TX (TX4); I2C SDA1 | io |
| 16 | A2 | Analog A2; Serial4 RX (RX4); I2C SCL1 | Analog A2; Serial4 RX (RX4); I2C SCL1 | io |
| 15 | A1 | Analog A1; Serial3 RX (RX3); S/PDIF IN; PWM | Analog A1; Serial3 RX (RX3); S/PDIF IN; PWM | io |
| 14 | A0 | Analog A0; Serial3 TX (TX3); S/PDIF OUT; PWM | Analog A0; Serial3 TX (TX3); S/PDIF OUT; PWM | io |
| 13 | 13 | SPI SCK; orange LED on board; CAN1 RX (alternate); PWM | SPI SCK; orange LED auf der Platine; CAN1 RX (Alternative); PWM | io |
| E1 | VBAT | 3 V coin cell input for the real-time clock | Eingang für eine 3-V-Knopfzelle für die Echtzeituhr | power |
| E2 | 3.3V | 3.3 V regulator output; not an input | 3,3-V-Reglerausgang; kein Eingang | power |
| E3 | GND | Ground | Masse | ground |
| E4 | PROGRAM | Enters the bootloader when pulled low; not a reset | Startet den Bootloader, wenn nach low gezogen; kein Reset | signal |
| E5 | ON/OFF | Power control: pushbutton to GND switches the 3.3 V supply off and on | Stromsteuerung: Taster gegen GND schaltet die 3,3-V-Versorgung aus und ein | signal |

## View
Board from the component side (IMXRT1062, pushbutton, crystals), portrait, Micro-USB socket at the top (`connector: top`). PJRC's card shows the same side with the USB socket at the left; the catalog lists are that view turned by 90 degrees clockwise (a rotation, not a mirror). Basis:
- PJRC pinout card front `card10a_rev2_web.pdf` (page rendered and read; the label text is also in the PDF's text layer): row above the board from the USB end Vin, GND, 3.3V, 23, 22, 21, 20, 19, 18, 17, 16, 15, 14, 13; row below the board from the USB end GND, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12; at the end away from USB, from the 13 side to the 12 side, On/Off, Program, GND, 3.3V, VBat. The photo shows the silk 5V, 3V and G at the unnumbered pads.
- PJRC pinout card back `card10b_rev2_web.pdf` (rendered and read): the underside with the same five end pads and the bottom pads 24 to 33, the SD pads 34 to 39 and the USB host pads.

Lists (USB at the top):
- left (top to bottom): G1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12
- right (top to bottom): 5V, G2, 3V, 23, 22, 21, 20, 19, 18, 17, 16, 15, 14, 13
- bottom (left to right): E1 (VBat), E2 (3.3V), E3 (GND), E4 (Program), E5 (On/Off)

Turning the card: its left edge (USB) becomes the top, its upper row becomes the right column, its lower row the left column, and the end pads, read on the card from the lower row upward (VBat, 3.3V, GND, Program, On/Off), run from left to right.

## Sources
1. PJRC, Teensy 4.0 pinout card, front, https://www.pjrc.com/teensy/card10a_rev2_web.pdf — pad order, the function labels of every pad (PWM, serial, I2C, SPI, CAN, digital audio, analog), "Vin (3.6 to 5.5 volts)", "3.3V (250 mA max)", "All digital pins have Interrupt capability". Accessed 2026-11-29
2. PJRC, Teensy 4.0 pinout card, back, https://www.pjrc.com/teensy/card10b_rev2_web.pdf — bottom pads 24 to 33 with functions, SD pads 34 DAT1, 35 DAT0, GND, 36 CLK, 3.3V, 37 CMD, 38 DAT3, 39 DAT2, USB host D-, D+, VUSB, "Cut to separate VIN from VUSB", "Teensy 4.0 signal pins are not 5V tolerant. Do not apply more than 3.3 volts to any pin, except VIN or VUSB." Accessed 2026-11-29
3. PJRC, "Teensy 4.0 Development Board" product page, https://www.pjrc.com/store/teensy40.html — "The pins are not 5V tolerant. Do not drive any digital pin higher than 3.3V.", "The recommended maximum output current is 4mA.", "The USB power arrives at the VUSB pin, which is connected VIN and powers the entire board.", "The recommended maximum for external 3.3V usage is 250mA.", pin 13 orange LED, On/Off timing (4 seconds off, 0.5 seconds on), Program pin, VBAT coin cell. Accessed 2026-11-29
4. PJRC, Teensy 4.0 schematic, https://www.pjrc.com/teensy/schematic40.png — pin list on the right (23/A9 … 14/A0, 13 (LED), 12 … 0, 24/A10 … 27/A13, 28 … 33, 34/DAT1 … 39/DAT2), VUSB to VIN through the link, TLV75733P regulator, Prog with pushbutton to GND, LED D3 with 470 Ω from pin 13 to GND, VBAT through BAT54C. Looked at. Accessed 2026-11-29
5. PJRC (Paul Stoffregen), Teensyduino core, https://github.com/PaulStoffregen/cores, file teensy4/pins_arduino.h — PIN_A0 (14) … PIN_A9 (23), PIN_A10 (24) … PIN_A13 (27), LED_BUILTIN (13), PIN_SPI_SS (10), PIN_SPI_MOSI (11), PIN_SPI_MISO (12), PIN_SPI_SCK (13), PIN_WIRE_SDA (18), PIN_WIRE_SCL (19), PIN_SERIAL_RX (0), PIN_SERIAL_TX (1), digitalPinHasPWM for Teensy 4.0. File read. Accessed 2026-11-29

## Cross-check
Card (1), schematic pin list (4) and core (5) agree on the analog aliases (14 to 23 = A0 to A9), the LED on 13, SPI on 10 to 13, I2C on 18 and 19 and Serial1 on 0 and 1. The core's digitalPinHasPWM (pins 0 to 15, 18, 19, 22 to 25, 28, 29, …) equals the PWM marks of the card for the edge pins (0 to 15, 18, 19, 22, 23). The five end pads are the same on the front and the back card.

Differences found: none between the sources. The 3.3 V limit is stated three times (card back, product page twice).

## Choices
- Numbers are PJRC's pin numbers where a pad has one. Unnumbered pads use the silk as id (5V for VIN, 3V) with G1 and G2 for the two GND pads, and E1 to E5 for the end pads. All ids have at most two characters so that the pads of the bottom edge do not touch in the drawing.
- Names: A0 to A9 for pins 14 to 23, the number itself for 0 to 13, VIN, GND, 3.3V, VBAT, PROGRAM, ON/OFF for the rest.
- Functions use the card's labels; faded labels of the card (CTX1 at 11, CRX1 at 13) are written "(alternate)". "Audio" stands for the card's "Digital Audio" labels.
- PROGRAM and ON/OFF are `signal`, VBAT `power`.
- Underside pads are not drawn; the notes list them from the back card.

## Spot-check
| pin | catalog | source |
|---|---|---|
| G1 | GND, top left | card front, first pad of the lower row |
| 0 | RX1, CRX2, PWM | card front; core PIN_SERIAL_RX (0) |
| 12 | MISO, bottom left | card front; core PIN_SPI_MISO (12) |
| 13 | LED, SCK, bottom right | card front; core LED_BUILTIN (13); schematic "13 (LED)" |
| 14 | A0 | card front; core PIN_A0 (14) |
| 5V | VIN, top right | card front "Vin (3.6 to 5.5 volts)"; schematic VIN |
| 3V | 3.3V | card front "3.3V (250 mA max)" |
| E1 | VBAT, bottom edge left | card front and back |
| E5 | ON/OFF, bottom edge right | card front and back; schematic On/Off |

UNVERIFIED: nothing among the 33 pads. Not read: NXP's IMXRT1062 datasheet (the voltage and current limits are PJRC's statements).
