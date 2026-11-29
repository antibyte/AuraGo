# arduino_uno_r4_minima — Arduino UNO R4 Minima / WiFi headers / Arduino UNO R4 Minima / WiFi Stiftleisten

Kind: authoritative maker document (Arduino full pinouts, datasheets and core variant files of both boards), boards Arduino UNO R4 Minima (SKU ABX00080) and UNO R4 WiFi (SKU ABX00087)
Pins: 38; types: power 5; ground 4; signal 4; data 3; io 22

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| POWER.1 | BOOT | Mode selection of the RA4M1; leave open | Moduswahl des RA4M1; offen lassen | signal |
| POWER.2 | IOREF | Tells shields the logic voltage; tied to 5 V | Zeigt Shields die Logikspannung; liegt an 5 V | power |
| POWER.3 | RESET | Reset; pull low to restart the RA4M1 | Reset; low startet den RA4M1 neu | signal |
| POWER.4 | 3V3 | 3.3 V output | 3,3-V-Ausgang | power |
| POWER.5 | 5V | 5 V rail, output | 5-V-Schiene, Ausgang | power |
| POWER.6 | GND | Ground | Masse | ground |
| POWER.7 | GND | Ground | Masse | ground |
| POWER.8 | VIN | Supply input, 6–24 V, feeds the 5 V converter | Versorgungseingang, 6–24 V, speist den 5-V-Wandler | power |
| AD.1 | A0 | Analog input; DAC output; digital D14 | Analogeingang; DAC-Ausgang; digital D14 | io |
| AD.2 | A1 | Analog input; op-amp input +; digital D15 | Analogeingang; OPV-Eingang +; digital D15 | io |
| AD.3 | A2 | Analog input; op-amp input −; digital D16 | Analogeingang; OPV-Eingang −; digital D16 | io |
| AD.4 | A3 | Analog input; op-amp output; digital D17 | Analogeingang; OPV-Ausgang; digital D17 | io |
| AD.5 | A4 | Analog input; digital D18; I2C SDA; same pin as IOH.9 | Analogeingang; digital D18; I2C SDA; derselbe Pin wie IOH.9 | io |
| AD.6 | A5 | Analog input; digital D19; I2C SCL; same pin as IOH.10 | Analogeingang; digital D19; I2C SCL; derselbe Pin wie IOH.10 | io |
| IOL.1 | D0 | UART RX | UART RX | io |
| IOL.2 | D1 | UART TX | UART TX | io |
| IOL.3 | D2 | Digital pin; interrupt | Digitaler Pin; Interrupt | io |
| IOL.4 | D3 | PWM; interrupt | PWM; Interrupt | io |
| IOL.5 | D4 | Digital pin; CAN TX on the Minima only | Digitaler Pin; CAN TX nur beim Minima | io |
| IOL.6 | D5 | PWM; CAN RX on the Minima only | PWM; CAN RX nur beim Minima | io |
| IOL.7 | D6 | PWM | PWM | io |
| IOL.8 | D7 | Digital pin | Digitaler Pin | io |
| IOH.1 | D8 | Digital pin | Digitaler Pin | io |
| IOH.2 | D9 | PWM | PWM | io |
| IOH.3 | D10 | PWM; SPI CS, formerly SS; CAN TX on the WiFi only | PWM; SPI CS, früher SS; CAN TX nur beim WiFi | io |
| IOH.4 | D11 | PWM; SPI COPI, formerly MOSI | PWM; SPI COPI, früher MOSI | io |
| IOH.5 | D12 | SPI CIPO, formerly MISO | SPI CIPO, früher MISO | io |
| IOH.6 | D13 | SPI SCK; on-board LED; CAN RX on the WiFi only | SPI SCK; LED auf der Platine; CAN RX nur beim WiFi | io |
| IOH.7 | GND | Ground | Masse | ground |
| IOH.8 | AREF | Reference voltage of the ADC | Referenzspannung des ADC | signal |
| IOH.9 | SDA | I2C SDA; same pin as A4 | I2C SDA; derselbe Pin wie A4 | io |
| IOH.10 | SCL | I2C SCL; same pin as A5 | I2C SCL; derselbe Pin wie A5 | io |
| ICSP.1 | CIPO | SPI CIPO, formerly MISO; same line as D12 | SPI CIPO, früher MISO; dieselbe Leitung wie D12 | data |
| ICSP.2 | 5V | 5 V rail | 5-V-Schiene | power |
| ICSP.3 | SCK | SPI clock; same line as D13 | SPI-Takt; dieselbe Leitung wie D13 | data |
| ICSP.4 | COPI | SPI COPI, formerly MOSI; same line as D11 | SPI COPI, früher MOSI; dieselbe Leitung wie D11 | data |
| ICSP.5 | RESET | Reset of the RA4M1 | Reset des RA4M1 | signal |
| ICSP.6 | GND | Ground | Masse | ground |

## View
Board from the component side, portrait, USB-C socket and DC jack at the top (`connector: top`). Basis: the Minima full pinout pages 1, 2 and 4, each captioned "TOP VIEW" (rendered and read): DC jack top left, USB-C top right with the reset button beside it, the RA4M1 in the middle, the 2×3 ICSP block at the bottom edge. Left side top to bottom: BOOT, IOREF, RESET, +3V3, +5V, GND, GND, VIN, then A0 … A5. Right side top to bottom: D15/SCL, D14/SDA, AREF, GND, D13, D12, ~D11, ~D10, ~D9, D8, then D7, ~D6, ~D5, D4, ~D3, D2, D1/TX, D0/RX. The offsets (four empty pitches above the power header, one-pitch gaps between the headers) are those of the UNO form factor and were taken over from `arduino_uno`.

ICSP block: Minima pinout page 2 draws the six pins as "5 3 1" over "6 4 2" in the top view, the same arrangement as on the Uno R3 item; the text layer of the WiFi pinout carries the same "531 / 642".

The UNO R4 WiFi pinout (2.4 MB, four pages) was read through its text layer only, not as a picture: it lists the same labels in the same sequence (power header BOOT … VIN, A0 … A5, D19/SCL, D18/SDA, AREF, GND, D13 … D8, D7 … D0/RX). The positions of the WiFi's shield headers therefore rest on its datasheet tables and on the UNO form factor, not on a figure looked at.

## Header numbers
Arduino's R4 datasheets name the headers JANALOG and JDIGITAL and count them through: JANALOG 1 BOOT, 2 IOREF, 3 Reset, 4 +3V3, 5 +5V, 6 GND, 7 GND, 8 VIN, 9 A0 … 14 A5; JDIGITAL 1 SCL, 2 SDA, 3 AREF, 4 GND, 5 D13/SCK, 6 D12/CIPO, 7 D11/COPI, 8 D10/CS, 9 D9, 10 D8, 11 D7 … 18 D0. Both datasheets give the same two lists. "JANALOG.14" and "JDIGITAL.18" do not fit the 8-character limit of a pin number, and the task asks for comparability with the existing Arduino items, so the catalog reuses the header names of `arduino_uno`: POWER.n = JANALOG n, AD.n = JANALOG (8 + n), IOH.n = JDIGITAL (11 − n), IOL.n = JDIGITAL (19 − n). ICSP is J1 in the datasheets (1 CIPO, 2 +5V, 3 SCK, 4 COPI, 5 RESET, 6 GND).

## Sources
1. Arduino, UNO R4 Minima full pinout, SKU ABX00080, "Last update: 14 Apr, 2023", https://docs.arduino.cc/resources/pinouts/ABX00080-full-pinout.pdf — page 1 (top view, both sides with port pins and default functions; "A4 and A5 are the same pins of D14/SDA and D15/SCL, only one peripheral at once can be used"; "MAXIMUM current per pin 8mA", "MAXIMUM current overall 60mA"), page 2 (USB-C, ICSP 1 to 6 with "The ICSP connector pins are shared with the digital header", SWD 1 to 10), page 4 (advanced: CAN CTX0 on D4 and CRX0 on D5, IRQ lines, DA0 on A0, AMP0+ / AMP0- / AMP0O on A1 to A3). Rendered and text layer read. Accessed 2026-11-29
2. Arduino, UNO R4 Minima datasheet, SKU ABX00080, modified 19/11/2026, https://docs.arduino.cc/resources/datasheets/ABX00080-datasheet.pdf — text extracted: features ("5 V operating voltage", "Recommended input voltage (VIN) is 6-24 V", "1x CAN (pin D4, D5, external transceiver is required)"), section 7 (DAC on A0), section 9.3 (8 mA per GPIO), sections 10.1 to 10.4 (JANALOG, JDIGITAL, ICSP, SWD/JTAG). Accessed 2026-11-29
3. Arduino, UNO R4 WiFi full pinout, SKU ABX00087, "Last update: 23 Apr, 2025", https://docs.arduino.cc/resources/pinouts/ABX00087-full-pinout.pdf — text layer of page 1 only: the labels of the power, analog and digital headers with their port pins (D13 P102, D12 P410, D11 P411, D10 P103, D9 P303, D8 P304, D7 P112, D6 P111, D5 P107, D4 P106, D3 P105, D2 P104, D1 P302, D0 P301), ICSP 1 to 6, the 3-pin header "OFF GND VRTC", the Qwiic socket (IIC0_SCL P400, IIC0_SDA P401, +3.3V, GND) with "The Qwiic connector is 3V3 only", the ESP header (1 GPIO42, 2 GPIO41, 3 GPIO43/TXD0, 4 GPIO0/DOWNLOAD, 5 GPIO44/RXD0, 6 GND) with "ESP Header has 3V3 signals, DO NOT connect to 5V signals". Accessed 2026-11-29
4. Arduino, UNO R4 WiFi datasheet, SKU ABX00087, modified 19/11/2026, https://docs.arduino.cc/resources/datasheets/ABX00087-datasheet.pdf — text extracted: features (5 V for the RA4M1, VIN 6-24 V, "2x I2C (pin A4, A5, SDA, SCL), (Qwiic connector)", "1x CAN (pin D4, D5 …)" in the feature list), section 10 (Qwiic on I2C0 = Wire1, 3.3 V), section 11.2 (ESP32-S3 pins 3.3 V), section 11.3 (8 mA), sections 12.1 to 12.4 (JANALOG, JDIGITAL with "D13/SCK/CANRX0" and "D10/CS/CANTX0", OFF/GND/VRTC, ICSP). Accessed 2026-11-29
5. Arduino, ArduinoCore-renesas, variants/MINIMA/pins_arduino.h and variants/UNOWIFIR4/pins_arduino.h, https://raw.githubusercontent.com/arduino/ArduinoCore-renesas/main/variants/MINIMA/pins_arduino.h — both: PIN_SPI_MOSI 11, MISO 12, SCK 13, CS 10, DAC = A0, LED 13; Minima PIN_CAN0_TX 4, PIN_CAN0_RX 5; WiFi PIN_CAN0_TX 10, PIN_CAN0_RX 13, WIRE1 on pins 27/26. Accessed 2026-11-29
6. Arduino, analogWrite() and attachInterrupt() references (reference-en repository) — "UNO R4 (Minima, WiFi) | 3, 5, 6, 9, 10, 11" and "UNO R4 Minima, UNO R4 WiFi | 2, 3". Accessed 2026-11-29

## Cross-check
- Order of the pins: the Minima pinout, the Minima datasheet and the WiFi datasheet agree on all 32 header positions and on the ICSP block; the WiFi pinout's text layer lists the same labels.
- CAN: the Minima pinout (CTX0 on D4, CRX0 on D5) and its core file agree; the Minima datasheet's function column says "D5/CANRX0, D4/CANTX0" while its description column says the opposite ("GPIO 5 … CAN Transmitter", "GPIO 4 / CAN Receiver"); the pinout and the core were followed. For the WiFi, the datasheet's pin table (D10 CANTX0, D13 CANRX0) and the core agree; the WiFi datasheet's feature list still says "pin D4, D5", which its own pin table and the core contradict.
- Both datasheets print "D0/TX0" for JDIGITAL pin 18; the description says Serial Receiver, and the pinouts say D0/RX.
- SWD pin 10 of the Minima: RESET in the pinout, "NC" in the datasheet. The header is not listed, so the conflict is only recorded.
- SDA/SCL digital numbers: the Minima pinout prints D14/SDA and D15/SCL, the WiFi pinout D18/SDA and D19/SCL; the catalog gives no D number for these two pins.

## Choices
- One item for both boards (task rule: same header assignment in one item): the 38 listed pins carry the same Arduino signals on both. The differences sit in the alternate functions (CAN) and in connectors outside the shield headers, and are written into the functions of D4, D5, D10, D13 and into the notes.
- No Renesas port names in the functions, because they differ between the two boards behind D2 to D7 and D10 to D13.
- BOOT is `signal` (the Uno R3 has an unconnected pin there, type `nc`): the datasheets call it "Mode selection".
- Not listed: the Minima's 2×5 SWD header; the WiFi's Qwiic socket, OFF/GND/VRTC header and ESP header. Their physical orientation was not verified from a figure.
- 60 mA for all pins together is printed on the Minima pinout only.

## Spot-check
| Pin | Value | Where |
| --- | --- | --- |
| POWER.1 | BOOT | Minima pinout p.1 first on the left; both datasheets JANALOG pin 1 = BOOT |
| POWER.8 | VIN | Minima pinout p.1; both datasheets JANALOG pin 8 = VIN |
| AD.1 | A0, DAC | Minima pinout p.4 "DA0 AN009 P014 A0"; datasheet JANALOG pin 9 "Analog input 0 / DAC" |
| AD.5 | A4, SDA | Minima pinout p.1 note on A4/A5; datasheet JANALOG pin 13 "Analog input 4 / I2C SDA" |
| IOH.10 | SCL | Minima pinout p.1 top right "D15/SCL P100"; both datasheets JDIGITAL pin 1 = SCL |
| IOH.6 | D13, SCK | Minima pinout p.1 "D13 P111 RSPCKB"; both datasheets JDIGITAL pin 5 |
| IOL.5 | D4, CAN TX (Minima) | Minima pinout p.4 "D4 P103 CTX0"; MINIMA pins_arduino.h PIN_CAN0_TX 4 |
| IOL.1 | D0, RX | Minima pinout p.1 bottom right "D0/RX P301 SCI_RXD2"; both datasheets JDIGITAL pin 18 |
| ICSP.1 | CIPO | Minima pinout p.2 "CIPOB 1"; both datasheets ICSP pin 1 = CIPO |

UNVERIFIED: the UNO R4 WiFi pinout was read as text, not as a picture; the schematics of both boards were not read; what exactly BOOT does (beyond "mode selection") is not described; the Serial object name of D0/D1 is not stated.
