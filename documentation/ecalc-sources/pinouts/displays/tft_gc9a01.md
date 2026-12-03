# tft_gc9a01 — 1.28 inch round GC9A01 IPS module, 240 x 240 (8-pin) / Rundes GC9A01-IPS-Modul 1,28 Zoll, 240 x 240 (8-polig)

Kind: maker document for one module (LCDWiki, the wiki of the module maker QDtech: interface table, front picture, schematic of the MSP1281) plus the chip maker's datasheet (Galaxycore GC9A01A); other makers' boards differ and are only named
Pins: 8; types: power 1, ground 1, signal 4, data 2

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | GND | Ground (square pad) | Masse (quadratisches Pad) | ground |
| 2 | VCC | Supply, 3.3 V or 5 V (LCDWiki; 3.3 V regulator on the board) | Versorgung, 3,3 V oder 5 V (LCDWiki; 3,3-V-Regler auf der Platine) | power |
| 3 | SCL | SPI clock; not I2C | SPI-Takt; kein I2C | data |
| 4 | SDA | SPI data into the display (MOSI); not I2C | SPI-Daten in das Display (MOSI); kein I2C | data |
| 5 | RES | Reset, active low; may stay open (reset circuit on the board) | Reset, aktiv low; darf offen bleiben (Reset-Schaltung auf der Platine) | signal |
| 6 | DC | Data/command select: low = command, high = data | Daten/Befehl-Auswahl: low = Befehl, high = Daten | signal |
| 7 | CS | Chip select, active low | Chip-Select, aktiv low | signal |
| 8 | BLK | Backlight control: high or open = on, low = off | Steuerung der Hintergrundbeleuchtung: high oder offen = an, low = aus | signal |

The board prints names only; 1 to 8 are LCDWiki's numbers (interface definition, J1 "Header 8" of the schematic).

## View
Written for the module seen from the front (round display facing you), header at the bottom edge: from left to right BLK (8), CS (7), DC (6), RES (5), SDA (4), SCL (3), VCC (2), GND (1). The row is therefore written 8 to 1. `drawn: plug`; the mirror image is the back of the module, where GND is at the left.

Basis: LCDWiki picture MSP1281_003.png (image read): front view of the blue board, the round display at the top, eight pads at the bottom with the silkscreen BLK, CS, DC, RES, SDA, SCL, VCC, GND from left to right, the GND pad square. The interface table numbers GND as 1 and BLK as 8, and the schematic's "Header 8" has the same numbers.

## Sources
1. LCDWiki (wiki of the module maker QDtech), "1.28inch IPS Module" (MSP1281): https://lcdwiki.com/1.28inch_IPS_Module — product parameters (GC9A01, 240*240, 4-line SPI interface, VCC power voltage 3.3V), interface definition 1 GND, 2 VCC ("3.3V/5V"), 3 SCL, 4 SDA, 5 RES ("The module has a reset circuit, and this pin can not be connected"), 6 DC (low level: register, high level: data), 7 CS (low level enable), 8 BLK (high level lighting). Picture https://www.lcdwiki.com/images/3/33/MSP1281_003.png (image read). Schematic https://www.lcdwiki.com/res/MSP1281/1.28IPS_MSP1281_Schematic.pdf (dated 2022/9/28, text layer read): J1 "Header 8" 1 GND, 2 VCC, 3 SCL, 4 SDA, 5 RES, 6 RS, 7 CS, 8 TFT_BL; 100R in series with SCL, SDA, RES, RS and CS; XC6206 from VCC to VCC3.3; reset network of 10K and 100nf; backlight transistor S8050 with 1K from TFT_BL and 10K to VCC3.3. Accessed 2026-11-29.
2. Galaxycore, "GC9A01A a-Si TFT LCD Single Chip Driver 240RGBx240 Resolution, Data Sheet", Rev.1.0 Preliminary, 2019-07-02 (LCD-DST-3014), copy hosted by Waveshare: https://files.waveshare.com/upload/5/5e/GC9A01A.pdf — pin description (VDDI: power supply for interface logic circuits 1.65~3.3V; "When DCX='1', data is selected. When DCX='0', command is selected."), serial interface (4-wire 8-bit data serial: SCL, SDA, D/CX, CSX). Text layer read. Accessed 2026-11-29.
3. AZ-Delivery, "1.28 inch TFT LCD Module 240 x 240 pixels" datasheet (no date): https://cdn.shopify.com/s/files/1/1509/1638/files/1_28inchTFT_datasheet.pdf — operating voltage 3.3V, driver GC9A01, 4 line SPI; pin definition 1 VCC ("Power supply input 3.3V"), 2 GND, 3 SCL, 4 SDA, 5 DC, 6 CS, 7 RST. Page 3 rendered and read. Used only for the note on the 7-pin module. Accessed 2026-11-29.
4. DroneBot Workshop, "Using GC9A01 Round LCD Modules": https://dronebotworkshop.com/gc9a01/ — Waveshare's module uses the names DIN and CLK; the alternate module's "SDA and SCL" are SPI signals, not I2C. Page text and one image read. Accessed 2026-11-29.

## Cross-check
- LCDWiki's table, front picture and schematic agree with each other on the eight pins and their numbers.
- Only this one maker's documents cover the 8-pin order. A second, independent source for the same board was not found; AZ-Delivery's module has seven pins in another order, and Waveshare's and Adafruit's boards are different designs. The item therefore names the board it shows (LCDWiki MSP1281) and the notes say that other boards differ.
- DC polarity: LCDWiki (low register, high data) agrees with Galaxycore (DCX = 0 command, 1 data).
- Supply: LCDWiki's parameter table says 3.3V, its interface table "3.3V/5V", and the schematic shows a regulator; the pin text follows the interface table.

## Choices
- `rows` with one row written 8 to 1, because the front view with the header at the bottom has pin 1 at the right. `outline: rect`, `contact: square`, `drawn: plug`.
- SCL and SDA are `data`; RES, DC, CS and BLK are `signal`.
- "high or open = on" for BLK follows from the pull-up at the transistor in the schematic.
- The 7-pin module is a note, not a variant: variants need the same pin numbers, and only one vendor document was read for it.
- Not covered: the 7-pin module as an own drawing, modules with a touch panel (CST816), Waveshare's and Adafruit's boards.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| 1 | GND | ground | LCDWiki 1.28inch IPS Module interface definition 1 = GND; picture MSP1281_003, rightmost pad GND (square); schematic J1 pin 1 = GND |
| 2 | VCC | power | LCDWiki interface definition 2 = VCC (3.3V/5V); picture, second pad from the right VCC; schematic J1 pin 2 = VCC to the XC6206 |
| 3 | SCL | data | LCDWiki interface definition 3 = SCL (SPI bus clock signal); picture SCL; schematic J1 pin 3 = SCL |
| 4 | SDA | data | LCDWiki interface definition 4 = SDA (SPI bus write data signal); picture SDA; schematic J1 pin 4 = SDA |
| 6 | DC | signal | LCDWiki interface definition 6 = DC; picture DC; schematic J1 pin 6 = RS; Galaxycore GC9A01A Rev.1.0, DCX = 0 command, 1 data |
| 7 | CS | signal | LCDWiki interface definition 7 = CS (low level enable); picture CS; schematic J1 pin 7 = CS |
| 8 | BLK | signal | LCDWiki interface definition 8 = BLK; picture, leftmost pad BLK; schematic J1 pin 8 = TFT_BL |

## Specs
Values are quoted as in the cited source; temperatures in °C, the catalog stores kelvin.

| Param | Value | Condition | Source / page |
| --- | --- | --- | --- |
| controller | GC9A01 |  | LCDWiki 1.28inch IPS Module page, Driver IC GC9A01; Galaxycore GC9A01A datasheet |
| resolution | 240 × 240 (round) |  | LCDWiki 1.28inch IPS Module page, Resolution 240*240 (Pixel), active area diameter 32.40 mm |
| size | 1.28 inch (round IPS) |  | LCDWiki 1.28inch IPS Module page, Screen Size 1.28 (inch), Type IPS |
| interface | 4-wire SPI |  | LCDWiki 1.28inch IPS Module page, Module Interface 4-line SPI interface; pin table without MISO |
| colour | RGB 65K colours (IPS) |  | LCDWiki 1.28inch IPS Module page, Display Color RGB 65K color |
| vsupply | min 3.3 V, max 5 V | VCC per the pin table (the parameter table says 3.3 V); 3.3 V regulator on the board | LCDWiki 1.28inch IPS Module page, pin 2 VCC (3.3V/5V) against parameter table VCC power voltage 3.3V; schematic XC6206 |
| ibl | typ 27.6 mA |  | LCDWiki 1.28inch IPS Module page, LED Current 27.6 (mA) |
| pcons | typ 0.14 W |  | LCDWiki 1.28inch IPS Module page, Power Consumption 0.14w |
| top | min -30 °C, max 80 °C |  | LCDWiki 1.28inch IPS Module page, Operating Temperature -30℃~80℃ |

UNVERIFIED: the 8-pin order rests on one maker's documents (LCDWiki/QDtech); boards of other makers with eight pins may differ; the 7-pin order in the notes rests on AZ-Delivery alone; no vendor statement on the logic level of this board was found (the note follows the chip's interface supply range).
