# attiny84 — ATtiny24A / 44A / 84A microcontroller (DIP-14) / ATtiny24A / 44A / 84A Mikrocontroller (DIP-14)

Kind: authoritative maker document (Atmel datasheet, served by Microchip, which bought Atmel). Part: ATtiny24A/44A/84A in the 14-pin PDIP; the 14-pin SOIC shares the drawing.
Pins: 14; types: power 1, ground 1, signal 1, io 11

## Pins
Names follow the `attiny85` item: the name is the port bit, the reset pin is named `PB3/RESET` like `PB5/RESET` there. PB0 and PB1 are `io` as PB3/PB4 of `attiny85`. Overbars of the original (RESET) are dropped; the function text says active low.

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | `VCC` | Supply, 1.8 V to 5.5 V | Versorgung, 1,8 V bis 5,5 V | power |
| 2 | `PB0` | Port B bit 0; XTAL1 (crystal input), CLKI (external clock input), PCINT8 | Port B Bit 0; XTAL1 (Quarzeingang), CLKI (Eingang für externen Takt), PCINT8 | io |
| 3 | `PB1` | Port B bit 1; XTAL2 (crystal output), PCINT9 | Port B Bit 1; XTAL2 (Quarzausgang), PCINT9 | io |
| 4 | `PB3/RESET` | Reset input, active low; dW (debugWIRE), PCINT11 | Reset-Eingang, aktiv low; dW (debugWIRE), PCINT11 | signal |
| 5 | `PB2` | Port B bit 2; INT0, OC0A (timer 0 PWM output), CKOUT (system clock output), PCINT10 | Port B Bit 2; INT0, OC0A (PWM-Ausgang Timer 0), CKOUT (Systemtaktausgang), PCINT10 | io |
| 6 | `PA7` | Port A bit 7; ADC7, OC0B (timer 0 PWM output), ICP1 (timer 1 input capture), PCINT7 | Port A Bit 7; ADC7, OC0B (PWM-Ausgang Timer 0), ICP1 (Input Capture Timer 1), PCINT7 | io |
| 7 | `PA6` | Port A bit 6; MOSI (SPI and ISP), DI, SDA (USI two-wire), ADC6, OC1A (timer 1 PWM output), PCINT6 | Port A Bit 6; MOSI (SPI und ISP), DI, SDA (USI-Zweidraht), ADC6, OC1A (PWM-Ausgang Timer 1), PCINT6 | io |
| 8 | `PA5` | Port A bit 5; MISO (SPI and ISP), DO, ADC5, OC1B (timer 1 PWM output), PCINT5 | Port A Bit 5; MISO (SPI und ISP), DO, ADC5, OC1B (PWM-Ausgang Timer 1), PCINT5 | io |
| 9 | `PA4` | Port A bit 4; SCK (ISP), USCK, SCL (USI two-wire), ADC4, T1, PCINT4 | Port A Bit 4; SCK (ISP), USCK, SCL (USI-Zweidraht), ADC4, T1, PCINT4 | io |
| 10 | `PA3` | Port A bit 3; ADC3, T0, PCINT3 | Port A Bit 3; ADC3, T0, PCINT3 | io |
| 11 | `PA2` | Port A bit 2; ADC2, AIN1 (comparator negative input), PCINT2 | Port A Bit 2; ADC2, AIN1 (Komparator, negativer Eingang), PCINT2 | io |
| 12 | `PA1` | Port A bit 1; ADC1, AIN0 (comparator positive input), PCINT1 | Port A Bit 1; ADC1, AIN0 (Komparator, positiver Eingang), PCINT1 | io |
| 13 | `PA0` | Port A bit 0; ADC0, AREF (external ADC reference), PCINT0 | Port A Bit 0; ADC0, AREF (externe ADC-Referenz), PCINT0 | io |
| 14 | `GND` | Ground | Masse | ground |

Pin note 2: Taken by the crystal or external clock when the fuses select one; free as I/O with the internal RC oscillator. / Vom Quarz oder externen Takt belegt, wenn die Fuses einen wählen; mit dem internen RC-Oszillator frei als I/O.
Pin note 3: Taken by the crystal or external clock when the fuses select one; free as I/O with the internal RC oscillator. / Vom Quarz oder externen Takt belegt, wenn die Fuses einen wählen; mit dem internen RC-Oszillator frei als I/O.
Pin note 4: With the RSTDISBL fuse programmed the pin becomes a weak I/O bit; after that the chip can only be programmed in high-voltage serial mode. With the DWEN fuse the pin carries debugWIRE. / Mit programmierter RSTDISBL-Fuse wird der Pin zum schwachen I/O-Bit; danach lässt sich der Chip nur noch im Hochvolt-Seriellmodus programmieren. Mit der DWEN-Fuse führt der Pin debugWIRE.

## View
Shape `dip`, 14 pins: Figure 1-1 "Pinout of ATtiny24A/44A/84A", labelled PDIP/SOIC, lists VCC, PB0, PB1, PB3, PB2, PA7, PA6 as pins 1 to 7 on the left and GND, PA0 to PA5 as pins 14 to 8 on the right. I rendered page 8 of the A datasheet to an image and looked at it: the PDIP/SOIC drawing has the notch at the top and pin 1 top left, with the same labels as the text layer. The figure has no caption "top view" (only the UFBGA table has one); the notch and the counter-clockwise numbering are the usual top view.

## Sources
1. Microchip Technology, ATtiny24A/44A/84A tinyAVR Data Sheet, DS40002269A (2020). Page 1: operating voltage 1.8 V to 5.5 V and speed grades, packages; Figure 1-1; section 1.1 pin descriptions; section 10.2.1 Table 10-3 and section 10.2.2 Table 10-7 with the bit descriptions (XTAL1/CLKI, XTAL2, CKOUT, RESET, dW); Table 19-10 Pin Mapping Serial Programming; fuse table note on RSTDISBL (high-voltage serial programming). https://ww1.microchip.com/downloads/en/DeviceDoc/ATtiny24A-44A-84A-DataSheet-DS40002269A.pdf (text layer read with pdftotext -layout; page 8 rendered to an image). Accessed 2026-11-29.
2. Atmel, ATtiny24/44/84 datasheet Rev. 8006K-AVR-10/10 (the version without the A), https://ww1.microchip.com/downloads/en/DeviceDoc/doc8006.pdf: Figure 1-1, Table 10-3, Table 10-7, Table 19-10 read for comparison. Accessed 2026-11-29.

## Cross-check
Both documents are Atmel/Microchip. Figure 1-1 and the alternate-function tables are identical in both; the A parts differ by operating voltage (1.8 V to 5.5 V on all A parts, while the non-A 24/44/84 are specified 2.7 V to 5.5 V, the V parts 1.8 V).

## Choices
- Shape `dip`, 14 pins. The 20-pin QFN/MLF, which has DNC pins, is left out.
- Types as for `attiny85`: port pins `io`, PB3/RESET `signal`, VCC `power`, GND `ground`.
- The statement that the chip has no hardware UART is read from the feature list (Universal Serial Interface only; no USART listed).
- SCK of the ISP table is Table 19-10; the RESET pin for ISP is the reset pin of Figure 1-1.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| 1 | `VCC` | power | Microchip DS40002269A, Figure 1-1 (PDIP/SOIC), Table 10-3 and Table 10-7 (alternate functions) |
| 2 | `PB0` | io | Microchip DS40002269A, Figure 1-1 (PDIP/SOIC), Table 10-3 and Table 10-7 (alternate functions) |
| 3 | `PB1` | io | Microchip DS40002269A, Figure 1-1 (PDIP/SOIC), Table 10-3 and Table 10-7 (alternate functions) |
| 4 | `PB3/RESET` | signal | Microchip DS40002269A, Figure 1-1 (PDIP/SOIC), Table 10-3 and Table 10-7 (alternate functions) |
| 5 | `PB2` | io | Microchip DS40002269A, Figure 1-1 (PDIP/SOIC), Table 10-3 and Table 10-7 (alternate functions) |
| 6 | `PA7` | io | Microchip DS40002269A, Figure 1-1 (PDIP/SOIC), Table 10-3 and Table 10-7 (alternate functions) |
| 7 | `PA6` | io | Microchip DS40002269A, Figure 1-1 (PDIP/SOIC), Table 10-3 and Table 10-7 (alternate functions) |
| 8 | `PA5` | io | Microchip DS40002269A, Figure 1-1 (PDIP/SOIC), Table 10-3 and Table 10-7 (alternate functions) |
| 9 | `PA4` | io | Microchip DS40002269A, Figure 1-1 (PDIP/SOIC), Table 10-3 and Table 10-7 (alternate functions) |
| 13 | `PA0` | io | Microchip DS40002269A, Figure 1-1 (PDIP/SOIC), Table 10-3 and Table 10-7 (alternate functions) |
| 14 | `GND` | ground | Microchip DS40002269A, Figure 1-1 (PDIP/SOIC), Table 10-3 and Table 10-7 (alternate functions) |

Counts for the vector: power 1, ground 1, signal 1, io 11.

UNVERIFIED: nothing in the pin data. The older 8006K datasheet was read from the text layer only.
