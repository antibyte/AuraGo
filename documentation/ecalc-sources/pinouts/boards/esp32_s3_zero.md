# esp32_s3_zero — Waveshare ESP32-S3-Zero / Waveshare ESP32-S3-Zero

Kind: authoritative maker documents (Waveshare wiki page, pinout figure, schematic) plus Espressif's ESP32-S3 datasheet for the pin functions
Pins: 18; types: power 2; ground 1; signal 0; data 0; io 15; nc 0
Status: complete for the 18 edge pins; the solder pads are described in the notes only

## Pins
| number | name | function en | function de | type |
|---|---|---|---|---|
| P15.1 | GPIO43 | U0TXD, UART0 transmit, through 499 Ω (silk TX) | U0TXD, UART0-Senden, über 499 Ω (Aufdruck TX) | io |
| P15.2 | GPIO44 | U0RXD, UART0 receive (silk RX) | U0RXD, UART0-Empfang (Aufdruck RX) | io |
| P15.3 | GPIO13 | TOUCH13; ADC2_CH2; FSPIQ (silk 13) | TOUCH13; ADC2_CH2; FSPIQ (Aufdruck 13) | io |
| P15.4 | GPIO12 | TOUCH12; ADC2_CH1; FSPICLK (silk 12) | TOUCH12; ADC2_CH1; FSPICLK (Aufdruck 12) | io |
| P15.5 | GPIO11 | TOUCH11; ADC2_CH0; FSPID (silk 11) | TOUCH11; ADC2_CH0; FSPID (Aufdruck 11) | io |
| P15.6 | GPIO10 | TOUCH10; ADC1_CH9; FSPICS0 (silk 10) | TOUCH10; ADC1_CH9; FSPICS0 (Aufdruck 10) | io |
| P15.7 | GPIO9 | TOUCH9; ADC1_CH8; FSPIHD (silk 9) | TOUCH9; ADC1_CH8; FSPIHD (Aufdruck 9) | io |
| P15.8 | GPIO8 | TOUCH8; ADC1_CH7 (silk 8) | TOUCH8; ADC1_CH7 (Aufdruck 8) | io |
| P15.9 | GPIO7 | TOUCH7; ADC1_CH6 (silk 7) | TOUCH7; ADC1_CH6 (Aufdruck 7) | io |
| P15.10 | GPIO6 | TOUCH6; ADC1_CH5 (silk 6) | TOUCH6; ADC1_CH5 (Aufdruck 6) | io |
| P15.11 | GPIO5 | TOUCH5; ADC1_CH4 (silk 5) | TOUCH5; ADC1_CH4 (Aufdruck 5) | io |
| P15.12 | GPIO4 | TOUCH4; ADC1_CH3 (silk 4) | TOUCH4; ADC1_CH3 (Aufdruck 4) | io |
| P15.13 | GPIO3 | TOUCH3; ADC1_CH2; strapping pin, JTAG source (silk 3) | TOUCH3; ADC1_CH2; Strapping-Pin, JTAG-Quelle (Aufdruck 3) | io |
| P15.14 | GPIO2 | TOUCH2; ADC1_CH1 (silk 2) | TOUCH2; ADC1_CH1 (Aufdruck 2) | io |
| P15.15 | GPIO1 | TOUCH1; ADC1_CH0 (silk 1) | TOUCH1; ADC1_CH0 (Aufdruck 1) | io |
| P15.16 | 3V3 | 3.3 V rail (output of the ME6217 regulator; silk 3V3) | 3,3-V-Schiene (Ausgang des ME6217-Reglers; Aufdruck 3V3) | power |
| P15.17 | GND | Ground (silk GND) | Masse (Aufdruck GND) | ground |
| P15.18 | 5V | USB VBUS, directly; also the supply input, 3.7 to 6 V (silk 5V) | USB-VBUS, direkt; auch Versorgungseingang, 3,7 bis 6 V (Aufdruck 5V) | power |

Not on the edge pins (schematic and figure): IO0 (button K2 to GND, R3 10 k to 3V3; silk B), RESET (button K1, R2 10 k; silk R), IO21 (DIN of U1 WS2812B-0807, R1 1 k to 3V3), GPIO19/GPIO20 (USB through 22 Ω to the USB-C socket), test pads on IO14 to IO18 and IO38 to IO42 and IO45 (yellow dots in the schematic; the figure shows 14, 15, 16 on the component side and 45, 42, 41, 40, 39, 38, 18, 17 on the underside), IO47 and IO48 unconnected, GPIO33 to GPIO37 and GPIO46 unconnected. U3 ME6217C33M5G from VBUS to 3V3; USB-C VBUS straight to the VBUS net.

## View
Component side (USB-C socket, buttons B and R, RGB LED, ESP32-S3FH4R2, ceramic antenna), USB-C socket at the top; this is how Waveshare draws it, so no rotation was needed (`connector: top`). Basis:
- Waveshare pinout figure `ESP32-S3-Zero-details-inter.jpg` (looked at, zoomed): upper drawing = component side, USB-C up. Left edge, top to bottom: 5V, GND, 3V3(OUT), GP1, GP2, GP3, GP4, GP5, GP6 (silk 5V, GND, 3V3, 1 to 6); right edge: TX, RX, GP13, GP12, GP11, GP10, GP9, GP8, GP7 (silk TX, RX, 13 to 7); three pads 16, 15, 14 inside the lower right corner. Lower drawing = underside with the pads 45, 42, 41, 40, 39, 38, 18, 17.

Lists: left P15.18 to P15.10, right P15.1 to P15.9, top to bottom.

## Sources
1. Waveshare, "ESP32-S3-Zero" wiki page, https://www.waveshare.com/wiki/ESP32-S3-Zero — features (4 MB flash, 2 MB PSRAM, 24 GPIO), notes (GPIO33 to GPIO37 not brought out; GPIO21 drives the WS2812; TX = GPIO43, RX = GPIO44; pads 14, 15, 16 have no header; external supply 3.7 to 6 V on the 5V pad; ME6217C33M5G, 800 mA; no USB-UART chip, hold BOOT while plugging in). Accessed 2026-11-29
2. Waveshare, pinout figure, https://www.waveshare.com/w/upload/8/87/ESP32-S3-Zero-details-inter.jpg — looked at and zoomed. Accessed 2026-11-29
3. Waveshare, schematic "ESP32-S3-Zero" (Altium, PDF created 2025-12-09, one sheet), https://files.waveshare.com/wiki/ESP32-S3-Zero/ESP32-S3-Zero-Sch.pdf — P15 pins 1 to 18, U2 ESP32-S3FH4R2 nets, U1 WS2812B, K1, K2, U3, USB-C; rendered and zoomed. Accessed 2026-11-29
4. Espressif, ESP32-S3 Series Datasheet Version 2.2, https://documentation.espressif.com/esp32-s3_datasheet_en.pdf — table 2-4 IO MUX functions, table 2-8 analog functions, section 3 boot configurations, table 5-4; read as text. Accessed 2026-11-29

## Cross-check
Figure against schematic: right edge TX, RX, 13, 12, 11, 10, 9, 8, 7 = P15.1 to P15.9 (IO43, IO44, IO13, IO12, IO11, IO10, IO9, IO8, IO7); left edge 5V, GND, 3V3, 1, 2, 3, 4, 5, 6 = P15.18 to P15.10 (VBUS, GND, 3V3, IO1 to IO6). Match on all 18. The wiki text (TX = GPIO43, RX = GPIO44, LED on GPIO21) agrees with the schematic.

Differences found:
- The wiki says GPIO33 to GPIO37 are reserved for Octal PSRAM; the schematic names the chip ESP32-S3FH4R2, which has quad SPI memory. Either way the five pins are not connected on this board, which is all the catalog states.
- The figure writes "3V3(OUT)"; the catalog calls the pin the regulator output as well and gives no input use.

## Choices
- Only the 18 castellated edge pins are drawn. The eleven solder pads are listed in the notes with the side they are on, because the board shape cannot place them where they really are.
- Position ids P15.1 to P15.18 from the schematic; the board prints GPIO numbers instead, and the notes warn against mixing the two up.
- Names GPIOn (GPIO43/GPIO44 for the pins printed TX/RX), 5V, 3V3, GND; silk in the function text.
- 5V has a pin note (direct VBUS, from the schematic).

## Spot-check
| number | name | type | evidence |
|---|---|---|---|
| P15.1 | GPIO43 | io | Waveshare schematic P15 pin 1 IO43 through R6 499R (chip pin 49 U0TXD); figure: TX, UART0 TX, top right; silk TX |
| P15.2 | GPIO44 | io | Waveshare schematic P15 pin 2 IO44 (chip pin 50 U0RXD); figure: RX, UART0 RX, second on the right; silk RX |
| P15.9 | GPIO7 | io | Waveshare schematic P15 pin 9 IO7; figure: GP7 at the bottom of the right edge; silk 7 |
| P15.10 | GPIO6 | io | Waveshare schematic P15 pin 10 IO6; figure: GP6 at the bottom of the left edge; silk 6 |
| P15.13 | GPIO3 | io | Waveshare schematic P15 pin 13 IO3; figure: GP3; datasheet section 3.4: GPIO3 selects the JTAG source |
| P15.16 | 3V3 | power | Waveshare schematic P15 pin 16 3V3 (U3 ME6217C33M5G VOUT); figure: 3V3(OUT), third on the left; silk 3V3 |
| P15.17 | GND | ground | Waveshare schematic P15 pin 17 GND; figure: GND, second on the left |
| P15.18 | 5V | power | Waveshare schematic P15 pin 18 VBUS (USB-C VBUS net, VIN of U3); figure: 5V top left; silk 5V |

UNVERIFIED: nothing on the 18 pins. Not stated: whether the board may be fed through 3V3. The positions of the solder pads are given only by side, not by coordinates.
