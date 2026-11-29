# lolin_s2_mini — WEMOS/LOLIN S2 mini / WEMOS/LOLIN S2 mini

Kind: authoritative maker documents (WEMOS/LOLIN board page, pinout figure, board photo, schematic V1.0.0) plus Espressif's ESP32-S2 datasheet for the pin functions
Pins: 32; types: power 2; ground 2; signal 1; data 0; io 27; nc 0
Status: complete; figure and schematic agree on all 32 positions

## Pins
| number | name | function en | function de | type |
|---|---|---|---|---|
| J2.1 | EN | Chip enable CHIP_PU; low resets; RST button, 10 kΩ pull-up | Chip-Freigabe CHIP_PU; low setzt zurück; RST-Taster, 10-kΩ-Pull-up | signal |
| J2.2 | GPIO3 | TOUCH3; ADC1_CH2 | TOUCH3; ADC1_CH2 | io |
| J2.3 | GPIO5 | TOUCH5; ADC1_CH4 | TOUCH5; ADC1_CH4 | io |
| J2.4 | GPIO7 | TOUCH7; ADC1_CH6; SPI SCK in the Arduino core | TOUCH7; ADC1_CH6; SPI SCK im Arduino-Core | io |
| J2.5 | GPIO9 | TOUCH9; ADC1_CH8; FSPIHD; SPI MISO in the Arduino core | TOUCH9; ADC1_CH8; FSPIHD; SPI MISO im Arduino-Core | io |
| J2.6 | GPIO11 | TOUCH11; ADC2_CH0; FSPID; SPI MOSI in the Arduino core | TOUCH11; ADC2_CH0; FSPID; SPI MOSI im Arduino-Core | io |
| J2.7 | GPIO12 | TOUCH12; ADC2_CH1; FSPICLK; SPI SS in the Arduino core | TOUCH12; ADC2_CH1; FSPICLK; SPI SS im Arduino-Core | io |
| J2.8 | 3V3 | 3.3 V rail (output of the ME6211 regulator) | 3,3-V-Schiene (Ausgang des ME6211-Reglers) | power |
| J5.1 | GPIO1 | TOUCH1; ADC1_CH0 | TOUCH1; ADC1_CH0 | io |
| J5.2 | GPIO2 | TOUCH2; ADC1_CH1 | TOUCH2; ADC1_CH1 | io |
| J5.3 | GPIO4 | TOUCH4; ADC1_CH3 | TOUCH4; ADC1_CH3 | io |
| J5.4 | GPIO6 | TOUCH6; ADC1_CH5 | TOUCH6; ADC1_CH5 | io |
| J5.5 | GPIO8 | TOUCH8; ADC1_CH7 | TOUCH8; ADC1_CH7 | io |
| J5.6 | GPIO10 | TOUCH10; ADC1_CH9; FSPICS0 | TOUCH10; ADC1_CH9; FSPICS0 | io |
| J5.7 | GPIO13 | TOUCH13; ADC2_CH2; FSPIQ | TOUCH13; ADC2_CH2; FSPIQ | io |
| J5.8 | GPIO14 | TOUCH14; ADC2_CH3; FSPIWP | TOUCH14; ADC2_CH3; FSPIWP | io |
| J4.1 | GPIO40 | JTAG MTDO; CLK_OUT2 | JTAG MTDO; CLK_OUT2 | io |
| J4.2 | GPIO38 | FSPIWP | FSPIWP | io |
| J4.3 | GPIO36 | FSPICLK; SPIIO7 | FSPICLK; SPIIO7 | io |
| J4.4 | GPIO34 | FSPICS0; SPIIO5 | FSPICS0; SPIIO5 | io |
| J4.5 | GPIO21 | GPIO (RTC_GPIO21) | GPIO (RTC_GPIO21) | io |
| J4.6 | GPIO17 | DAC_1; ADC2_CH6; U1TXD | DAC_1; ADC2_CH6; U1TXD | io |
| J4.7 | GND | Ground | Masse | ground |
| J4.8 | GPIO15 | Blue LED (lights when high); ADC2_CH4; XTAL_32K_P; U0RTS | Blaue LED (leuchtet bei high); ADC2_CH4; XTAL_32K_P; U0RTS | io |
| J3.1 | GPIO39 | JTAG MTCK; CLK_OUT3; UART TX in the Arduino core | JTAG MTCK; CLK_OUT3; UART TX im Arduino-Core | io |
| J3.2 | GPIO37 | FSPIQ; SPIDQS; UART RX in the Arduino core | FSPIQ; SPIDQS; UART RX im Arduino-Core | io |
| J3.3 | GPIO35 | FSPID; SPIIO6; I2C SCL in the Arduino core | FSPID; SPIIO6; I2C SCL im Arduino-Core | io |
| J3.4 | GPIO33 | FSPIHD; SPIIO4; I2C SDA in the Arduino core | FSPIHD; SPIIO4; I2C SDA im Arduino-Core | io |
| J3.5 | GPIO18 | DAC_2; ADC2_CH7; U1RXD; 10 kΩ pull-up on the board | DAC_2; ADC2_CH7; U1RXD; 10-kΩ-Pull-up auf der Platine | io |
| J3.6 | GPIO16 | ADC2_CH5; XTAL_32K_N; U0CTS | ADC2_CH5; XTAL_32K_N; U0CTS | io |
| J3.7 | GND | Ground | Masse | ground |
| J3.8 | VBUS | USB VBUS, directly (5 V from the USB-C socket, input of the regulator) | USB-VBUS, direkt (5 V von der USB-C-Buchse, Eingang des Reglers) | power |

Not on the headers (schematic): IO0 (button SW2 to GND, marked 0), IO19/IO20 (USB D-/D+ to the USB-C socket), IO41 to IO46 (labelled at the chip, not routed to a header), the SPI flash pins. Board parts: R3 10 k EN to +3V3 with C14 100 nF and SW1; R4 10 k IO18 to +3V3; LED1 (blue) from IO15 through R5 2 k to GND; U2 ME6211C33 from VBUS to +3V3; USB-C VBUS straight to the VBUS net.

## View
Component side (ESP32-S2FH4, crystal, regulator, USB-C socket, buttons RST and 0). WEMOS draws it with the PCB antenna at the top and the USB-C socket at the bottom. Basis:
- WEMOS pinout figure `s2_mini_v1.0.0_4_16x9.jpg` (looked at): antenna up, USB-C down, four columns of eight. Left outer, top to bottom: EN, 3, 5, 7, 9, 11, 12, 3.3V; left inner: 1, 2, 4, 6, 8, 10, 13, 14; right inner: 40, 38, 36, 34, 21, 17, GND, 15; right outer: 39, 37, 35, 33, 18, 16, GND, VBUS.
- WEMOS board photo `s2_mini_v1.0.0_1_16x16.jpg` (looked at): the same side and orientation, RST button at the lower left, button 0 and LED 15 at the lower right; no pin labels on this side.

The catalog turns this by 180 degrees (a rotation, not a mirror) so that the USB socket is at the top like the other ESP boards (`connector: top`): left J3.8 to J3.1, right J2.8 to J2.1; the inner block has eight rows, each [J4.n, J5.n], from n = 8 at the top to n = 1 at the bottom.

## Sources
1. WEMOS/LOLIN, "S2 mini" board page (V1.0.0), https://www.wemos.cc/en/latest/s2/s2_mini.html — features (ESP32-S2FH4, 27 IO, ADC, DAC, I2C, SPI, UART, USB OTG, compatible with D1 mini shields), specs (3.3 V), links. Accessed 2026-11-29
2. WEMOS/LOLIN, pinout figure V1.0.0, https://www.wemos.cc/en/latest/_static/boards/s2_mini_v1.0.0_4_16x9.jpg — looked at. Accessed 2026-11-29
3. WEMOS/LOLIN, schematic S2 mini V1.0.0 (KiCad, file S2_mini.kicad_sch, PDF of 2021-08-14), https://www.wemos.cc/en/latest/_static/files/sch_s2_mini_v1.0.0.pdf — J2, J5, J4, J3 (P_01x08), U1 ESP32-S2FH4, SW1, SW2, R3, R4, LED1, U2, USB-C; rendered and zoomed. Accessed 2026-11-29
4. WEMOS/LOLIN, board photo V1.0.0 (top), https://www.wemos.cc/en/latest/_static/boards/s2_mini_v1.0.0_1_16x16.jpg — looked at. Accessed 2026-11-29
5. Espressif, ESP32-S2 Series Datasheet Version 1.9, https://documentation.espressif.com/esp32-s2_datasheet_en.pdf — table 2-3 IO MUX functions, table 2-8 analog functions, section 2.3.5 restrictions, section 3 boot configurations (strapping pins GPIO0, GPIO45, GPIO46), table 5-4 DC characteristics; read as text. Accessed 2026-11-29
6. Espressif, arduino-esp32, variants/lolin_s2_mini/pins_arduino.h, https://raw.githubusercontent.com/espressif/arduino-esp32/master/variants/lolin_s2_mini/pins_arduino.h — LED_BUILTIN 15, TX 39, RX 37, SDA 33, SCL 35, SS 12, MOSI 11, MISO 9, SCK 7, DAC1 17, DAC2 18 (lines read with a direct fetch of the raw file). Accessed 2026-11-29

## Cross-check
Figure against schematic: left outer EN, 3, 5, 7, 9, 11, 12, 3.3V = J2.1 to J2.8 (EN, IO3, IO5, IO7, IO9, IO11, IO12, +3V3); left inner 1, 2, 4, 6, 8, 10, 13, 14 = J5.1 to J5.8; right inner 40, 38, 36, 34, 21, 17, GND, 15 = J4.1 to J4.8; right outer 39, 37, 35, 33, 18, 16, GND, VBUS = J3.1 to J3.8. Match on all 32.
Bus marks: the schematic writes SCK, MISO, MOSI beside IO7, IO9, IO11 and SCL, SDA beside IO35, IO33; the Arduino variant has the same pins.
D1 mini: the outer rows carry EN, 3V3, GND and VBUS where the D1 mini has RST, 3V3, GND and 5V.

Differences found: none between figure and schematic. The schematic's title block has no revision; the file name and the page say V1.0.0.

## Choices
- Outer rows as `left`/`right`, the two inner rows as one `inner` block of eight rows with two pads each (J4 left, J5 right), because the board shape has one column per side; the doc says that the inner rows sit beside the outer ones on the real board.
- Position ids J2, J3, J4, J5 from the schematic; pin 1 of each at the antenna end.
- Names GPIOn, EN, 3V3, VBUS, GND (the figure prints the bare GPIO numbers).
- EN `signal`; VBUS and 3V3 `power`; all 27 GPIOs `io`. VBUS has a pin note (direct USB VBUS).
- Functions from the datasheet's IO MUX and analog tables, shortened to the common ones; bus defaults from the Arduino variant.

## Spot-check
| number | name | type | evidence |
|---|---|---|---|
| J2.1 | EN | signal | WEMOS schematic J2 pin 1 EN (R3 10k to +3V3, SW1, C14); WEMOS figure: EN top left, outer row, antenna up |
| J2.4 | GPIO7 | io | WEMOS schematic J2 pin 4 IO7, marked SCK; WEMOS figure: 7 fourth in the left outer row; pins_arduino.h SCK = 7 |
| J2.8 | 3V3 | power | WEMOS schematic J2 pin 8 +3V3 (U2 ME6211C33 VOUT); WEMOS figure: 3.3V at the USB end of the left outer row |
| J5.1 | GPIO1 | io | WEMOS schematic J5 pin 1 IO1; WEMOS figure: 1 at the antenna end of the left inner row; datasheet table 2-8: GPIO1 TOUCH1, ADC1_CH0 |
| J4.8 | GPIO15 | io | WEMOS schematic J4 pin 8 IO15, LED1 through R5 2k to GND; WEMOS figure: 15 at the USB end of the right inner row; pins_arduino.h LED_BUILTIN = 15 |
| J4.7 | GND | ground | WEMOS schematic J4 pin 7 GND; WEMOS figure: GND seventh in the right inner row |
| J3.4 | GPIO33 | io | WEMOS schematic J3 pin 4 IO33, marked SDA; WEMOS figure: 33 fourth in the right outer row; pins_arduino.h SDA = 33 |
| J3.8 | VBUS | power | WEMOS schematic J3 pin 8 VBUS (USB-C VBUS net, also VIN of U2); WEMOS figure: VBUS at the USB end of the right outer row |

UNVERIFIED: nothing on the 32 pins. Not viewed: the photo of the underside (so nothing is said about the labels there). Not stated: the regulator's current rating.
