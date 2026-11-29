# arduino_nano_every — Arduino Nano Every headers / Arduino Nano Every Stiftleisten

Kind: authoritative maker document (Arduino full pinout, datasheet and core variant file), board Arduino Nano Every (SKU ABX00028)
Pins: 30; types: power 3; ground 2; signal 3; io 22

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| J1.1 | D1 | UART TX of Serial1 (PC4) | UART TX von Serial1 (PC4) | io |
| J1.2 | D0 | UART RX of Serial1 (PC5) | UART RX von Serial1 (PC5) | io |
| J1.3 | RESET | Reset; pull low to restart the ATmega4809 | Reset; low startet den ATmega4809 neu | signal |
| J1.4 | GND | Ground | Masse | ground |
| J1.5 | D2 | Digital pin (PA0) | Digitaler Pin (PA0) | io |
| J1.6 | D3 | PWM (PF5) | PWM (PF5) | io |
| J1.7 | D4 | Digital pin (PC6) | Digitaler Pin (PC6) | io |
| J1.8 | D5 | PWM (PB2) | PWM (PB2) | io |
| J1.9 | D6 | PWM (PF4) | PWM (PF4) | io |
| J1.10 | D7 | Digital pin (PA1) | Digitaler Pin (PA1) | io |
| J1.11 | D8 | Digital pin; SPI SS (PE3) | Digitaler Pin; SPI SS (PE3) | io |
| J1.12 | D9 | PWM (PB0) | PWM (PB0) | io |
| J1.13 | D10 | PWM (PB1) | PWM (PB1) | io |
| J1.14 | D11 | SPI COPI, formerly MOSI (PE0); no PWM | SPI COPI, früher MOSI (PE0); kein PWM | io |
| J1.15 | D12 | SPI CIPO, formerly MISO (PE1) | SPI CIPO, früher MISO (PE1) | io |
| J2.1 | VIN | Supply input, 7–21 V, feeds the 5 V regulator | Versorgungseingang, 7–21 V, speist den 5-V-Regler | power |
| J2.2 | GND | Ground | Masse | ground |
| J2.3 | RESET | Reset; same line as J1.3 | Reset; dieselbe Leitung wie J1.3 | signal |
| J2.4 | 5V | 5 V rail, output | 5-V-Schiene, Ausgang | power |
| J2.5 | A7 | Analog input AIN5; digital D21 (PD5) | Analogeingang AIN5; digital D21 (PD5) | io |
| J2.6 | A6 | Analog input AIN4; digital D20 (PD4) | Analogeingang AIN4; digital D20 (PD4) | io |
| J2.7 | A5 | Analog input AIN13 (PF3); digital D19; I2C SCL (PA3) | Analogeingang AIN13 (PF3); digital D19; I2C SCL (PA3) | io |
| J2.8 | A4 | Analog input AIN12 (PF2); digital D18; I2C SDA (PA2) | Analogeingang AIN12 (PF2); digital D18; I2C SDA (PA2) | io |
| J2.9 | A3 | Analog input AIN0; digital D17 (PD0) | Analogeingang AIN0; digital D17 (PD0) | io |
| J2.10 | A2 | Analog input AIN1; digital D16 (PD1) | Analogeingang AIN1; digital D16 (PD1) | io |
| J2.11 | A1 | Analog input AIN2; digital D15 (PD2) | Analogeingang AIN2; digital D15 (PD2) | io |
| J2.12 | A0 | Analog input AIN3; digital D14 (PD3) | Analogeingang AIN3; digital D14 (PD3) | io |
| J2.13 | AREF | Reference voltage of the ADC (PD7) | Referenzspannung des ADC (PD7) | signal |
| J2.14 | 3V3 | 3.3 V output of the on-board regulator | 3,3-V-Ausgang des Reglers auf der Platine | power |
| J2.15 | D13 | SPI SCK; on-board LED (PE2) | SPI SCK; LED auf der Platine (PE2) | io |

## View
Board from the component side, portrait, Micro-USB socket at the top (`connector: top`). Basis: Arduino's full pinout page 1 (rendered and read): USB socket at the top edge, the ATmega4809 at the lower end, 15 pins down each long edge; page 3 draws the other side separately and captions it "BOTTOM". Left column top to bottom: D13, +3V3, AREF, A0 … A7, +5V, RESET, GND, VIN. Right column top to bottom: D12, D11, ~D10, ~D9, D8, D7, ~D6, ~D5, D4, ~D3, D2, GND, RESET, RX, TX.

Numbers: the positions are the same as on the classic Nano, so the catalog reuses that item's scheme (J1 right column, J2 left column, pin 1 at the end away from USB): left J2.15 … J2.1, right J1.15 … J1.1. J1 and J2 are not the designators of the Nano Every's own documents: its datasheet (section 6.2) numbers the pads 1 to 30, pins 1 to 15 = D13, +3V3, AREF, A0, A1, A2, A3, A4/SDA, A5/SCL, A6, A7, +5V, RST, GND, VIN and pins 16 to 30 = TX, RX, RST, GND, D2 … D12/MISO; in the same document J1 is the USB connector. Conversion: datasheet pin n (1 to 15) = J2.(16 − n); datasheet pin n (16 to 30) = J1.(n − 15).

## Sources
1. Arduino, Nano Every full pinout, SKU ABX00028, "Last update: 15/12/2021", https://docs.arduino.cc/resources/pinouts/ABX00028-full-pinout.pdf — page 1 (top view, all 30 pins with port names), page 2 (analog channels, timers, interrupts, SDA/SCL, RX1/TX1, SS on D8), page 3 (BOTTOM view with the six test pads: 1 +3V3, 2 SWDIO, 3 SWCLK, 4 UPDI, 5 GND, 6 RESET); legend "MAXIMUM current per pin 40mA, 20mA recommended", "MAXIMUM current 200mA for the entire package", "VIN 7-21 V input to the board". Rendered and text layer read. Accessed 2026-11-29
2. Arduino, Nano Every datasheet (user manual), SKU ABX00028, modified 19/11/2026 (revision 4 of 20/10/2026), https://docs.arduino.cc/resources/datasheets/ABX00028-datasheet.pdf — text extracted: section 6.2 Headers (pins 1 to 30), section 6.3 Debug, features (AP2112K-3.3 "Up to 550mA output current … recommended max 200mA", MPM3610 "input voltage from up to 21V", "External interrupt on all general purpose pins"), section 1 ("Nano Every is 5V compatible"), section 3.3 (SAMD11 pins 3.3 V only). Accessed 2026-11-29
3. Arduino, ArduinoCore-megaavr, variants/nona4809/pins_arduino.h, https://raw.githubusercontent.com/arduino/ArduinoCore-megaavr/master/variants/nona4809/pins_arduino.h — digitalPinHasPWM (3, 5, 6, 9, 10), PIN_SPI_MISO 12, SCK 13, MOSI 11, SS 8, PIN_WIRE_SDA 22 (PA2), SCL 23 (PA3), HWSERIAL1 RX 0 / TX 1 (USART1), HWSERIAL0 on pins 24/25 (PB5/PB4, the bridge), the port table 0 PC5 … 21 PD5, A4 = PF2/AIN12, A5 = PF3/AIN13. Accessed 2026-11-29

The schematic (NANOEveryV4.0, https://docs.arduino.cc/resources/schematics/ABX00028-schematics.pdf) was fetched, but its text layer is not usable and it was not read.

## Cross-check
- Order of the pins: pinout page 1 and the datasheet's list 1 to 30 agree on all 30.
- Port pins: the pinout and the port table of pins_arduino.h agree on every pin (D0 PC5, D1 PC4, D2 PA0, D3 PF5, D4 PC6, D5 PB2, D6 PF4, D7 PA1, D8 PE3, D9 PB0, D10 PB1, D11 PE0, D12 PE1, D13 PE2, A0 PD3 … A3 PD0, A4 PA2/PF2, A5 PA3/PF3, A6 PD4, A7 PD5).
- PWM: tilde on D3, D5, D6, D9, D10 in the pinout = digitalPinHasPWM.
- A6/A7: the `#define` comments of pins_arduino.h say A6 = AIN5 and A7 = AIN4; its own port table and the pinout say A6 = PD4 = AIN4 and A7 = PD5 = AIN5. The port table and the pinout were followed.
- The datasheet calls pin 4 "A0/DAC0 … ADC in/DAC out"; the pinout shows no DAC and no other document read here mentions one. Left out.
- The datasheet says AREF "can be used as GPIO"; the pinout shows it as PD7 with AIN7/VREFA. The catalog keeps it as the reference pin, type `signal`.

## Choices
- Shape `board`, `connector: top`, no inner header (the board has no ICSP block).
- Numbering as on `arduino_nano` (task rule for the Nano footprint); the doc and this record give the conversion to the datasheet's 1 to 30.
- A6 and A7 are `io` here (digital D20 and D21 in the pinout and the core), unlike the classic Nano.
- Interrupts are not written per pin: every I/O pin has one (datasheet), which the notes say.
- The six test pads on the underside are left out and named in the notes.
- 3V3: "output of the on-board regulator" (AP2112K per the datasheet); the current advice is in the notes.

## Spot-check
| Pin | Value | Where |
| --- | --- | --- |
| J2.15 | D13, PE2, SCK, LED | pinout p.1 top left "SCK PE2 D13"; datasheet pin 1 = D13 |
| J2.1 | VIN | pinout p.1 bottom left; datasheet pin 15 = VIN |
| J2.8 | A4, SDA, PA2/PF2 | pinout p.1 "SDA PA2/PF2 A4 D18"; pins_arduino.h PIN_WIRE_SDA 22 = PA2, 18 = PF2/AI12 |
| J1.1 | D1, TX, PC4 | pinout p.1 bottom right "TX PC4"; datasheet pin 16 = TX; pins_arduino.h 1 = PC4/USART1_Tx |
| J1.6 | D3, PWM, PF5 | pinout p.1 "~D3 PF5"; pins_arduino.h 3 = PF5, TIMERB1 |
| J1.14 | D11, COPI, PE0 | pinout p.1 "D11 PE0 COPI (SC1)"; datasheet pin 29 = D11/MOSI |
| J1.15 | D12, CIPO, PE1 | pinout p.1 top right; datasheet pin 30 = D12/MISO |

UNVERIFIED: the schematic was not read, so the headers' designators in the schematic are not stated; no DAC is claimed on A0.
