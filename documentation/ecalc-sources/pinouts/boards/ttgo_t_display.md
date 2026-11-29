# ttgo_t_display — LILYGO TTGO T-Display (ESP32) / LILYGO TTGO T-Display (ESP32)

Kind: authoritative maker documents (LILYGO's repository: pin map image, README pin table, schematic) plus Espressif's ESP32 datasheet for the pin functions
Pins: 34; types: power 3; ground 5; signal 7; data 3; io 16; nc 0
Status: complete; pin map and schematic agree on all 24 header positions and on the ten on-board assignments

## Pins
| number | name | function en | function de | type |
|---|---|---|---|---|
| P4.1 | 5V | 5 V rail: USB 5 V behind a Schottky diode; on battery it carries the battery voltage (silk 5V) | 5-V-Schiene: USB-5 V hinter einer Schottky-Diode; im Akkubetrieb liegt hier die Akkuspannung (Aufdruck 5V) | power |
| P4.2 | GND | Ground (silk G) | Masse (Aufdruck G) | ground |
| P4.3 | GPIO27 | ADC2_CH7, TOUCH7 (silk 27) | ADC2_CH7, TOUCH7 (Aufdruck 27) | io |
| P4.4 | GPIO26 | ADC2_CH9, DAC_2 (silk 26) | ADC2_CH9, DAC_2 (Aufdruck 26) | io |
| P4.5 | GPIO25 | ADC2_CH8, DAC_1 (silk 25) | ADC2_CH8, DAC_1 (Aufdruck 25) | io |
| P4.6 | GPIO33 | ADC1_CH5, TOUCH8, 32 kHz crystal 32K_XN (silk 33) | ADC1_CH5, TOUCH8, 32-kHz-Quarz 32K_XN (Aufdruck 33) | io |
| P4.7 | GPIO32 | ADC1_CH4, TOUCH9, 32 kHz crystal 32K_XP (silk 32) | ADC1_CH4, TOUCH9, 32-kHz-Quarz 32K_XP (Aufdruck 32) | io |
| P4.8 | GPIO39 | Input only. ADC1_CH3, SENSOR_VN (silk 39) | Nur Eingang. ADC1_CH3, SENSOR_VN (Aufdruck 39) | io |
| P4.9 | GPIO38 | Input only. ADC1_CH2, SENSOR_CAPN (silk 38) | Nur Eingang. ADC1_CH2, SENSOR_CAPN (Aufdruck 38) | io |
| P4.10 | GPIO37 | Input only. ADC1_CH1, SENSOR_CAPP (silk 37) | Nur Eingang. ADC1_CH1, SENSOR_CAPP (Aufdruck 37) | io |
| P4.11 | GPIO36 | Input only. ADC1_CH0, SENSOR_VP (silk 36) | Nur Eingang. ADC1_CH0, SENSOR_VP (Aufdruck 36) | io |
| P4.12 | 3V3 | 3.3 V rail (regulator output; silk 3V) | 3,3-V-Schiene (Reglerausgang; Aufdruck 3V) | power |
| P5.1 | 3V3 | 3.3 V rail (regulator output; silk 3V) | 3,3-V-Schiene (Reglerausgang; Aufdruck 3V) | power |
| P5.2 | GND | Ground (silk G) | Masse (Aufdruck G) | ground |
| P5.3 | GND | Ground (silk G) | Masse (Aufdruck G) | ground |
| P5.4 | GPIO12 | Strapping pin (MTDI). ADC2_CH5, TOUCH5 (silk 12) | Strapping-Pin (MTDI). ADC2_CH5, TOUCH5 (Aufdruck 12) | io |
| P5.5 | GPIO13 | ADC2_CH4, TOUCH4 (silk 13) | ADC2_CH4, TOUCH4 (Aufdruck 13) | io |
| P5.6 | GPIO15 | Strapping pin (MTDO). ADC2_CH3, TOUCH3 (silk 15) | Strapping-Pin (MTDO). ADC2_CH3, TOUCH3 (Aufdruck 15) | io |
| P5.7 | GPIO2 | Strapping pin. ADC2_CH2, TOUCH2 (silk 2) | Strapping-Pin. ADC2_CH2, TOUCH2 (Aufdruck 2) | io |
| P5.8 | GPIO17 | UART2 TXD (silk 17) | UART2 TXD (Aufdruck 17) | io |
| P5.9 | GPIO22 | I2C SCL (Wire_SCL in LILYGO's pin map; silk 22) | I2C SCL (Wire_SCL in LILYGOs Pin-Plan; Aufdruck 22) | io |
| P5.10 | GPIO21 | I2C SDA (Wire_SDA in LILYGO's pin map; silk 21) | I2C SDA (Wire_SDA in LILYGOs Pin-Plan; Aufdruck 21) | io |
| P5.11 | GND | Ground (silk G) | Masse (Aufdruck G) | ground |
| P5.12 | GND | Ground (silk G) | Masse (Aufdruck G) | ground |
| LCD.MOSI | GPIO19 | On board: SPI data to the ST7789 display (SDA) | Auf der Platine: SPI-Daten zum ST7789-Display (SDA) | data |
| LCD.SCLK | GPIO18 | On board: SPI clock of the display (SCL) | Auf der Platine: SPI-Takt des Displays (SCL) | data |
| LCD.CS | GPIO5 | On board: chip select of the display; GPIO5 is a strapping pin | Auf der Platine: Chipauswahl des Displays; GPIO5 ist ein Strapping-Pin | data |
| LCD.DC | GPIO16 | On board: data/command line of the display (RS) | Auf der Platine: Daten/Befehl-Leitung des Displays (RS) | signal |
| LCD.RST | GPIO23 | On board: reset of the display | Auf der Platine: Reset des Displays | signal |
| LCD.BL | GPIO4 | On board: backlight, on when high (transistor, 100 kΩ pull-down) | Auf der Platine: Hintergrundbeleuchtung, an bei high (Transistor, 100-kΩ-Pull-down) | signal |
| BTN.1 | GPIO35 | On board: button to GND, 100 kΩ pull-up; input-only pin | Auf der Platine: Taster gegen GND, 100-kΩ-Pull-up; reiner Eingangspin | signal |
| BTN.2 | GPIO0 | On board: button to GND; boot strapping pin, low at reset starts download mode | Auf der Platine: Taster gegen GND; Boot-Strapping-Pin, low beim Reset startet den Download-Modus | signal |
| BAT.ADC | GPIO34 | On board: battery measurement, half the voltage (100 k/100 k divider); input-only pin, ADC1_CH6 | Auf der Platine: Akkumessung, halbe Spannung (Teiler 100 k/100 k); reiner Eingangspin, ADC1_CH6 | signal |
| BAT.EN | GPIO14 | On board: high switches on the battery measuring divider when the board runs from the battery (README: ADC Power) | Auf der Platine: High schaltet im Akkubetrieb den Messteiler der Akkumessung ein (README: ADC Power) | signal |

The last ten rows (LCD.*, BTN.*, BAT.*) are not header pins. They are the board's own connections, drawn as two inner blocks so that the GPIO of each on-board part can be looked up; their `number` is a label made for the catalog, their `name` the GPIO.

Other board facts (schematic): S3 reset button on CHIP_PU with pull-up R5; USB bridge U4 (labelled CP2014 in the schematic) on U0TXD/U0RXD with auto-reset through Q1/Q2; the README links drivers for CH34x and CP21xx chips, so the bridge differs between batches. Power: VBUS through D2 (1N5819) to +5V; VBAT through Q5 (SI2307, gate on VBUS) to +5V when USB is absent; U7 AP2112K-3.3 (or RT9013) from +5V to VDD3V3; TP4054 charger. PWR_EN (IO14) or VBUS turns on Q3, which switches BAT (the +5V rail, through Q4) to the measuring divider and V3V (VDD3V3 through Q6) to the display pull-ups. Flash W25Q32 on the SD pins.

## View
Display side: the side with the display, the two buttons, the USB-C socket and the silk labels beside the pads. LILYGO draws it with the USB-C socket at the bottom. Basis:
- LILYGO pin map `image/pinmap.jpg`, titled "IPS ST7789V 1.14 Inch, ESP32 TTGO T-Display V1.1" (looked at): display up, USB-C down, buttons GPIO0 (left) and GPIO35 (right) beside the socket, RST on the right edge. Left column, top to bottom: GND, GND, 21, 22, 17, 2, 15, 13, 12, GND, GND, 3V3 (silk G, G, 21, 22, 17, 2, 15, 13, 12, G, G, 3V); right column: 3V3, 36 (SVP), 37, 38, 39 (SVN), 32, 33, 25, 26, 27, GND, 5V (silk 3V, 36, 37, 38, 39, 32, 33, 25, 26, 27, G, 5V).

The catalog turns this by 180 degrees (a rotation, not a mirror) so that the USB socket is at the top (`connector: top`): left P4.1 to P4.12, right P5.1 to P5.12, top to bottom. Seen from the back (the side with the ESP32) the columns swap; that side is not drawn.

## Sources
1. LILYGO, repository Xinyuan-LilyGO/TTGO-T-Display, pin map image, https://raw.githubusercontent.com/Xinyuan-LilyGO/TTGO-T-Display/master/image/pinmap.jpg — looked at (header order, silk, display and button GPIOs). Accessed 2026-11-29
2. LILYGO, same repository, README.MD, section "Pinout", https://raw.githubusercontent.com/Xinyuan-LilyGO/TTGO-T-Display/master/README.MD — table: TFT Driver ST7789, TFT_MOSI 19, TFT_SCLK 18, TFT_CS 5, TFT_DC 16, TFT_RST 23, TFT_BL 4, I2C_SDA 21, I2C_SCL 22, ADC_IN 34, BUTTON1 35, BUTTON2 0, ADC Power 14. Accessed 2026-11-29
3. LILYGO, same repository, schematic `schematic/ESP32-TFT(6-26).pdf` (Altium, dated 2019/6/26, one sheet), https://raw.githubusercontent.com/Xinyuan-LilyGO/TTGO-T-Display/master/schematic/ESP32-TFT(6-26).pdf — P4 and P5 (Header 12), U3 ESP32 pin nets, P1 ST7789 connector, buttons S1 to S3, battery divider, power path; rendered and zoomed. Accessed 2026-11-29
4. Espressif, ESP32 Series Datasheet Version 5.3, https://documentation.espressif.com/esp32_datasheet_en.pdf — table 2-1 pin overview, section 2.3.1 (input-only pins), section 3 boot configurations, table 5-3; read as text. Accessed 2026-11-29

## Cross-check
Pin map against schematic: right column 3V3, 36, 37, 38, 39, 32, 33, 25, 26, 27, GND, 5V = P4.12 to P4.1 (VDD3V3, IO36, IO37, IO38, IO39, IO32, IO33, IO25, IO26, IO27, GND, +5V); left column GND, GND, 21, 22, 17, 2, 15, 13, 12, GND, GND, 3V3 = P5.12 to P5.1 (GND, GND, IO21, IO22, IO17, IO2, IO15, IO13, IO12, GND, GND, VDD3V3). Match on all 24.
On-board assignments: README table, pin map (MOSI 19, SCLK 18, CS 5, DC 16, RST 23, BL 4, buttons GPIO0 and GPIO35) and schematic (P1: SDA IO19, SCL IO18, RS IO16, RESET IO23, CS IO5; LEDK transistor on IO4; S1 on IO0, S2 on KEY1 = IO35; BAT_ADC = IO34; PWR_EN = IO14) agree.

Differences found:
- The pin map calls GPIO36 and GPIO39 "SVP" and "SVN" and gives Arduino ADC numbers (ADC0, ADC3 …, ADC12 to ADC19); the function text uses the datasheet's channel names.
- The README names GPIO14 "ADC Power"; the schematic's net is PWR_EN and it also switches the V3V rail of the display pull-ups. Both are in the function text.

## Choices
- Drawn from the display side, because that side carries the pin labels, the buttons and the USB-C socket, and is the side LILYGO's pin map shows; the doc says so.
- Position ids P4 and P5 from the schematic (pin 1 of both at the USB end).
- Two `inner` blocks (LCD; BTN / BAT) for the on-board assignments, as the task allows; the doc and the notes say that they are not headers. Their types: SPI data, clock and chip select `data`; DC, RST, backlight, buttons, battery sense and enable `signal`.
- Header names GPIOn, 5V, 3V3, GND; silk in the function text. Input-only pins say so first.
- The 5V pin has a pin note (battery voltage on battery).

## Spot-check
| number | name | type | evidence |
|---|---|---|---|
| P4.1 | 5V | power | LILYGO schematic P4 pin 1 +5V (VBUS through D2 1N5819, or VBAT through Q5 SI2307); pin map: 5V at the USB end of the right column (display side, USB down) |
| P4.11 | GPIO36 | io | LILYGO schematic P4 pin 11 IO36 (chip pin 5 SENSOR_VP/IO36); pin map: SVP GPIO36 ADC0 second from the far end; datasheet table 2-1: SENSOR_VP GPIO36, type I |
| P4.12 | 3V3 | power | LILYGO schematic P4 pin 12 VDD3V3 (U7 AP2112K-3.3 output); pin map: 3V3 at the far end of the right column |
| P5.4 | GPIO12 | io | LILYGO schematic P5 pin 4 IO12; pin map: 12 GPIO12 ADC15 TOUCH5, fourth from the USB end of the left column; datasheet 3.2: MTDI selects VDD_SDIO |
| P5.9 | GPIO22 | io | LILYGO schematic P5 pin 9 IO22; pin map: 22 Wire_SCL |
| P5.12 | GND | ground | LILYGO schematic P5 pins 11 and 12 GND; pin map: two GND at the far end of the left column |
| LCD.DC | GPIO16 | signal | LILYGO schematic P1 (ST7789) pin 5 RS = IO16; README: TFT_DC 16; pin map: DC 16 |
| LCD.BL | GPIO4 | signal | LILYGO schematic: IO4 through R52 1K to the base of Q0 (S8050) in the LEDK line, R53 100K to GND; README: TFT_BL 4; pin map: BL 4 |
| BTN.1 | GPIO35 | signal | LILYGO schematic: KEY1 = chip pin 11 VDET_2/IO35, S2 to GND, R1 100K to VDD3V3; README: BUTTON1 35; pin map: GPIO35 at the right button |
| BAT.ADC | GPIO34 | signal | LILYGO schematic: BAT_ADC = chip pin 10 VDET_1/IO34, R6 100K to BAT, R7 100K to GND; README: ADC_IN 34 |

UNVERIFIED: nothing on the 24 header pins or the ten on-board assignments for the V1.1 board of the schematic. Later production batches (other USB bridge) were not compared.
