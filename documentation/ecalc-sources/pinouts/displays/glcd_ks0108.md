# glcd_ks0108 — KS0108 LCD 128×64 (20-pin) / KS0108 LCD 128×64 (20-polig)

Kind: maker documents of two module makers (Newhaven Display NHD-12864AZ-FL-GBW for type A, Xiamen Ocular GDM12864H for type B), one per pin order, plus the controller maker's datasheet (Samsung KS0108B) for the chip select polarity and the Arduino GLCD library's panel table as a second source for both orders
Pins (vss_first): 20; types: power 3, ground 2, signal 7, data 8
Pins (vdd_first): 20; types: power 3, ground 2, signal 7, data 8

## Pins

Variant `vss_first` (Type A: VSS, VDD, V0 first (Newhaven)):

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | VSS | Ground | Masse | ground |
| 2 | VDD | Logic supply, +5.0 V | Logikversorgung, +5,0 V | power |
| 3 | V0 | LCD drive (contrast) voltage from a potentiometer; Newhaven: V0 about -3.7 V, VDD - V0 about 8.7 V | LCD-Ansteuerspannung (Kontrast) von einem Potentiometer; Newhaven: V0 etwa -3,7 V, VDD - V0 etwa 8,7 V | signal |
| 4 | RS | Register select (D/I): high = data, low = instruction | Registerauswahl (D/I): high = Daten, low = Befehl | signal |
| 5 | R/W | Read/write: high = read, low = write | Lesen/Schreiben: high = Lesen, low = Schreiben | signal |
| 6 | E | Enable, falling-edge triggered | Enable, mit fallender Flanke ausgelöst | signal |
| 7 | DB0 | Data bus bit 0 (8-bit bidirectional bus) | Datenbus Bit 0 (bidirektionaler 8-Bit-Bus) | data |
| 8 | DB1 | Data bus bit 1 (8-bit bidirectional bus) | Datenbus Bit 1 (bidirektionaler 8-Bit-Bus) | data |
| 9 | DB2 | Data bus bit 2 (8-bit bidirectional bus) | Datenbus Bit 2 (bidirektionaler 8-Bit-Bus) | data |
| 10 | DB3 | Data bus bit 3 (8-bit bidirectional bus) | Datenbus Bit 3 (bidirektionaler 8-Bit-Bus) | data |
| 11 | DB4 | Data bus bit 4 (8-bit bidirectional bus) | Datenbus Bit 4 (bidirektionaler 8-Bit-Bus) | data |
| 12 | DB5 | Data bus bit 5 (8-bit bidirectional bus) | Datenbus Bit 5 (bidirektionaler 8-Bit-Bus) | data |
| 13 | DB6 | Data bus bit 6 (8-bit bidirectional bus) | Datenbus Bit 6 (bidirektionaler 8-Bit-Bus) | data |
| 14 | DB7 | Data bus bit 7 (8-bit bidirectional bus) | Datenbus Bit 7 (bidirektionaler 8-Bit-Bus) | data |
| 15 | CS1 | Chip select of IC1 (left half): CS1 high and CS2 low select IC1 (Newhaven) | Chip-Select von IC1 (linke Hälfte): CS1 high und CS2 low wählen IC1 (Newhaven) | signal |
| 16 | CS2 | Chip select of IC2 (right half): CS1 low and CS2 high select IC2 (Newhaven) | Chip-Select von IC2 (rechte Hälfte): CS1 low und CS2 high wählen IC2 (Newhaven) | signal |
| 17 | RST | Reset, active low | Reset, aktiv low | signal |
| 18 | VEE | Negative voltage output of the on-board generator (-5.0 V on the Newhaven module); the other end of the contrast potentiometer | Negative Ausgangsspannung des Generators auf der Platine (-5,0 V beim Newhaven-Modul); das andere Ende des Kontrast-Potentiometers | power |
| 19 | LED+ | Backlight anode, +5.0 V through an on-board resistor (Newhaven) | Anode der Hintergrundbeleuchtung, +5,0 V über einen Widerstand auf der Platine (Newhaven) | power |
| 20 | LED- | Backlight cathode, ground | Kathode der Hintergrundbeleuchtung, Masse | ground |

Variant `vdd_first` (Type B: VDD, VSS, V0 first (Xiamen Ocular)):

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | VDD | Logic and LCD supply, +5.0 V | Logik- und LCD-Versorgung, +5,0 V | power |
| 2 | VSS | Ground | Masse | ground |
| 3 | V0 | LCD drive (contrast) voltage, variable (VDD - V0 about 9.5 V typical) | LCD-Ansteuerspannung (Kontrast), einstellbar (VDD - V0 typisch etwa 9,5 V) | signal |
| 4 | DB0 | Data bus bit 0 | Datenbus Bit 0 | data |
| 5 | DB1 | Data bus bit 1 | Datenbus Bit 1 | data |
| 6 | DB2 | Data bus bit 2 | Datenbus Bit 2 | data |
| 7 | DB3 | Data bus bit 3 | Datenbus Bit 3 | data |
| 8 | DB4 | Data bus bit 4 | Datenbus Bit 4 | data |
| 9 | DB5 | Data bus bit 5 | Datenbus Bit 5 | data |
| 10 | DB6 | Data bus bit 6 | Datenbus Bit 6 | data |
| 11 | DB7 | Data bus bit 7 | Datenbus Bit 7 | data |
| 12 | CS2 | Chip select of IC2 (right half), active low (Xiamen Ocular) | Chip-Select von IC2 (rechte Hälfte), aktiv low (Xiamen Ocular) | signal |
| 13 | CS1 | Chip select of IC1 (left half), active low (Xiamen Ocular) | Chip-Select von IC1 (linke Hälfte), aktiv low (Xiamen Ocular) | signal |
| 14 | RST | Reset (/RES), active low | Reset (/RES), aktiv low | signal |
| 15 | R/W | Read/write: high = read, low = write | Lesen/Schreiben: high = Lesen, low = Schreiben | signal |
| 16 | D/I | Data/instruction (RS): high = data, low = instruction | Daten/Befehl (RS): high = Daten, low = Befehl | signal |
| 17 | E | Enable | Enable | signal |
| 18 | VEE | LCD supply voltage, variable (negative voltage from the potentiometer circuit) | LCD-Versorgungsspannung, einstellbar (negative Spannung aus der Potentiometer-Schaltung) | power |
| 19 | A | Backlight anode, 4.2 V (Xiamen Ocular) | Anode der Hintergrundbeleuchtung, 4,2 V (Xiamen Ocular) | power |
| 20 | K | Backlight cathode, 0 V | Kathode der Hintergrundbeleuchtung, 0 V | ground |

## View
Written for the module seen from the front with the header along the bottom edge, one row of 20 drawn from pin 20 (left) to pin 1 (right). `drawn: plug`; the mirror image is the back. Basis: Newhaven NHD-12864AZ-FL-GBW page 3 mechanical drawing (front view, "20 ... 1" along the bottom edge, 1 at the right end) and the pin assignment table beside it; Crystalfontz CFAG12864S (item lcd12864_st7920) draws the same way. Xiamen Ocular GDM12864H page 3 mechanical diagram shows the header at the bottom edge with the square pad (pin 1) at the LEFT end and "20" at the right end (rendered at 300 dpi and read); the drawn row therefore matches Newhaven and mirrors the Ocular module, which the view caption says.

## Sources
1. Newhaven Display International, "NHD-12864AZ-FL-GBW Graphic Liquid Crystal Display Module", document revision 5 of 8/25/17: https://newhavendisplay.com/content/specs/NHD-12864AZ-FL-GBW.pdf — page 2 (128x64 pixels, built-in NT7108C controller, +5.0 V), page 3 (mechanical drawing, pin assignment 1 VSS ... 20 LED-, "20 ... 1" along the bottom edge), page 4 (pin description: 3 V0 approx. -3.7 V, 15 and 16 chip selection CS1=H, CS2=L select IC1 (left side), 18 VEE negative voltage output -5.0 V, 19 LED+ +5.0 V via on-board resistor), page 5 (electrical characteristics: VDD 4.7 / 5.0 / 5.5 V, IDD 1.0 / 3.0 / 5.0 mA, VDD-V0 8.4 / 8.7 / 9.0 V, VIH 0.7 VDD, backlight 4.8 / 5.0 / 5.2 V and 100 / 150 / 180 mA, operating temperature -20 to +70 °C). Pages rendered and read. Accessed 2026-12-03.
2. Xiamen Ocular Optics, "GDM12864H LCM (Liquid Crystal Display Module) User's Guide" (copy hosted by SparkFun): https://www.sparkfun.com/datasheets/LCD/GDM12864H.pdf — page 3 (absolute maximum ratings, mechanical diagram with the header at the bottom edge, interface pin connections 1 Vdd 5.0 V, 2 Vss, 3 V0, 4~11 DB0~DB7, 12 CS2, 13 CS1, 14 /RES, 15 R/W, 16 D/I, 17 E, 18 VEE, 19 A 4.2 V, 20 K; chip selects at level "L"), page 4 (Vdd-Vss 4.75 / 5.0 / 5.25 V, Vdd-V0 9.5 V typ, Idd 2.5 mA, Iee 1.0 mA, VIH 0.7 Vdd; KS0107B absolute maximum ratings), page 5 (KS0107B DC characteristics). Pages rendered and read. Accessed 2026-12-03.
3. Samsung Electronics, "KS0108B 64CH segment driver for dot matrix LCD" (copy hosted by SparkFun): https://www.sparkfun.com/datasheets/LCD/ks0108b.pdf — page 1 (features: 512 byte display RAM, +5 V ±10 %, LCD driving voltage 8 to 17 V), page 4 (the terminals have to be CS1B=L, CS2B=L and CS3=H). Text layer read. Accessed 2026-12-03.
4. Arduino playground, "GLCD library for KS0108": https://playground.arduino.cc/Code/GLCDks0108/ — table "Connections for common GLCD panels" (pinout A: 1 +5V, 2 GND, 3 Vo, 4-11 D0-D7, 12 CSEL1, 13 CSEL2, 14 Reset, 15 R_W, 16 D_I, 17 EN, 18 Vee, 19 and 20 backlight; pinout B: 1 GND, 2 +5V, 3 Vo, 4 D_I, 5 R_W, 6 EN, 7-14 D0-D7, 15 CSEL1, 16 CSEL2, 17 Reset, 18 Vee; pinout D for 192 x 64 panels; list of tested panels per pinout; note that Crystalfontz CFAG12864B needs CSEL1 and CSEL2 swapped). Page text read. Accessed 2026-12-03.

## Cross-check
- Type A (VSS first): Newhaven NHD-12864AZ-FL-GBW and the Arduino GLCD table's pinout B agree pin for pin (the library lists Lumex LCM-S12864GSF, AZ Displays AGM1264F, Futurlec BLUE128X64LCD, Adafruit GLCD and others in it).
- Type B (VDD first): Xiamen Ocular GDM12864H and the Arduino GLCD table's pinout A agree (Sparkfun LCD-00710CM, Hantronix HDM64GS12L-4, Crystalfontz CFAG12864B and others). Names: the library calls the select lines CSEL1/CSEL2 in the pin order 12, 13; Xiamen Ocular names pin 12 CS2 and pin 13 CS1. The two disagree on which name belongs to which pin, and the library notes swapped CS lines on some panels, so the YAML follows the maker's names and the notes say to swap CS1 and CS2 if the halves are exchanged.
- Chip select polarity: Newhaven (NT7108C, active high CS1/CS2 with CS1=H, CS2=L selecting IC1) against Xiamen Ocular (level L) and Samsung (CS1B and CS2B active low, CS3 high). The notes state both.
- Pin 1 position: opposite on the two makers' drawings (see View).

## Choices
- Two variants with the same pin numbers 1 to 20, `rows` with one row of 20, `outline: rect`, `contact: square`, `drawn: plug`; the variant ids `vss_first` and `vdd_first` and the names "Type A" / "Type B" follow the brief; the Arduino library calls them pinout B and A.
- VEE is `power` (an output of the on-board generator on the Newhaven module, an input on others); V0, RS, R/W, E, CS1, CS2 and RST are `signal`; DB0 to DB7 `data`; LED+/A `power`, LED-/K `ground`.
- The third pin order of the Arduino table (pinout D, 192 x 64 panels, CS1 and CS2 at pins 1 and 2) is not modelled; it is mentioned in the notes. Pinout C of the table equals pinout B with CS1 and CS2 swapped and is covered by the notes.
- Specs per variant from the datasheet of that maker only (Newhaven for type A, Xiamen Ocular for type B), so a spec never mixes two modules.

## Specs
Values are quoted as in the maker document; temperatures in °C, the catalog stores kelvin.

| Param | Value | Condition | Page / table |
| --- | --- | --- | --- |
| controller | KS0108B or compatible |  | Newhaven NHD-12864AZ-FL-GBW page 2 (Built-in NT7108C controller) and page 5 (Controller Information); Xiamen Ocular GDM12864H page 2 and 5 (KS0107B, KS0108B) |
| resolution | 128 × 64 |  | Newhaven NHD-12864AZ-FL-GBW page 2, 128x64 pixels; Xiamen Ocular GDM12864H, mechanical diagram |
| interface | Parallel, 8-bit |  | Newhaven NHD-12864AZ-FL-GBW page 4, pin description (8-bit-directional data bus); Xiamen Ocular GDM12864H page 3, interface pin connections |
| vss_first: vsupply | min 4.7 V, typ 5 V, max 5.5 V | logic supply VDD | Newhaven NHD-12864AZ-FL-GBW page 5, Electrical Characteristics, Supply Voltage VDD |
| vss_first: icc | min 1 mA, typ 3 mA, max 5 mA | VDD = 5.0 V, 25 °C | Newhaven NHD-12864AZ-FL-GBW page 5, Supply Current IDD |
| vss_first: ibl | min 100 mA, typ 150 mA, max 180 mA | VLED = 5.0 V, resistor on the board | Newhaven NHD-12864AZ-FL-GBW page 5, Backlight Supply Current ILED |
| vss_first: top | min -20 °C, max 70 °C | operating temperature range (listed as absolute maximum) | Newhaven NHD-12864AZ-FL-GBW page 5, Operating Temperature Range TOP |
| vdd_first: vsupply | min 4.75 V, typ 5 V, max 5.25 V | logic supply Vdd - Vss | Xiamen Ocular GDM12864H page 4, Electrical characteristics, supply voltage for logic |
| vdd_first: icc | typ 2.5 mA | logic supply current Idd | Xiamen Ocular GDM12864H page 4, Electrical characteristics, supply current for logic |
| vdd_first: top | min -20 °C, max 70 °C | operating temperature range | Xiamen Ocular GDM12864H page 3, Absolute maximum ratings, T0p |

## Spot-check
| Variant | No. | Name | Type | Reference |
| --- | --- | --- | --- | --- |
| vss_first | 1 | VSS | ground | Newhaven NHD-12864AZ-FL-GBW page 3 drawing and page 4, 1 = VSS Ground |
| vss_first | 4 | RS | signal | Newhaven page 4, 4 = RS Register Select (1 = Data, 0 = Instruction) |
| vss_first | 7 | DB0 | data | Newhaven page 4, 7-14 = DB0-DB7 |
| vss_first | 15 | CS1 | signal | Newhaven page 4, 15 = CS1B chip selection IC1 (left side) |
| vss_first | 18 | VEE | power | Newhaven page 4, 18 = VEE negative voltage output (-5.0 V) |
| vss_first | 20 | LED- | ground | Newhaven page 4, 20 = LED- backlight cathode (ground) |
| vdd_first | 1 | VDD | power | Xiamen Ocular GDM12864H page 3, 1 = Vdd 5.0 V supply voltage for logic and LCD (+) |
| vdd_first | 2 | VSS | ground | Xiamen Ocular page 3, 2 = Vss 0 V ground |
| vdd_first | 4 | DB0 | data | Xiamen Ocular page 3, 4~11 = DB0~DB7 |
| vdd_first | 13 | CS1 | signal | Xiamen Ocular page 3, 13 = CS1 chip select for IC1 |
| vdd_first | 16 | D/I | signal | Xiamen Ocular page 3, 16 = D/I (H data, L instruction code) |
| vdd_first | 20 | K | ground | Xiamen Ocular page 3, 20 = K 0 V backlight |

UNVERIFIED: the position of pin 1 on modules of other makers (two makers read, opposite); which half CS1 selects on type B modules (Xiamen Ocular names pin 13 CS1 for IC1; the library's table suggests the opposite for some panels); the backlight current of the Xiamen Ocular module (not stated); whether the third pin order and the CS-swapped pinout C exist as separate maker documents (only the library table was read).
