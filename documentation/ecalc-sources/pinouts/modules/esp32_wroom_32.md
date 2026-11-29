# esp32_wroom_32 — ESP32-WROOM-32E / 32D module (38 pads) / Modul ESP32-WROOM-32E / 32D (38 Pads)

Kind: authoritative maker documents (Espressif, maker of the modules), one datasheet per variant
Pins: 39 (38 castellated pads and the ground pad 39). Variant `wroom_32e`: power 1, ground 4, signal 1, io 26, nc 7. Variant `wroom_32d`: power 1, ground 4, signal 1, data 6, io 26, nc 1.

## Pins
Both variants share every pad except 17 to 22 (and the wording of EN and IO16).

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | GND | Ground | Masse | ground |
| 2 | 3V3 | Supply 3.0 to 3.6 V; the source must deliver 0.5 A | Versorgung 3,0 bis 3,6 V; die Quelle muss 0,5 A liefern | power |
| 3 | EN | Chip enable: high = on, low = off; do not leave floating (32D: "Module-enable signal. Active high.") | Chip-Freigabe: high = ein, low = aus; nicht offen lassen | signal |
| 4 | SENSOR_VP | GPIO36, input only. ADC1_CH0, RTC_GPIO0 | GPIO36, nur Eingang. ADC1_CH0, RTC_GPIO0 | io |
| 5 | SENSOR_VN | GPIO39, input only. ADC1_CH3, RTC_GPIO3 | GPIO39, nur Eingang. ADC1_CH3, RTC_GPIO3 | io |
| 6 | IO34 | GPIO34, input only. ADC1_CH6, RTC_GPIO4 | GPIO34, nur Eingang. ADC1_CH6, RTC_GPIO4 | io |
| 7 | IO35 | GPIO35, input only. ADC1_CH7, RTC_GPIO5 | GPIO35, nur Eingang. ADC1_CH7, RTC_GPIO5 | io |
| 8 | IO32 | GPIO32. ADC1_CH4, TOUCH9, 32 kHz crystal XTAL_32K_P | GPIO32. ADC1_CH4, TOUCH9, 32-kHz-Quarz XTAL_32K_P | io |
| 9 | IO33 | GPIO33. ADC1_CH5, TOUCH8, 32 kHz crystal XTAL_32K_N | GPIO33. ADC1_CH5, TOUCH8, 32-kHz-Quarz XTAL_32K_N | io |
| 10 | IO25 | GPIO25. DAC_1, ADC2_CH8 | GPIO25. DAC_1, ADC2_CH8 | io |
| 11 | IO26 | GPIO26. DAC_2, ADC2_CH9 | GPIO26. DAC_2, ADC2_CH9 | io |
| 12 | IO27 | GPIO27. ADC2_CH7, TOUCH7 | GPIO27. ADC2_CH7, TOUCH7 | io |
| 13 | IO14 | GPIO14. ADC2_CH6, TOUCH6, JTAG MTMS, HSPICLK | GPIO14. ADC2_CH6, TOUCH6, JTAG MTMS, HSPICLK | io |
| 14 | IO12 | GPIO12, strapping pin (MTDI). ADC2_CH5, TOUCH5, HSPIQ | GPIO12, Strapping-Pin (MTDI). ADC2_CH5, TOUCH5, HSPIQ | io |
| 15 | GND | Ground | Masse | ground |
| 16 | IO13 | GPIO13. ADC2_CH4, TOUCH4, JTAG MTCK, HSPID | GPIO13. ADC2_CH4, TOUCH4, JTAG MTCK, HSPID | io |
| 17 | 32E: NC / 32D: SHD/SD2 | 32E: not connected / 32D: GPIO9, flash line SD_DATA2 (SPIHD); leave free | 32E: nicht angeschlossen / 32D: GPIO9, Flash-Leitung SD_DATA2 (SPIHD); frei lassen | nc / data |
| 18 | 32E: NC / 32D: SWP/SD3 | 32E: not connected / 32D: GPIO10, flash line SD_DATA3 (SPIWP); leave free | 32E: nicht angeschlossen / 32D: GPIO10, Flash-Leitung SD_DATA3 (SPIWP); frei lassen | nc / data |
| 19 | 32E: NC / 32D: SCS/CMD | 32E: not connected / 32D: GPIO11, flash line SD_CMD (SPICS0); leave free | 32E: nicht angeschlossen / 32D: GPIO11, Flash-Leitung SD_CMD (SPICS0); frei lassen | nc / data |
| 20 | 32E: NC / 32D: SCK/CLK | 32E: not connected / 32D: GPIO6, flash line SD_CLK (SPICLK); leave free | 32E: nicht angeschlossen / 32D: GPIO6, Flash-Leitung SD_CLK (SPICLK); frei lassen | nc / data |
| 21 | 32E: NC / 32D: SDO/SD0 | 32E: not connected / 32D: GPIO7, flash line SD_DATA0 (SPIQ); leave free | 32E: nicht angeschlossen / 32D: GPIO7, Flash-Leitung SD_DATA0 (SPIQ); frei lassen | nc / data |
| 22 | 32E: NC / 32D: SDI/SD1 | 32E: not connected / 32D: GPIO8, flash line SD_DATA1 (SPID); leave free | 32E: nicht angeschlossen / 32D: GPIO8, Flash-Leitung SD_DATA1 (SPID); frei lassen | nc / data |
| 23 | IO15 | GPIO15, strapping pin (MTDO). ADC2_CH3, TOUCH3, HSPICS0 | GPIO15, Strapping-Pin (MTDO). ADC2_CH3, TOUCH3, HSPICS0 | io |
| 24 | IO2 | GPIO2, strapping pin. ADC2_CH2, TOUCH2, HSPIWP | GPIO2, Strapping-Pin. ADC2_CH2, TOUCH2, HSPIWP | io |
| 25 | IO0 | GPIO0, strapping pin. ADC2_CH1, TOUCH1, CLK_OUT1 | GPIO0, Strapping-Pin. ADC2_CH1, TOUCH1, CLK_OUT1 | io |
| 26 | IO4 | GPIO4. ADC2_CH0, TOUCH0, HSPIHD | GPIO4. ADC2_CH0, TOUCH0, HSPIHD | io |
| 27 | IO16 | GPIO16. U2RXD (32E: taken by the PSRAM on variants that have one) | GPIO16. U2RXD (32E: bei Varianten mit PSRAM von diesem belegt) | io |
| 28 | IO17 | GPIO17. U2TXD | GPIO17. U2TXD | io |
| 29 | IO5 | GPIO5, strapping pin. VSPICS0 | GPIO5, Strapping-Pin. VSPICS0 | io |
| 30 | IO18 | GPIO18. VSPICLK | GPIO18. VSPICLK | io |
| 31 | IO19 | GPIO19. VSPIQ, U0CTS | GPIO19. VSPIQ, U0CTS | io |
| 32 | NC | Not connected | Nicht angeschlossen | nc |
| 33 | IO21 | GPIO21. VSPIHD | GPIO21. VSPIHD | io |
| 34 | RXD0 | GPIO3. UART0 receive U0RXD (flashing, console), CLK_OUT2 | GPIO3. UART0-Empfang U0RXD (Flashen, Konsole), CLK_OUT2 | io |
| 35 | TXD0 | GPIO1. UART0 transmit U0TXD (flashing, boot messages), CLK_OUT3 | GPIO1. UART0-Senden U0TXD (Flashen, Boot-Meldungen), CLK_OUT3 | io |
| 36 | IO22 | GPIO22. VSPIWP, U0RTS | GPIO22. VSPIWP, U0RTS | io |
| 37 | IO23 | GPIO23. VSPID | GPIO23. VSPID | io |
| 38 | GND | Ground | Masse | ground |
| 39 | GND | Ground pad under the module | Massepad unter dem Modul | ground |

## View
Written for the module seen from above (shield can facing you), antenna (keepout zone) at the top: `board`, `connector: none`. Left side top to bottom 1 to 14, bottom edge left to right 15 to 24, right side top to bottom 38 down to 25; pad 39 is drawn as an inner block "EPAD".

Basis:
- 32E datasheet v2.1, page 10, "Figure 3: Pin Layout (Top View)": "Keepout Zone" at the top; left column "1 GND, 2 3V3, 3 EN, 4 SENSOR_VP, 5 SENSOR_VN, 6 IO34, 7 IO35, 8 IO32, 9 IO33, 10 IO25, 11 IO26, 12 IO27, 13 IO14, 14 IO12"; right column from the top "GND 38, IO23 37, IO22 36, TXD0 35, RXD0 34, IO21 33, NC 32, IO19 31, IO18 30, IO5 29, IO17 28, IO16 27, IO4 26, IO0 25"; bottom row with the numbers "15 16 17 18 19 20 21 22 23 24" under "GND, IO13, NC, NC, NC, NC, NC, NC, IO15, IO2"; a 3 × 3 block of GND pads with "39" in the middle. Read from the PDF text layer with the positions kept (pdftotext -layout); the figure is vector text, so the labels and their places are exact.
- 32D datasheet v2.8, page 8, "Figure 1: ESP32-WROOM-32D Pin Layout (Top View)": the same outline and numbers, the bottom row reads "GND 15, IO13 16, SD2 17, SD3 18, CMD 19, CLK 20, SD0 21, SD1 22, IO15 23, IO2 24", one pad "39 GND". Read the same way.

Both figures are captioned "Top View" by the maker, so the side is stated, not inferred.

## Sources
1. Espressif Systems, "ESP32-WROOM-32E ESP32-WROOM-32UE Datasheet", version 2.1 (revision history: 2026-08-05), https://documentation.espressif.com/esp32-wroom-32e_esp32-wroom-32ue_datasheet_en.pdf (redirect from www.espressif.com/sites/default/files/documentation/esp32-wroom-32e_esp32-wroom-32ue_datasheet_en.pdf) — page 10 (figure 3), pages 11 and 12 (table 3 "Pin Definitions": all 38 pins with type P, I or I/O and functions; note 2 "Pins GPIO6 to GPIO11 on the ESP32-D0WD-V3/ESP32-D0WDR2-V3 chip are connected to the SPI flash integrated on the module and are not led out"; note 3 on IO16 and PSRAM), pages 13 to 16 (table 4 default strapping levels; table 6 boot mode: GPIO0 = 1 SPI boot, GPIO0 = 0 and GPIO2 = 0 download boot; section 4.2 MTDI and the 1.8 V LDO; table 7 U0TXD printing; table 8 SDIO timing), page 28 (table 13: VDD33 max 3.6 V; table 14: VDD33 3.0 / 3.3 / 3.6 V, supply current min 0.5 A; table 15: VIH max VDD + 0.3 V), page 29 (table 16: TX 802.11b 239 mA average, 379 mA peak). Text layer read in layout and in raw order. Accessed 2026-11-29.
2. Espressif Systems, "ESP32-WROOM-32D & ESP32-WROOM-32U Datasheet", version 2.8 (revision history: 2026-09-16), marked "Not Recommended For New Designs (NRND)", https://documentation.espressif.com/esp32-wroom-32d_esp32-wroom-32u_datasheet_en.pdf — page 8 (figure 1), pages 9 and 10 (table 3: 17 SHD/SD2 "GPIO9, SD_DATA2, SPIHD, HS1_DATA2, U1RXD"; 18 SWP/SD3 "GPIO10, SD_DATA3, SPIWP"; 19 SCS/CMD "GPIO11, SD_CMD, SPICS0"; 20 SCK/CLK "GPIO6, SD_CLK, SPICLK"; 21 SDO/SD0 "GPIO7, SD_DATA0, SPIQ"; 22 SDI/SD1 "GPIO8, SD_DATA1, SPID"; note 2: these pins "are connected to the SPI flash integrated on the module and are not recommended for other uses"), recommended operating conditions (VDD33 3.0 / 3.3 / 3.6 V, 0.5 A). Text layer read in layout and in raw order. Accessed 2026-11-29.

## Cross-check
- Pads 1 to 16 and 23 to 38 have the same names, numbers and functions in both datasheets (compared line by line in the raw text).
- Pads 17 to 22 differ: NC on the 32E/32UE (flash lines not led out), flash lines on the 32D/32U. This is why the item has two variants.
- EN: the 32E table says high = on, low = off, do not float; the 32D table says "Module-enable signal. Active high." Each variant carries its own wording.
- Pad 39: both figures show it; neither pin table lists it (both say "The module has 38 pins").
- The strapping section is the same excerpt of the ESP32 Series Datasheet in both documents.

## Choices
- Shape `board` with `left`, `bottom`, `right`, `connector: none`; the ground pad 39 as `inner` block "EPAD" so that it is drawn and listed. The item therefore counts 39 pins although Espressif says "38 pins".
- Two variants because pads 17 to 22 differ between the module generations; both have the same 39 numbers.
- Names are the pin names of table 3. For the 32D the table names "SHD/SD2" and so on are used (the figure prints the short forms SD2, SD3, CMD, CLK, SD0, SD1).
- Types: GPIO pads `io` (also RXD0/TXD0, like the same pins of `esp32_devkitc`); EN `signal`; the flash lines of the 32D `data` with "leave free" (judgement call in SUMMARY.md); NC `nc`.
- "Input only" for pads 4 to 7 is the type "I" of table 3.
- Functions carry the ADC, touch, DAC, JTAG, HSPI/VSPI and UART names of table 3; the EMAC, SD/HS1/HS2 and RTC_GPIO names are left out for length (RTC_GPIO kept on the four input pads).
- Not covered: the original ESP32-WROOM-32 (no suffix), the ESP32-WROVER and the ESP32-WROOM-DA; their datasheets were not read. Modules of other makers in the same outline (for example Ai-Thinker ESP-32S) were not read either.

## Spot-check
| Variant | No. | Name | Type | Reference |
| --- | --- | --- | --- | --- |
| wroom_32e | 1 | GND | ground | 32E datasheet v2.1 figure 3 and table 3 "GND 1 P Ground" |
| wroom_32e | 2 | 3V3 | power | table 3 "3V3 2 P Power supply"; table 14 |
| wroom_32e | 3 | EN | signal | table 3 "EN 3 I High: On ... Low: Off ... Do not leave the pin floating" |
| wroom_32e | 17 | NC | nc | table 3 "NC 17 - See note 2"; figure 3 bottom row |
| wroom_32e | 25 | IO0 | io | table 3 "IO0 25 I/O GPIO0, ADC2_CH1, TOUCH1, RTC_GPIO11, CLK_OUT1, EMAC_TX_CLK"; table 6 |
| wroom_32e | 35 | TXD0 | io | table 3 "TXD0 35 I/O GPIO1, U0TXD, CLK_OUT3, EMAC_RXD2" |
| wroom_32d | 17 | SHD/SD2 | data | 32D datasheet v2.8 table 3 "SHD/SD2 17 I/O GPIO9, SD_DATA2, SPIHD, HS1_DATA2, U1RXD" |
| wroom_32d | 20 | SCK/CLK | data | table 3 "SCK/CLK 20 I/O GPIO6, SD_CLK, SPICLK, HS1_CLK, U1CTS" |
| wroom_32d | 22 | SDI/SD1 | data | table 3 "SDI/SD1 22 I/O GPIO8, SD_DATA1, SPID, HS1_DATA1, U2CTS" |
| wroom_32d | 32 | NC | nc | table 3 "NC 32 - -" |

UNVERIFIED: nothing for the pins. The figures were read from the PDF text layer (labels with their positions), not from a rendered page; the layout is unambiguous there. The module schematics (pull-up on EN and so on) were not evaluated.
