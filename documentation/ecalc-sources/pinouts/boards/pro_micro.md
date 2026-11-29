# pro_micro — SparkFun Pro Micro headers / SparkFun Pro Micro Stiftleisten

Kind: authoritative maker document (SparkFun graphical datasheet, schematic, Eagle design files and board-support code); one vendor document and one community wiki for the statement about clones
Pins: 24; types: power 2; ground 3; signal 1; io 18

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| JP7.12 | D1 | UART TX of Serial1; interrupt INT3 (PD3); silk TXO | UART TX von Serial1; Interrupt INT3 (PD3); Aufdruck TXO | io |
| JP7.11 | D0 | UART RX of Serial1; interrupt INT2 (PD2); silk RXI | UART RX von Serial1; Interrupt INT2 (PD2); Aufdruck RXI | io |
| JP7.10 | GND | Ground | Masse | ground |
| JP7.9 | GND | Ground | Masse | ground |
| JP7.8 | D2 | I2C SDA; interrupt INT1 (PD1) | I2C SDA; Interrupt INT1 (PD1) | io |
| JP7.7 | D3 | PWM (OC0B); I2C SCL; interrupt INT0 (PD0) | PWM (OC0B); I2C SCL; Interrupt INT0 (PD0) | io |
| JP7.6 | D4 | Digital pin; analog input A6 (ADC8) (PD4) | Digitaler Pin; Analogeingang A6 (ADC8) (PD4) | io |
| JP7.5 | D5 | PWM (OC3A) (PC6) | PWM (OC3A) (PC6) | io |
| JP7.4 | D6 | PWM (OC4D); analog input A7 (ADC10) (PD7) | PWM (OC4D); Analogeingang A7 (ADC10) (PD7) | io |
| JP7.3 | D7 | Digital pin; interrupt INT6 (PE6) | Digitaler Pin; Interrupt INT6 (PE6) | io |
| JP7.2 | D8 | Digital pin; analog input A8 (ADC11) (PB4) | Digitaler Pin; Analogeingang A8 (ADC11) (PB4) | io |
| JP7.1 | D9 | PWM (OC1A); analog input A9 (ADC12) (PB5) | PWM (OC1A); Analogeingang A9 (ADC12) (PB5) | io |
| JP6.1 | RAW | Unregulated supply input to the regulator (see notes) | Ungeregelter Versorgungseingang zum Regler (siehe Hinweise) | power |
| JP6.2 | GND | Ground | Masse | ground |
| JP6.3 | RST | Reset; pull low to restart the ATmega32U4 | Reset; low startet den ATmega32U4 neu | signal |
| JP6.4 | VCC | Regulated 5 V or 3.3 V by model; output, or input for a regulated supply | Geregelte 5 V oder 3,3 V je nach Modell; Ausgang oder Eingang für geregelte Versorgung | power |
| JP6.5 | A3 | Analog input ADC4; digital D21; JTAG TCK (PF4) | Analogeingang ADC4; digital D21; JTAG TCK (PF4) | io |
| JP6.6 | A2 | Analog input ADC5; digital D20; JTAG TMS (PF5) | Analogeingang ADC5; digital D20; JTAG TMS (PF5) | io |
| JP6.7 | A1 | Analog input ADC6; digital D19; JTAG TDO (PF6) | Analogeingang ADC6; digital D19; JTAG TDO (PF6) | io |
| JP6.8 | A0 | Analog input ADC7; digital D18; JTAG TDI (PF7) | Analogeingang ADC7; digital D18; JTAG TDI (PF7) | io |
| JP6.9 | D15 | SPI SCK (PB1); silk 15 | SPI SCK (PB1); Aufdruck 15 | io |
| JP6.10 | D14 | SPI CIPO, formerly MISO (PB3); silk 14 | SPI CIPO, früher MISO (PB3); Aufdruck 14 | io |
| JP6.11 | D16 | SPI COPI, formerly MOSI (PB2); silk 16 | SPI COPI, früher MOSI (PB2); Aufdruck 16 | io |
| JP6.12 | D10 | PWM (OC1B); analog input A10 (ADC13) (PB6) | PWM (OC1B); Analogeingang A10 (ADC13) (PB6) | io |

## View
Board from the component side, portrait, Micro-USB socket at the top (`connector: top`). Basis: SparkFun's graphical datasheet (source 1), read as rendered page and as text layer: the board photo shows the "MicroB" socket at the top, the ATmega32U4 in the middle and the silk labels along both edges. Left column top to bottom: TXO, RXI, GND, GND, 2, 3, 4, 5, 6, 7, 8, 9. Right column top to bottom: RAW, GND, RST, VCC, A3, A2, A1, A0, 15, 14, 16, 10.

The Eagle board file (source 4) fixes the same thing by coordinates: JP7 (1X12) at x = 1.27, y = 1.27, rot MR90 and JP6 (1X12) at x = 16.51, y = 29.21, rot MR270, with the solder jumper SJ1 at y = 31.75 next to the USB socket. So JP7 is the left edge with pin 1 at the end away from USB, and JP6 the right edge with pin 1 at the USB end.

## Header numbers
Eagle schematic v13 (source 4, nets read from the XML): JP7.1 … JP7.12 = D9, D8, D7, D6, D5, D4, D3, D2, GND, GND, RXI, TXO; JP6.1 … JP6.12 = RAW, GND, RESET, VCC, A3, A2, A1, A0, SCK, MISO, MOSI, D10. The schematic PDF (source 2) draws the same.

## Sources
1. SparkFun, graphical datasheet "Pro Micro (Dev-12640) 16MHz/5V", https://cdn.sparkfun.com/datasheets/Dev/Arduino/Boards/ProMicro16MHzv1.pdf — the one page, rendered and its text layer read: both columns with Arduino name, port, ADC, PWM, serial, interrupt and misc columns; boxes "Power: RAW: 6V-16V, VCC: 5V at 500mA", "Maximum current per pin: 40mA, Recommended current per pin: 20mA", "J1 Connects VCC to USB (bypasses regulator)", "Use Serial for the USB connection, Use Serial1 for the hardware serial connection". Accessed 2026-11-29
2. SparkFun, schematic "Pro_Micro", REV v13, date 7/7/15, https://cdn.sparkfun.com/datasheets/Dev/Arduino/Boards/Pro_Micro_v13b.pdf — JP6, JP7, U2 MIC5219 ("VCC = 5V or 3.3V Output, Max Voltage Input: 16VDC, Max Current Output: 500mA"), SJ1 ("Closed for 5V Board, Open for 3.3V Board"), F1 500 mA, the LEDs on PB0 (D17/RX LED) and PD5 (TX LED). Rendered page read. Accessed 2026-11-29
3. SparkFun, Pro_Micro repository, README.md and Documentation/ProMicro.csv, https://github.com/sparkfun/Pro_Micro — the three products (DEV-12587 3.3 V/8 MHz, DEV-12640 5 V/16 MHz, DEV-15795 Qwiic Pro Micro USB-C) and the pin table behind the graphical datasheet (same rows as source 1; it prints "RAW: 5V-16V"). Accessed 2026-11-29
4. SparkFun, Eagle files Hardware/v13/SparkFun_Pro_Micro.sch and .brd, and Hardware/v20/SparkFun_Pro_Micro.sch and .brd (Qwiic Pro Micro USB-C), same repository — nets of JP6/JP7 (v13) and J3/J4 (v20) and the element positions, read from the XML. v20: J3.1 … J3.12 = D9 … TXO at x = 1.27, y = 1.27; J4.1 … J4.12 = RAW … D10 at x = 16.51, y = 29.21; USB-C socket J5 at y = 26.67; text "Max Voltage Input: 6VDC, Max Current Output: 600mA". Accessed 2026-11-29
5. SparkFun, Arduino_Boards, sparkfun/avr/variants/promicro/pins_arduino.h, https://raw.githubusercontent.com/sparkfun/Arduino_Boards/main/sparkfun/avr/variants/promicro/pins_arduino.h — SDA 2, SCL 3, SS 17, MOSI 16, MISO 14, SCK 15, LED_BUILTIN_RX 17, LED_BUILTIN_TX 30, the port table (D0 PD2 … D10 PB6, A0 PF7 … A3 PF4), timers on 3, 5, 6, 9, 10, digitalPinToInterrupt (0→2, 1→3, 2→1, 3→0, 7→4), analog channels. Accessed 2026-11-29
6. AZ-Delivery, "Pro Micro datasheet — ATmega32U4 with USB Type-C", https://cdn.shopify.com/s/files/1/1509/1638/files/Pro_Micro_ATmega34u4_datasheet.pdf — page 3 (RAW input 6V - 12V, 40 mA per pin), page 4 pinout figure of a USB-C clone: left TXO, RXI, GND, GND, 2 … 9, right RAW, GND, RST, VCC, A3, A2, A1, A0, 15, 14, 16, 10. Accessed 2026-11-29
7. Deskthority wiki, "Arduino Pro Micro", https://deskthority.net/wiki/Arduino_Pro_Micro — read through the fetch tool's summary only: clones without regulator and diode, and "Pro Micro clones with USB-C have been spotted where the PB1 and PB3 pins have been swapped". Accessed 2026-11-29

Not reachable: SparkFun's "Pro Micro & Fio V3 Hookup Guide" (learn.sparkfun.com answers 403 to the fetch tool; the DigiKey copy answers 410) and the 3.3 V graphical datasheet at the old CDN path (403).

## Cross-check
- Order of the pins: sources 1, 2 and 4 agree on all 24 positions; the USB-C version (source 4, v20) and the AZ-Delivery clone (source 6) show the same order.
- Port pins and functions: source 1 and source 5 agree on every pin (D0 PD2 … D10 PB6, 14 PB3 MISO, 15 PB1 SCK, 16 PB2 MOSI, A0 PF7 … A3 PF4).
- AZ-Delivery's figure labels 14 as PB2 and 16 as PB3 and pin 4 as "D/A4"; SparkFun's documents and code say 14 = PB3 (MISO), 16 = PB2 (MOSI) and D4 = A6. SparkFun was followed; the vendor figure is used only for the order of the labels.
- RAW: 6–16 V (source 1), "5V-16V" (CSV, source 3), 16 VDC maximum (source 2), 6–12 V (source 6). The notes give SparkFun's range and advise 12 V.
- SJ1/J1: the graphical datasheet calls it J1 ("connects VCC to USB, bypasses regulator"), the schematic SJ1 with the value "Closed for 5V Board" and the text "Open for 3.3V Board". The notes state only what follows for wiring: open on a 3.3 V board.

## Choices
- Shape `board`, `connector: top`; left JP7.12 down to JP7.1, right JP6.1 down to JP6.12. Header names from SparkFun's schematic, as on `arduino_pro_mini` (same maker, same names for the two edge rows).
- Names: Arduino pin names (`D1`, `D0`, `D2` …, `D14` to `D16`, `A0` to `A3`); the silk labels (TXO, RXI, bare numbers) are named in `function` or in the doc.
- Interrupts are given as the chip's INT numbers (INT0 to INT3, INT6), as on `arduino_micro`; Arduino's attachInterrupt numbers differ (pin 7 is interrupt 4).
- PWM: the five pins with a timer in pins_arduino.h (3, 5, 6, 9, 10), the same five the graphical datasheet marks.
- Types: RAW and VCC `power`, RST `signal`, everything else on the two rows `io`.
- One item for both models: the layout is identical; the notes carry the level warning.
- Clones: only the order of the labels is claimed, on the strength of sources 4 and 6. The report of swapped SPI pins on some USB-C clones (source 7) is not in the catalog: it rests on one community wiki, and that page was read only through the fetch tool's summary, which does not count as read. The sentence was removed from the notes on 2026-11-29 and is kept here as unverified.
- Not covered: the Fio v3, the Qwiic connector and the castellated pads of the USB-C version.

## Spot-check
| Pin | Value | Where |
| --- | --- | --- |
| JP7.12 | D1, TXO, PD3 | Eagle v13 net JP7 pin 12 = TXO; graphical datasheet top left "TXO D1 PD3 TX1 INT3" |
| JP7.1 | D9, PB5 | Eagle v13 net JP7 pin 1 = D9; graphical datasheet bottom left "9 D9/A9 PB5" |
| JP6.1 | RAW | Eagle v13 net JP6 pin 1 = RAW; graphical datasheet top right |
| JP6.4 | VCC | Eagle v13 net JP6 pin 4 = VCC; graphical datasheet fourth on the right |
| JP6.10 | D14, MISO, PB3 | Eagle v13 net JP6 pin 10 = MISO; graphical datasheet "14 D14 PB3 MISO"; pins_arduino.h MISO = 14 |
| JP6.12 | D10, PB6 | Eagle v13 net JP6 pin 12 = D10; graphical datasheet bottom right "10 D10/A10 PB6" |
| JP7.7 | D3, SCL, PD0 | graphical datasheet "3 D3 PD0 SCL 8-bit INT0 OC0B"; pins_arduino.h SCL = 3, TIMER0B |

UNVERIFIED: SparkFun's hookup guide and the 3.3 V graphical datasheet were not read, so the RAW range of the 3.3 V model rests on the schematic's 16 V maximum alone; the factory state of the jumper J1 is not stated; the swapped SPI pins (PB1 and PB3) on some USB-C clones rest on one community wiki that was read only as a fetch summary, so the catalog does not state them.
