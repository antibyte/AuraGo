# arduino_nano_33_ble — Arduino Nano 33 BLE / BLE Sense headers / Arduino Nano 33 BLE / BLE Sense Stiftleisten

Kind: authoritative maker document (Arduino full pinouts, datasheet, core variant files and language reference), boards Arduino Nano 33 BLE (SKU ABX00030) and Nano 33 BLE Sense (SKU ABX00031)
Pins: 30; types: power 3; ground 2; signal 3; io 22

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| J1.1 | TX | UART TX of Serial1 (P1.03); digital pin 0 in the Arduino core | UART TX von Serial1 (P1.03); im Arduino-Core der digitale Pin 0 | io |
| J1.2 | RX | UART RX of Serial1 (P1.10); digital pin 1 in the Arduino core | UART RX von Serial1 (P1.10); im Arduino-Core der digitale Pin 1 | io |
| J1.3 | RESET | Reset of the module | Reset des Moduls | signal |
| J1.4 | GND | Ground | Masse | ground |
| J1.5 | D2 | Digital pin; PWM (P1.11) | Digitaler Pin; PWM (P1.11) | io |
| J1.6 | D3 | Digital pin; PWM (P1.12) | Digitaler Pin; PWM (P1.12) | io |
| J1.7 | D4 | Digital pin; PWM (P1.15) | Digitaler Pin; PWM (P1.15) | io |
| J1.8 | D5 | Digital pin; PWM (P1.13) | Digitaler Pin; PWM (P1.13) | io |
| J1.9 | D6 | Digital pin; PWM (P1.14) | Digitaler Pin; PWM (P1.14) | io |
| J1.10 | D7 | Digital pin; PWM (P0.23) | Digitaler Pin; PWM (P0.23) | io |
| J1.11 | D8 | Digital pin; PWM (P0.21) | Digitaler Pin; PWM (P0.21) | io |
| J1.12 | D9 | Digital pin; PWM (P0.27) | Digitaler Pin; PWM (P0.27) | io |
| J1.13 | D10 | Digital pin; PWM (P1.02) | Digitaler Pin; PWM (P1.02) | io |
| J1.14 | D11 | SPI COPI, formerly MOSI; PWM (P1.01) | SPI COPI, früher MOSI; PWM (P1.01) | io |
| J1.15 | D12 | SPI CIPO, formerly MISO; PWM (P1.08) | SPI CIPO, früher MISO; PWM (P1.08) | io |
| J2.1 | VIN | Supply input, 5–21 V, feeds the 3.3 V converter | Versorgungseingang, 5–21 V, speist den 3,3-V-Wandler | power |
| J2.2 | GND | Ground | Masse | ground |
| J2.3 | RESET | Reset; same line as J1.3 | Reset; dieselbe Leitung wie J1.3 | signal |
| J2.4 | 5V | USB supply (VUSB), only with the solder jumper closed; open by default | USB-Versorgung (VUSB), nur bei geschlossener Lötbrücke; ab Werk offen | power |
| J2.5 | A7 | Analog input; digital D21 (P0.03) | Analogeingang; digital D21 (P0.03) | io |
| J2.6 | A6 | Analog input; digital D20 (P0.28) | Analogeingang; digital D20 (P0.28) | io |
| J2.7 | A5 | I2C SCL; analog input; digital D19 (P0.02) | I2C SCL; Analogeingang; digital D19 (P0.02) | io |
| J2.8 | A4 | I2C SDA; analog input; digital D18 (P0.31) | I2C SDA; Analogeingang; digital D18 (P0.31) | io |
| J2.9 | A3 | Analog input; digital D17 (P0.29) | Analogeingang; digital D17 (P0.29) | io |
| J2.10 | A2 | Analog input; digital D16 (P0.30) | Analogeingang; digital D16 (P0.30) | io |
| J2.11 | A1 | Analog input; digital D15 (P0.05) | Analogeingang; digital D15 (P0.05) | io |
| J2.12 | A0 | Analog input; digital D14 (P0.04) | Analogeingang; digital D14 (P0.04) | io |
| J2.13 | AREF | Analog reference pad; no nRF52840 pin shown behind it | Pad der Analogreferenz; dahinter kein Pin des nRF52840 gezeigt | signal |
| J2.14 | 3V3 | 3.3 V output of the on-board converter | 3,3-V-Ausgang des Wandlers auf der Platine | power |
| J2.15 | D13 | SPI SCK; on-board LED; PWM (P0.13) | SPI SCK; LED auf der Platine; PWM (P0.13) | io |

## View
Board from the component side, portrait, Micro-USB socket at the top (`connector: top`). Basis: Arduino's Nano 33 BLE full pinout page 1 (rendered and read): USB socket at the top edge, the shielded NINA module at the lower end; page 2 draws the other side separately and captions it "BOTTOM". Left column top to bottom: D13~, +3V3, AREF, A0 … A7, +5V, RESET, GND, VIN. Right column top to bottom: ~D12, ~D11, ~D10, ~D9, ~D8, ~D7, ~D6, ~D5, ~D4, ~D3, ~D2, GND, RESET, RX, TX.

Numbers: the positions are those of the classic Nano, so the catalog reuses that item's scheme (J1 right column, J2 left column, pin 1 at the end away from USB): left J2.15 … J2.1, right J1.15 … J1.1. Arduino's datasheet numbers the pads 1 to 30 instead (1 D13, 2 +3V3, 3 AREF, 4 A0/DAC0 … 11 A7, 12 VUSB, 13 RST, 14 GND, 15 VIN, 16 TX, 17 RX, 18 RST, 19 GND, 20 D2 … 30 D12/MISO): datasheet pin n (1 to 15) = J2.(16 − n); datasheet pin n (16 to 30) = J1.(n − 15).

## Sources
1. Arduino, Nano 33 BLE full pinout, SKU ABX00030, "Last update: 16/09/2020", https://docs.arduino.cc/resources/pinouts/ABX00030-full-pinout.pdf — page 1 (top view, all 30 pins with the nRF52840 port names; LED_BUILTIN P0.13, power LED P1.09; legend "MAXIMUM ouput current per pin is 15mA", "MAXIMUM input current per pin is 5mA", "MAXIMUM external current is 25mA for the sum of all GPIO currents and the current being drawn from VDD", "VIN 5-21 V input to the board"), page 2 (BOTTOM: VBUS solder jumper at the +5V pad, 3.3 V jumper, jumpers that move ~D7/~D8 to P0.09/P0.10 = NFC1/NFC2, SWD pads 1 +3V3, 2 SWDIO, 3 SWCLK, 5 GND, 6 RESET, RGB LED on P0.24/P0.16/P0.06). Rendered and text layer read. Accessed 2026-11-29
2. Arduino, Nano 33 BLE Sense full pinout, SKU ABX00031, "Last update: 16/09/2020", https://docs.arduino.cc/resources/pinouts/ABX00031-full-pinout.pdf — page 1 read as text in page layout (not as a picture): the same labels and port names in the same arrangement as source 1. Accessed 2026-11-29
3. Arduino, Nano 33 BLE datasheet (user manual), SKU ABX00030, modified 19/11/2026, https://docs.arduino.cc/resources/datasheets/ABX00030-datasheet.pdf — text extracted: section 1 note ("only supports 3.3V I/Os and is NOT 5V tolerant …"), the header table (pins 1 to 30), the solder jumpers (VUSB, D7, D8, 3v3), the power note (minimum input of the converter 4.5 V). Accessed 2026-11-29
4. Arduino, ArduinoCore-mbed, variants/ARDUINO_NANO33BLE/variant.cpp and pins_arduino.h, https://raw.githubusercontent.com/arduino/ArduinoCore-mbed/main/variants/ARDUINO_NANO33BLE/variant.cpp — the pin table: D0/TX = P1_3, D1/RX = P1_10, D2 P1_11, D3 P1_12, D4 P1_15, D5 P1_13, D6 P1_14, D7 P0_23, D8 P0_21, D9 P0_27, D10 P1_2, D11/MOSI P1_1, D12/MISO P1_8, D13/SCK/LED P0_13, A0 P0_4, A1 P0_5, A2 P0_30, A3 P0_29, A4/SDA P0_31, A5/SCL P0_2, A6 P0_28, A7 P0_3; pins_arduino.h: PIN_SERIAL_RX (1ul), PIN_SERIAL_TX (0ul), PIN_SPI_MISO 12, MOSI 11, SCK 13, SS 10, PIN_WIRE_SDA 18, SCL 19. Accessed 2026-11-29
5. Arduino, analogWrite() and attachInterrupt() references (reference-en repository) — "Nano 33 BLE/BLE Sense | 1 - 13, A0 - A7" and "Nano 33 BLE, Nano 33 BLE Sense (rev 1 & 2) | all pins". Accessed 2026-11-29

## Cross-check
- Order of the pins: pinout page 1 and the datasheet's list 1 to 30 agree on all 30; the BLE Sense pinout shows the same.
- Port pins: pinout and variant.cpp agree on every pin.
- RX/TX: the pinout prints RX (P1.10) above TX (P1.03) at the classic Nano positions; the core numbers TX as digital pin 0 and RX as digital pin 1. The classic Nano has D0 = RX and D1 = TX. The catalog therefore names the two pads TX and RX and gives the core's pin number in the function.
- PWM: the pinout puts a tilde on D2 to D13 only; the analogWrite reference lists 1 to 13 and A0 to A7. The functions carry PWM where both agree (D2 to D13); the notes give both statements.
- The datasheet calls pad 4 "A0/DAC0 … ADC in/DAC out" and AREF "can be used as GPIO" (text shared with the other Nano 33 datasheets); the pinout shows no DAC and no port pin behind AREF. Neither is claimed.
- Pad 12: VUSB in the datasheet, +5V with the VBUS solder jumper in the pinout.

## Choices
- One item for the BLE and the first BLE Sense: same header labels and port pins (sources 1, 2), same core variant. The Sense Rev2 (ABX00069) was not read and the notes say so.
- Shape `board`, `connector: top`, no inner header; numbering as on `arduino_nano` (task rule for the Nano footprint).
- Analog channel numbers are left out: the pinout gives none.
- J2.4 `5V` is `power`, as on `arduino_nano_33_iot`; AREF is `signal`.

## Spot-check
| Pin | Value | Where |
| --- | --- | --- |
| J2.15 | D13, P0.13, SCK | pinout p.1 top left "SCK P0.13 D13~"; variant.cpp D13/SCK/LED = P0_13 |
| J2.8 | A4, SDA, P0.31 | pinout p.1 "SDA P0.31 A4"; variant.cpp A4/SDA = P0_31 |
| J2.4 | 5V / VUSB | pinout p.1 "+5V", p.2 VBUS solder jumper; datasheet pin 12 = VUSB |
| J2.1 | VIN | pinout p.1 bottom left; datasheet pin 15 = VIN |
| J1.1 | TX, P1.03 | pinout p.1 bottom right "TX P1.03"; datasheet pin 16 = TX; variant.cpp D0/TX = P1_3 |
| J1.2 | RX, P1.10 | pinout p.1 "RX P1.10"; datasheet pin 17 = RX; variant.cpp D1/RX = P1_10 |
| J1.15 | D12, CIPO, P1.08 | pinout p.1 top right "~D12 P1.08 CIPO"; variant.cpp D12/MISO = P1_8 |

UNVERIFIED: the Nano 33 BLE Sense Rev2 and the Nano 33 BLE Rev2 were not checked; the BLE Sense pinout was read as text only; the schematic was not read.
