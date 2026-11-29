# arduino_nano_esp32 — Arduino Nano ESP32 headers / Arduino Nano ESP32 Stiftleisten

Kind: authoritative maker document (Arduino full pinout, datasheet and the board's variant file in the arduino-esp32 core) plus Espressif's ESP32-S3 datasheet for the strapping pins
Pins: 30; types: power 3; ground 2; signal 3; io 22

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| J1.1 | D1 | GPIO43; UART TX0; 499 Ω in series | GPIO43; UART TX0; 499 Ω in Reihe | io |
| J1.2 | D0 | GPIO44; UART RX0 | GPIO44; UART RX0 | io |
| J1.3 | RESET | Reset of the module | Reset des Moduls | signal |
| J1.4 | GND | Ground | Masse | ground |
| J1.5 | D2 | GPIO5; ADC1_CH4 | GPIO5; ADC1_CH4 | io |
| J1.6 | D3 | GPIO6; ADC1_CH5 | GPIO6; ADC1_CH5 | io |
| J1.7 | D4 | GPIO7; ADC1_CH6 | GPIO7; ADC1_CH6 | io |
| J1.8 | D5 | GPIO8; ADC1_CH7 | GPIO8; ADC1_CH7 | io |
| J1.9 | D6 | GPIO9; ADC1_CH8 | GPIO9; ADC1_CH8 | io |
| J1.10 | D7 | GPIO10; ADC1_CH9 | GPIO10; ADC1_CH9 | io |
| J1.11 | D8 | GPIO17; UART TX1; ADC2_CH6 | GPIO17; UART TX1; ADC2_CH6 | io |
| J1.12 | D9 | GPIO18; UART RX1; ADC2_CH7 | GPIO18; UART RX1; ADC2_CH7 | io |
| J1.13 | D10 | GPIO21; SPI CS, formerly SS | GPIO21; SPI CS, früher SS | io |
| J1.14 | D11 | GPIO38; SPI COPI, formerly MOSI | GPIO38; SPI COPI, früher MOSI | io |
| J1.15 | D12 | GPIO47; SPI CIPO, formerly MISO | GPIO47; SPI CIPO, früher MISO | io |
| J2.1 | VIN | Supply input, 6–21 V, feeds the 3.3 V converter | Versorgungseingang, 6–21 V, speist den 3,3-V-Wandler | power |
| J2.2 | GND | Ground | Masse | ground |
| J2.3 | B1 | GPIO0; boot strapping pin (BOOT1); green LED; keep free | GPIO0; Boot-Strapping-Pin (BOOT1); grüne LED; frei lassen | signal |
| J2.4 | VBUS | USB voltage, output, only when powered over USB; silk VUSB | USB-Spannung, Ausgang, nur bei Versorgung über USB; Aufdruck VUSB | power |
| J2.5 | A7 | GPIO14; ADC2_CH3; digital D24 | GPIO14; ADC2_CH3; digital D24 | io |
| J2.6 | A6 | GPIO13; ADC2_CH2; digital D23 | GPIO13; ADC2_CH2; digital D23 | io |
| J2.7 | A5 | GPIO12; I2C SCL; ADC2_CH1; digital D22 | GPIO12; I2C SCL; ADC2_CH1; digital D22 | io |
| J2.8 | A4 | GPIO11; I2C SDA; ADC2_CH0; digital D21 | GPIO11; I2C SDA; ADC2_CH0; digital D21 | io |
| J2.9 | A3 | GPIO4; ADC1_CH3; digital D20 | GPIO4; ADC1_CH3; digital D20 | io |
| J2.10 | A2 | GPIO3; ADC1_CH2; digital D19; strapping pin (JTAG source) | GPIO3; ADC1_CH2; digital D19; Strapping-Pin (JTAG-Quelle) | io |
| J2.11 | A1 | GPIO2; ADC1_CH1; digital D18 | GPIO2; ADC1_CH1; digital D18 | io |
| J2.12 | A0 | GPIO1; ADC1_CH0; digital D17 | GPIO1; ADC1_CH0; digital D17 | io |
| J2.13 | B0 | GPIO46; boot strapping pin (BOOT0); red LED; keep free | GPIO46; Boot-Strapping-Pin (BOOT0); rote LED; frei lassen | signal |
| J2.14 | 3V3 | 3.3 V output of the on-board converter | 3,3-V-Ausgang des Wandlers auf der Platine | power |
| J2.15 | D13 | GPIO48; SPI SCK; on-board LED | GPIO48; SPI SCK; LED auf der Platine | io |

## View
Board from the component side, portrait, USB-C socket at the top (`connector: top`). Basis: Arduino's full pinout pages 1 and 3, both captioned "TOP VIEW" (rendered and read): USB-C at the top edge, the NORA-W106 module at the lower end; page 4 shows "TOP VIEW" and "BOTTOM VIEW" side by side. Left column top to bottom: ~D13, 3V3, B0, A0 … A7, VUSB, B1, GND, VIN. Right column top to bottom: ~D12, ~D11, ~D10, ~D9, ~D8, ~D7, ~D6, ~D5, ~D4, ~D3, ~D2, GND, RESET, ~D0/RX0, ~D1/TX0.

Numbers: the positions are those of the classic Nano (B0 in the place of AREF, VBUS in the place of 5V, B1 in the place of the left RESET), so the catalog reuses that item's scheme (J1 right column, J2 left column, pin 1 at the end away from USB): left J2.15 … J2.1, right J1.15 … J1.1. Arduino's datasheet names the columns itself: section 12.1 "Analog (JP1)" 1 D13/SCK, 2 +3V3, 3 BOOT0, 4 A0 … 11 A7, 12 VBUS, 13 BOOT1, 14 GND, 15 VIN; section 12.2 "Digital (JP2)" 1 D12/CIPO, 2 D11/COPI, 3 D10/CS, 4 D9 … 11 D2, 12 GND, 13 RST, 14 D0/RX, 15 D1/TX. Conversion: JP1 pin n = J2.(16 − n), JP2 pin n = J1.(16 − n).

## Sources
1. Arduino, Nano ESP32 full pinout, SKU ABX00083, "Last update: 5 Dec, 2023" (page 4: 14 Jul, 2023), https://docs.arduino.cc/resources/pinouts/ABX00083-full-pinout.pdf — page 1 (top view, all 30 pins with GPIO numbers, default SPI, I2C, UART and ADC channels, RGB LED on GPIO46/GPIO0/GPIO45), page 3 (advanced: RX1/TX1 on D9/D8, ADC channels of D2 to D9, warnings "D1/TX0 pin has a 499Ω resistor in series and therefore the maximum current is limited" and "Red LED GPIO46 and Green LED GPIO0 are also connected to the B0 and B1 header pins"), page 4 (bottom view: JTAG pads, SJ1, QSPI flash on GPIO25 to GPIO30). Rendered and text layer read. Accessed 2026-11-29
2. Arduino, Nano ESP32 datasheet, SKU ABX00083, modified 19/11/2026, https://docs.arduino.cc/resources/datasheets/ABX00083-datasheet.pdf — text extracted: features ("Operating voltage 3.3 V", "VIN range is 6-21 V"), section 11 ("All digital & analog pins on the Nano ESP32 are 3.3 V. Do not connect any higher voltage devices to any of the pins as it will risk damaging the board"; "no 5V pin … While powering the board via the VIN pin, the VBUS pin is not activated"; "source currents up to 40 mA, and sink currents up to 28 mA"), sections 12.1 and 12.2 (JP1, JP2). Accessed 2026-11-29
3. Espressif, arduino-esp32, variants/arduino_nano_nora/pins_arduino.h, https://raw.githubusercontent.com/espressif/arduino-esp32/master/variants/arduino_nano_nora/pins_arduino.h — both numberings: D0 = 0 … A7 = 24 with BOARD_HAS_PIN_REMAP, and the GPIO numbers D0 = 44, D1 = 43, D2 = 5, D3 = 6, D4 = 7, D5 = 8, D6 = 9, D7 = 10, D8 = 17, D9 = 18, D10 = 21, D11 = 38, D12 = 47, D13 = 48, LED_RED 46, LED_GREEN 0, LED_BLUE 45, A0 = 1, A1 = 2, A2 = 3, A3 = 4, A4 = 11, A5 = 12, A6 = 13, A7 = 14; SS = D10, MOSI = D11, MISO = D12, SCK = D13, SDA = A4. Accessed 2026-11-29
4. Espressif, ESP32-S3 Series Datasheet, version 2.2, https://documentation.espressif.com/esp32-s3_datasheet_en.pdf — section 3 Boot Configurations, text extracted: strapping pins GPIO0, GPIO3, GPIO45, GPIO46; table 3-1 defaults (GPIO0 weak pull-up, GPIO3 floating, GPIO45 and GPIO46 weak pull-down); table 3-3 (SPI boot: GPIO0 = 1; joint download boot: GPIO0 = 0 and GPIO46 = 0); GPIO45 sets VDD_SPI, GPIO3 the JTAG signal source. Accessed 2026-11-29
5. Arduino, attachInterrupt() reference, https://raw.githubusercontent.com/arduino/reference-en/master/Language/Functions/External%20Interrupts/attachInterrupt.adoc — "Nano ESP32 | all pins". Accessed 2026-11-29

Not found: Arduino's Nano ESP32 cheat sheet (the path in the docs-content repository was not located), so the description of B0 and B1 rests on the pinout, the datasheet's BOOT0/BOOT1 rows and Espressif's boot table.

## Cross-check
- Order of the pins: pinout page 1 and the datasheet's JP1/JP2 tables agree on all 30. The datasheet's description column swaps the digits at the end of JP2 ("Digital pin 1 / Serial Receiver (RX)" beside D0/RX, "Digital pin 0 / Serial Transmitter (TX)" beside D1/TX); its function column and the pinout agree (D0 = RX0 = GPIO44, D1 = TX0 = GPIO43).
- GPIO numbers: pinout and pins_arduino.h agree on every pin.
- RGB LED: pinout page 1 says green = D15 and blue = D16, page 3 swaps the two D numbers; pins_arduino.h says LED_GREEN = 15 (GPIO0), LED_BLUE = 16 (GPIO45). The catalog gives only the GPIO numbers, on which all agree.
- Pin 12 of JP1 is "VBUS" in the datasheet and "VUSB" in the pinout; the catalog names it VBUS and gives the other label in the function.

## Choices
- Shape `board`, `connector: top`, no inner header; numbering as on `arduino_nano` (task rule for the Nano footprint), with the conversion to JP1/JP2 in the doc.
- Every function starts with the GPIO number, because the two numberings are the board's main trap.
- B0 and B1 are `signal`, not `io`: they are strapping pins with an LED on them, and they must not look like free pins (same reasoning as the flash lines of the ESP32 items). A2 (GPIO3) stays `io` with the strapping remark, as on `esp32_s3_devkitc1`.
- PWM and interrupts are not repeated per pin: the pinout marks every digital and analog pin with a tilde and the reference says "all pins".
- The pads on the underside are named in the notes only.

## Spot-check
| Pin | Value | Where |
| --- | --- | --- |
| J2.15 | D13, GPIO48, SCK, LED | pinout p.1 top left "SCK GPIO48 ~D13", LED_BUILTIN GPIO48; datasheet JP1 pin 1; pins_arduino.h D13 = 48 |
| J2.13 | B0, GPIO46 | pinout p.1 third on the left "GPIO46 B0"; datasheet JP1 pin 3 = BOOT0 |
| J2.8 | A4, GPIO11, SDA | pinout p.1 "SDA ADC2_CH0 GPIO11 A4 ~D21"; pins_arduino.h A4 = 11, SDA = A4 |
| J2.4 | VBUS | pinout p.1 "VUSB OUT"; datasheet JP1 pin 12 = VBUS |
| J2.3 | B1, GPIO0 | pinout p.1 "GPIO0 B1"; datasheet JP1 pin 13 = BOOT1 |
| J1.5 | D2, GPIO5 | pinout p.1 "~D2 GPIO5"; pins_arduino.h D2 = 5 |
| J1.1 | D1, GPIO43, TX0 | pinout p.1 bottom right "~D1/TX0 GPIO43 TX0"; datasheet JP2 pin 15 = D1/TX; pins_arduino.h D1 = 43 |

UNVERIFIED: the schematic was not read; how the board itself uses B0 and B1 beyond Espressif's boot table (Arduino's recovery procedure) is not described.
