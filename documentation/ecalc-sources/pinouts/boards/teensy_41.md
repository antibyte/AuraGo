# teensy_41 — PJRC Teensy 4.1 / PJRC Teensy 4.1

Kind: authoritative maker document (PJRC pinout card front and features side, PJRC product page, PJRC's Teensyduino core)
Pins: 53; types: power 5; ground 4; signal 2; data 0; io 42; nc 0
Status: complete for the 48 edge pads and the 5 inner pads beside the microSD socket; the USB host header, the Ethernet header, the microSD socket and the pads on the underside are described in the notes, not drawn

## Pins
| number | name | function en | function de | type |
|---|---|---|---|---|
| G1 | GND | Ground (silk G) | Masse (Aufdruck G) | ground |
| 0 | 0 | Serial1 RX (RX1); SPI1 CS1; CAN2 RX (CRX2); PWM | Serial1 RX (RX1); SPI1 CS1; CAN2 RX (CRX2); PWM | io |
| 1 | 1 | Serial1 TX (TX1); SPI1 MISO1; CAN2 TX (CTX2); PWM | Serial1 TX (TX1); SPI1 MISO1; CAN2 TX (CTX2); PWM | io |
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
| 3V2 | 3.3V | 3.3 V regulator output; not an input (silk 3V) | 3,3-V-Reglerausgang; kein Eingang (Aufdruck 3V) | power |
| 24 | A10 | Analog A10; Serial6 TX (TX6); I2C SCL2; PWM | Analog A10; Serial6 TX (TX6); I2C SCL2; PWM | io |
| 25 | A11 | Analog A11; Serial6 RX (RX6); I2C SDA2; PWM | Analog A11; Serial6 RX (RX6); I2C SDA2; PWM | io |
| 26 | A12 | Analog A12; SPI1 MOSI1 | Analog A12; SPI1 MOSI1 | io |
| 27 | A13 | Analog A13; SPI1 SCK1 | Analog A13; SPI1 SCK1 | io |
| 28 | 28 | Serial7 RX (RX7); PWM | Serial7 RX (RX7); PWM | io |
| 29 | 29 | Serial7 TX (TX7); PWM | Serial7 TX (TX7); PWM | io |
| 30 | 30 | CAN3 RX (CRX3) | CAN3 RX (CRX3) | io |
| 31 | 31 | CAN3 TX (CTX3) | CAN3 TX (CTX3) | io |
| 32 | 32 | Audio OUT1B | Audio OUT1B | io |
| 5V | VIN | Supply input 3.6–5.5 V; connected to USB 5 V (VUSB) | Versorgungseingang 3,6–5,5 V; mit USB-5 V (VUSB) verbunden | power |
| G2 | GND | Ground (silk G) | Masse (Aufdruck G) | ground |
| 3V1 | 3.3V | 3.3 V regulator output, 250 mA max for external circuits; not an input (silk 3V) | 3,3-V-Reglerausgang, max. 250 mA für externe Schaltungen; kein Eingang (Aufdruck 3V) | power |
| 23 | A9 | Analog A9; CAN1 RX (CRX1); audio MCLK1; PWM | Analog A9; CAN1 RX (CRX1); Audio MCLK1; PWM | io |
| 22 | A8 | Analog A8; CAN1 TX (CTX1); PWM | Analog A8; CAN1 TX (CTX1); PWM | io |
| 21 | A7 | Analog A7; Serial5 RX (RX5); audio BCLK1 | Analog A7; Serial5 RX (RX5); Audio BCLK1 | io |
| 20 | A6 | Analog A6; Serial5 TX (TX5); audio LRCLK1 | Analog A6; Serial5 TX (TX5); Audio LRCLK1 | io |
| 19 | A5 | Analog A5; I2C SCL; PWM | Analog A5; I2C SCL; PWM | io |
| 18 | A4 | Analog A4; I2C SDA; PWM | Analog A4; I2C SDA; PWM | io |
| 17 | A3 | Analog A3; Serial4 TX (TX4); I2C SDA1 | Analog A3; Serial4 TX (TX4); I2C SDA1 | io |
| 16 | A2 | Analog A2; Serial4 RX (RX4); I2C SCL1 | Analog A2; Serial4 RX (RX4); I2C SCL1 | io |
| 15 | A1 | Analog A1; Serial3 RX (RX3); S/PDIF IN; PWM | Analog A1; Serial3 RX (RX3); S/PDIF IN; PWM | io |
| 14 | A0 | Analog A0; Serial3 TX (TX3); S/PDIF OUT; PWM | Analog A0; Serial3 TX (TX3); S/PDIF OUT; PWM | io |
| 13 | 13 | SPI SCK; orange LED on board; PWM | SPI SCK; orange LED auf der Platine; PWM | io |
| G3 | GND | Ground (silk G) | Masse (Aufdruck G) | ground |
| 41 | A17 | Analog A17 | Analog A17 | io |
| 40 | A16 | Analog A16 | Analog A16 | io |
| 39 | A15 | Analog A15; SPI1 MISO1 (alternate); audio OUT1A (alternate) | Analog A15; SPI1 MISO1 (Alternative); Audio OUT1A (Alternative) | io |
| 38 | A14 | Analog A14; SPI1 CS1 (alternate); audio IN1 | Analog A14; SPI1 CS1 (Alternative); Audio IN1 | io |
| 37 | 37 | SPI CS; PWM | SPI CS; PWM | io |
| 36 | 36 | SPI CS; PWM | SPI CS; PWM | io |
| 35 | 35 | Serial8 TX (TX8) | Serial8 TX (TX8) | io |
| 34 | 34 | Serial8 RX (RX8) | Serial8 RX (RX8) | io |
| 33 | 33 | Audio MCLK2; PWM | Audio MCLK2; PWM | io |
| E1 | VBAT | 3 V coin cell input for the real-time clock | Eingang für eine 3-V-Knopfzelle für die Echtzeituhr | power |
| E2 | 3.3V | 3.3 V regulator output; not an input | 3,3-V-Reglerausgang; kein Eingang | power |
| E3 | GND | Ground | Masse | ground |
| E4 | PROGRAM | Enters the bootloader when pulled low; not a reset | Startet den Bootloader, wenn nach low gezogen; kein Reset | signal |
| E5 | ON/OFF | Power control: pushbutton to GND switches the 3.3 V supply off and on | Stromsteuerung: Taster gegen GND schaltet die 3,3-V-Versorgung aus und ein | signal |

## View
Board from the component side (IMXRT1062, pushbutton, microSD socket), portrait, Micro-USB socket at the top (`connector: top`), microSD socket at the bottom. PJRC's card shows the same side with the USB socket at the left; the catalog lists are that view turned by 90 degrees clockwise (a rotation, not a mirror). Basis:
- PJRC pinout card front `card11a_rev4_web.pdf` (page rendered and read; the label text is also in the PDF's text layer): row above the board from the USB end Vin, GND, 3.3V, 23, 22, 21, 20, 19, 18, 17, 16, 15, 14, 13, GND, 41, 40, 39, 38, 37, 36, 35, 34, 33; row below the board from the USB end GND, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 3.3V, 24, 25, 26, 27, 28, 29, 30, 31, 32. The photo shows the silk 5V, G, 3V at the unnumbered pads.
- PJRC card `card11b_rev4_web.pdf` "Teensy 4.1 Features" (rendered and read): photo of the microSD end in the same orientation with the five inner pads, from the 37 … 33 row toward the 27 … 32 row, On/Off, Program, GND, 3.3V, VBAT; the USB host header (+5V, D−, D+, GND, GND, with the edge silk 2 to 6 beside it), the Ethernet header (RX+ RX−, LED GND, TX− TX+), the SD pins 42 to 47, the QSPI memory pads 48 to 54 and the USB device pads.

Lists (USB at the top):
- left (top to bottom): G1, 0 … 12, 3V2, 24 … 32
- right (top to bottom): 5V, G2, 3V1, 23 … 13, G3, 41 … 33
- inner block (left to right): E1 (VBAT), E2 (3.3V), E3 (GND), E4 (Program), E5 (On/Off)

Turning the card: its left edge (USB) becomes the top, its upper row becomes the right column, its lower row the left column; the column of five inner pads, read from the lower row upward (VBAT, 3.3V, GND, Program, On/Off), runs from left to right.

## Sources
1. PJRC, Teensy 4.1 pinout card, front, https://www.pjrc.com/teensy/card11a_rev4_web.pdf — pad order and the function labels of every edge pad, "Vin (3.6 to 5.5 volts)", "3.3V (250 mA max)", "All digital pins have Interrupt capability". Accessed 2026-11-29
2. PJRC, Teensy 4.1 card "Features", https://www.pjrc.com/teensy/card11b_rev4_web.pdf — inner pads, USB host, Ethernet, SD card pins 42 to 47, QSPI memory pins 48 to 54, USB device pads, "Cut to separate VIN from VUSB, if using external power", "Teensy 4.1 pins are not 5 volt tolerant. Do not apply more than 3.3V to any pin, except VIN & VUSB." Accessed 2026-11-29
3. PJRC, "Teensy 4.1 Development Board" product page, https://www.pjrc.com/store/teensy41.html — "The pins are not 5V tolerant.", "The recommended maximum output current is 4mA.", "The USB power arrives at the VUSB pin, which is connected VIN and powers the entire board.", "Because VIN & VUSB are connected, power should not be applied to VIN while a USB cable is used", "The recommended maximum for external 3.3V usage is 250mA.", "Teensy 4.1 is not meant to receive power on its 3.3V pin", "Pin 13 has an orange LED connected.", "A pushbutton is meant to be connected between On/Off and GND.", the Program pin, the VBAT coin cell. Page text read. Accessed 2026-11-29
4. PJRC (Paul Stoffregen), Teensyduino core, https://github.com/PaulStoffregen/cores, files teensy4/pins_arduino.h (PIN_A0 (14) … PIN_A13 (27), PIN_A14 (38) … PIN_A17 (41) for Teensy 4.1, LED_BUILTIN (13), SPI 10 to 13, Wire 18 and 19, Serial 0 and 1, digitalPinHasPWM) and teensy4/HardwareSerial8.cpp (RX pin 34, TX pin 35). Files read. Accessed 2026-11-29

Not opened: the Teensy 4.1 schematic (https://www.pjrc.com/teensy/schematic41.png).

## Cross-check
Card (1) and core (4) agree on the analog aliases (14 to 23 = A0 to A9, 24 to 27 = A10 to A13, 38 to 41 = A14 to A17), the LED on 13, SPI on 10 to 13, I2C on 18 and 19, Serial1 on 0 and 1 and Serial8 on 34 and 35. The first 14 pads of both rows carry the same labels as on the Teensy 4.0 card, with CS1 and MISO1 added at 0 and 1.

Differences found: none between the sources.

## Choices
- Numbers are PJRC's pin numbers where a pad has one. Unnumbered pads use the silk as id: 5V for VIN, 3V1 and 3V2 for the two 3.3V pads, G1 to G3 for the three GND pads. E1 to E5 are the five inner pads, with the same ids and order as the end pads of the Teensy 4.0 item.
- The five inner pads are drawn as an inner block in the middle of the board, not at their real place beside the microSD socket; the doc says so.
- Functions use the card's labels; faded labels (CTX1 at 11, MISO1 and OUT1A at 39, CS1 at 38) are written "(alternate)". Whether IN1 at 38 is printed faded could not be told from the render; it is listed without the remark.
- The USB host header's order is in the notes because it carries +5V; the Ethernet header's six signals are named without positions, with a pointer to PJRC's card.
- PROGRAM and ON/OFF are `signal`, VBAT `power`.

## Spot-check
| pin | catalog | source |
|---|---|---|
| G1 | GND, top left | card front, first pad of the lower row |
| 0 | RX1, CS1, CRX2 | card front; core PIN_SERIAL_RX (0) |
| 3V2 | 3.3V between 12 and 24 | card front |
| 24 | A10, TX6, SCL2 | card front; core PIN_A10 (24) |
| 32 | OUT1B, bottom left | card front |
| 5V | VIN, top right | card front "Vin (3.6 to 5.5 volts)" |
| G3 | GND between 13 and 41 | card front |
| 41 | A17 | card front; core PIN_A17 (41) |
| 34 | RX8 | card front; core HardwareSerial8.cpp |
| 33 | MCLK2, bottom right | card front |
| E1, E5 | VBAT, ON/OFF | card "Features" |

UNVERIFIED: nothing among the 53 pads. Not read: the Teensy 4.1 schematic and NXP's IMXRT1062 datasheet (the voltage and current limits are PJRC's statements). The positions of the Ethernet header's six pads are not stated in the item.
