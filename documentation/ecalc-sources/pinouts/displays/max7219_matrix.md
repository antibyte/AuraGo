# max7219_matrix — MAX7219 8x8 LED matrix module (5-pin input and 5-pin output header) / MAX7219-LED-Matrixmodul 8x8 (5-polige Eingangs- und 5-polige Ausgangs-Stiftleiste)

Kind: cross-checked reproductions (Last Minute Engineers figure, AZ-Delivery datasheet figure, SunFounder photo and text, Handson Technology user guide) plus the chip maker's datasheet (Maxim MAX7219/MAX7221) for the signals and levels; no document of the original board maker exists
Pins: 10; types: power 2, ground 2, signal 2, data 4

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| IN.VCC | VCC | Supply, 5 V (MAX7219: 4.0 to 5.5 V) | Versorgung, 5 V (MAX7219: 4,0 bis 5,5 V) | power |
| IN.GND | GND | Ground | Masse | ground |
| IN.DIN | DIN | Serial data input, taken on the rising edge of CLK | Serieller Dateneingang, Übernahme mit steigender CLK-Flanke | data |
| IN.CS | CS | Load input (LOAD of the MAX7219): the rising edge latches the last 16 bits | Übernahme-Eingang (LOAD des MAX7219): die steigende Flanke übernimmt die letzten 16 Bit | signal |
| IN.CLK | CLK | Serial clock input, 10 MHz maximum | Serieller Takteingang, höchstens 10 MHz | data |
| OUT.VCC | VCC | Supply, passed on to the next module | Versorgung, weiter zum nächsten Modul | power |
| OUT.GND | GND | Ground | Masse | ground |
| OUT.DOUT | DOUT | Serial data output, to DIN of the next module | Serieller Datenausgang, an DIN des nächsten Moduls | data |
| OUT.CS | CS | Load signal, passed on to the next module | Übernahme-Signal, weiter zum nächsten Modul | signal |
| OUT.CLK | CLK | Serial clock, passed on to the next module | Serieller Takt, weiter zum nächsten Modul | data |

The board prints names and no numbers. The pin "numbers" are the printed names with the header as prefix: IN. for the input header, OUT. for the output header. Last Minute Engineers numbers the same pins 1 to 5 (input, from VCC) and 6 to 10 (output, from VCC).

## View
Written for the module seen from above with the LED matrix facing you and the input header at the left edge: from top to bottom VCC, GND, DIN, CS, CLK. The output header is at the right edge: from top to bottom VCC, GND, DOUT, CS, CLK. Shape `board` with `connector: none` (two headers on opposite edges); its view is the component side, which is the LED side here.

Basis:
- Last Minute Engineers, figure "MAX7219 Module Pinout": top view of the green board (MAX7219 at the left of the matrix), input pins 1 to 5 at the left labelled VCC, GND, DIN, CS, CLK from the top, output pins 6 to 10 at the right labelled VCC, GND, DOUT, CS, CLK from the top; a second drawing in the same figure shows the FC-16 type with the same two columns.
- AZ-Delivery datasheet, page 4 "Pinout": the same top view of the green board, "Input pins" at the left (VCC, GND, DIN, CS, CLK from the top) and "Output pins" at the right (VCC, GND, DOUT, CS, CLK from the top).
- SunFounder photo of the module: the same view, silkscreen VCC, GND, DIN, CS, CLK from top to bottom at the left header; the text says "left side is input port, the right side is output port".

## Sources
1. Last Minute Engineers, "Interfacing MAX7219 LED Dot Matrix Display with Arduino": https://lastminuteengineers.com/max7219-dot-matrix-arduino-tutorial/ — pinout text (input connector VCC, GND, DIN, CS, CLK; output connector VCC, GND, DOUT, LOAD, CLK), the two board types (generic, FC-16), advice on a separate supply, and the figure https://lastminuteengineers.com/wp-content/uploads/arduino/MAX7219-Dot-Matrix-LED-Display-Module-Pinout.png (image read). Accessed 2026-11-29.
2. AZ-Delivery, "8x8 1-Dot Matrix MCU LED Anzeigemodul, Datenblatt" (no date): https://cdn.shopify.com/s/files/1/1509/1638/files/64er_LED_Matrix_Datenblatt_AZ-Delivery_GmbH.pdf — page 2 (operating voltage +3.3V to +5V DC, 10MHz SPI interface, drives common-cathode LED screens), page 4 (pinout figure with input and output pins; rendered and read), page 5 (chaining: VCC > VCC, GND > GND, DOUT > DIN, CS > CS, CLK > CLK). Accessed 2026-11-29.
3. SunFounder, Vincent Kit documentation, "LED Matrix Module": https://docs.sunfounder.com/projects/vincent-kit/en/latest/components/component_dot_matrix_module.html — "left side is input port, the right side is output port", pins VCC, GND, DIN, CS, CLK, "the module operating voltage is 5V"; photo https://docs.sunfounder.com/projects/vincent-kit/en/latest/_images/max7219_module.jpg (image read). Accessed 2026-11-29.
4. Handson Technology, "User Guide: MAX7219 8x8 Dot Matrix Display Module", SKU DSP1172 (no date): http://www.handsontec.com/dataspecs/display/MAX7219-8x8.pdf — brief data (3-wire serial interface, operating voltage 4.5 ~ 5V), connecting table (VCC, GND, DIN, CS, CLK), figure "MAX7219 Module Matrix Connection" (page 2, rendered and read). Accessed 2026-11-29.
5. Maxim Integrated Products, "MAX7219/MAX7221 Serially Interfaced, 8-Digit LED Display Drivers", 19-4452; Rev 4; 7/03, copy hosted by SparkFun: https://cdn.sparkfun.com/assets/3/e/c/b/d/COM-09622-MAX7219-MAX7221.pdf — electrical characteristics (operating supply voltage 4.0 to 5.5 V; logic high input voltage 3.5 V minimum, logic low 0.8 V maximum), pin description (DIN loaded on CLK's rising edge; LOAD: "The last 16 bits of serial data are latched on LOAD's rising edge"; CLK 10MHz maximum rate; DOUT: "The data into DIN is valid at DOUT 16.5 clock cycles later"). Text layer read. Accessed 2026-11-29.

## Cross-check
- Input header VCC, GND, DIN, CS, CLK: the figure of Last Minute Engineers, the SunFounder photo and the Handson table agree.
- Output header VCC, GND, DOUT, CS, CLK: the figures of Last Minute Engineers and AZ-Delivery agree (the text of Last Minute Engineers calls the fourth pin LOAD, the name of the chip pin); SunFounder confirms that the right side is the output. On the SunFounder photo the output silkscreen is hidden under the matrix.
- FC-16: one source (Last Minute Engineers); the notes attribute it.
- Supply: Maxim 4.0 to 5.5 V, Handson 4.5 to 5 V, SunFounder 5 V. AZ-Delivery states +3.3V to +5V; 3.3 V is below Maxim's minimum of 4.0 V, so the item follows Maxim.

## Choices
- Shape `board` with the two headers on the `left` and `right` lists; pin "numbers" are the printed names with the prefixes IN. and OUT.
- CS is `signal` (a latch strobe; on the MAX7219 it is LOAD, not a true chip select), DIN, DOUT and CLK are `data`.
- "VCC, GND, CS and CLK are the same nets on both headers" follows from the chaining described by all three vendor sources; no board schematic was read.
- No current figure is given: Maxim sets the segment current with a resistor that differs between boards.
- Not covered: MAX7219 modules for 8-digit 7-segment displays, 4-in-1 FC-16 strips as a whole, boards of Adafruit or SparkFun.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| IN.VCC | VCC | power | Last Minute Engineers pinout figure, input pin 1 = VCC (top of the left header); SunFounder photo, top pin of the left header VCC |
| IN.DIN | DIN | data | Last Minute Engineers figure, input pin 3 = DIN; SunFounder photo, third pin DIN; Maxim MAX7219 pin description, DIN serial-data input |
| IN.CS | CS | signal | Last Minute Engineers figure, input pin 4 = CS; SunFounder photo, fourth pin CS; Maxim: LOAD, data latched on the rising edge |
| IN.CLK | CLK | data | Last Minute Engineers figure, input pin 5 = CLK; SunFounder photo, bottom pin CLK; Maxim: CLK serial-clock input, 10MHz maximum |
| OUT.DOUT | DOUT | data | Last Minute Engineers figure, output pin 8 = DOUT (third pin of the right header); AZ-Delivery datasheet page 4, third output pin DOUT; Maxim: DOUT serial-data output for daisy-chaining |
| OUT.GND | GND | ground | Last Minute Engineers figure, output pin 7 = GND (second pin of the right header); AZ-Delivery datasheet page 4, second output pin GND |

## Specs
Values are quoted as in the cited source; temperatures in °C, the catalog stores kelvin.

| Param | Value | Condition | Source / page |
| --- | --- | --- | --- |
| controller | MAX7219 |  | Last Minute Engineers MAX7219 tutorial; Maxim MAX7219/MAX7221 19-4452 Rev 4 |
| resolution | 8 × 8 LEDs |  | Last Minute Engineers MAX7219 tutorial, 8x8 LED matrix module |
| interface | 3-wire serial (DIN, CLK, CS) |  | Handson DSP1172 page 1, 3-wire serial interface; AZ-Delivery datasheet page 5, chaining |
| vsupply | min 4.5 V, max 5 V | module (Handson DSP1172; AZ-Delivery states 3.3 to 5 V) | Handson DSP1172 page 1, operating voltage 4.5 ~ 5V; AZ-Delivery datasheet page 2, +3.3V to +5V |
| vsupply | min 4 V, max 5.5 V | MAX7219 chip, V+ | Maxim MAX7219/MAX7221 19-4452 Rev 4 page 2, Operating Supply Voltage 4.0 / 5.5 V |
| vih | min 3.5 V | MAX7219 chip, V+ = 5 V ±10 % | Maxim MAX7219/MAX7221 19-4452 Rev 4 page 3, Logic High Input Voltage 3.5 V min |
| icc | max 330 mA | MAX7219 chip, all segments and DP on, ISEG = -40 mA, 8 digits scanned | Maxim MAX7219/MAX7221 19-4452 Rev 4 page 2, Operating Supply Current I+ 330 mA max |
| fmax | max 10 MHz | clock CLK | Maxim MAX7219/MAX7221 19-4452 Rev 4, pin description CLK, 10MHz maximum rate; AZ-Delivery datasheet page 2, 10 MHz |
| top | min 0 °C, max 70 °C | MAX7219C chip grade | Maxim MAX7219/MAX7221 19-4452 Rev 4 page 2, Operating Temperature Ranges |
| top | min -40 °C, max 85 °C | MAX7219E chip grade | Maxim MAX7219/MAX7221 19-4452 Rev 4 page 2, Operating Temperature Ranges |

UNVERIFIED: the FC-16 board rests on a single source (Last Minute Engineers); no schematic of either board was read, and clones may differ.
