# attiny2313 — ATtiny2313A / ATtiny4313 microcontroller (DIP-20) / ATtiny2313A / ATtiny4313 Mikrocontroller (DIP-20)

Kind: authoritative maker document (Atmel datasheet, served by Microchip, which bought Atmel). Part: ATtiny2313A/4313 in the 20-pin PDIP; the SOIC-20 shares the drawing.
Pins: 20; types: power 1, ground 1, signal 1, io 17

## Pins
Names follow the `attiny85` item: the name is the port bit, the reset pin is named `PA2/RESET`. PA0 and PA1 are `io`, as the crystal pins of `attiny85`. Overbars of the original (RESET) are dropped; the function text says active low.

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | `PA2/RESET` | Reset input, active low; dW (debugWIRE), PCINT10 | Reset-Eingang, aktiv low; dW (debugWIRE), PCINT10 | signal |
| 2 | `PD0` | Port D bit 0; RXD (UART receive), PCINT11 | Port D Bit 0; RXD (UART-Empfang), PCINT11 | io |
| 3 | `PD1` | Port D bit 1; TXD (UART transmit), PCINT12 | Port D Bit 1; TXD (UART-Senden), PCINT12 | io |
| 4 | `PA1` | Port A bit 1; XTAL2 (crystal output), PCINT9 | Port A Bit 1; XTAL2 (Quarzausgang), PCINT9 | io |
| 5 | `PA0` | Port A bit 0; XTAL1 (crystal input), CLKI (external clock input), PCINT8 | Port A Bit 0; XTAL1 (Quarzeingang), CLKI (Eingang für externen Takt), PCINT8 | io |
| 6 | `PD2` | Port D bit 2; INT0, XCK (USART clock), CKOUT (system clock output), PCINT13 | Port D Bit 2; INT0, XCK (USART-Takt), CKOUT (Systemtaktausgang), PCINT13 | io |
| 7 | `PD3` | Port D bit 3; INT1, PCINT14 | Port D Bit 3; INT1, PCINT14 | io |
| 8 | `PD4` | Port D bit 4; T0 (timer 0 clock input), PCINT15 | Port D Bit 4; T0 (Takteingang Timer 0), PCINT15 | io |
| 9 | `PD5` | Port D bit 5; OC0B (timer 0 PWM output), T1 (timer 1 clock input), PCINT16 | Port D Bit 5; OC0B (PWM-Ausgang Timer 0), T1 (Takteingang Timer 1), PCINT16 | io |
| 10 | `GND` | Ground | Masse | ground |
| 11 | `PD6` | Port D bit 6; ICPI (timer 1 input capture, so named in the datasheet), PCINT17 | Port D Bit 6; ICPI (Input Capture Timer 1, so im Datenblatt benannt), PCINT17 | io |
| 12 | `PB0` | Port B bit 0; AIN0 (comparator positive input), PCINT0 | Port B Bit 0; AIN0 (Komparator, positiver Eingang), PCINT0 | io |
| 13 | `PB1` | Port B bit 1; AIN1 (comparator negative input), PCINT1 | Port B Bit 1; AIN1 (Komparator, negativer Eingang), PCINT1 | io |
| 14 | `PB2` | Port B bit 2; OC0A (timer 0 PWM output), PCINT2 | Port B Bit 2; OC0A (PWM-Ausgang Timer 0), PCINT2 | io |
| 15 | `PB3` | Port B bit 3; OC1A (timer 1 PWM output), PCINT3 | Port B Bit 3; OC1A (PWM-Ausgang Timer 1), PCINT3 | io |
| 16 | `PB4` | Port B bit 4; OC1B (timer 1 PWM output), PCINT4 | Port B Bit 4; OC1B (PWM-Ausgang Timer 1), PCINT4 | io |
| 17 | `PB5` | Port B bit 5; MOSI (ISP), DI, SDA (USI two-wire), PCINT5 | Port B Bit 5; MOSI (ISP), DI, SDA (USI-Zweidraht), PCINT5 | io |
| 18 | `PB6` | Port B bit 6; MISO (ISP), DO, PCINT6 | Port B Bit 6; MISO (ISP), DO, PCINT6 | io |
| 19 | `PB7` | Port B bit 7; SCK (ISP), USCK, SCL (USI two-wire), PCINT7 | Port B Bit 7; SCK (ISP), USCK, SCL (USI-Zweidraht), PCINT7 | io |
| 20 | `VCC` | Supply, 1.8 V to 5.5 V | Versorgung, 1,8 V bis 5,5 V | power |

Pin note 1: With the RSTDISBL fuse programmed the pin becomes a weak I/O bit; serial programming needs RESET pulled low, so after that only the parallel high-voltage mode remains. With the DWEN fuse the pin carries debugWIRE. / Mit programmierter RSTDISBL-Fuse wird der Pin zum schwachen I/O-Bit; die serielle Programmierung braucht RESET auf low, danach bleibt nur der parallele Hochvolt-Modus. Mit der DWEN-Fuse führt der Pin debugWIRE.
Pin note 4: Taken by the crystal or external clock when the fuses select one; free as I/O with the internal RC oscillator. / Vom Quarz oder externen Takt belegt, wenn die Fuses einen wählen; mit dem internen RC-Oszillator frei als I/O.
Pin note 5: Taken by the crystal or external clock when the fuses select one; free as I/O with the internal RC oscillator. / Vom Quarz oder externen Takt belegt, wenn die Fuses einen wählen; mit dem internen RC-Oszillator frei als I/O.

## View
Shape `dip`, 20 pins: Figure 1-1 "Pinout ATtiny2313A/4313", labelled PDIP/SOIC, lists PA2, PD0, PD1, PA1, PA0, PD2, PD3, PD4, PD5, GND as pins 1 to 10 on the left and PD6, PB0 to PB7, VCC as pins 11 to 20 on the right (from bottom to top). I rendered page 2 to an image and looked at it: the PDIP/SOIC drawing has the notch at the top and pin 1 top left, with the same labels as the text layer. The figure has no caption "top view"; the notch and the counter-clockwise numbering are the usual top view.

## Sources
1. Atmel (now Microchip Technology), ATtiny2313A/4313 "8-bit AVR Microcontroller with 2/4K Bytes In-System Programmable Flash" datasheet, Rev. 8246B-AVR-09/11. Page 1: operating voltage and speed grades; Figure 1-1; section 1.1 pin descriptions (RESET, XTAL1, XTAL2); section 10.2.1 to 10.2.3 Tables 10-3, 10-5, 10-8 with bit descriptions; section 21.3 Serial Programming with Figure 21-7 and Table 21-7; section 21.x parallel (high-voltage) programming. https://ww1.microchip.com/downloads/en/DeviceDoc/doc8246.pdf (text layer read with pdftotext -layout; page 2 rendered to an image). Accessed 2026-11-29.

## Cross-check
One maker document. Figure 1-1 and the alternate-function tables agree for all 20 pins.

## Choices
- Shape `dip`, 20 pins; the MLF/VQFN (other numbers) is left out.
- Types as for `attiny85`.
- The datasheet names the timer 1 input capture pin ICPI at PD6; kept as written.
- The consequence of RSTDISBL (only parallel high-voltage programming left) is inferred: section 21.3 says serial programming needs RESET low, section 21 describes the parallel mode; the datasheet has no sentence that says it in these words.
- The absence of an ADC and of an SPI peripheral follows from the feature list and the pin tables.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| 1 | `PA2/RESET` | signal | Microchip/Atmel 8246B-AVR-09/11, Figure 1-1 (PDIP/SOIC), Tables 10-3, 10-5 and 10-8 (alternate functions) |
| 2 | `PD0` | io | Microchip/Atmel 8246B-AVR-09/11, Figure 1-1 (PDIP/SOIC), Tables 10-3, 10-5 and 10-8 (alternate functions) |
| 3 | `PD1` | io | Microchip/Atmel 8246B-AVR-09/11, Figure 1-1 (PDIP/SOIC), Tables 10-3, 10-5 and 10-8 (alternate functions) |
| 4 | `PA1` | io | Microchip/Atmel 8246B-AVR-09/11, Figure 1-1 (PDIP/SOIC), Tables 10-3, 10-5 and 10-8 (alternate functions) |
| 5 | `PA0` | io | Microchip/Atmel 8246B-AVR-09/11, Figure 1-1 (PDIP/SOIC), Tables 10-3, 10-5 and 10-8 (alternate functions) |
| 6 | `PD2` | io | Microchip/Atmel 8246B-AVR-09/11, Figure 1-1 (PDIP/SOIC), Tables 10-3, 10-5 and 10-8 (alternate functions) |
| 10 | `GND` | ground | Microchip/Atmel 8246B-AVR-09/11, Figure 1-1 (PDIP/SOIC), Tables 10-3, 10-5 and 10-8 (alternate functions) |
| 11 | `PD6` | io | Microchip/Atmel 8246B-AVR-09/11, Figure 1-1 (PDIP/SOIC), Tables 10-3, 10-5 and 10-8 (alternate functions) |
| 12 | `PB0` | io | Microchip/Atmel 8246B-AVR-09/11, Figure 1-1 (PDIP/SOIC), Tables 10-3, 10-5 and 10-8 (alternate functions) |
| 17 | `PB5` | io | Microchip/Atmel 8246B-AVR-09/11, Figure 1-1 (PDIP/SOIC), Tables 10-3, 10-5 and 10-8 (alternate functions) |
| 18 | `PB6` | io | Microchip/Atmel 8246B-AVR-09/11, Figure 1-1 (PDIP/SOIC), Tables 10-3, 10-5 and 10-8 (alternate functions) |
| 19 | `PB7` | io | Microchip/Atmel 8246B-AVR-09/11, Figure 1-1 (PDIP/SOIC), Tables 10-3, 10-5 and 10-8 (alternate functions) |
| 20 | `VCC` | power | Microchip/Atmel 8246B-AVR-09/11, Figure 1-1 (PDIP/SOIC), Tables 10-3, 10-5 and 10-8 (alternate functions) |

Counts for the vector: power 1, ground 1, signal 1, io 17.

UNVERIFIED: the RSTDISBL consequence is inferred as written under Choices.
