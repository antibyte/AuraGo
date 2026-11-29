# m5_atom_lite — M5Stack ATOM Lite / M5Stack ATOM Lite

Kind: authoritative maker documents (M5Stack's documentation page with PinMap tables, pin map figure and schematic image) plus Espressif's ESP32 datasheet for the pin functions
Pins: 13; types: power 3; ground 2; signal 0; data 0; io 8; nc 0
Status: complete; pin map figure, tables and schematic agree on all 13 contacts

## Pins
| number | name | function en | function de | type |
|---|---|---|---|---|
| J4.1 | 3V3 | 3.3 V rail (output of the on-board regulator; label 3V3) | 3,3-V-Schiene (Ausgang des Reglers auf der Platine; Aufschrift 3V3) | power |
| J4.2 | GPIO22 | Label G22. GPIO; VSPIWP | Aufschrift G22. GPIO; VSPIWP | io |
| J4.3 | GPIO19 | Label G19. VSPIQ; SPI MOSI in M5Stack's pin map | Aufschrift G19. VSPIQ; SPI MOSI in M5Stacks Pin-Plan | io |
| J4.4 | GPIO23 | Label G23. VSPID; SPI CLK in M5Stack's pin map; also tied to GPIO34 through 100 Ω | Aufschrift G23. VSPID; SPI CLK in M5Stacks Pin-Plan; außerdem über 100 Ω mit GPIO34 verbunden | io |
| J4.5 | GPIO33 | Label G33. ADC1_CH5, TOUCH8; SPI MISO in M5Stack's pin map | Aufschrift G33. ADC1_CH5, TOUCH8; SPI MISO in M5Stacks Pin-Plan | io |
| J3.1 | GPIO21 | Label G21. GPIO; I2C SCL in M5Stack's pin map | Aufschrift G21. GPIO; I2C SCL in M5Stacks Pin-Plan | io |
| J3.2 | GPIO25 | Label G25. ADC2_CH8, DAC_1; I2C SDA in M5Stack's pin map | Aufschrift G25. ADC2_CH8, DAC_1; I2C SDA in M5Stacks Pin-Plan | io |
| J3.3 | 5V | 5 V rail, shared with the HY2.0-4P socket (label 5V) | 5-V-Schiene, gemeinsam mit der HY2.0-4P-Buchse (Aufschrift 5V) | power |
| J3.4 | GND | Ground (label G) | Masse (Aufschrift G) | ground |
| J2.1 | GND | Ground of the HY2.0-4P socket (label G) | Masse der HY2.0-4P-Buchse (Aufschrift G) | ground |
| J2.2 | 5V | 5 V of the HY2.0-4P socket, the same rail as the 5V pin | 5 V der HY2.0-4P-Buchse, dieselbe Schiene wie der Pin 5V | power |
| J2.3 | GPIO26 | Label G26. ADC2_CH9, DAC_2 | Aufschrift G26. ADC2_CH9, DAC_2 | io |
| J2.4 | GPIO32 | Label G32. ADC1_CH4, TOUCH9 | Aufschrift G32. ADC1_CH4, TOUCH9 | io |

Not on a connector (schematic): GPIO27 to the SK6812 (U1, through R102 100 Ω, fed from VBUS_5V), IO39 to the button S2 (R3 4.7 k to VCC_3V3, to GND when pressed), IO12 to the infrared LED D6 through R101 22 Ω to GND, ESP_GP34 through R1 100 Ω to ESP_GP23, EN to the reset button S1 and the supervisor U3 SGM803, ESP_TX/ESP_RX/ESP_GP0/ESP_EN to the CH552T USB bridge through 100 Ω. Power: VUSB_5V through D5 (1N5819) to VBUS_5V, through FUSE1 (6 V, 1 A, PTC) to VGROVE_5V (5V pin and socket); U5 SY8089A from VBUS_5V to VCC_3V3. PAD1 (VCC_3V3) and PAD2 (6812_DOUT) are solder pads beside J3.

## View
Underside of the device: the side with the label, the M2 hole and the openings of the two socket strips. M5Stack draws it with the HY2.0-4P socket (and the USB-C socket above it) at the bottom. Basis:
- M5Stack pin map figure `C008_PinMap_01.jpg` (looked at, zoomed): underside, socket edge down. Left strip, top to bottom: 3V3, G22, G19 (MOSI), G23 (CLK), G33 (ADC, MISO); right strip, which starts one position lower: G21 (SCL), G25 (DAC, SDA), 5V, GND. Label on the device: 3V3, G22, G19, G23, G33 on the left, IR G12, RST, G21, G25, 5V, G on the right, and under "HY2.0-4P" the row G, 5V, G26, G32. The inset shows the top of the device with the USB-C socket at the same edge.
- M5Stack product photo `C008.webp` (looked at): top of the device, USB-C socket and the white HY2.0 socket on the same edge.

The catalog turns the figure by 180 degrees (a rotation, not a mirror) so that the socket edge is at the top (`connector: top`): left J3.4, J3.3, J3.2, J3.1 and one empty position; right J4.5 to J4.1; inner block HY2.0-4P with J2.4, J2.3, J2.2, J2.1 from left to right (the label's row G, 5V, G26, G32 turned round).

## Sources
1. M5Stack, "Atom-Lite" (SKU C008) documentation page, https://docs.m5stack.com/en/core/ATOM%20Lite — specifications (ESP32-PICO-D4, input 5V @ 500mA, PIN interface G19, G21, G22, G23, G25, G33, RGB LED SK6812 3535, IR transmitter, button), PinMap tables (RGB G27, Button G39, IR G12, I2C SCL G21 / SDA G25; HY2.0-4P: Black GND, Red 5V, Yellow G26, White G32). Accessed 2026-11-29
2. M5Stack, pin map figure, https://m5stack-doc.oss-cn-shenzhen.aliyuncs.com/673/C008_PinMap_01.jpg — looked at and zoomed. Accessed 2026-11-29
3. M5Stack, schematic image of the ATOM Lite (one sheet, no revision in the visible part), https://static-cdn.m5stack.com/resource/docs/products/core/ATOM%20Lite/img-2e58eac3-d9ef-4be4-b486-d4dd9a8324fa.webp — J2 GROVE, J3 SIP4_2.0, J4 SIP5_2.0, PICO_D4 nets, SK6812, button, IR LED, power path; looked at and zoomed. Accessed 2026-11-29
4. M5Stack, product photo, https://m5stack-doc.oss-cn-shenzhen.aliyuncs.com/673/C008.webp — looked at. Accessed 2026-11-29
5. Espressif, ESP32 Series Datasheet Version 5.3, https://documentation.espressif.com/esp32_datasheet_en.pdf — table 2-1 pin overview (functions of GPIO19, 21, 22, 23, 25, 26, 32, 33, 34, 39), table 5-3. Accessed 2026-11-29

## Cross-check
Pin map figure against schematic: left strip 3V3, G22, G19, G23, G33 = J4 pins 1 to 5 (VCC_3V3, ESP_GP22, ESP_GP19, ESP_GP23, ESP_GP33); right strip G21, G25, 5V, GND = J3 pins 1 to 4 (ESP_GP21, ESP_GP25, VGROVE_5V, GND); socket row G, 5V, G26, G32 = J2 pins 1 to 4 (GND, VGROVE_5V, ESP_GP26, ESP_GP32). Match on all 13. The PinMap tables (HY2.0-4P colours, RGB G27, button G39, IR G12, I2C G21/G25) agree with the schematic.

Differences found:
- The specification line "PIN Interface: G19, G21, G22, G23, G25, G33" lists only the strip GPIOs; G26 and G32 are on the HY2.0-4P socket (PinMap table). No contradiction.
- The figure marks G33 as ADC and G23 as CLK; the schematic additionally links G23 to GPIO34 through 100 Ω, which the page does not mention. It is in the pin note of J4.4.

## Choices
- Drawn from the underside, because the strips are sockets that open there and the label with the pin names is there; this is also the side of M5Stack's figure. The notes say that the strips swap sides when seen from the top.
- The 4-pin strip is shorter: an empty position at its far end keeps the rows aligned as in the figure.
- The HY2.0-4P socket is an `inner` block (it is a real connector, at the USB edge); its four contacts carry the wire colours M5Stack names for the cable.
- Position ids J4, J3, J2 from the schematic; names GPIOn with M5Stack's G-labels in the function text.
- LED, button and infrared LED are in the notes, not drawn.

## Spot-check
| number | name | type | evidence |
|---|---|---|---|
| J4.1 | 3V3 | power | M5Stack schematic J4 (SIP5_2.0) pin 1 VCC_3V3; pin map (underside, USB edge down): 3V3 at the top of the left strip; label 3V3 |
| J4.4 | GPIO23 | io | M5Stack schematic J4 pin 4 ESP_GP23, R1 100R to ESP_GP34; pin map: G23 CLK, fourth on the left |
| J4.5 | GPIO33 | io | M5Stack schematic J4 pin 5 ESP_GP33; pin map: G33 ADC MISO at the USB end of the left strip |
| J3.1 | GPIO21 | io | M5Stack schematic J3 (SIP4_2.0) pin 1 ESP_GP21; pin map: G21 SCL at the top of the right strip; PinMap table: I2C SCL G21 |
| J3.3 | 5V | power | M5Stack schematic J3 pin 3 VGROVE_5V (VBUS_5V through FUSE1 6V/1A PTC, VUSB_5V through D5 1N5819); pin map: 5V third on the right |
| J3.4 | GND | ground | M5Stack schematic J3 pin 4 GND; pin map: GND at the USB end of the right strip |
| J2.3 | GPIO26 | io | M5Stack schematic J2 GROVE pin 3 ESP_GP26; PinMap table HY2.0-4P: Yellow G26; label G26 |
| J2.4 | GPIO32 | io | M5Stack schematic J2 GROVE pin 4 ESP_GP32; PinMap table HY2.0-4P: White G32; label G32 |

UNVERIFIED: nothing on the 13 contacts. The left-to-right order of the HY2.0-4P contacts is taken from the label row on the underside as drawn in M5Stack's figure; for plugging a keyed cable only the colour table matters. The schematic image shows no revision.
