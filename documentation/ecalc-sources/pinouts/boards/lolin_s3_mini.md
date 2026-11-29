# lolin_s3_mini — WEMOS/LOLIN S3 mini / WEMOS/LOLIN S3 mini

Kind: authoritative maker documents (WEMOS/LOLIN board page, pinout figure, schematic Rev V1.0.0) plus Espressif's ESP32-S3 datasheet for the pin functions
Pins: 32; types: power 2; ground 2; signal 1; data 0; io 27; nc 0
Status: complete; figure and schematic agree on all 32 positions

## Pins
| number | name | function en | function de | type |
|---|---|---|---|---|
| J2.1 | EN | Chip enable CHIP_PU; low resets; RST button, 10 kΩ pull-up (silk EN) | Chip-Freigabe CHIP_PU; low setzt zurück; RST-Taster, 10-kΩ-Pull-up (Aufdruck EN) | signal |
| J2.2 | GPIO2 | TOUCH2; ADC1_CH1 (silk 2) | TOUCH2; ADC1_CH1 (Aufdruck 2) | io |
| J2.3 | GPIO4 | TOUCH4; ADC1_CH3 (silk 4) | TOUCH4; ADC1_CH3 (Aufdruck 4) | io |
| J2.4 | GPIO12 | TOUCH12; ADC2_CH1; FSPICLK; SPI SCK in the Arduino core (silk 12) | TOUCH12; ADC2_CH1; FSPICLK; SPI SCK im Arduino-Core (Aufdruck 12) | io |
| J2.5 | GPIO13 | TOUCH13; ADC2_CH2; FSPIQ; SPI MISO in the Arduino core (silk 13) | TOUCH13; ADC2_CH2; FSPIQ; SPI MISO im Arduino-Core (Aufdruck 13) | io |
| J2.6 | GPIO11 | TOUCH11; ADC2_CH0; FSPID; SPI MOSI in the Arduino core (silk 11) | TOUCH11; ADC2_CH0; FSPID; SPI MOSI im Arduino-Core (Aufdruck 11) | io |
| J2.7 | GPIO10 | TOUCH10; ADC1_CH9; FSPICS0; SPI SS in the Arduino core (silk 10) | TOUCH10; ADC1_CH9; FSPICS0; SPI SS im Arduino-Core (Aufdruck 10) | io |
| J2.8 | 3V3 | 3.3 V rail (output of the ME6211 regulator; silk 3V) | 3,3-V-Schiene (Ausgang des ME6211-Reglers; Aufdruck 3V) | power |
| J5.1 | GPIO1 | TOUCH1; ADC1_CH0 (silk 1) | TOUCH1; ADC1_CH0 (Aufdruck 1) | io |
| J5.2 | GPIO3 | TOUCH3; ADC1_CH2; strapping pin, JTAG source (silk 3) | TOUCH3; ADC1_CH2; Strapping-Pin, JTAG-Quelle (Aufdruck 3) | io |
| J5.3 | GPIO5 | TOUCH5; ADC1_CH4 (silk 5) | TOUCH5; ADC1_CH4 (Aufdruck 5) | io |
| J5.4 | GPIO6 | TOUCH6; ADC1_CH5 (silk 6) | TOUCH6; ADC1_CH5 (Aufdruck 6) | io |
| J5.5 | GPIO7 | TOUCH7; ADC1_CH6 (silk 7) | TOUCH7; ADC1_CH6 (Aufdruck 7) | io |
| J5.6 | GPIO8 | TOUCH8; ADC1_CH7 (silk 8) | TOUCH8; ADC1_CH7 (Aufdruck 8) | io |
| J5.7 | GPIO9 | TOUCH9; ADC1_CH8; FSPIHD (silk 9) | TOUCH9; ADC1_CH8; FSPIHD (Aufdruck 9) | io |
| J5.8 | GPIO14 | TOUCH14; ADC2_CH3; FSPIWP (silk 14) | TOUCH14; ADC2_CH3; FSPIWP (Aufdruck 14) | io |
| J4.1 | GPIO33 | FSPIHD; SPIIO4 (silk 33) | FSPIHD; SPIIO4 (Aufdruck 33) | io |
| J4.2 | GPIO37 | FSPIQ; SPIDQS (silk 37) | FSPIQ; SPIDQS (Aufdruck 37) | io |
| J4.3 | GPIO38 | FSPIWP (silk 38) | FSPIWP (Aufdruck 38) | io |
| J4.4 | GPIO34 | FSPICS0; SPIIO5 (silk 34) | FSPICS0; SPIIO5 (Aufdruck 34) | io |
| J4.5 | GPIO21 | GPIO (RTC_GPIO21) (silk 21) | GPIO (RTC_GPIO21) (Aufdruck 21) | io |
| J4.6 | GPIO17 | ADC2_CH6; U1TXD (silk 17) | ADC2_CH6; U1TXD (Aufdruck 17) | io |
| J4.7 | GND | Ground (silk G) | Masse (Aufdruck G) | ground |
| J4.8 | GPIO15 | ADC2_CH4; XTAL_32K_P; U0RTS (silk 15) | ADC2_CH4; XTAL_32K_P; U0RTS (Aufdruck 15) | io |
| J3.1 | GPIO43 | U0TXD, UART0 transmit (silk 43) | U0TXD, UART0-Senden (Aufdruck 43) | io |
| J3.2 | GPIO44 | U0RXD, UART0 receive (silk 44) | U0RXD, UART0-Empfang (Aufdruck 44) | io |
| J3.3 | GPIO36 | FSPICLK; SPIIO7; I2C SCL in the Arduino core (silk 36) | FSPICLK; SPIIO7; I2C SCL im Arduino-Core (Aufdruck 36) | io |
| J3.4 | GPIO35 | FSPID; SPIIO6; I2C SDA in the Arduino core (silk 35) | FSPID; SPIIO6; I2C SDA im Arduino-Core (Aufdruck 35) | io |
| J3.5 | GPIO18 | ADC2_CH7; U1RXD (silk 18) | ADC2_CH7; U1RXD (Aufdruck 18) | io |
| J3.6 | GPIO16 | ADC2_CH5; XTAL_32K_N; U0CTS (silk 16) | ADC2_CH5; XTAL_32K_N; U0CTS (Aufdruck 16) | io |
| J3.7 | GND | Ground (silk G) | Masse (Aufdruck G) | ground |
| J3.8 | VBUS | USB VBUS, directly (5 V from the USB-C socket, input of the regulator; silk V) | USB-VBUS, direkt (5 V von der USB-C-Buchse, Eingang des Reglers; Aufdruck V) | power |

Not on the headers (schematic): IO0 (button SW2 to GND, marked 0), GPIO19/GPIO20 (USB D-/D+ to the USB-C socket), IO47 (DI of U3 WS2812B-0807), IO39 to IO42, IO45, IO46, IO48 (labelled at the chip, not routed to a header), GPIO26 to GPIO32 (in-package flash and PSRAM). Board parts: R3 10 k EN to +3V3 with C14 1 µF and SW1; U2 ME6211C33 from VBUS to +3V3; USB-C VBUS straight to the VBUS net.

## View
Component side (ESP32-S3FH4R2, crystal, regulator, USB-C socket, buttons RST and 0, RGB LED 47). WEMOS draws it with the PCB antenna at the top and the USB-C socket at the bottom. Basis:
- WEMOS pinout figure `s3_mini_v1.0.0_4_16x9.jpg` (looked at): antenna up, USB-C down, four columns of eight, with the silk beside the pads. Left outer, top to bottom: EN, 2, 4, 12 (SCK), 13 (MISO), 11 (MOSI), 10, 3.3V (silk 3V); left inner: 1, 3, 5, 6, 7, 8, 9, 14; right inner: 33, 37, 38, 34, 21, 17, GND (silk G), 15; right outer: 43 TX, 44 RX, 36 SCL, 35 SDA, 18, 16, GND (silk G), VBUS (silk V).

The catalog turns this by 180 degrees (a rotation, not a mirror) so that the USB socket is at the top (`connector: top`): left J3.8 to J3.1, right J2.8 to J2.1; the inner block has eight rows, each [J4.n, J5.n], from n = 8 at the top to n = 1 at the bottom.

## Sources
1. WEMOS/LOLIN, "S3 mini" board page (V1.0.0), https://www.wemos.cc/en/latest/s3/s3_mini.html — features (ESP32-S3FH4R2, 4 MB flash, 2 MB PSRAM, 27 IO, RGB LED on IO47, "ADC, DAC, I2C, SPI, UART, USB OTG"), specs. Accessed 2026-11-29
2. WEMOS/LOLIN, pinout figure V1.0.0, https://www.wemos.cc/en/latest/_static/boards/s3_mini_v1.0.0_4_16x9.jpg — looked at. Accessed 2026-11-29
3. WEMOS/LOLIN, schematic "LOLIN S3 MINI", Rev V1.0.0, 2023-04-04 (KiCad 7.0.1, file S3_mini.kicad_sch), https://www.wemos.cc/en/latest/_static/files/sch_s3_mini_v1.0.0.pdf — J2, J5, J4, J3 (P_01x08), U1 ESP32-S3FH4R2, U3 WS2812B, SW1, SW2, U2; rendered and zoomed. Accessed 2026-11-29
4. Espressif, ESP32-S3 Series Datasheet Version 2.2, https://documentation.espressif.com/esp32-s3_datasheet_en.pdf — table 1-1 (ESP32-S3FH4R2: quad SPI flash and PSRAM), table 2-4 IO MUX functions, table 2-8 analog functions (no DAC), table 2-14 (GPIO33 to GPIO37 used only with octal memory), section 3 boot configurations (strapping pins GPIO0, GPIO3, GPIO45, GPIO46; section 3.4), table 5-4; read as text. Accessed 2026-11-29
5. Espressif, arduino-esp32, variants/lolin_s3_mini/pins_arduino.h, https://raw.githubusercontent.com/espressif/arduino-esp32/master/variants/lolin_s3_mini/pins_arduino.h — LED (RGB) on 47, TX 43, RX 44, SDA 35, SCL 36, SS 10, MOSI 11, MISO 13, SCK 12. Accessed 2026-11-29

## Cross-check
Figure against schematic: left outer EN, 2, 4, 12, 13, 11, 10, 3.3V = J2.1 to J2.8 (EN, IO2, IO4, IO12, IO13, IO11, IO10, +3V3); left inner 1, 3, 5, 6, 7, 8, 9, 14 = J5.1 to J5.8; right inner 33, 37, 38, 34, 21, 17, GND, 15 = J4.1 to J4.8; right outer 43, 44, 36, 35, 18, 16, GND, VBUS = J3.1 to J3.8. Match on all 32.
Bus marks: figure, schematic (SCK, MISO, MOSI beside IO12, IO13, IO11; TX, RX, SCL, SDA beside IO43, IO44, IO36, IO35) and the Arduino variant agree.

Differences found:
- DAC: WEMOS's page lists a DAC and the schematic symbol labels GPIO17/GPIO18 "DAC_2/DAC_1". The ESP32-S3 datasheet has no DAC (table 2-8 gives ADC2_CH6 and ADC2_CH7 only). The catalog follows the datasheet and says so.

## Choices
- Outer rows as `left`/`right`, the two inner rows as one `inner` block of eight rows with two pads each (J4 left, J5 right), as on the S2 mini.
- Position ids J2, J3, J4, J5 from the schematic; pin 1 of each at the antenna end.
- Names GPIOn, EN, 3V3, VBUS, GND; the silk (bare numbers, 3V, G, V) in the function text.
- EN `signal`; VBUS and 3V3 `power`; all 27 GPIOs `io`, GPIO3 with a pin note for its strapping role.
- Functions from the datasheet's IO MUX and analog tables, shortened; bus defaults from the Arduino variant.

## Spot-check
| number | name | type | evidence |
|---|---|---|---|
| J2.1 | EN | signal | WEMOS schematic J2 pin 1 EN (R3 10k to +3V3, SW1); WEMOS figure: EN top left, outer row, antenna up |
| J2.4 | GPIO12 | io | WEMOS schematic J2 pin 4 IO12, marked SCK; WEMOS figure: 12 SCK fourth in the left outer row; pins_arduino.h SCK = 12 |
| J2.8 | 3V3 | power | WEMOS schematic J2 pin 8 +3V3 (U2 ME6211C33 VOUT); WEMOS figure: 3.3V at the USB end of the left outer row, silk 3V |
| J5.2 | GPIO3 | io | WEMOS schematic J5 pin 2 IO3; WEMOS figure: 3 second in the left inner row; datasheet section 3.4: GPIO3 selects the JTAG source, no internal pull |
| J4.1 | GPIO33 | io | WEMOS schematic J4 pin 1 IO33; WEMOS figure: 33 at the antenna end of the right inner row |
| J4.7 | GND | ground | WEMOS schematic J4 pin 7 GND; WEMOS figure: GND seventh in the right inner row, silk G |
| J3.1 | GPIO43 | io | WEMOS schematic J3 pin 1 IO43, marked TX (chip pin U0TXD/GPIO43); WEMOS figure: 43 TX; pins_arduino.h TX = 43 |
| J3.4 | GPIO35 | io | WEMOS schematic J3 pin 4 IO35, marked SDA; WEMOS figure: 35 SDA; pins_arduino.h SDA = 35 |
| J3.8 | VBUS | power | WEMOS schematic J3 pin 8 VBUS (USB-C VBUS net, VIN of U2); WEMOS figure: VBUS at the USB end of the right outer row, silk V |

UNVERIFIED: nothing on the 32 pins. Not stated: the regulator's current rating.
