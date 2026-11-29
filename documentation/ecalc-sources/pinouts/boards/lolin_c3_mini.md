# lolin_c3_mini — WEMOS/LOLIN C3 mini (V2.1.0 and V1.0.0) / WEMOS/LOLIN C3 mini (V2.1.0 und V1.0.0)

Kind: authoritative maker documents (WEMOS/LOLIN board pages, pinout figures and schematics of both versions) plus Espressif's ESP32-C3 datasheet for the pin functions
Pins (variant v2_1_0, V2.1.0 (RGB LED)): 16; types: power 2; ground 1; signal 1; data 0; io 12; nc 0
Pins (variant v1_0_0, V1.0.0 (blue LED)): 16; types: power 2; ground 1; signal 1; data 0; io 12; nc 0
Status: complete for both versions; each version's figure and schematic agree on all 16 positions

## Pins — variant v2_1_0 (V2.1.0 (RGB LED))
| number | name | function en | function de | type |
|---|---|---|---|---|
| J2.1 | EN | Chip enable CHIP_EN; low resets; RST button, 10 kΩ pull-up (silk EN) | Chip-Freigabe CHIP_EN; low setzt zurück; RST-Taster, 10-kΩ-Pull-up (Aufdruck EN) | signal |
| J2.2 | GPIO3 | ADC1_CH3; SPI MISO in the Arduino core (silk 3) | ADC1_CH3; SPI MISO im Arduino-Core (Aufdruck 3) | io |
| J2.3 | GPIO2 | ADC1_CH2; FSPIQ; strapping pin, 10 kΩ pull-up; SPI SCK in the Arduino core (silk 2) | ADC1_CH2; FSPIQ; Strapping-Pin, 10-kΩ-Pull-up; SPI SCK im Arduino-Core (Aufdruck 2) | io |
| J2.4 | GPIO1 | ADC1_CH1; XTAL_32K_N; marked SCK in the schematic, the SCK place of D1 mini shields (silk 1) | ADC1_CH1; XTAL_32K_N; im Schaltplan als SCK markiert, der SCK-Platz von D1-mini-Shields (Aufdruck 1) | io |
| J2.5 | GPIO0 | ADC1_CH0; XTAL_32K_P; marked MISO in the schematic, the MISO place of D1 mini shields (silk 0) | ADC1_CH0; XTAL_32K_P; im Schaltplan als MISO markiert, der MISO-Platz von D1-mini-Shields (Aufdruck 0) | io |
| J2.6 | GPIO4 | ADC1_CH4; FSPIHD; JTAG MTMS; SPI MOSI, schematic and Arduino core (silk 4) | ADC1_CH4; FSPIHD; JTAG MTMS; SPI MOSI, Schaltplan und Arduino-Core (Aufdruck 4) | io |
| J2.7 | GPIO5 | ADC2_CH0; FSPIWP; JTAG MTDI; SPI SS in the Arduino core (silk 5) | ADC2_CH0; FSPIWP; JTAG MTDI; SPI SS im Arduino-Core (Aufdruck 5) | io |
| J2.8 | 3V3 | 3.3 V rail (output of the ME6211 regulator) | 3,3-V-Schiene (Ausgang des ME6211-Reglers) | power |
| J3.1 | GPIO21 | U0TXD, UART0 transmit (silk TX) | U0TXD, UART0-Senden (Aufdruck TX) | io |
| J3.2 | GPIO20 | U0RXD, UART0 receive (silk RX) | U0RXD, UART0-Empfang (Aufdruck RX) | io |
| J3.3 | GPIO10 | FSPICS0; I2C SCL, schematic and Arduino core (silk 10) | FSPICS0; I2C SCL, Schaltplan und Arduino-Core (Aufdruck 10) | io |
| J3.4 | GPIO8 | Strapping pin, 10 kΩ pull-up; I2C SDA, schematic and Arduino core (silk 8) | Strapping-Pin, 10-kΩ-Pull-up; I2C SDA, Schaltplan und Arduino-Core (Aufdruck 8) | io |
| J3.5 | GPIO7 | Data input of the WS2812B RGB LED; FSPID; JTAG MTDO (silk 7) | Dateneingang der WS2812B-RGB-LED; FSPID; JTAG MTDO (Aufdruck 7) | io |
| J3.6 | GPIO6 | FSPICLK; JTAG MTCK (silk 6) | FSPICLK; JTAG MTCK (Aufdruck 6) | io |
| J3.7 | GND | Ground | Masse | ground |
| J3.8 | VBUS | USB VBUS, directly (5 V from the USB-C socket, input of the regulator) | USB-VBUS, direkt (5 V von der USB-C-Buchse, Eingang des Reglers) | power |

## Pins — variant v1_0_0 (V1.0.0 (blue LED))
| number | name | function en | function de | type |
|---|---|---|---|---|
| J2.1 | EN | Chip enable CHIP_EN; low resets; RST button, 10 kΩ pull-up (silk EN) | Chip-Freigabe CHIP_EN; low setzt zurück; RST-Taster, 10-kΩ-Pull-up (Aufdruck EN) | signal |
| J2.2 | GPIO0 | ADC1_CH0; XTAL_32K_P (silk 0) | ADC1_CH0; XTAL_32K_P (Aufdruck 0) | io |
| J2.3 | GPIO1 | ADC1_CH1; XTAL_32K_N (silk 1) | ADC1_CH1; XTAL_32K_N (Aufdruck 1) | io |
| J2.4 | GPIO2 | ADC1_CH2; FSPIQ; strapping pin, 10 kΩ pull-up; SPI SCK, schematic and Arduino core (silk 2) | ADC1_CH2; FSPIQ; Strapping-Pin, 10-kΩ-Pull-up; SPI SCK, Schaltplan und Arduino-Core (Aufdruck 2) | io |
| J2.5 | GPIO3 | ADC1_CH3; SPI MISO, schematic and Arduino core (silk 3) | ADC1_CH3; SPI MISO, Schaltplan und Arduino-Core (Aufdruck 3) | io |
| J2.6 | GPIO4 | ADC1_CH4; FSPIHD; JTAG MTMS; SPI MOSI, schematic and Arduino core (silk 4) | ADC1_CH4; FSPIHD; JTAG MTMS; SPI MOSI, Schaltplan und Arduino-Core (Aufdruck 4) | io |
| J2.7 | GPIO5 | ADC2_CH0; FSPIWP; JTAG MTDI; SPI SS in the Arduino core (silk 5) | ADC2_CH0; FSPIWP; JTAG MTDI; SPI SS im Arduino-Core (Aufdruck 5) | io |
| J2.8 | 3V3 | 3.3 V rail (output of the ME6211 regulator) | 3,3-V-Schiene (Ausgang des ME6211-Reglers) | power |
| J3.1 | GPIO21 | U0TXD, UART0 transmit (silk TX) | U0TXD, UART0-Senden (Aufdruck TX) | io |
| J3.2 | GPIO20 | U0RXD, UART0 receive (silk RX) | U0RXD, UART0-Empfang (Aufdruck RX) | io |
| J3.3 | GPIO10 | FSPICS0; I2C SCL, schematic and Arduino core (silk 10) | FSPICS0; I2C SCL, Schaltplan und Arduino-Core (Aufdruck 10) | io |
| J3.4 | GPIO8 | Strapping pin, 10 kΩ pull-up; I2C SDA, schematic and Arduino core (silk 8) | Strapping-Pin, 10-kΩ-Pull-up; I2C SDA, Schaltplan und Arduino-Core (Aufdruck 8) | io |
| J3.5 | GPIO7 | Blue LED (lights when high); FSPID; JTAG MTDO (silk 7) | Blaue LED (leuchtet bei high); FSPID; JTAG MTDO (Aufdruck 7) | io |
| J3.6 | GPIO6 | FSPICLK; JTAG MTCK (silk 6) | FSPICLK; JTAG MTCK (Aufdruck 6) | io |
| J3.7 | GND | Ground | Masse | ground |
| J3.8 | VBUS | USB VBUS, directly (5 V from the USB-C socket, input of the regulator) | USB-VBUS, direkt (5 V von der USB-C-Buchse, Eingang des Reglers) | power |

Not on the headers (both schematics): IO9 (button SW2 to GND, marked 9), GPIO18/GPIO19 (USB D-/D+ to the USB-C socket), the SPI flash pins. Board parts: R3 10 k EN to +3V3 with SW1 (C14 100 nF on V1.0.0, 1 µF on V2.1.0); R4 10 k IO2 to +3V3; R6 10 k IO8 to +3V3; U2 ME6211C33 from VBUS to +3V3. V1.0.0: LED1 (blue) from IO7 through R5 2 k to GND, PCB antenna. V2.1.0: U3 WS2812B-3535 with DI on IO7 and VDD on +3V3, ceramic antenna ANT1.

## View
Component side (ESP32-C3, crystal, regulator, USB-C socket, buttons RST and 9). WEMOS draws both versions with the antenna at the top and the USB-C socket at the bottom. Basis:
- V2.1.0 pinout figure `c3_mini_v2.1.0_4_16x9.png` (looked at): left, top to bottom, EN, 3, 2, 1, 0, 4, 5, 3.3V (silk EN, 3, 2, 1, 0, 4, 5, 3V3); right 21 TX, 20 RX, 10, 8, 7 RGB_LED, 6, GND, VBUS (silk TX, RX, 10, 8, 7, 6, GND, VBUS).
- V1.0.0 pinout figure `c3_mini_v1.0.0_4_16x9.jpg` (looked at): left EN, 0, 1, 2, 3, 4, 5, 3.3V; right 21 TX, 20 RX, 10, 8, 7, 6, GND, VBUS.

The catalog turns this by 180 degrees (a rotation, not a mirror) so that the USB socket is at the top (`connector: top`): left J3.8 to J3.1, right J2.8 to J2.1.

## Sources
1. WEMOS/LOLIN, "C3 mini" board page (V2.1.0, latest), https://www.wemos.cc/en/latest/c3/c3_mini.html — features (ESP32-C3FH4, 12 IO, 1x WS2812B RGB LED, compatible with D1 mini shields), specs. Accessed 2026-11-29
2. WEMOS/LOLIN, pinout figure V2.1.0, https://www.wemos.cc/en/latest/_static/boards/c3_mini_v2.1.0_4_16x9.png — looked at. Accessed 2026-11-29
3. WEMOS/LOLIN, schematic C3 mini V2.1.0 (KiCad 6.0.7, file C3_mini.kicad_sch, PDF of 2022-09-13), https://www.wemos.cc/en/latest/_static/files/sch_c3_mini_v2.1.0.pdf — J2, J3, U1, U3 WS2812B, SW1, SW2, R3, R4, R6, U2; rendered and zoomed. Accessed 2026-11-29
4. WEMOS/LOLIN, "C3 mini v1.0.0" board page, https://www.wemos.cc/en/latest/c3/c3_mini_1_0_0.html — features, the note "You need set WIFI Tx Power to 8.5dBm to use WIFI". Accessed 2026-11-29
5. WEMOS/LOLIN, pinout figure V1.0.0, https://www.wemos.cc/en/latest/_static/boards/c3_mini_v1.0.0_4_16x9.jpg — looked at. Accessed 2026-11-29
6. WEMOS/LOLIN, schematic C3 mini V1.0.0 (PDF of 2022-03-08), https://www.wemos.cc/en/latest/_static/files/sch_c3_mini_v1.0.0.pdf — J2, J3, LED1, SW1, SW2, R3, R4, R6, U2; rendered and zoomed. Accessed 2026-11-29
7. Espressif, ESP32-C3 Series Datasheet Version 2.5, https://documentation.espressif.com/esp32-c3_datasheet_en.pdf — tables 2-4 and 2-6 (pin functions), section 3 (strapping pins GPIO2, GPIO8, GPIO9, table 3-3), table 5-4; read as text. Accessed 2026-11-29
8. Espressif, arduino-esp32, variants/lolin_c3_mini/pins_arduino.h, https://raw.githubusercontent.com/espressif/arduino-esp32/master/variants/lolin_c3_mini/pins_arduino.h — TX 21, RX 20, SDA 8, SCL 10, SS 5, MOSI 4, MISO 3, SCK 2, RGB LED on GPIO7. Accessed 2026-11-29

## Cross-check
V2.1.0, figure against schematic: left EN, 3, 2, 1, 0, 4, 5, 3.3V = J2.1 to J2.8 (EN, IO3, IO2, IO1, IO0, IO4, IO5, +3V3); right 21, 20, 10, 8, 7, 6, GND, VBUS = J3.1 to J3.8 (U0TXD, U0RXD, IO10, IO8, IO7, IO6, GND, VBUS). Match on all 16.
V1.0.0, figure against schematic: left EN, 0, 1, 2, 3, 4, 5, 3.3V = J2.1 to J2.8 (EN, IO0, IO1, IO2, IO3, IO4, IO5, +3V3); right as V2.1.0. Match on all 16.
J3 is the same in both versions; J2 pins 2 to 5 are reversed.

Differences found:
- Order of GPIO0 to GPIO3 on J2: V1.0.0 0, 1, 2, 3; V2.1.0 3, 2, 1, 0. Both are confirmed by their own figure and schematic, so both are in the catalog as variants.
- SPI marks: both schematics write SCK, MISO, MOSI beside J2 pins 4, 5, 6. On V1.0.0 these are IO2, IO3, IO4, the same as the Arduino variant (SCK 2, MISO 3, MOSI 4). On V2.1.0 they are IO1, IO0, IO4, while the Arduino variant was not changed. The function text of V2.1.0 names both, and the notes warn.
- LED: V1.0.0 a single blue LED on IO7 (active high), V2.1.0 a WS2812B on IO7.

## Choices
- Two variants (`v2_1_0`, `v1_0_0`) with the same 16 positions, because the versions put different GPIOs on J2.2 to J2.5; V2.1.0 first, as the version WEMOS calls the latest.
- Position ids J2 and J3 from the schematics; pin 1 at the antenna end.
- Names GPIOn (GPIO21/GPIO20 for the pins printed TX/RX), EN, 3V3, VBUS, GND; silk in the function text.
- EN `signal`; VBUS and 3V3 `power`; the 12 GPIOs `io`, also the strapping pins GPIO2 and GPIO8 (pin notes).
- GPIO9 is not a header pin and is described in the notes only.

## Spot-check — variant v2_1_0
| number | name | type | evidence |
|---|---|---|---|
| J2.2 | GPIO3 | io | V2.1.0 schematic J2 pin 2 IO3; V2.1.0 figure: 3 (A3) second in the left row, antenna up; silk 3 |
| J2.4 | GPIO1 | io | V2.1.0 schematic J2 pin 4 IO1, marked SCK; V2.1.0 figure: 1 (A1) fourth in the left row |
| J2.5 | GPIO0 | io | V2.1.0 schematic J2 pin 5 IO0, marked MISO; V2.1.0 figure: 0 (A0) fifth in the left row |
| J2.8 | 3V3 | power | V2.1.0 schematic J2 pin 8 +3V3 (U2 ME6211C33); figure: 3.3V at the USB end of the left row |
| J3.4 | GPIO8 | io | V2.1.0 schematic J3 pin 4 IO8, marked SDA, R6 10k to +3V3; figure: 8 fourth in the right row; datasheet section 3: strapping pin |
| J3.5 | GPIO7 | io | V2.1.0 schematic J3 pin 5 IO7, U3 WS2812B-3535 DI on IO7; figure: 7 RGB_LED |
| J3.8 | VBUS | power | V2.1.0 schematic J3 pin 8 VBUS (USB-C VBUS net); figure: VBUS at the USB end of the right row |

## Spot-check — variant v1_0_0
| number | name | type | evidence |
|---|---|---|---|
| J2.2 | GPIO0 | io | V1.0.0 schematic J2 pin 2 IO0; V1.0.0 figure: 0 (A0) second in the left row, antenna up |
| J2.4 | GPIO2 | io | V1.0.0 schematic J2 pin 4 IO2, marked SCK, R4 10k to +3V3; V1.0.0 figure: 2 (A2) fourth in the left row; pins_arduino.h SCK = 2 |
| J2.5 | GPIO3 | io | V1.0.0 schematic J2 pin 5 IO3, marked MISO; V1.0.0 figure: 3 (A3) fifth in the left row; pins_arduino.h MISO = 3 |
| J3.1 | GPIO21 | io | V1.0.0 schematic J3 pin 1 U0TXD (chip pin GPIO21/U0TXD); figure: 21 TX at the antenna end of the right row |
| J3.5 | GPIO7 | io | V1.0.0 schematic J3 pin 5 IO7, LED1 (LED_0603_B) from IO7 through R5 2k to GND; figure: 7 |
| J3.7 | GND | ground | V1.0.0 schematic J3 pin 7 GND; figure: GND seventh in the right row |

UNVERIFIED: nothing on the 16 pins of either version. Other board revisions (if any exist between V1.0.0 and V2.1.0) were not looked for.
