# lilygo_t_display_s3 — LILYGO T-Display-S3 / LILYGO T-Display-S3

Kind: authoritative maker documents (LILYGO's repository: pin map image, README pin table and notes, pin_config.h, schematic) plus Espressif's ESP32-S3 datasheet for the pin functions
Pins: 42; types: power 3; ground 5; signal 7; data 11; io 13; nc 3
Status: complete; pin map and schematic agree on all 24 header positions and on the 18 on-board assignments

## Pins
| number | name | function en | function de | type |
|---|---|---|---|---|
| P1.1 | 3V3 | 3.3 V rail (regulator output; silk 3V) | 3,3-V-Schiene (Reglerausgang; Aufdruck 3V) | power |
| P1.2 | GND | Ground (silk G) | Masse (Aufdruck G) | ground |
| P1.3 | GND | Ground (silk G) | Masse (Aufdruck G) | ground |
| P1.4 | NC | Not connected (silk NC) | Nicht verbunden (Aufdruck NC) | nc |
| P1.5 | GPIO16 | ADC2_CH5; XTAL_32K_N; interrupt of the touch panel on the Touch version, 100 kΩ pull-up (silk 16) | ADC2_CH5; XTAL_32K_N; Interrupt des Touch-Panels bei der Touch-Version, 100-kΩ-Pull-up (Aufdruck 16) | io |
| P1.6 | GPIO21 | Reset of the touch panel on the Touch version (silk 21) | Reset des Touch-Panels bei der Touch-Version (Aufdruck 21) | io |
| P1.7 | GPIO17 | I2C SCL, 10 kΩ pull-up, shared with the touch panel; ADC2_CH6; U1TXD (silk 17) | I2C SCL, 10-kΩ-Pull-up, mit dem Touch-Panel geteilt; ADC2_CH6; U1TXD (Aufdruck 17) | io |
| P1.8 | GPIO18 | I2C SDA, 10 kΩ pull-up, shared with the touch panel; ADC2_CH7; U1RXD (silk 18) | I2C SDA, 10-kΩ-Pull-up, mit dem Touch-Panel geteilt; ADC2_CH7; U1RXD (Aufdruck 18) | io |
| P1.9 | GPIO44 | U0RXD, UART0 receive (silk 44) | U0RXD, UART0-Empfang (Aufdruck 44) | io |
| P1.10 | GPIO43 | U0TXD, UART0 transmit (silk 43) | U0TXD, UART0-Senden (Aufdruck 43) | io |
| P1.11 | GND | Ground (silk G) | Masse (Aufdruck G) | ground |
| P1.12 | GND | Ground (silk G) | Masse (Aufdruck G) | ground |
| P2.1 | 5V | 5 V rail: USB 5 V behind a Schottky diode; on battery it carries the battery voltage (silk +5V) | 5-V-Schiene: USB-5 V hinter einer Schottky-Diode; im Akkubetrieb liegt hier die Akkuspannung (Aufdruck +5V) | power |
| P2.2 | GND | Ground (silk G) | Masse (Aufdruck G) | ground |
| P2.3 | NC | Not connected (silk NC) | Nicht verbunden (Aufdruck NC) | nc |
| P2.4 | NC | Not connected (silk NC) | Nicht verbunden (Aufdruck NC) | nc |
| P2.5 | GPIO13 | TOUCH13; ADC2_CH2; FSPIQ (silk 13) | TOUCH13; ADC2_CH2; FSPIQ (Aufdruck 13) | io |
| P2.6 | GPIO12 | TOUCH12; ADC2_CH1; FSPICLK (silk 12) | TOUCH12; ADC2_CH1; FSPICLK (Aufdruck 12) | io |
| P2.7 | GPIO11 | TOUCH11; ADC2_CH0; FSPID (silk 11) | TOUCH11; ADC2_CH0; FSPID (Aufdruck 11) | io |
| P2.8 | GPIO10 | TOUCH10; ADC1_CH9; FSPICS0 (silk 10) | TOUCH10; ADC1_CH9; FSPICS0 (Aufdruck 10) | io |
| P2.9 | GPIO3 | TOUCH3; ADC1_CH2; strapping pin, JTAG source (silk 3) | TOUCH3; ADC1_CH2; Strapping-Pin, JTAG-Quelle (Aufdruck 3) | io |
| P2.10 | GPIO2 | TOUCH2; ADC1_CH1 (silk 2) | TOUCH2; ADC1_CH1 (Aufdruck 2) | io |
| P2.11 | GPIO1 | TOUCH1; ADC1_CH0 (silk 1) | TOUCH1; ADC1_CH0 (Aufdruck 1) | io |
| P2.12 | 3V3 | 3.3 V rail (regulator output; silk 3V) | 3,3-V-Schiene (Reglerausgang; Aufdruck 3V) | power |
| LCD.D0 | GPIO39 | On board: display data line D0 (8-bit parallel) | Auf der Platine: Display-Datenleitung D0 (8 Bit parallel) | data |
| LCD.D1 | GPIO40 | On board: display data line D1 (8-bit parallel) | Auf der Platine: Display-Datenleitung D1 (8 Bit parallel) | data |
| LCD.D2 | GPIO41 | On board: display data line D2 (8-bit parallel) | Auf der Platine: Display-Datenleitung D2 (8 Bit parallel) | data |
| LCD.D3 | GPIO42 | On board: display data line D3 (8-bit parallel) | Auf der Platine: Display-Datenleitung D3 (8 Bit parallel) | data |
| LCD.D4 | GPIO45 | On board: display data line D4; GPIO45 is a strapping pin (flash voltage) | Auf der Platine: Display-Datenleitung D4; GPIO45 ist ein Strapping-Pin (Flash-Spannung) | data |
| LCD.D5 | GPIO46 | On board: display data line D5; GPIO46 is a strapping pin (boot mode) | Auf der Platine: Display-Datenleitung D5; GPIO46 ist ein Strapping-Pin (Boot-Modus) | data |
| LCD.D6 | GPIO47 | On board: display data line D6 (8-bit parallel) | Auf der Platine: Display-Datenleitung D6 (8 Bit parallel) | data |
| LCD.D7 | GPIO48 | On board: display data line D7 (8-bit parallel) | Auf der Platine: Display-Datenleitung D7 (8 Bit parallel) | data |
| LCD.WR | GPIO8 | On board: write strobe of the display | Auf der Platine: Schreibtakt des Displays | data |
| LCD.RD | GPIO9 | On board: read strobe of the display | Auf der Platine: Lesetakt des Displays | data |
| LCD.CS | GPIO6 | On board: chip select of the display | Auf der Platine: Chipauswahl des Displays | data |
| LCD.DC | GPIO7 | On board: data/command line of the display | Auf der Platine: Daten/Befehl-Leitung des Displays | signal |
| LCD.RES | GPIO5 | On board: reset of the display | Auf der Platine: Reset des Displays | signal |
| LCD.BL | GPIO38 | On board: backlight enable (LED driver) | Auf der Platine: Freigabe der Hintergrundbeleuchtung (LED-Treiber) | signal |
| LCD.PWR | GPIO15 | On board: high switches on the supply of display and backlight; needed when running from the battery | Auf der Platine: High schaltet die Versorgung von Display und Hintergrundbeleuchtung ein; im Akkubetrieb nötig | signal |
| BTN.1 | GPIO0 | On board: BOOT button to GND, 10 kΩ pull-up; strapping pin, low at reset starts download mode | Auf der Platine: BOOT-Taster gegen GND, 10-kΩ-Pull-up; Strapping-Pin, low beim Reset startet den Download-Modus | signal |
| BTN.2 | GPIO14 | On board: second button to GND, 100 kΩ pull-up | Auf der Platine: zweiter Taster gegen GND, 100-kΩ-Pull-up | signal |
| BAT.ADC | GPIO4 | On board: battery measurement, half the voltage (100 k/100 k divider); ADC1_CH3 | Auf der Platine: Akkumessung, halbe Spannung (Teiler 100 k/100 k); ADC1_CH3 | signal |

The last 18 rows (LCD.*, BTN.*, BAT.ADC) are not header pins. They are the board's own connections, drawn as two inner blocks; their `number` is a label made for the catalog, their `name` the GPIO.

Other board facts (schematic): reset button SW on CHIP_PU; 4-pin socket CNC: 1 GND, 2 VDD3V3, 3 U0TXD, 4 U0RXD; ESP_USB_DM/DP = GPIO19/GPIO20 to the USB-C socket; GPIO33 to GPIO37 not connected (octal PSRAM of the ESP32-S3R8); flash W25Q128JV. Display connector CN1: RES, CS, D/C, WR, RD, D0 to D7, LEDK1 to LEDK4 (backlight driver AW9364, EN = ESP_LCD_BLK, VIN = V3V), pin 20 V3V, touch lines ESP_TP_RESET, II2C_SCL (RIIC 10 k), II2C_SDA (RIID 10 k), ESP_TP_INT (RINT 100 k). Power: VBUS through D3 (1N5819) to +5V; VBAT through Q4 (SI2307) to +5V when USB is absent; U7 AP2112K-3.3 (or RT9013) from +5V to VDD3V3; PWR_EN (GPIO15) or VBUS turns on Q1, which switches BAT (Q2, to the measuring divider R2/R4) and V3V (Q3); green LED on V3V; TP4065 charger.

## View
Back side: the side with the ESP32-S3, the battery and 4-pin sockets, the RST button and the silk labels beside the pads; the display is on the other side. LILYGO draws it with the Type-C socket at the bottom. Basis:
- LILYGO pin map `image/T-DISPLAY-S3.jpg` (looked at): back side up, Type-C down, board print "T_Display_S3 22-5-18 V1.0", marks P2 (left column) and P1 (right column) at the USB end. Left column, top to bottom: 3V, 1, 2, 3, 10, 11, 12, 13, NC, NC, GND, 5V; right column: GND, GND, 43, 44, 18, 17, 21, 16, NC, GND, GND, 3V.

The catalog turns this by 180 degrees (a rotation, not a mirror) so that the USB socket is at the top (`connector: top`): left P1.1 to P1.12, right P2.1 to P2.12, top to bottom. From the display side the columns swap; that side is not drawn, and the notes say so.

## Sources
1. LILYGO, repository Xinyuan-LilyGO/T-Display-S3, pin map image, https://raw.githubusercontent.com/Xinyuan-LilyGO/T-Display-S3/main/image/T-DISPLAY-S3.jpg — looked at (header order, silk, marks P1/P2, LCD and button GPIOs). Accessed 2026-11-29
2. LILYGO, same repository, README.md, https://raw.githubusercontent.com/Xinyuan-LilyGO/T-Display-S3/main/README.md — products table (ESP32-S3R8, 16 MB flash, 8 MB OPI PSRAM), section "Pinout" (LCD BL 38, D0 to D7 39/40/41/42/45/46/47/48, RST 5, CS 6, DC 7, WR 8, RD 9, Power On 15, Button 1 0, Button 2 14, Battery Volt 4, IIC SCL 17, SDA 18, Touch INT 16, RES 21), the notes on GPIO15 and on the battery ADC, "3V pin header load does not exceed 100mA", "The 5V pin header power source comes from USB-C". Accessed 2026-11-29
3. LILYGO, same repository, examples/factory/pin_config.h, https://raw.githubusercontent.com/Xinyuan-LilyGO/T-Display-S3/main/examples/factory/pin_config.h — the same assignments as defines. Accessed 2026-11-29
4. LILYGO, same repository, schematic `schematic/T_Display_S3.pdf` (Altium, dated 4/29/2024, one sheet), https://raw.githubusercontent.com/Xinyuan-LilyGO/T-Display-S3/main/schematic/T_Display_S3.pdf — P1, P2 (Header 12), CNC, U2 ESP32_S3R8 pin nets, CN1 display connector, buttons, ADC divider, power path; rendered and zoomed. Accessed 2026-11-29
5. Espressif, ESP32-S3 Series Datasheet Version 2.2, https://documentation.espressif.com/esp32-s3_datasheet_en.pdf — table 2-4 IO MUX functions, table 2-8 analog functions, table 2-14, section 3 boot configurations (GPIO0, GPIO3, GPIO45, GPIO46), table 5-4; read as text. Accessed 2026-11-29

## Cross-check
Pin map against schematic: left column 3V, 1, 2, 3, 10, 11, 12, 13, NC, NC, GND, 5V = P2.12 to P2.1 (VDD3V3, GPIO1, GPIO2, GPIO3, GPIO10, GPIO11, GPIO12, GPIO13, two unconnected pins, GND, +5V); right column GND, GND, 43, 44, 18, 17, 21, 16, NC, GND, GND, 3V = P1.12 to P1.1 (GND, GND, U0TXD, U0RXD, II2C_SDA, II2C_SCL, ESP_TP_RESET, ESP_TP_INT, unconnected, GND, GND, VDD3V3). The net names were resolved at the chip symbol: U0TXD pin 49 (GPIO43), U0RXD pin 50 (GPIO44), II2C_SDA GPIO18, II2C_SCL GPIO17, ESP_TP_RESET GPIO21, ESP_TP_INT XTAL_32K_N (GPIO16). Match on all 24.
On-board assignments: README table, pin_config.h, the pin map's LCD list and the schematic agree on all 18.

Differences found:
- The README's electrical table lists a "VBAT (pin header) 4.2V"; the 24 header pins of pin map and schematic have no VBAT pin. The +5V pin carries the battery voltage when USB is absent (schematic), which is what the catalog says.
- The pin map labels GPIO18/GPIO17 "U1 RXD/U1 TXD" and GPIO43/GPIO44 "CLK_OUT1/CLK_OUT2"; the schematic and README use them as I2C and UART0. The function text names both where the datasheet confirms them.

## Choices
- Drawn from the back, because that side carries the pin labels and is the side LILYGO's pin map shows; the doc says that the display is on the other side and the notes that the columns swap there.
- Position ids P1 and P2 from the schematic and the board print (pin 1 of both at the USB end).
- Two `inner` blocks (LCD; BTN / BAT) for the on-board assignments; the doc and the notes say that they are not headers. Types: data lines, strobes and chip select `data`; DC, reset, backlight, power enable, buttons and battery sense `signal`.
- The three unconnected header pins are `nc`.
- The 4-pin socket (G, 3V, 43, 44) is in the notes, not drawn.

## Spot-check
| number | name | type | evidence |
|---|---|---|---|
| P1.1 | 3V3 | power | LILYGO schematic P1 pin 1 VDD3V3 (U7 AP2112K-3.3 output); pin map: 3V at the USB end of the right column (back side, USB down), silk 3V beside the mark P1 |
| P1.4 | NC | nc | LILYGO schematic P1 pin 4 not connected (cross); pin map: NC |
| P1.8 | GPIO18 | io | LILYGO schematic P1 pin 8 II2C_SDA = chip GPIO18, RIID 10K to VDD3V3; pin map: 18; pin_config.h PIN_IIC_SDA 18 |
| P1.10 | GPIO43 | io | LILYGO schematic P1 pin 10 U0TXD (chip pin 49); pin map: 43 GPIO43 |
| P2.1 | 5V | power | LILYGO schematic P2 pin 1 +5V (VBUS through D3 1N5819, or VBAT through Q4 SI2307); pin map: 5V at the USB end of the left column, silk +5V beside the mark P2 |
| P2.9 | GPIO3 | io | LILYGO schematic P2 pin 9 GPIO3; pin map: 3 GPIO03 TOUCH03 ADC1_CH2; datasheet section 3.4: GPIO3 selects the JTAG source |
| P2.12 | 3V3 | power | LILYGO schematic P2 pin 12 VDD3V3; pin map: 3V at the far end of the left column |
| LCD.D0 | GPIO39 | data | LILYGO schematic: ESP_LCD_D0 = chip pin 44 MTCK (GPIO39), CN1 pin 11; README: LCD D0 39; pin_config.h PIN_LCD_D0 39 |
| LCD.WR | GPIO8 | data | LILYGO schematic: ESP_LCD_WR = chip pin 13 GPIO8, CN1 pin 8; README: LCD WR 8 |
| LCD.PWR | GPIO15 | signal | LILYGO schematic: PWR_EN = chip pin 21 XTAL_32K_P (GPIO15), with VBUS through 1N4148 diodes to Q1, which switches V3V (Q3) to LCD pin 20 and the backlight driver; note on the sheet: battery power must set IO15 to HIGH; README: Power On 15 |
| BTN.2 | GPIO14 | signal | LILYGO schematic: KEY = chip pin 19 GPIO14, S3 to GND, R3 100K to VDD3V3; README: Button 2 14; pin map: IO14 |
| BAT.ADC | GPIO4 | signal | LILYGO schematic: BAT_ADC = chip pin 9 GPIO4, R2 100K to BAT, R4 100K to GND; README: Battery Volt 4 |

UNVERIFIED: nothing on the 24 header pins or the 18 on-board assignments. Not checked: whether the board can be fed through the 5V pin (the README points to an issue thread that was not read), and the Touch and MIDI variants beyond what the README table says.
