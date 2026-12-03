# epaper_waveshare — Waveshare e-Paper module, 8-pin SPI interface / Waveshare e-Paper-Modul, 8-polige SPI-Schnittstelle

Kind: authoritative maker documents (Waveshare wiki manuals, the photo of the 1.54inch e-Paper Module and the schematic of the E-Paper Driver HAT)
Pins: 8; types: power 1, ground 1, signal 4, data 2

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| VCC | VCC | Supply, 3.3 V or 5 V; must match the logic voltage | Versorgung, 3,3 V oder 5 V; muss zur Logikspannung passen | power |
| GND | GND | Ground | Masse | ground |
| DIN | DIN | SPI data into the display (MOSI) | SPI-Daten in das Display (MOSI) | data |
| CLK | CLK | SPI clock (SCK) | SPI-Takt (SCK) | data |
| CS | CS | Chip select, active low | Chip-Select, aktiv low | signal |
| DC | DC | Data/command select: low = command, high = data | Daten/Befehl-Auswahl: low = Befehl, high = Daten | signal |
| RST | RST | Reset input | Reset-Eingang | signal |
| BUSY | BUSY | Busy output of the panel; for the polarity see the manual of the panel | Busy-Ausgang des Panels; Polarität siehe Handbuch des Panels | signal |

The pin "numbers" are the names printed beside the connector. On the header P2 of the E-Paper Driver HAT the same lines are numbered 1 VCC, 2 GND, 3 DIN, 4 SCK, 5 CS, 6 DC, 7 RST, 8 BUSY (9 PWR).

## View
Written for the back of the module (component side) with the 8-pin connector at the left edge: from top to bottom BUSY, RST, DC, CS, CLK, DIN, GND, VCC. The shape is eight rows of one pin (a vertical connector), `drawn: plug`. The mirror image is the display side with the connector at the right edge and the same order from top to bottom.

Basis: Waveshare's photo of the 1.54inch e-Paper Module (V2) in the FAQ of the manual: back of the board with the white 8-pin connector at the left edge and the silkscreen BUSY, RST, DC, CS, CLK, DIN, GND, VCC beside it from top to bottom; the same photo shows the BS table (1 = 3-line SPI, 0 = 4-line SPI). The photo is a perspective view of one module size; other sizes carry the same eight names at their connector.

## Sources
1. Waveshare, wiki "1.54inch e-Paper Module Manual": https://www.waveshare.com/wiki/1.54inch_e-Paper_Module_Manual — pin tables in the order VCC, GND, DIN, CLK, CS, DC, RST, BUSY; communication method ("CSB (CS): Slave chip select signal, active at low level"; "D/C (DC): Data/command control signal, write command (Command) when the level is low"; "Timing: CPHL=0, CPOL=0, i.e. SPI mode 0"); parameters ("3.3V / 5V"); "The working voltage of the e-Paper display is 3.3V"; FAQ ("The rated input voltage of the e-Paper screen is 2.3~3.6V"); photo https://www.waveshare.com/w/upload/f/ff/1.54inch_e-Paper_FAQ.png (image read). Accessed 2026-11-29.
2. Waveshare, wiki "2.13inch e-Paper HAT Manual": https://www.waveshare.com/wiki/2.13inch_e-Paper_HAT_Manual — the same eight pins and wiring tables; "The new version of the driver board (V2.1 and subsequent versions) has been added a level processing circuit"; FAQ: a level conversion chip on board supports a 5 V drive. Page text read. Accessed 2026-11-29.
3. Waveshare, wiki "E-Paper Driver HAT": https://www.waveshare.com/wiki/E-Paper_Driver_HAT — 9-pin cable with the added PWR pin; "Please make sure the power supply is consistent with the logic voltage"; "The onboard voltage converter, compatible with 3.3V/5V MCUs". Schematic https://files.waveshare.com/upload/8/8e/E-Paper_Driver_HAT.pdf (dated 2023-04-08, page 1 rendered and read): P2 "Header 9+1" with 1 VCC_INT, 2 GND, 3 EPD_DIN, 4 EPD_SCK, 5 EPD_CS, 6 EPD_DC, 7 EPD_RST, 8 EPD_BUSY, 9 EPD_PWR; level translator TXB0108E; regulator RT9193-33; table BS: VCC = 3-line SPI, GND = 4-line SPI. Accessed 2026-11-29.

## Cross-check
- The eight names and their sequence agree in both manuals, in the photo and in the HAT schematic (P2 pins 1 to 8).
- Voltage: the parameter tables say 3.3 V / 5 V, the precautions say the display works at 3.3 V, and the FAQ gives 2.3 to 3.6 V for the bare screen; the difference is the level circuit on the driver board (V2.1 and later). The notes give all three statements.
- BUSY polarity is not stated on the pages read; the item says so instead of guessing.
- Wire colours: none of the pages read names them, so the pins carry no `wire`.

## Choices
- `rows` with eight rows of one pin (vertical connector in the stated view), `outline: rect`, `contact: square`, `drawn: plug`.
- Pin "numbers" are the printed names; the HAT's header numbers are given in the record only.
- DIN and CLK are `data`; CS, DC, RST and BUSY are `signal`.
- "clock idle low, data taken on the first edge" is the meaning of SPI mode 0, which Waveshare states.
- The ninth line PWR is described in the notes and is not drawn: the item is the 8-pin interface, and only newer boards have it.
- Not covered: the 24-pin FPC of the raw panels, the 40-pin Raspberry Pi header of the HATs, panels of other makers (Good Display, Pimoroni).

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| VCC | VCC | power | Waveshare photo of the 1.54inch e-Paper Module, lowest silkscreen label VCC; manual pin table VCC to 3.3V; E-Paper Driver HAT schematic P2 pin 1 = VCC_INT |
| GND | GND | ground | Waveshare photo, second label from the bottom GND; HAT schematic P2 pin 2 = GND |
| DIN | DIN | data | Waveshare photo, label DIN; manual: SDA (DIN) serial data signal, DIN to MOSI; HAT schematic P2 pin 3 = EPD_DIN |
| CS | CS | signal | Waveshare photo, label CS; manual: CSB (CS) slave chip select, active at low level; HAT schematic P2 pin 5 = EPD_CS |
| DC | DC | signal | Waveshare photo, label DC; manual: D/C (DC) data/command control signal, command when low; HAT schematic P2 pin 6 = EPD_DC |
| BUSY | BUSY | signal | Waveshare photo, top label BUSY; manual pin table BUSY; HAT schematic P2 pin 8 = EPD_BUSY |

## Specs
Values are quoted as in the cited source; temperatures in °C, the catalog stores kelvin.

| Param | Value | Condition | Source / page |
| --- | --- | --- | --- |
| interface | 4-wire SPI |  | Waveshare 1.54inch e-Paper Module Manual, communication method (SPI mode 0, CS, DC); E-Paper Driver HAT wiki, BS selection |
| vsupply | min 3.3 V, max 5 V | module VCC, must match the logic voltage | Waveshare 1.54inch e-Paper Module Manual, parameters 3.3V / 5V; E-Paper Driver HAT wiki |
| vsupply | min 2.3 V, max 3.6 V | e-paper panel, rated input voltage | Waveshare 1.54inch e-Paper Module Manual, FAQ: the rated input voltage of the e-Paper screen is 2.3~3.6V |

UNVERIFIED: the polarity of BUSY (not stated on the pages read); the wire colours of Waveshare's cable; the position and orientation of the connector on other module sizes (the drawing follows the 1.54 inch module).
