# arduino_nano_rp2040 — Arduino Nano RP2040 Connect headers / Arduino Nano RP2040 Connect Stiftleisten

Kind: authoritative maker document (Arduino full pinout, datasheet, core variant files and language reference), board Arduino Nano RP2040 Connect (SKU ABX00052, with headers ABX00053)
Pins: 30; types: power 3; ground 2; signal 4; io 20; nc 1

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| J1.1 | D1 | GPIO0; UART TX | GPIO0; UART TX | io |
| J1.2 | D0 | GPIO1; UART RX | GPIO1; UART RX | io |
| J1.3 | RESET | Reset of the RP2040 | Reset des RP2040 | signal |
| J1.4 | GND | Ground | Masse | ground |
| J1.5 | D2 | GPIO25 | GPIO25 | io |
| J1.6 | D3 | GPIO15 | GPIO15 | io |
| J1.7 | D4 | GPIO16 | GPIO16 | io |
| J1.8 | D5 | GPIO17 | GPIO17 | io |
| J1.9 | D6 | GPIO18 | GPIO18 | io |
| J1.10 | D7 | GPIO19 | GPIO19 | io |
| J1.11 | D8 | GPIO20 | GPIO20 | io |
| J1.12 | D9 | GPIO21 | GPIO21 | io |
| J1.13 | D10 | GPIO5; SPI SS | GPIO5; SPI SS | io |
| J1.14 | D11 | GPIO7; SPI COPI, formerly MOSI | GPIO7; SPI COPI, früher MOSI | io |
| J1.15 | D12 | GPIO4; SPI CIPO, formerly MISO | GPIO4; SPI CIPO, früher MISO | io |
| J2.1 | VIN | Supply input, 4–20 V, feeds the 3.3 V converter | Versorgungseingang, 4–20 V, speist den 3,3-V-Wandler | power |
| J2.2 | GND | Ground | Masse | ground |
| J2.3 | REC | BOOTSEL of the RP2040 (QSPI_CSn), bootloader recovery; keep free | BOOTSEL des RP2040 (QSPI_CSn), Bootloader-Wiederherstellung; frei lassen | signal |
| J2.4 | 5V | USB supply (VUSB), only with solder jumper SJ1 closed | USB-Versorgung (VUSB), nur bei geschlossener Lötbrücke SJ1 | power |
| J2.5 | A7 | Analog input of the NINA-W102 module (its GPIO35), not an RP2040 pin | Analogeingang des NINA-W102-Moduls (dessen GPIO35), kein RP2040-Pin | signal |
| J2.6 | A6 | Analog input of the NINA-W102 module (its GPIO36), not an RP2040 pin | Analogeingang des NINA-W102-Moduls (dessen GPIO36), kein RP2040-Pin | signal |
| J2.7 | A5 | GPIO13; I2C SCL, shared with on-board chips; digital D19 | GPIO13; I2C SCL, geteilt mit Chips auf der Platine; digital D19 | io |
| J2.8 | A4 | GPIO12; I2C SDA, shared with on-board chips; digital D18 | GPIO12; I2C SDA, geteilt mit Chips auf der Platine; digital D18 | io |
| J2.9 | A3 | GPIO29; analog input; digital D17 | GPIO29; Analogeingang; digital D17 | io |
| J2.10 | A2 | GPIO28; analog input; digital D16 | GPIO28; Analogeingang; digital D16 | io |
| J2.11 | A1 | GPIO27; analog input; digital D15 | GPIO27; Analogeingang; digital D15 | io |
| J2.12 | A0 | GPIO26; analog input; digital D14 | GPIO26; Analogeingang; digital D14 | io |
| J2.13 | AREF | Not connected; the analog reference is fixed at 3.3 V | Nicht belegt; die Analogreferenz liegt fest auf 3,3 V | nc |
| J2.14 | 3V3 | 3.3 V output of the on-board converter | 3,3-V-Ausgang des Wandlers auf der Platine | power |
| J2.15 | D13 | GPIO6; SPI SCK; on-board LED | GPIO6; SPI SCK; LED auf der Platine | io |

## View
Board from the component side, portrait, Micro-USB socket at the top (`connector: top`). Basis: Arduino's full pinout pages 1 to 3 (rendered and read): USB socket at the top edge, the RP2040 in the middle, the shielded NINA module at the lower end; page 6 draws the other side separately and captions it "BOTTOM". Left column top to bottom: D13, +3V3, AREF, A0 … A7, +5V, REC, GND, VIN. Right column top to bottom: D12, D11, D10, D9, D8, D7, D6, D5, D4, D3, D2, GND, RESET, RX, TX.

Numbers: the positions are those of the classic Nano (REC in the place of the left RESET), so the catalog reuses that item's scheme (J1 right column, J2 left column, pin 1 at the end away from USB): left J2.15 … J2.1, right J1.15 … J1.1. Arduino's datasheet (section 5) counts the left column 1 D13, 2 3.3V, 3 REF, 4 A0 … 11 A7, 12 VUSB, 13 REC, 14 GND, 15 VIN: datasheet pin n = J2.(16 − n).

## Sources
1. Arduino, Nano RP2040 Connect full pinout, "Last update: 17 Jun, 2024", https://docs.arduino.cc/resources/pinouts/ABX00053-full-pinout.pdf — page 1 (top view, all 30 pins with GPIO numbers, default SCK/CIPO/COPI and A4/SDA, A5/SCL; legend "MAXIMUM GPIO input voltage is 3.3V", "MAXIMUM I/O supply voltage is 3.63V", "MAXIMUM sum of all current being sunk into GPIO and QSPI pins is 50mA"), page 2 (PWM, UART, SPI and I2C functions of each GPIO), page 3 (A4 to A7 on the NINA-W102: ADC2/GPIO34, ADC3/GPIO39, ADC4/GPIO36, ADC34/GPIO35; REC = QSPI_CSn; RESET to NINA GPIO19), page 4 (NINA and ATECC608A connections, SDA GPIO12, SCL GPIO13), page 5 (IMU LSM6DSOX on GPIO12/GPIO13, microphone on GPIO22/GPIO23, flash), page 6 (BOTTOM: SJ1 "Make a short circuit using the solder jumper to output VUSB on VUSB Pin", SJ4, SWD pads). Rendered and text layer read. Accessed 2026-11-29
2. Arduino, Nano RP2040 Connect datasheet, SKU ABX00053, modified 19/11/2026, https://docs.arduino.cc/resources/datasheets/ABX00053-datasheet.pdf — text extracted: ratings table (VIN minimum 4 V, typical 5 V, maximum 20 V; VUSB 4.75 to 5.25 V), the header table (pins 1 to 15 with "REF … NC" and "REC … BOOTSEL"), and the note "The analog reference voltage is fixed at +3.3V. A0-A3 are connected to the RP2040's ADC. A4-A7 are connected to the Nina W102 ADC. Additionally, A4 and A5 are shared with the I2C bus of the RP2040 and are each pulled up with 4.7 K resistors". Accessed 2026-11-29
3. Arduino, ArduinoCore-mbed, variants/NANO_RP2040_CONNECT/variant.cpp and pins_arduino.h, https://raw.githubusercontent.com/arduino/ArduinoCore-mbed/main/variants/NANO_RP2040_CONNECT/variant.cpp — D0 = p1, D1 = p0, D2 p25, D3 p15, D4 p16, D5 p17, D6 p18, D7 p19, D8 p20, D9 p21, D10 p5, D11 p7, D12 p4, D13 p6, A0 p26, A1 p27, A2 p28, A3 p29, A4/SDA p12, A5/SCL p13; pins_arduino.h PIN_SERIAL_RX 0, TX 1, PIN_SPI_MISO 12, MOSI 11, SCK 13, SS 10, PIN_WIRE_SDA 18, SCL 19. Accessed 2026-11-29
4. Arduino, attachInterrupt() reference (reference-en repository) — "Nano RP2040 Connect | 0-13, A0-A5". Accessed 2026-11-29

## Cross-check
- Order of the pins: the pinout and the datasheet's table of the left column agree on all 15; the right column rests on the pinout (three pages) and on the Nano positions.
- GPIO numbers: pinout and variant.cpp agree on every RP2040 pin.
- AREF: the pinout prints "PA03 AREF" on the pad, the datasheet calls it "REF", type analog, description "NC", and says the reference is fixed at 3.3 V. The datasheet was followed: type `nc`.
- A4/A5: the pinout shows GPIO12/GPIO13 (SDA/SCL) and, on page 3, the NINA inputs ADC2 and ADC3 on the same pads; the datasheet says A4 to A7 go to the NINA ADC and A4/A5 are shared with the RP2040's I2C bus. Both are stated.
- VIN: the pinout says only "Input voltage to the board"; 4 to 20 V is the datasheet's table.

## Choices
- Shape `board`, `connector: top`, no inner header; numbering as on `arduino_nano` (task rule for the Nano footprint).
- Every function starts with the GPIO number of the RP2040 where there is one.
- A6 and A7 are `signal`, not `io`: they are not pins of the microcontroller. A4 and A5 stay `io` with the sharing remark.
- REC is `signal` and "keep free"; what happens when it is pulled low is not described beyond "BOOTSEL / bootloader recovery".
- PWM is not written per pin: the pinout's PWM column has an entry for every RP2040 pin on the headers.

## Spot-check
| Pin | Value | Where |
| --- | --- | --- |
| J2.15 | D13, GPIO6, SCK | pinout p.1 top left "SCK GPIO6 D13"; datasheet pin 1 = D13; variant.cpp D13 = p6 |
| J2.13 | AREF, not connected | pinout p.1 "PA03 AREF"; datasheet pin 3 "REF … NC" |
| J2.8 | A4, GPIO12, SDA | pinout p.1 "A4/SDA GPIO12 A4 D18"; variant.cpp A4/SDA = p12 |
| J2.5 | A7, NINA GPIO35 | pinout p.3 "ADC34/GPIO35 … A7"; datasheet note on A4 to A7 |
| J2.3 | REC | pinout p.1 "QSPI_CSn REC"; datasheet pin 13 "REC … BOOTSEL" |
| J2.1 | VIN | pinout p.1 bottom left; datasheet pin 15 = VIN |
| J1.1 | D1, TX, GPIO0 | pinout p.1 bottom right "TX GPIO0"; variant.cpp D1 = p0 |
| J1.5 | D2, GPIO25 | pinout p.1 "D2 GPIO25"; variant.cpp D2 = p25 |

UNVERIFIED: the per-pin current limit (the pinout gives only the 50 mA sum); the schematic was not read; the exact effect of REC.
