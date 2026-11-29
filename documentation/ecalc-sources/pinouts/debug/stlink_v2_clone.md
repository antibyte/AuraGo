# stlink_v2_clone — ST-Link V2 clone dongle (10-pin) / ST-Link-V2-Nachbau (10-polig)

Kind: cross-checked reproductions (no maker document exists; each of the two layouts rests on two independent sources with readable photos)
Pins: 10 per variant; types: power 4, ground 2, signal 1, data 3 (both variants)

## Pins
Variant `swdio_pin2` (print "RST / SWDIO" in the first row):

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | RST | Reset of the target (NRST) | Reset des Ziels (NRST) | signal |
| 2 | SWDIO | Serial wire data (STM32) | Serial-Wire-Daten (STM32) | data |
| 3 | GND | Ground | Masse | ground |
| 4 | GND | Ground | Masse | ground |
| 5 | SWIM | Single-wire programming line (STM8) | Eindraht-Programmierleitung (STM8) | data |
| 6 | SWCLK | Serial wire clock (STM32) | Serial-Wire-Takt (STM32) | data |
| 7 | 3.3V | 3.3 V output of the dongle's regulator | 3,3-V-Ausgang des Reglers im Dongle | power |
| 8 | 3.3V | 3.3 V output of the dongle's regulator | 3,3-V-Ausgang des Reglers im Dongle | power |
| 9 | 5.0V | 5 V output (USB supply rail of the dongle) | 5-V-Ausgang (USB-Versorgungsschiene des Dongles) | power |
| 10 | 5.0V | 5 V output (USB supply rail of the dongle) | 5-V-Ausgang (USB-Versorgungsschiene des Dongles) | power |

Variant `swclk_pin2` (print "RST / SWCLK" in the first row): 1 RST, 2 SWCLK, 3 SWIM, 4 SWDIO, 5 GND, 6 GND, 7 3.3V, 8 3.3V, 9 5.0V, 10 5.0V, with the same functions and types per name.

The numbers 1 to 10 are the circled numbers of the table printed on the housing.

## View
Written for the dongle's 2 × 5 box header seen from the front, looking at its pins, with the notch at the left: rows [1 2], [3 4], [5 6], [7 8], [9 10], odd pins left, `drawn: plug`, `key: left`. This is the same arrangement as the table printed on the housing (five rows of two numbers).

Basis for the numbers and names: the photos and tables under Sources.

Basis for the place of the notch and of pin 1: stm32-base.org's photo of the opened dongle (viewed). It shows the board from the component side with the USB plug at the left and the box header at the right; the notch of the shroud is on the visible (component) side, a triangle on the shroud marks the end that is at the top of the photo, and the silk screen beside the header's upper-side solder tails reads NRST at that end and 5V at the other end. The row on the notch side is therefore the row of the odd pins (1 RST ... 9 5.0V), and pin 1 is at the triangle. Looking into the header with the notch at the left, pin 1 is then at the top left, as in `arm_jtag_20` and `avr_isp_6`. Only one opened dongle (the `swdio_pin2` layout) was seen; for the other layout the same header orientation is assumed.

## Sources
1. stm32-base.org, "ST-LINK V2 Debugger" (board STM32F101C8T6 ST-LINK V2), https://stm32-base.org/boards/Debugger-STM32F101C8T6-STLINKV2 with the photos https://stm32-base.org/assets/img/boards/STM32F101C8T6_ST-LINK_V2-1.jpg (five housings in different colours, all with the print RST 1 | 2 SWDIO, GND 3 | 4 GND, SWIM 5 | 6 SWCLK, 3.3V 7 | 8 3.3V, 5.0V 9 | 10 5.0V) and https://stm32-base.org/assets/img/boards/STM32F101C8T6_ST-LINK_V2-2.jpg (opened board) — header table "1 RST PB6, 2 SWDIO PB12, 3 GND, 4 GND, 5 SWIM PB11, 6 SWCLK PA5, 7 3.3V, 8 3.3V (+3.3V rail), 9 5.0V, 10 5.0V (+5V rail)", controller STM32F101C8T6, regulator ME6211 (3.3 V). Page read, both photos viewed. Accessed 2026-11-29.
2. ShillehTek, "ST-Link V2 STM8/STM32 Programmer Downloader" manual, https://shillehtek.com/blogs/shillehtek-product-manuals/st-link-v2-stm8-stm32-programmer-downloader-manual with the product photo https://shillehtek.com/cdn/shop/files/1_2_48c626d3-c22a-41de-bb63-8b43b3726bd5.png (housing with the print RST 1 | 2 SWCLK, SWIM 3 | 4 SWDIO, GND 5 | 6 GND, 3.3V 7 | 8 3.3V, 5.0V 9 | 10 5.0V) — pin table "1 RST target reset; 2 SWCLK SWD clock (STM32 only); 3 SWIM single-wire programming (STM8 only); 4 SWDIO SWD data I/O (STM32 only); 5, 6 GND; 7, 8 3.3V output (optional target power); 9, 10 5.0V output", warning not to connect the 3.3 V and 5 V rails together. Page read, photo viewed. Accessed 2026-11-29.
3. ubld.it, "SWD Adapter for ST-Link v2 Clone", https://ubld.it/swd-adapter with the photo https://ubld.it/wp-content/uploads/2020/10/ST-Link_Adapter_BackSide.png — "Since there are two common pinouts for the ST-LINK V2 clones, this kit comes with two boards — one for each"; the photo (viewed) shows the two adapter boards, each with a printed table of its 2 × 5 socket. Blue board, from the RST end: DIO | RST, GND | GND, CLK | SWIM, 3.3V | 3.3V, 5V | 5V. Black board, from the RST end: CLK | RST, DIO | SWIM, GND | GND, 3.3V | 3.3V, 5V | 5V. Accessed 2026-11-29.

## Cross-check
- Layout `swdio_pin2`: stm32-base (table and five housings) and ubld.it's blue board agree row by row: (RST, SWDIO), (GND, GND), (SWIM, SWCLK), (3.3V, 3.3V), (5V, 5V).
- Layout `swclk_pin2`: ShillehTek (table and housing) and ubld.it's black board agree row by row: (RST, SWCLK), (SWIM, SWDIO), (GND, GND), (3.3V, 3.3V), (5V, 5V).
- ubld.it's boards are printed as seen on the adapter, so left and right within a row are mirrored against the housing print; the pairs per row are what was compared.
- Both layouts share pin 1 and pins 7 to 10; they differ on pins 2 to 6.

## Choices
- `variants`, because both layouts are verified and their pin numbers are the same set.
- `rows` with `key: left` like the other box headers of the group; the place of the notch rests on one photo, see View.
- SWDIO, SWCLK and SWIM are `data` (as in `arm_swd_10`), RST `signal`.
- "The dongle's own controller runs from its 3.3 V regulator" follows from stm32-base's part list (STM32F101C8T6, ME6211 3.3 V); no source states the level of the signals in words, so the catalog does not claim more.
- The advice to check with a meter is advice, not a source statement.
- Not covered: STMicroelectronics' own ST-LINK/V2 and the ST-LINK/V2-1 of the Nucleo boards; neither was read for this item.

## Spot-check
| Variant | No. | Name | Type | Reference |
| --- | --- | --- | --- | --- |
| swdio_pin2 | 1 | RST | signal | stm32-base table and housing print |
| swdio_pin2 | 2 | SWDIO | data | stm32-base table (PB12) and housing print; ubld.it blue board |
| swdio_pin2 | 4 | GND | ground | stm32-base table and housing print; ubld.it blue board |
| swdio_pin2 | 6 | SWCLK | data | stm32-base table (PA5) and housing print; ubld.it blue board |
| swdio_pin2 | 9 | 5.0V | power | stm32-base table (+5V rail) and housing print |
| swclk_pin2 | 1 | RST | signal | ShillehTek table and housing print |
| swclk_pin2 | 2 | SWCLK | data | ShillehTek table and housing print; ubld.it black board |
| swclk_pin2 | 4 | SWDIO | data | ShillehTek table and housing print; ubld.it black board |
| swclk_pin2 | 6 | GND | ground | ShillehTek table and housing print; ubld.it black board |
| swclk_pin2 | 9 | 5.0V | power | ShillehTek table and housing print |

UNVERIFIED: no maker document exists. The side of the notch rests on one photo of one opened dongle. Whether a given dongle's print matches its board cannot be known from documents; further layouts may exist. The current that the 3.3 V and 5 V pins can deliver is not stated here.
