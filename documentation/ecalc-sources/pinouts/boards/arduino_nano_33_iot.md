# arduino_nano_33_iot — Arduino Nano 33 IoT headers / Arduino Nano 33 IoT Stiftleisten

Kind: authoritative maker document (Arduino full pinout, datasheet, core variant files and language reference), board Arduino Nano 33 IoT (SKU ABX00027, with headers ABX00032)
Pins: 30; types: power 3; ground 2; signal 3; io 22

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| J1.1 | D1 | UART TX of Serial1 (PB22) | UART TX von Serial1 (PB22) | io |
| J1.2 | D0 | UART RX of Serial1 (PB23) | UART RX von Serial1 (PB23) | io |
| J1.3 | RESET | Reset; pull low to restart the SAMD21 | Reset; low startet den SAMD21 neu | signal |
| J1.4 | GND | Ground | Masse | ground |
| J1.5 | D2 | PWM; interrupt (PB10) | PWM; Interrupt (PB10) | io |
| J1.6 | D3 | PWM; interrupt (PB11) | PWM; Interrupt (PB11) | io |
| J1.7 | D4 | Digital pin (PA07) | Digitaler Pin (PA07) | io |
| J1.8 | D5 | PWM (PA05) | PWM (PA05) | io |
| J1.9 | D6 | PWM (PA04) | PWM (PA04) | io |
| J1.10 | D7 | Digital pin (PA06) | Digitaler Pin (PA06) | io |
| J1.11 | D8 | Digital pin (PA18) | Digitaler Pin (PA18) | io |
| J1.12 | D9 | PWM; interrupt (PA20) | PWM; Interrupt (PA20) | io |
| J1.13 | D10 | PWM; interrupt (PA21) | PWM; Interrupt (PA21) | io |
| J1.14 | D11 | PWM; SPI COPI, formerly MOSI; interrupt (PA16) | PWM; SPI COPI, früher MOSI; Interrupt (PA16) | io |
| J1.15 | D12 | PWM; SPI CIPO, formerly MISO (PA19) | PWM; SPI CIPO, früher MISO (PA19) | io |
| J2.1 | VIN | Supply input, 5–21 V, feeds the 3.3 V converter | Versorgungseingang, 5–21 V, speist den 3,3-V-Wandler | power |
| J2.2 | GND | Ground | Masse | ground |
| J2.3 | RESET | Reset; same line as J1.3 | Reset; dieselbe Leitung wie J1.3 | signal |
| J2.4 | 5V | USB supply (VUSB), only with the solder jumper closed; open by default | USB-Versorgung (VUSB), nur bei geschlossener Lötbrücke; ab Werk offen | power |
| J2.5 | A7 | Analog input AIN11; digital D21; interrupt (PB03) | Analogeingang AIN11; digital D21; Interrupt (PB03) | io |
| J2.6 | A6 | Analog input AIN17; digital D20 (PA09) | Analogeingang AIN17; digital D20 (PA09) | io |
| J2.7 | A5 | I2C SCL; analog input AIN3; digital D19; PWM; interrupt (PB09) | I2C SCL; Analogeingang AIN3; digital D19; PWM; Interrupt (PB09) | io |
| J2.8 | A4 | I2C SDA; analog input AIN2; digital D18 (PB08) | I2C SDA; Analogeingang AIN2; digital D18 (PB08) | io |
| J2.9 | A3 | Analog input AIN18; digital D17; PWM (PA10) | Analogeingang AIN18; digital D17; PWM (PA10) | io |
| J2.10 | A2 | Analog input AIN19; digital D16; PWM (PA11) | Analogeingang AIN19; digital D16; PWM (PA11) | io |
| J2.11 | A1 | Analog input AIN10; digital D15; interrupt (PB02) | Analogeingang AIN10; digital D15; Interrupt (PB02) | io |
| J2.12 | A0 | Analog input AIN0; DAC output; digital D14 (PA02) | Analogeingang AIN0; DAC-Ausgang; digital D14 (PA02) | io |
| J2.13 | AREF | Reference voltage of the ADC (PA03) | Referenzspannung des ADC (PA03) | signal |
| J2.14 | 3V3 | 3.3 V output of the on-board converter | 3,3-V-Ausgang des Wandlers auf der Platine | power |
| J2.15 | D13 | SPI SCK; on-board LED; interrupt (PA17) | SPI SCK; LED auf der Platine; Interrupt (PA17) | io |

## View
Board from the component side, portrait, Micro-USB socket at the top (`connector: top`). Basis: Arduino's full pinout page 1 (rendered and read): USB socket at the top edge, the SAMD21 in the middle, the shielded NINA module at the lower end; page 3 draws the other side separately and captions it "BOTTOM". Left column top to bottom: D13, +3V3, AREF, A0 … A7, +5V, RESET, GND, VIN. Right column top to bottom: ~D12, ~D11, ~D10, ~D9, D8, D7, ~D6, ~D5, D4, ~D3, ~D2, GND, RESET, RX, TX.

Numbers: the positions are those of the classic Nano, so the catalog reuses that item's scheme (J1 right column, J2 left column, pin 1 at the end away from USB): left J2.15 … J2.1, right J1.15 … J1.1. Arduino's datasheet (section 5.2) numbers the pads 1 to 30 instead: 1 D13, 2 +3V3, 3 AREF, 4 A0/DAC0, 5 A1, 6 A2, 7 A3, 8 A4/SDA, 9 A5/SCL, 10 A6, 11 A7, 12 VUSB, 13 RST, 14 GND, 15 VIN, 16 TX, 17 RX, 18 RST, 19 GND, 20 D2 … 30 D12/MISO. Conversion: datasheet pin n (1 to 15) = J2.(16 − n); datasheet pin n (16 to 30) = J1.(n − 15). In the datasheet J1 is the USB connector.

## Sources
1. Arduino, Nano 33 IoT full pinout, SKU ABX00027, "Last update: 31/08/2020", https://docs.arduino.cc/resources/pinouts/ABX00027-full-pinout.pdf — page 1 (top view, all 30 pins with port names and default functions), page 2 (analog channels, timers, EIC lines, SERCOM pads), page 3 (internal pins: NINA-W102 on PA12 to PA15, PA27, PA08, PA28, PA22, PA23; LSM6DS3 and ECC608 on PB08/PB09; BOTTOM view with the VBUS solder jumper at the +5V pad and the SWD pads 1 +3V3, 2 SWDIO, 3 SWCLK, 5 GND, 6 RESET); legend "MAXIMUM current per pin is 7mA", "VIN 5-21 V input to the board". Rendered and text layer read. Accessed 2026-11-29
2. Arduino, Nano 33 IoT datasheet (user manual), SKU ABX00027, modified 19/11/2026, https://docs.arduino.cc/resources/datasheets/ABX00027-datasheet.pdf — text extracted: section 1 note ("only supports 3.3V I/Os and is NOT 5V tolerant … the 5V pin does NOT supply voltage but is rather connected, through a jumper, to the USB power input"), section 2.2 (VIN and VUSB maximum 21 V), section 3.1 (SJ1 "Open solder bridge (VUSB)"), section 5.2 Headers (pins 1 to 30). Accessed 2026-11-29
3. Arduino, ArduinoCore-samd, variants/nano_33_iot/variant.cpp and variant.h, https://raw.githubusercontent.com/arduino/ArduinoCore-samd/master/variants/nano_33_iot/variant.cpp — the pin table (D0 PB23, D1 PB22, D2 PB10, D3 PB11, D4 PA07, D5 PA05, D6 PA04, D7 PA06, D8 PA18, D9 PA20, D10 PA21, D11 PA16, D12 PA19, D13 PA17, A0 PA02 … A7 PB03) with ADC channel, PWM attribute and EIC line per pin; variant.h: PIN_SPI_MISO 12, SCK 13, MOSI 11, SS 10, PIN_WIRE_SDA 18, SCL 19, PIN_SERIAL1_RX 0, TX 1, PIN_DAC0 = A0. Accessed 2026-11-29
4. Arduino, analogWrite() reference, https://raw.githubusercontent.com/arduino/reference-en/master/Language/Functions/Analog%20IO/analogWrite.adoc — "Nano 33 IoT | 2, 3, 5, 6, 9 - 12, A2, A3, A5". Accessed 2026-11-29
5. Arduino, attachInterrupt() reference, https://raw.githubusercontent.com/arduino/reference-en/master/Language/Functions/External%20Interrupts/attachInterrupt.adoc — "Nano 33 IoT | 2, 3, 9, 10, 11, 13, A1, A5, A7". Accessed 2026-11-29

## Cross-check
- Order of the pins: pinout page 1 and the datasheet's list 1 to 30 agree on all 30 (the datasheet calls pad 12 VUSB, the pinout prints +5V with the note that it works only with the solder jumper).
- Port pins: pinout and variant.cpp agree on every pin.
- PWM: the pinout's tildes (D2, D3, D5, D6, D9, D10, D11, D12, A2, A3, A5) equal the analogWrite reference. variant.cpp also carries the PWM attribute on D4 (PA07, TCC1 channel 1), which neither the pinout nor the reference lists; D4 is treated as no PWM. The datasheet's header table names only D3, D5, D6, D9 and D10 as PWM (a generic Nano list) and was not followed.
- Interrupts: the attachInterrupt reference equals the pins with an EIC line in variant.cpp (D2, D3, D9, D10, D11, D13, A1, A5, A7).
- A4/A5: analog channels AIN2/AIN3 per pinout page 2 and variant.cpp.

## Choices
- Shape `board`, `connector: top`, no inner header; numbering as on `arduino_nano` (task rule for the Nano footprint).
- J2.4 is named `5V` as printed in the pinout (+5V) and typed `power`; the function and the notes say that it is open by default and carries only the USB voltage. It is not `nc`, because closing the jumper makes it a supply pin.
- A6 and A7 are `io` (digital D20 and D21).
- Interrupts and PWM per pin follow the two language references; the EIC line numbers are left out.
- The SWD pads and the VUSB jumper on the underside are named in the notes only.

## Spot-check
| Pin | Value | Where |
| --- | --- | --- |
| J2.15 | D13, PA17, SCK | pinout p.1 top left "SCK (SC1) PA17 D13"; datasheet pin 1 = D13; variant.cpp PORTA 17 SCK |
| J2.12 | A0, PA02, DAC | pinout p.1 "DAC0/AIN[0] PA02 A0 D14"; variant.h PIN_DAC0 = PIN_A0 |
| J2.8 | A4, SDA, PB08 | pinout p.1 "SDA (SC4) PB08 A4 D18"; variant.h PIN_WIRE_SDA 18 |
| J2.4 | 5V / VUSB | pinout p.1 "+5V", p.3 VBUS solder jumper; datasheet pin 12 = VUSB and section 1 note |
| J2.1 | VIN | pinout p.1 bottom left; datasheet pin 15 = VIN |
| J1.1 | D1, TX, PB22 | pinout p.1 bottom right "TX PB22"; datasheet pin 16 = TX; variant.cpp PORTB 22 TX |
| J1.14 | D11, COPI, PA16 | pinout p.1 "~D11 PA16 COPI (SC1)"; variant.h PIN_SPI_MOSI 11 |

UNVERIFIED: the minimum of VIN (5 V) and the 7 mA per pin come from the pinout's legend alone; the schematic was not read.
