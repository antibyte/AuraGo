# rfm95w — HopeRF RFM95W / RFM96W LoRa module, 16 pads / LoRa-Modul HopeRF RFM95W / RFM96W, 16 Pads

Kind: authoritative maker document (HopeRF, maker of the modules)
Pins: 16; types: power 1, ground 3, signal 9, data 3

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | GND | Ground | Masse | ground |
| 2 | MISO | SPI data out of the module | SPI-Daten aus dem Modul | data |
| 3 | MOSI | SPI data into the module | SPI-Daten in das Modul | data |
| 4 | SCK | SPI clock, input | SPI-Takt, Eingang | data |
| 5 | NSS | SPI chip select, input | SPI-Chipauswahl, Eingang | signal |
| 6 | RESET | Reset trigger input: floating at power-up, low pulse = reset | Reset-Eingang: beim Einschalten offen, Low-Impuls = Reset | signal |
| 7 | DIO5 | Digital I/O 5, software configured | Digitaler I/O 5, per Software konfiguriert | signal |
| 8 | GND | Ground | Masse | ground |
| 9 | ANT | RF signal output and input (antenna) | HF-Aus- und -Eingang (Antenne) | signal |
| 10 | GND | Ground | Masse | ground |
| 11 | DIO3 | Digital I/O 3, software configured | Digitaler I/O 3, per Software konfiguriert | signal |
| 12 | DIO4 | Digital I/O 4, software configured | Digitaler I/O 4, per Software konfiguriert | signal |
| 13 | 3.3V | Supply 1.8 to 3.7 V (2.4 to 3.7 V for +20 dBm) | Versorgung 1,8 bis 3,7 V (2,4 bis 3,7 V für +20 dBm) | power |
| 14 | DIO0 | Digital I/O 0, software configured | Digitaler I/O 0, per Software konfiguriert | signal |
| 15 | DIO1 | Digital I/O 1, software configured | Digitaler I/O 1, per Software konfiguriert | signal |
| 16 | DIO2 | Digital I/O 2, software configured | Digitaler I/O 2, per Software konfiguriert | signal |

## View
Written for the module seen from above (component side), in the orientation of HopeRF's pin diagram: `board`, `connector: none`. Left side top to bottom 1 to 8 (GND, MISO, MOSI, SCK, NSS, RESET, DIO5, GND), right side top to bottom 16 down to 9 (DIO2, DIO1, DIO0, 3.3V, DIO4, DIO3, GND, ANT). The antenna pad is the lowest pad on the right.

Basis: datasheet V1.0, section 1.3 "The following diagram shows the pin arrangement, top view", "Figure 2. Pin Diagrams" (image extracted from the PDF and viewed): outline with the IC and passive parts drawn, pads labelled on the left from the top GND, MISO, MOSI, SCK, NSS, RESET, DIO5, GND and on the right from the top DIO2, DIO1, DIO0, 3.3V, DIO4, DIO3, GND, ANT. The figure prints names, not numbers; the numbers of section 1.4 (1 GND, 2 MISO ... 8 GND, 9 ANT, 10 GND ... 16 DIO2) run down the left side and up the right side of that figure without a gap, which fixes pad 1 at the upper left.

## Sources
1. Hope Microelectronics (HopeRF), "RFM95/96/97/98(W) - Low Power Long Range Transceiver Module V1.0", 121 pages, copy hosted by SparkFun: https://cdn.sparkfun.com/assets/learn_tutorials/8/0/4/RFM95_96_97_98W.pdf — section 1.2 (RFM95W and RFM97W 868/915 MHz, RFM96W/RFM98W 433/470 MHz), section 1.3 and figure 2, section 1.4 (pin description, as in the table above; MISO "SPI Data output", MOSI "SPI Data input", RESET "Reset trigger input", ANT "RF signal output/input", DIOx "Digital I/O, software configured"), absolute maximum ratings (supply -0.5 to 3.9 V), operating range (supply 1.8 to 3.7 V), power consumption (transmit 120 mA at +20 dBm, 87 mA at +17 dBm on PA_BOOST), digital specification (VIH min 0.8 VDD, VIL max 0.2 VDD), section 5.4.3 (supply 2.4 to 3.7 V for +20 dBm, duty cycle 1 %), section 7.2 (reset pin "should be left floating during the POR sequence"; manual reset: "pulled low for a hundred microseconds, and then released ... wait for 5 ms"). Text layer and extracted figure read. Accessed 2026-11-29.

Not opened: HopeRF's own copy (the URL www.hoperf.com/data/upload/portal/20190801/RFM95W-V2.0.pdf answered 404), so the newer V2.0 was not compared.

## Cross-check
One maker document, read in two places that agree: the pin diagram (names per side) and the pin description (numbers and names). The type column of section 1.4 prints "I" for MISO and "O" for MOSI, which contradicts its own descriptions ("SPI Data output", "SPI Data input"); the descriptions are used.

## Choices
- Shape `board` with `left` and `right`, `connector: none`, top view as in figure 2. The antenna has no socket; the item says where the ANT pad is.
- Types: SPI lines `data`; NSS, RESET, ANT and DIO0 to DIO5 `signal`.
- The reset text of section 7.2 speaks of "pin 7", the chip's reset pin (the section is taken over from the chip datasheet); on the module the reset is pad 6, RESET.
- The note names 5 V tolerance as not stated; the datasheet gives only the supply maximum of 3.9 V and levels relative to VDD.
- Not covered: RFM95/96/97/98 without the W suffix as separate parts, RFM69, and breakout boards (Adafruit, SparkFun and others), which have their own headers.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| 1 | GND | ground | section 1.4 "1 GND - Ground"; figure 2 upper left |
| 2 | MISO | data | section 1.4 "2 MISO ... SPI Data output" |
| 5 | NSS | signal | section 1.4 "5 NSS I SPI Chip select input" |
| 9 | ANT | signal | section 1.4 "9 ANT - RF signal output/input."; figure 2 lower right |
| 13 | 3.3V | power | section 1.4 "13 3.3V - Supply voltage"; figure 2 |
| 14 | DIO0 | signal | section 1.4 "14 DIO0 I/O Digital I/O, software configured" |
| 16 | DIO2 | signal | section 1.4 "16 DIO2 ..."; figure 2 upper right |

UNVERIFIED: nothing for the pads. The link between the numbers and the positions rests on the order of section 1.4 together with figure 2 (the figure prints no numbers). HopeRF's current datasheet revision was not compared.
