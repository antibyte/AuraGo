# atmega32 — ATmega32 / ATmega16 microcontroller (DIP-40) / ATmega32 / ATmega16 Mikrocontroller (DIP-40)

Kind: authoritative maker documents (Atmel datasheets, served by Microchip, which bought Atmel). Parts: ATmega32(L) and ATmega16(L) in the 40-pin PDIP. The ATmega32A datasheet could not be fetched (the Microchip addresses tried answered with an access-denied page) and was not read; the item does not name it.
Pins: 40; types: power 2, ground 2, signal 4, io 32

## Pins
Names follow the `atmega328p` item: the name is the port bit, and the function lists the alternate functions. XTAL1 and XTAL2, RESET and AREF have no port bit and are `signal`; VCC and AVCC `power`; both GND pins `ground`. Overbars (RESET, SS) are dropped; the function text says active low.

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | `PB0` | Port B bit 0; XCK (USART external clock), T0 (timer 0 clock input) | Port B Bit 0; XCK (USART-Fremdtakt), T0 (Takteingang Timer 0) | io |
| 2 | `PB1` | Port B bit 1; T1 (timer 1 clock input) | Port B Bit 1; T1 (Takteingang Timer 1) | io |
| 3 | `PB2` | Port B bit 2; INT2 (external interrupt 2), AIN0 (comparator positive input) | Port B Bit 2; INT2 (externer Interrupt 2), AIN0 (Komparator, positiver Eingang) | io |
| 4 | `PB3` | Port B bit 3; OC0 (timer 0 PWM output), AIN1 (comparator negative input) | Port B Bit 3; OC0 (PWM-Ausgang Timer 0), AIN1 (Komparator, negativer Eingang) | io |
| 5 | `PB4` | Port B bit 4; SS (SPI slave select input) | Port B Bit 4; SS (SPI-Slave-Auswahl, Eingang) | io |
| 6 | `PB5` | Port B bit 5; MOSI (SPI and ISP data in) | Port B Bit 5; MOSI (SPI- und ISP-Dateneingang) | io |
| 7 | `PB6` | Port B bit 6; MISO (SPI and ISP data out) | Port B Bit 6; MISO (SPI- und ISP-Datenausgang) | io |
| 8 | `PB7` | Port B bit 7; SCK (SPI and ISP clock) | Port B Bit 7; SCK (SPI- und ISP-Takt) | io |
| 9 | `RESET` | Reset input, active low; also used by in-system programming | Reset-Eingang, aktiv low; wird auch für die Programmierung im System genutzt | signal |
| 10 | `VCC` | Supply: 4.5 V to 5.5 V (ATmega32 / ATmega16), 2.7 V to 5.5 V (ATmega32L / ATmega16L) | Versorgung: 4,5 V bis 5,5 V (ATmega32 / ATmega16), 2,7 V bis 5,5 V (ATmega32L / ATmega16L) | power |
| 11 | `GND` | Ground | Masse | ground |
| 12 | `XTAL2` | Output of the inverting oscillator amplifier (crystal) | Ausgang des invertierenden Oszillatorverstärkers (Quarz) | signal |
| 13 | `XTAL1` | Input of the inverting oscillator amplifier and of the internal clock circuit (crystal or external clock) | Eingang des invertierenden Oszillatorverstärkers und der internen Taktschaltung (Quarz oder externer Takt) | signal |
| 14 | `PD0` | Port D bit 0; RXD (USART receive) | Port D Bit 0; RXD (USART-Empfang) | io |
| 15 | `PD1` | Port D bit 1; TXD (USART transmit) | Port D Bit 1; TXD (USART-Senden) | io |
| 16 | `PD2` | Port D bit 2; INT0 (external interrupt 0) | Port D Bit 2; INT0 (externer Interrupt 0) | io |
| 17 | `PD3` | Port D bit 3; INT1 (external interrupt 1) | Port D Bit 3; INT1 (externer Interrupt 1) | io |
| 18 | `PD4` | Port D bit 4; OC1B (timer 1 PWM output B) | Port D Bit 4; OC1B (PWM-Ausgang B Timer 1) | io |
| 19 | `PD5` | Port D bit 5; OC1A (timer 1 PWM output A) | Port D Bit 5; OC1A (PWM-Ausgang A Timer 1) | io |
| 20 | `PD6` | Port D bit 6; ICP1 (timer 1 input capture) | Port D Bit 6; ICP1 (Input Capture Timer 1) | io |
| 21 | `PD7` | Port D bit 7; OC2 (timer 2 PWM output) | Port D Bit 7; OC2 (PWM-Ausgang Timer 2) | io |
| 22 | `PC0` | Port C bit 0; SCL (two-wire / I2C clock) | Port C Bit 0; SCL (Zweidraht-/I2C-Takt) | io |
| 23 | `PC1` | Port C bit 1; SDA (two-wire / I2C data) | Port C Bit 1; SDA (Zweidraht-/I2C-Daten) | io |
| 24 | `PC2` | Port C bit 2; TCK (JTAG clock) | Port C Bit 2; TCK (JTAG-Takt) | io |
| 25 | `PC3` | Port C bit 3; TMS (JTAG test mode select) | Port C Bit 3; TMS (JTAG-Modusauswahl) | io |
| 26 | `PC4` | Port C bit 4; TDO (JTAG data out) | Port C Bit 4; TDO (JTAG-Datenausgang) | io |
| 27 | `PC5` | Port C bit 5; TDI (JTAG data in) | Port C Bit 5; TDI (JTAG-Dateneingang) | io |
| 28 | `PC6` | Port C bit 6; TOSC1 (timer 2 oscillator, 32 kHz crystal input) | Port C Bit 6; TOSC1 (Oszillator Timer 2, Eingang für 32-kHz-Quarz) | io |
| 29 | `PC7` | Port C bit 7; TOSC2 (timer 2 oscillator, 32 kHz crystal output) | Port C Bit 7; TOSC2 (Oszillator Timer 2, Ausgang für 32-kHz-Quarz) | io |
| 30 | `AVCC` | Supply of port A and the A/D converter; connect to VCC even if the ADC is unused, through a low-pass filter when it is used | Versorgung von Port A und A/D-Wandler; auch ohne ADC-Nutzung an VCC legen, bei genutztem ADC über einen Tiefpass | power |
| 31 | `GND` | Ground | Masse | ground |
| 32 | `AREF` | Analog reference input of the A/D converter | Analoger Referenzeingang des A/D-Wandlers | signal |
| 33 | `PA7` | Port A bit 7; ADC7 (A/D converter input channel 7) | Port A Bit 7; ADC7 (A/D-Wandler-Eingangskanal 7) | io |
| 34 | `PA6` | Port A bit 6; ADC6 (A/D converter input channel 6) | Port A Bit 6; ADC6 (A/D-Wandler-Eingangskanal 6) | io |
| 35 | `PA5` | Port A bit 5; ADC5 (A/D converter input channel 5) | Port A Bit 5; ADC5 (A/D-Wandler-Eingangskanal 5) | io |
| 36 | `PA4` | Port A bit 4; ADC4 (A/D converter input channel 4) | Port A Bit 4; ADC4 (A/D-Wandler-Eingangskanal 4) | io |
| 37 | `PA3` | Port A bit 3; ADC3 (A/D converter input channel 3) | Port A Bit 3; ADC3 (A/D-Wandler-Eingangskanal 3) | io |
| 38 | `PA2` | Port A bit 2; ADC2 (A/D converter input channel 2) | Port A Bit 2; ADC2 (A/D-Wandler-Eingangskanal 2) | io |
| 39 | `PA1` | Port A bit 1; ADC1 (A/D converter input channel 1) | Port A Bit 1; ADC1 (A/D-Wandler-Eingangskanal 1) | io |
| 40 | `PA0` | Port A bit 0; ADC0 (A/D converter input channel 0) | Port A Bit 0; ADC0 (A/D-Wandler-Eingangskanal 0) | io |

Pin note 24: While the JTAGEN fuse is programmed (the factory state) this pin belongs to the JTAG interface and is not usable as I/O; unprogram the fuse or set the JTD bit to free it. / Solange die JTAGEN-Fuse programmiert ist (Werkszustand), gehört dieser Pin zur JTAG-Schnittstelle und ist kein I/O; zum Freigeben die Fuse unprogrammieren oder das JTD-Bit setzen.
Pin note 25: While the JTAGEN fuse is programmed (the factory state) this pin belongs to the JTAG interface and is not usable as I/O; unprogram the fuse or set the JTD bit to free it. / Solange die JTAGEN-Fuse programmiert ist (Werkszustand), gehört dieser Pin zur JTAG-Schnittstelle und ist kein I/O; zum Freigeben die Fuse unprogrammieren oder das JTD-Bit setzen.
Pin note 26: While the JTAGEN fuse is programmed (the factory state) this pin belongs to the JTAG interface and is not usable as I/O; unprogram the fuse or set the JTD bit to free it. / Solange die JTAGEN-Fuse programmiert ist (Werkszustand), gehört dieser Pin zur JTAG-Schnittstelle und ist kein I/O; zum Freigeben die Fuse unprogrammieren oder das JTD-Bit setzen.
Pin note 27: While the JTAGEN fuse is programmed (the factory state) this pin belongs to the JTAG interface and is not usable as I/O; unprogram the fuse or set the JTD bit to free it. / Solange die JTAGEN-Fuse programmiert ist (Werkszustand), gehört dieser Pin zur JTAG-Schnittstelle und ist kein I/O; zum Freigeben die Fuse unprogrammieren oder das JTD-Bit setzen.

## View
Shape `dip`, 40 pins. I rendered page 2 of both datasheets to images and looked at the PDIP drawing of Figure 1: notch at the top, pin 1 (PB0) top left; 1 to 20 down the left = PB0 to PB7, RESET, VCC, GND, XTAL2, XTAL1, PD0 to PD6; 40 to 21 down the right from the top = PA0 to PA7, AREF, GND, AVCC, PC7 to PC0, PD7. The two figures are identical in every pin label.

## Sources
1. Atmel (now Microchip Technology), ATmega32(L) "8-bit Microcontroller with 32K Bytes In-System Programmable Flash" datasheet, 2503Q-AVR-02/11. Page 1: operating voltages and speed grades (2.7 V to 5.5 V and 8 MHz for the L, 4.5 V to 5.5 V and 16 MHz otherwise); page 2: Figure 1 (rendered); page 4 and 5: Pin Descriptions (VCC, GND, ports, RESET, XTAL1, XTAL2, AVCC, AREF); Table 22 (Port A), Table 25 (Port B), Table 28 (Port C), Table 31 (Port D) with the bit descriptions; fuse table (JTAGEN default programmed, notes 5); MCUCSR bit 7 (JTD); Table 113 SPI serial programming pin mapping. https://ww1.microchip.com/downloads/en/DeviceDoc/doc2503.pdf (text layer read with pdftotext -layout; page 2 rendered to an image). Accessed 2026-11-29.
2. Atmel, ATmega16(L) "8-bit Microcontroller with 16K Bytes In-System Programmable Flash" datasheet, Rev. 2466T-AVR-07/10. Page 2 Figure 1 (rendered); Tables 22, 25, 28, 31; JTAGEN default; Table 114 (SPI programming pins). https://ww1.microchip.com/downloads/en/DeviceDoc/doc2466.pdf. Accessed 2026-11-29. Its "Disclaimer" box on page 2 says typical values are based on simulations of other AVR parts and that min and max values will be available after characterization: that is a statement about the electrical data of that revision, not about the pinout.

## Cross-check
Both datasheets are Atmel/Microchip. Figure 1, the alternate-function tables, the JTAGEN default and the SPI programming pin mapping agree for all 40 pins; the ATmega16 matches the ATmega32 in everything listed. Operating voltage and speed are the same for both (4.5 V to 5.5 V, 16 MHz; L versions 2.7 V to 5.5 V, 8 MHz) on page 1 of each datasheet.

## Choices
- Shape `dip`, 40 pins; the TQFP and QFN versions (44 pins) are left out.
- Types as for `atmega328p`: port bits `io`, dedicated XTAL1, XTAL2, RESET, AREF `signal`.
- ATmega32A is not named in the item name or documents (not read); its tag is kept for searches because the A part is sold as the ATmega32 successor, and the notes say it is not covered.
- The remark on Port A outputs corrupting a conversion is from the Port A alternate function text.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| 1 | `PB0` | io | Atmel 2503Q-AVR-02/11 (ATmega32), Figure 1 (PDIP, page 2) and Tables 22, 25, 28, 31; ATmega16 2466T-AVR-07/10 Figure 1 (page 2) gives the same pins |
| 2 | `PB1` | io | Atmel 2503Q-AVR-02/11 (ATmega32), Figure 1 (PDIP, page 2) and Tables 22, 25, 28, 31; ATmega16 2466T-AVR-07/10 Figure 1 (page 2) gives the same pins |
| 3 | `PB2` | io | Atmel 2503Q-AVR-02/11 (ATmega32), Figure 1 (PDIP, page 2) and Tables 22, 25, 28, 31; ATmega16 2466T-AVR-07/10 Figure 1 (page 2) gives the same pins |
| 4 | `PB3` | io | Atmel 2503Q-AVR-02/11 (ATmega32), Figure 1 (PDIP, page 2) and Tables 22, 25, 28, 31; ATmega16 2466T-AVR-07/10 Figure 1 (page 2) gives the same pins |
| 5 | `PB4` | io | Atmel 2503Q-AVR-02/11 (ATmega32), Figure 1 (PDIP, page 2) and Tables 22, 25, 28, 31; ATmega16 2466T-AVR-07/10 Figure 1 (page 2) gives the same pins |
| 6 | `PB5` | io | Atmel 2503Q-AVR-02/11 (ATmega32), Figure 1 (PDIP, page 2) and Tables 22, 25, 28, 31; ATmega16 2466T-AVR-07/10 Figure 1 (page 2) gives the same pins |
| 7 | `PB6` | io | Atmel 2503Q-AVR-02/11 (ATmega32), Figure 1 (PDIP, page 2) and Tables 22, 25, 28, 31; ATmega16 2466T-AVR-07/10 Figure 1 (page 2) gives the same pins |
| 8 | `PB7` | io | Atmel 2503Q-AVR-02/11 (ATmega32), Figure 1 (PDIP, page 2) and Tables 22, 25, 28, 31; ATmega16 2466T-AVR-07/10 Figure 1 (page 2) gives the same pins |
| 9 | `RESET` | signal | Atmel 2503Q-AVR-02/11 (ATmega32), Figure 1 (PDIP, page 2) and Tables 22, 25, 28, 31; ATmega16 2466T-AVR-07/10 Figure 1 (page 2) gives the same pins |
| 10 | `VCC` | power | Atmel 2503Q-AVR-02/11 (ATmega32), Figure 1 (PDIP, page 2) and Tables 22, 25, 28, 31; ATmega16 2466T-AVR-07/10 Figure 1 (page 2) gives the same pins |
| 11 | `GND` | ground | Atmel 2503Q-AVR-02/11 (ATmega32), Figure 1 (PDIP, page 2) and Tables 22, 25, 28, 31; ATmega16 2466T-AVR-07/10 Figure 1 (page 2) gives the same pins |
| 12 | `XTAL2` | signal | Atmel 2503Q-AVR-02/11 (ATmega32), Figure 1 (PDIP, page 2) and Tables 22, 25, 28, 31; ATmega16 2466T-AVR-07/10 Figure 1 (page 2) gives the same pins |
| 13 | `XTAL1` | signal | Atmel 2503Q-AVR-02/11 (ATmega32), Figure 1 (PDIP, page 2) and Tables 22, 25, 28, 31; ATmega16 2466T-AVR-07/10 Figure 1 (page 2) gives the same pins |
| 14 | `PD0` | io | Atmel 2503Q-AVR-02/11 (ATmega32), Figure 1 (PDIP, page 2) and Tables 22, 25, 28, 31; ATmega16 2466T-AVR-07/10 Figure 1 (page 2) gives the same pins |
| 15 | `PD1` | io | Atmel 2503Q-AVR-02/11 (ATmega32), Figure 1 (PDIP, page 2) and Tables 22, 25, 28, 31; ATmega16 2466T-AVR-07/10 Figure 1 (page 2) gives the same pins |
| 20 | `PD6` | io | Atmel 2503Q-AVR-02/11 (ATmega32), Figure 1 (PDIP, page 2) and Tables 22, 25, 28, 31; ATmega16 2466T-AVR-07/10 Figure 1 (page 2) gives the same pins |
| 21 | `PD7` | io | Atmel 2503Q-AVR-02/11 (ATmega32), Figure 1 (PDIP, page 2) and Tables 22, 25, 28, 31; ATmega16 2466T-AVR-07/10 Figure 1 (page 2) gives the same pins |
| 22 | `PC0` | io | Atmel 2503Q-AVR-02/11 (ATmega32), Figure 1 (PDIP, page 2) and Tables 22, 25, 28, 31; ATmega16 2466T-AVR-07/10 Figure 1 (page 2) gives the same pins |
| 23 | `PC1` | io | Atmel 2503Q-AVR-02/11 (ATmega32), Figure 1 (PDIP, page 2) and Tables 22, 25, 28, 31; ATmega16 2466T-AVR-07/10 Figure 1 (page 2) gives the same pins |
| 24 | `PC2` | io | Atmel 2503Q-AVR-02/11 (ATmega32), Figure 1 (PDIP, page 2) and Tables 22, 25, 28, 31; ATmega16 2466T-AVR-07/10 Figure 1 (page 2) gives the same pins |
| 27 | `PC5` | io | Atmel 2503Q-AVR-02/11 (ATmega32), Figure 1 (PDIP, page 2) and Tables 22, 25, 28, 31; ATmega16 2466T-AVR-07/10 Figure 1 (page 2) gives the same pins |
| 28 | `PC6` | io | Atmel 2503Q-AVR-02/11 (ATmega32), Figure 1 (PDIP, page 2) and Tables 22, 25, 28, 31; ATmega16 2466T-AVR-07/10 Figure 1 (page 2) gives the same pins |
| 29 | `PC7` | io | Atmel 2503Q-AVR-02/11 (ATmega32), Figure 1 (PDIP, page 2) and Tables 22, 25, 28, 31; ATmega16 2466T-AVR-07/10 Figure 1 (page 2) gives the same pins |
| 30 | `AVCC` | power | Atmel 2503Q-AVR-02/11 (ATmega32), Figure 1 (PDIP, page 2) and Tables 22, 25, 28, 31; ATmega16 2466T-AVR-07/10 Figure 1 (page 2) gives the same pins |
| 31 | `GND` | ground | Atmel 2503Q-AVR-02/11 (ATmega32), Figure 1 (PDIP, page 2) and Tables 22, 25, 28, 31; ATmega16 2466T-AVR-07/10 Figure 1 (page 2) gives the same pins |
| 32 | `AREF` | signal | Atmel 2503Q-AVR-02/11 (ATmega32), Figure 1 (PDIP, page 2) and Tables 22, 25, 28, 31; ATmega16 2466T-AVR-07/10 Figure 1 (page 2) gives the same pins |
| 33 | `PA7` | io | Atmel 2503Q-AVR-02/11 (ATmega32), Figure 1 (PDIP, page 2) and Tables 22, 25, 28, 31; ATmega16 2466T-AVR-07/10 Figure 1 (page 2) gives the same pins |
| 40 | `PA0` | io | Atmel 2503Q-AVR-02/11 (ATmega32), Figure 1 (PDIP, page 2) and Tables 22, 25, 28, 31; ATmega16 2466T-AVR-07/10 Figure 1 (page 2) gives the same pins |

Counts for the vector: power 2, ground 2, signal 4, io 32.

UNVERIFIED: the ATmega32A datasheet was not read, so that the ATmega32A has the same pins is not confirmed here.
