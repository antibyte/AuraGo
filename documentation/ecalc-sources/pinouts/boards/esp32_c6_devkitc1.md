# esp32_c6_devkitc1 — ESP32-C6-DevKitC-1 / ESP32-C6-DevKitC-1

Kind: authoritative maker documents (Espressif's user guide with header tables, pin layout figure and annotated photo, the board schematic, the ESP32-C6 datasheet)
Pins: 32; types: power 2; ground 4; signal 1; data 0; io 23; nc 2
Status: complete; guide tables, figure and schematic agree on all 32 positions

## Pins
| number | name | function en | function de | type |
|---|---|---|---|---|
| J1.1 | 3V3 | 3.3 V supply (LDO output through jumper J5, or input) | 3,3-V-Versorgung (LDO-Ausgang über Brücke J5, oder Eingang) | power |
| J1.2 | RST | CHIP_PU: high enables the chip, low disables it; Reset button | CHIP_PU: high gibt den Chip frei, low schaltet ihn ab; Reset-Taster | signal |
| J1.3 | GPIO4 | MTMS; ADC1_CH4; LP_UART_RXD; FSPIHD; strapping pin (silk 4) | MTMS; ADC1_CH4; LP_UART_RXD; FSPIHD; Strapping-Pin (Aufdruck 4) | io |
| J1.4 | GPIO5 | MTDI; ADC1_CH5; LP_UART_TXD; FSPIWP; strapping pin (silk 5) | MTDI; ADC1_CH5; LP_UART_TXD; FSPIWP; Strapping-Pin (Aufdruck 5) | io |
| J1.5 | GPIO6 | MTCK; ADC1_CH6; LP_I2C_SDA; FSPICLK (silk 6) | MTCK; ADC1_CH6; LP_I2C_SDA; FSPICLK (Aufdruck 6) | io |
| J1.6 | GPIO7 | MTDO; LP_I2C_SCL; FSPID (silk 7) | MTDO; LP_I2C_SCL; FSPID (Aufdruck 7) | io |
| J1.7 | GPIO0 | ADC1_CH0; XTAL_32K_P; LP_UART_DTRN (silk 0) | ADC1_CH0; XTAL_32K_P; LP_UART_DTRN (Aufdruck 0) | io |
| J1.8 | GPIO1 | ADC1_CH1; XTAL_32K_N; LP_UART_DSRN (silk 1) | ADC1_CH1; XTAL_32K_N; LP_UART_DSRN (Aufdruck 1) | io |
| J1.9 | GPIO8 | Strapping pin; drives the RGB LED, pull-up on the board (silk 8) | Strapping-Pin; steuert die RGB-LED, Pull-up auf der Platine (Aufdruck 8) | io |
| J1.10 | GPIO10 | GPIO (silk 10) | GPIO (Aufdruck 10) | io |
| J1.11 | GPIO11 | GPIO (silk 11) | GPIO (Aufdruck 11) | io |
| J1.12 | GPIO2 | ADC1_CH2; LP_UART_RTSN; FSPIQ (silk 2) | ADC1_CH2; LP_UART_RTSN; FSPIQ (Aufdruck 2) | io |
| J1.13 | GPIO3 | ADC1_CH3; LP_UART_CTSN (silk 3) | ADC1_CH3; LP_UART_CTSN (Aufdruck 3) | io |
| J1.14 | 5V | 5 V supply (USB 5 V behind Schottky diodes, or input) | 5-V-Versorgung (USB-5 V hinter Schottky-Dioden, oder Eingang) | power |
| J1.15 | GND | Ground (silk G) | Masse (Aufdruck G) | ground |
| J1.16 | NC | No connection | Nicht verbunden | nc |
| J3.1 | GND | Ground (silk G) | Masse (Aufdruck G) | ground |
| J3.2 | GPIO16 | U0TXD, to the USB-UART bridge; FSPICS0 (silk TX) | U0TXD, zur USB-UART-Brücke; FSPICS0 (Aufdruck TX) | io |
| J3.3 | GPIO17 | U0RXD, from the USB-UART bridge; FSPICS1 (silk RX) | U0RXD, von der USB-UART-Brücke; FSPICS1 (Aufdruck RX) | io |
| J3.4 | GPIO15 | Strapping pin (JTAG source) (silk 15) | Strapping-Pin (JTAG-Quelle) (Aufdruck 15) | io |
| J3.5 | GPIO23 | SDIO_DATA3 (silk 23) | SDIO_DATA3 (Aufdruck 23) | io |
| J3.6 | GPIO22 | SDIO_DATA2 (silk 22) | SDIO_DATA2 (Aufdruck 22) | io |
| J3.7 | GPIO21 | SDIO_DATA1; FSPICS5 (silk 21) | SDIO_DATA1; FSPICS5 (Aufdruck 21) | io |
| J3.8 | GPIO20 | SDIO_DATA0; FSPICS4 (silk 20) | SDIO_DATA0; FSPICS4 (Aufdruck 20) | io |
| J3.9 | GPIO19 | SDIO_CLK; FSPICS3 (silk 19) | SDIO_CLK; FSPICS3 (Aufdruck 19) | io |
| J3.10 | GPIO18 | SDIO_CMD; FSPICS2 (silk 18) | SDIO_CMD; FSPICS2 (Aufdruck 18) | io |
| J3.11 | GPIO9 | Strapping pin; Boot button to GND (silk 9) | Strapping-Pin; Boot-Taster gegen GND (Aufdruck 9) | io |
| J3.12 | GND | Ground (silk G) | Masse (Aufdruck G) | ground |
| J3.13 | GPIO13 | USB_D+ of the chip's USB Serial/JTAG, wired to the USB socket (silk 13) | USB_D+ des USB-Serial/JTAG im Chip, an der USB-Buchse (Aufdruck 13) | io |
| J3.14 | GPIO12 | USB_D- of the chip's USB Serial/JTAG, wired to the USB socket (silk 12) | USB_D- des USB-Serial/JTAG im Chip, an der USB-Buchse (Aufdruck 12) | io |
| J3.15 | GND | Ground (silk G) | Masse (Aufdruck G) | ground |
| J3.16 | NC | No connection | Nicht verbunden | nc |

Board facts (schematic V1.4): J5 jumper between VCC_3V3 (output of U2 SGM2212-3.3) and ESP_3V3 (module and header pin J1.1); SW1 Boot on GPIO9, SW2 Reset on CHIP_PU (R5 10 k pull-up); R6 3.3 k from GPIO8 to VCC_3V3 and the WS2812B (D6) data through D11/R17 from GPIO8; U3 CP2102N bridge on UART_TXD/UART_RXD (R9 0 Ω, R7 470 Ω) with auto-download through U6; USB socket J4 on GPIO12/GPIO13; D1 and D7 (1N5819HW) from VBUSA and VBUSB to VCC_5V.

## View
Component side (module, LDO, USB-UART bridge, buttons, RGB LED, two USB-C sockets). Espressif draws it with the module and antenna at the top and the USB-C sockets at the bottom. Basis:
- Espressif pin layout figure `esp32-c6-devkitc-1-pin-layout.png` (looked at): antenna up, sockets down (UART left, USB right). Left column, top to bottom: 3V3, RST, GPIO4, GPIO5, GPIO6, GPIO7, GPIO0, GPIO1, GPIO8, GPIO10, GPIO11, GPIO2, GPIO3, 5V0, GND, and the unlabelled NC pad; right column: GND, GPIO16 (U0TXD), GPIO17 (U0RXD), GPIO15, GPIO23, GPIO22, GPIO21, GPIO20, GPIO19, GPIO18, GPIO9, GND, GPIO13, GPIO12, GND, NC.
- Espressif annotated photo `esp32-c6-devkitc-1-v1.2-annotated-photo.png` (looked at): the same side, silk 3V3, RST, 4, 5, 6, 7, 0, 1, 8, 10, 11, 2, 3, 5V, G, NC on one row and G, TX, RX, 15, 23, 22, 21, 20, 19, 18, 9, G, 13, 12, G, NC on the other.

The catalog turns the figure by 180 degrees (a rotation, not a mirror) so that the USB sockets are at the top (`connector: top`): left J3.16 to J3.1, right J1.16 to J1.1. The UART socket is then at the right, the USB socket at the left.

## Sources
1. Espressif, "ESP32-C6-DevKitC-1 v1.2" user guide (esp-dev-kits, latest), https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32c6/esp32-c6-devkitc-1/user_guide.html — description of components, power supply options, current measurement (J5), header tables J1 and J3 (No., Name, Type, Function) with notes 1 to 3, hardware revision details (R6 and R29 changed from PW-2023-07-0440, R7 from PW-2024-03-0595); read as text. Accessed 2026-11-29
2. Espressif, pin layout figure, https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32c6/_images/esp32-c6-devkitc-1-pin-layout.png, and annotated photo, https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32c6/_images/esp32-c6-devkitc-1-v1.2-annotated-photo.png — both looked at. Accessed 2026-11-29
3. Espressif, schematic "ESP32-C6-DevKitC-1", Rev V1.4, May 09, 2024 (sheet 2 of 2), https://dl.espressif.com/dl/schematics/esp32-c6-devkitc-1-schematics_v1.4.pdf — J1, J3 (CON16X1_2P54), J5, U4 module, U3, D6, SW1, SW2, D1, D7, U2; rendered and looked at. Accessed 2026-11-29
4. Espressif, ESP32-C6 Series Datasheet Version 1.6, https://documentation.espressif.com/esp32-c6_datasheet_en.pdf — section 3 boot configurations (tables 3-1, 3-3, 3-4, section 3.4), table 5-4 DC characteristics; read as text. Accessed 2026-11-29

## Cross-check
User guide table J1 (3V3, RST, 4, 5, 6, 7, 0, 1, 8, 10, 11, 2, 3, 5V, G, NC) against schematic J1 pins 1 to 16 (ESP_3V3, CHIP_PU, GPIO4, GPIO5, GPIO6, GPIO7, GPIO0, GPIO1, GPIO8, GPIO10, GPIO11, GPIO2, GPIO3, VCC_5V, GND, open) and the left column of the figure: match on all 16.
User guide table J3 (G, TX, RX, 15, 23, 22, 21, 20, 19, 18, 9, G, 13, 12, G, NC) against schematic J3 pins 1 to 16 (GND, UART_TXD, UART_RXD, GPIO15, GPIO23, GPIO22, GPIO21, GPIO20, GPIO19, GPIO18, GPIO9, GND, GPIO13, GPIO12, GND, open) and the right column of the figure: match on all 16.
Strapping pins: the guide's note 3 (MTMS, MTDI, GPIO8, GPIO9, GPIO15) equals the datasheet's table 3-1.

Differences found:
- GPIO8 pull-up: 3.3 kΩ in the V1.3 and V1.4 schematics, 10 kΩ on boards before PW-2023-07-0440 (guide, revision details). The function text gives no value.
- The guide's header text links the V1.2 schematic for the numbering; V1.4 was read, with the same header pins.

## Choices
- Lists turned by 180 degrees against Espressif's figure so that the USB sockets are at the top, as on the other Espressif items.
- Names GPIOn, 3V3, RST, 5V, GND, NC; the silk (bare numbers, TX, RX, G) in the function text.
- RST `signal`; the two NC pads `nc`; GPIO12/GPIO13 and GPIO16/GPIO17 `io` with their board use in the function, as on the ESP32-C3 and ESP32-S3 items.
- Functions shortened from the guide's table (the LP_GPIO names are left out).

## Spot-check
| number | name | type | evidence |
|---|---|---|---|
| J1.1 | 3V3 | power | User guide table J1 No. 1: 3V3, P, 3.3 V power supply; schematic J1 pin 1 ESP_3V3 (module side of J5); pin layout figure: 3V3 top left, antenna up |
| J1.2 | RST | signal | User guide table J1 No. 2: RST, I, High: enables the chip; Low: disables the chip; schematic J1 pin 2 CHIP_PU |
| J1.9 | GPIO8 | io | User guide table J1 No. 9: 8, GPIO8, notes 2 (RGB LED) and 3 (strapping pin); schematic J1 pin 9 GPIO8, R6 3.3K to VCC_3V3, D6 WS2812B |
| J1.14 | 5V | power | User guide table J1 No. 14: 5V, P, 5 V power supply; schematic J1 pin 14 VCC_5V (D1 and D7 1N5819HW from the two VBUS nets) |
| J1.16 | NC | nc | User guide table J1 No. 16: NC, No connection; schematic J1 pin 16 open |
| J3.2 | GPIO16 | io | User guide table J3 No. 2: TX, U0TXD, GPIO16, FSPICS0; schematic J3 pin 2 UART_TXD; figure: U0TXD GPIO16 |
| J3.11 | GPIO9 | io | User guide table J3 No. 11: 9, GPIO9, note 3 (strapping pin); schematic J3 pin 11 GPIO9, SW1 to GND; datasheet table 3-3: GPIO8 = 1, GPIO9 = 0 is download boot |
| J3.13 | GPIO13 | io | User guide table J3 No. 13: 13, GPIO13, USB_D+; schematic J3 pin 13 GPIO13, also on the USB socket J4 |
| J3.15 | GND | ground | User guide table J3 No. 15: G, Ground; schematic J3 pin 15 GND |

UNVERIFIED: nothing on the 32 pins. The V1.2 and V1.3 schematics were not opened; their differences are taken from the guide's revision notes.
