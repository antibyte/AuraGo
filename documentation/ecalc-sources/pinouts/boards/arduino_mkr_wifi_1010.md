# arduino_mkr_wifi_1010 — Arduino MKR WiFi 1010 headers / Arduino MKR WiFi 1010 Stiftleisten

Kind: authoritative maker document (Arduino full pinout, datasheet, core variant file and language reference), board Arduino MKR WiFi 1010 (SKU ABX00023)
Pins: 28; types: power 3; ground 1; signal 2; io 22

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | AREF | Reference voltage of the ADC (PA03) | Referenzspannung des ADC (PA03) | signal |
| 2 | A0 | Analog input AIN0; DAC output; digital D15 (PA02) | Analogeingang AIN0; DAC-Ausgang; digital D15 (PA02) | io |
| 3 | A1 | Analog input AIN10; digital D16; interrupt (PB02) | Analogeingang AIN10; digital D16; Interrupt (PB02) | io |
| 4 | A2 | Analog input AIN11; digital D17; interrupt (PB03) | Analogeingang AIN11; digital D17; Interrupt (PB03) | io |
| 5 | A3 | Analog input AIN4; digital D18; PWM (PA04) | Analogeingang AIN4; digital D18; PWM (PA04) | io |
| 6 | A4 | Analog input AIN5; digital D19; PWM (PA05) | Analogeingang AIN5; digital D19; PWM (PA05) | io |
| 7 | A5 | Analog input AIN6; digital D20 (PA06) | Analogeingang AIN6; digital D20 (PA06) | io |
| 8 | A6 | Analog input AIN7; digital D21 (PA07) | Analogeingang AIN7; digital D21 (PA07) | io |
| 9 | D0 | PWM; interrupt (PA22) | PWM; Interrupt (PA22) | io |
| 10 | D1 | PWM; interrupt (PA23) | PWM; Interrupt (PA23) | io |
| 11 | D2 | PWM (PA10) | PWM (PA10) | io |
| 12 | D3 | PWM (PA11) | PWM (PA11) | io |
| 13 | D4 | PWM; interrupt (PB10) | PWM; Interrupt (PB10) | io |
| 14 | D5 | PWM; interrupt (PB11) | PWM; Interrupt (PB11) | io |
| 15 | D6 | PWM; interrupt; on-board LED (PA20) | PWM; Interrupt; LED auf der Platine (PA20) | io |
| 16 | D7 | PWM; interrupt (PA21) | PWM; Interrupt (PA21) | io |
| 17 | D8 | SPI COPI, formerly MOSI; PWM; interrupt (PA16) | SPI COPI, früher MOSI; PWM; Interrupt (PA16) | io |
| 18 | D9 | SPI SCK; interrupt (PA17) | SPI SCK; Interrupt (PA17) | io |
| 19 | D10 | SPI CIPO, formerly MISO; PWM (PA19) | SPI CIPO, früher MISO; PWM (PA19) | io |
| 20 | D11 | I2C SDA, shared with on-board chips (PA08) | I2C SDA, geteilt mit Chips auf der Platine (PA08) | io |
| 21 | D12 | I2C SCL, shared with on-board chips (PA09) | I2C SCL, geteilt mit Chips auf der Platine (PA09) | io |
| 22 | D13 | UART RX of Serial1 (PB23) | UART RX von Serial1 (PB23) | io |
| 23 | D14 | UART TX of Serial1 (PB22) | UART TX von Serial1 (PB22) | io |
| 24 | RESET | Reset; pull low to restart the SAMD21 | Reset; low startet den SAMD21 neu | signal |
| 25 | GND | Ground | Masse | ground |
| 26 | 3V3 | 3.3 V output of the on-board regulator | 3,3-V-Ausgang des Reglers auf der Platine | power |
| 27 | VIN | Supply input, regulated 5 V, 5.5 V at most | Versorgungseingang, geregelte 5 V, höchstens 5,5 V | power |
| 28 | 5V | 5 V pin, linked to the USB power input; not a regulated output | 5-V-Pin, mit dem USB-Versorgungseingang verbunden; kein geregelter Ausgang | power |

## View
Board from the component side, portrait, Micro-USB socket at the top (`connector: top`). Basis: Arduino's full pinout pages 1 and 2 (rendered and read): USB socket at the top edge, the battery socket at the upper left and the 5-pin I2C socket at the upper right, the SAMD21 in the middle, the shielded NINA module at the lower end; 14 pins on each long edge, both rows starting below the sockets at the same height. Page 3 draws the other side separately and captions it "BOTTOM". Left column top to bottom: AREF, A0 … A6, D0~, D1~, D2~, D3~, D4~, D5~. Right column top to bottom: +5V, VIN, +3V3, GND, RESET, D14 (TX), D13 (RX), ~D12 (SCL), D11 (SDA), ~D10 (CIPO), D9 (SCK), ~D8 (COPI), ~D7, ~D6.

Numbers: Arduino's datasheet, section 5.2 ("two 28 pin connectors"; one list 1 to 28): 1 AREF, 2 A0/DAC0, 3 A1, 4 A2, 5 A3, 6 A4, 7 A5, 8 A6, 9 D0, 10 D1, 11 D2, 12 D3, 13 D4, 14 D5, 15 D6, 16 D7, 17 D8/MOSI, 18 D9/SCK, 19 D10/MISO, 20 D11/SDA, 21 D12/SCL, 22 D13/RX, 23 D14/TX, 24 RESETN, 25 GND, 26 +3V3, 27 VIN, 28 +5V. Laid over the figure this is 1 to 14 down the left edge and 15 to 28 up the right edge, so the lists are left "1" … "14" and right "28" … "15".

## Sources
1. Arduino, MKR WiFi 1010 full pinout, SKU ABX00023, "Last update: 7/08/2020", https://docs.arduino.cc/resources/pinouts/ABX00023-full-pinout.pdf — page 1 (top view, all 28 pins with port names and default functions; the 5-pin socket GND, SDA PA08, SCL PA09, WK PA21, +5V; "Li-Po 3.7 V" at the battery socket; legend "MAXIMUM current per pin is 7mA"), page 2 (analog channels, timers, EIC lines, SERCOM pads), page 3 (internal pins: NINA-W102, ECC508 and BQ24195L on PA08/PA09, ADC_VBAT on PB09, BOTTOM view with the SWD pads; "When in USB OTG mode, VBUS works as output and 5V is generated from the LiPo battery"). Rendered and text layer read. Accessed 2026-11-29
2. Arduino, MKR WiFi 1010 datasheet (user manual), SKU ABX00023, modified 19/11/2026, https://docs.arduino.cc/resources/datasheets/ABX00023-datasheet.pdf — text extracted: section 1 notes ("only supports 3.3 V I/Os and is NOT 5 V tolerant … the 5V pin does NOT supply voltage but is rather connected, through a jumper, to the USB power input"; charger minimum 512 mA), section 2.2 (maximum input voltage from the VIN pad 5.5 V, from the USB connector 5.5 V), section 5.2 Headers (pins 1 to 28). Accessed 2026-11-29
3. Arduino, ArduinoCore-samd, variants/mkrwifi1010/variant.h, https://raw.githubusercontent.com/arduino/ArduinoCore-samd/master/variants/mkrwifi1010/variant.h — PIN_LED 6, PIN_SPI_MISO 10, MOSI 8, SCK 9, PIN_WIRE_SDA 11, SCL 12, PIN_SERIAL1_RX 13, TX 14. Accessed 2026-11-29
4. Arduino, analogWrite() and attachInterrupt() references (reference-en repository) — "MKR boards | 0 - 8, 10, A3, A4" and "MKR Family boards | 0, 1, 4, 5, 6, 7, 8, 9, A1, A2". Accessed 2026-11-29

## Cross-check
- Order of the pins: pinout page 1 and the datasheet's list 1 to 28 agree on all 28.
- Bus pins: pinout (SDA D11 PA08, SCL D12 PA09, COPI D8, SCK D9, CIPO D10, RX D13, TX D14) = variant.h. The datasheet's list prints "A4/SDA" and "A5/SCL" for pins 6 and 7 as well as "D11/SDA" and "D12/SCL" for pins 20 and 21; the first pair is a leftover of the Nano text, since the pinout and the core put I2C on D11 and D12 only.
- PWM: the pinout's tildes are on D0 to D8, D10, D12, A3 and A4; the reference lists 0 to 8, 10, A3, A4 (no D12). The functions carry PWM where both agree; the notes name D12 as marked by the pinout only. The datasheet's table names only some pins as PWM and was not followed.
- Interrupts: taken from the reference (0, 1, 4 to 9, A1, A2); the pinout's page 2 shows an EIC line on these pins.
- 5V pin: an outgoing arrow in the pinout; "does NOT supply voltage … connected, through a jumper, to the USB power input" in the datasheet. The catalog says it is not a regulated output and quotes the datasheet in the notes.

## Choices
- Shape `board`, `connector: top`; numbers 1 to 28 as in the datasheet (the maker's own numbers), no header prefix.
- VIN: "regulated 5 V, 5.5 V at most" from the datasheet's maximum; the pinout gives no range.
- A5 and A6 are `io` (digital D20 and D21 in the pinout).
- Not listed: the 5-pin I2C socket, the battery socket and the SWD pads; their contact order was not verified beyond the pinout's label list.
- Only the MKR WiFi 1010 was read; the notes say that the footprint is shared but nothing about other MKR boards is claimed.

## Spot-check
| Pin | Value | Where |
| --- | --- | --- |
| 1 | AREF, PA03 | pinout p.1 top left "AREF/AIN[1] PA03 AREF"; datasheet pin 1 = AREF |
| 2 | A0, DAC, PA02 | pinout p.1 "DAC0/AIN[0] PA02 A0 D15"; datasheet pin 2 = A0/DAC0 |
| 14 | D5, PB11 | pinout p.1 bottom left "PB11 D5~"; datasheet pin 14 = D5 |
| 15 | D6, PA20, LED | pinout p.1 bottom right "~D6 PA20"; datasheet pin 15 = D6; variant.h PIN_LED 6 |
| 20 | D11, SDA, PA08 | pinout p.1 "D11 PA08 SDA (SC2)"; datasheet pin 20 = D11/SDA; variant.h PIN_WIRE_SDA 11 |
| 23 | D14, TX, PB22 | pinout p.1 "D14 PB22 TX (SC5)"; datasheet pin 23 = D14/TX; variant.h PIN_SERIAL1_TX 14 |
| 27 | VIN | pinout p.1 second on the right; datasheet pin 27 = VIN, maximum 5.5 V |
| 28 | 5V | pinout p.1 top right "+5V"; datasheet pin 28 = +5V |

UNVERIFIED: the state of the jumper behind the 5V pin and the lower limit of VIN; the schematic was not read.
