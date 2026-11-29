# heltec_wifi_lora32_v3 — Heltec WiFi LoRa 32 V3 / Heltec WiFi LoRa 32 V3

Kind: authoritative maker documents (Heltec's datasheet with the header tables, two pin maps, the V3.1 schematic) plus the board's Arduino variant and Espressif's ESP32-S3 datasheet
Pins: 45; types: power 5; ground 2; signal 4; data 6; io 28; nc 0
Status: complete for V3/V3.1; header pins agree in datasheet, both pin maps and the schematic

## Pins
| number | name | function en | function de | type |
|---|---|---|---|---|
| J2.1 | GND | Ground | Masse | ground |
| J2.2 | 5V | 5 V rail: USB 5 V behind a 500 mA fuse, or supply input 4.7 to 6 V | 5-V-Schiene: USB-5 V hinter einer 500-mA-Sicherung, oder Versorgungseingang 4,7 bis 6 V | power |
| J2.3 | Ve | Vext: 3.3 V output for external sensors, switched by GPIO36 (silk Ve) | Vext: 3,3-V-Ausgang für externe Sensoren, über GPIO36 geschaltet (Aufdruck Ve) | power |
| J2.4 | Ve | Vext: 3.3 V output for external sensors, switched by GPIO36 (silk Ve) | Vext: 3,3-V-Ausgang für externe Sensoren, über GPIO36 geschaltet (Aufdruck Ve) | power |
| J2.5 | GPIO44 | U0RXD, connected to the TXD of the CP2102 USB bridge (silk RX) | U0RXD, mit TXD der USB-Brücke CP2102 verbunden (Aufdruck RX) | io |
| J2.6 | GPIO43 | U0TXD, connected to the RXD of the CP2102 USB bridge (silk TX) | U0TXD, mit RXD der USB-Brücke CP2102 verbunden (Aufdruck TX) | io |
| J2.7 | RST | CHIP_PU; low resets; RST button | CHIP_PU; low setzt zurück; RST-Taster | signal |
| J2.8 | GPIO0 | Strapping pin (boot mode); PRG button to GND, 10 kΩ pull-up (silk 0) | Strapping-Pin (Boot-Modus); PRG-Taster gegen GND, 10-kΩ-Pull-up (Aufdruck 0) | io |
| J2.9 | GPIO36 | Vext control, 10 kΩ pull-up: low switches the Ve pins and the OLED supply on; FSPICLK (silk 36) | Vext-Steuerung, 10-kΩ-Pull-up: low schaltet die Ve-Pins und die OLED-Versorgung ein; FSPICLK (Aufdruck 36) | io |
| J2.10 | GPIO35 | White LED on the board (lights when high); FSPID (silk 35) | Weiße LED auf der Platine (leuchtet bei high); FSPID (Aufdruck 35) | io |
| J2.11 | GPIO34 | FSPICS0 (silk 34) | FSPICS0 (Aufdruck 34) | io |
| J2.12 | GPIO33 | FSPIHD (silk 33) | FSPIHD (Aufdruck 33) | io |
| J2.13 | GPIO47 | SPICLK_P_DIFF (silk 47) | SPICLK_P_DIFF (Aufdruck 47) | io |
| J2.14 | GPIO48 | SPICLK_N_DIFF (silk 48) | SPICLK_N_DIFF (Aufdruck 48) | io |
| J2.15 | GPIO26 | SPICS1 (silk 26) | SPICS1 (Aufdruck 26) | io |
| J2.16 | GPIO21 | Reset of the OLED on the board (silk 21) | Reset des OLED auf der Platine (Aufdruck 21) | io |
| J2.17 | GPIO20 | USB_D+ of the chip; U1CTS; ADC2_CH9; not wired to the USB socket unless R29 is fitted (silk 20) | USB_D+ des Chips; U1CTS; ADC2_CH9; nur mit bestücktem R29 an der USB-Buchse (Aufdruck 20) | io |
| J2.18 | GPIO19 | USB_D- of the chip; U1RTS; ADC2_CH8; not wired to the USB socket unless R3 is fitted (silk 19) | USB_D- des Chips; U1RTS; ADC2_CH8; nur mit bestücktem R3 an der USB-Buchse (Aufdruck 19) | io |
| J3.1 | GND | Ground | Masse | ground |
| J3.2 | 3V3 | 3.3 V supply (regulator output, or input 2.7 to 3.5 V) | 3,3-V-Versorgung (Reglerausgang, oder Eingang 2,7 bis 3,5 V) | power |
| J3.3 | 3V3 | 3.3 V supply (regulator output, or input 2.7 to 3.5 V) | 3,3-V-Versorgung (Reglerausgang, oder Eingang 2,7 bis 3,5 V) | power |
| J3.4 | GPIO37 | ADC control of the battery measurement, 10 kΩ pull-up; FSPIQ (silk 37) | ADC-Steuerung der Akkumessung, 10-kΩ-Pull-up; FSPIQ (Aufdruck 37) | io |
| J3.5 | GPIO46 | Strapping pin (boot mode, ROM log) (silk 46) | Strapping-Pin (Boot-Modus, ROM-Log) (Aufdruck 46) | io |
| J3.6 | GPIO45 | Strapping pin (VDD_SPI voltage) (silk 45) | Strapping-Pin (VDD_SPI-Spannung) (Aufdruck 45) | io |
| J3.7 | GPIO42 | JTAG MTMS; I2C SCL in the Arduino core (silk 42) | JTAG MTMS; I2C SCL im Arduino-Core (Aufdruck 42) | io |
| J3.8 | GPIO41 | JTAG MTDI; I2C SDA in the Arduino core (silk 41) | JTAG MTDI; I2C SDA im Arduino-Core (Aufdruck 41) | io |
| J3.9 | GPIO40 | JTAG MTDO (silk 40) | JTAG MTDO (Aufdruck 40) | io |
| J3.10 | GPIO39 | JTAG MTCK (silk 39) | JTAG MTCK (Aufdruck 39) | io |
| J3.11 | GPIO38 | FSPIWP (silk 38) | FSPIWP (Aufdruck 38) | io |
| J3.12 | GPIO1 | Battery voltage through a 390 k/100 k divider (VBAT_Read); ADC1_CH0; TOUCH1 (silk 1) | Akkuspannung über einen Teiler 390 k/100 k (VBAT_Read); ADC1_CH0; TOUCH1 (Aufdruck 1) | io |
| J3.13 | GPIO2 | ADC1_CH1; TOUCH2 (silk 2) | ADC1_CH1; TOUCH2 (Aufdruck 2) | io |
| J3.14 | GPIO3 | ADC1_CH2; TOUCH3; strapping pin, JTAG source (silk 3) | ADC1_CH2; TOUCH3; Strapping-Pin, JTAG-Quelle (Aufdruck 3) | io |
| J3.15 | GPIO4 | ADC1_CH3; TOUCH4 (silk 4) | ADC1_CH3; TOUCH4 (Aufdruck 4) | io |
| J3.16 | GPIO5 | ADC1_CH4; TOUCH5 (silk 5) | ADC1_CH4; TOUCH5 (Aufdruck 5) | io |
| J3.17 | GPIO6 | ADC1_CH5; TOUCH6 (silk 6) | ADC1_CH5; TOUCH6 (Aufdruck 6) | io |
| J3.18 | GPIO7 | ADC1_CH6; TOUCH7 (silk 7) | ADC1_CH6; TOUCH7 (Aufdruck 7) | io |
| LR.NSS | GPIO8 | On board: chip select of the SX1262 LoRa radio | Auf der Platine: Chipauswahl des LoRa-Funkchips SX1262 | data |
| LR.SCK | GPIO9 | On board: SPI clock of the SX1262 | Auf der Platine: SPI-Takt des SX1262 | data |
| LR.MOSI | GPIO10 | On board: SPI MOSI of the SX1262 | Auf der Platine: SPI MOSI des SX1262 | data |
| LR.MISO | GPIO11 | On board: SPI MISO of the SX1262 | Auf der Platine: SPI MISO des SX1262 | data |
| LR.RST | GPIO12 | On board: reset of the SX1262 | Auf der Platine: Reset des SX1262 | signal |
| LR.BUSY | GPIO13 | On board: BUSY line of the SX1262 | Auf der Platine: BUSY-Leitung des SX1262 | signal |
| LR.DIO1 | GPIO14 | On board: DIO1 interrupt of the SX1262 | Auf der Platine: DIO1-Interrupt des SX1262 | signal |
| OLED.SDA | GPIO17 | On board: I2C SDA of the 0.96 inch OLED, 10 kΩ pull-up to Vext | Auf der Platine: I2C SDA des 0,96-Zoll-OLED, 10-kΩ-Pull-up nach Vext | data |
| OLED.SCL | GPIO18 | On board: I2C SCL of the 0.96 inch OLED, 10 kΩ pull-up to Vext | Auf der Platine: I2C SCL des 0,96-Zoll-OLED, 10-kΩ-Pull-up nach Vext | data |

The last nine rows (LR.*, OLED.*) are not header pins. They are the board's own connections, drawn as two inner blocks; their `number` is a label made for the catalog, their `name` the GPIO.

Other board facts (schematic V3.1, 2023-03-18): the schematic calls the headers JP2 and JP3. GPIO15/GPIO16 carry the 32.768 kHz crystal. Power: VUSB through F1 (6 V, 500 mA) to VDD_5V; D2 (1N5819) from VDD_5V and Q2 (AO3401) from VBAT to the regulator U2 (CE6260B33M), output VDD_3V3; TP4054 charger from VDD_5V. Vext: AO7801, source VDD_3V3, gate Vext_Ctrl (GPIO36, R12 10 k to VDD_3V3). Battery measurement: second half of the AO7801, source VBAT, gate ADC_Ctrl (GPIO37, R8 10 k to VDD_3V3), then R14 390 k, ADC_IN (GPIO1), R17 100 k to GND. LED2 (white) from LED (GPIO35) through R19 330 Ω to GND; LED1 (orange) charge indicator. S2 USER_SW on GPIO0 with R7 10 k pull-up, S1 RESET_SW with R1 10 k. OLED: VBAT/VDD pins on Vext, OLED_RST GPIO21, OLED_SCL GPIO18 and OLED_SDA GPIO17 with 10 k pull-ups to Vext. R3 and R29 (USB D-/D+ to GPIO19/GPIO20) marked NC. CP2102 on U0TXD/U0RXD.

## View
Display side: the side with the OLED, the PRG and RST buttons and the USB-C socket. Heltec draws it with the USB-C socket at the bottom and the antenna connector at the top. Basis:
- Heltec pin map `HTIT-WB32LA(F)_V3.png` (looked at): display up, USB-C down, PRG button at the left and RST at the right of the socket. "Header J3" is the left column and "Header J2" the right column, both with physical pin numbers 1 (USB end) to 18 (antenna end).
- Heltec pin map `Wi-Fi_LoRa32_V3.2_Pinmap.png` (looked at): the same view and the same header pins, plus two lists "LoRa" (GPIO8 to GPIO14) and "OLED" (GPIO17, GPIO18).

The catalog turns this by 180 degrees (a rotation, not a mirror) so that the USB socket is at the top (`connector: top`): left J2.1 to J2.18, right J3.1 to J3.18, top to bottom.

## Sources
1. Heltec Automation, "WiFi LoRa 32 (V3)" datasheet, file HTIT-WB32LA_V3(Rev1.1).pdf, Rev 1.1, Sep. 2022, https://resource.heltec.cn/download/WiFi_LoRa_32_V3/HTIT-WB32LA_V3(Rev1.1).pdf — table 1.1-1 (V2/V3 comparison), section 2.2 tables 2.2-1 (Header J2) and 2.2-2 (Header J3) with notes 1 to 3, table 3.1 (ESP32-S3FN8, SX1262, CP2102), tables 3.2 and 3.3 (supply and output limits); read as text. Accessed 2026-11-29
2. Heltec Automation, pin map "HTIT-WB32LA(F)_V3 Pin map", https://resource.heltec.cn/download/WiFi_LoRa_32_V3/HTIT-WB32LA(F)_V3.png — looked at. Accessed 2026-11-29
3. Heltec Automation, pin map "Wi-Fi LoRa 32 Pin Map" for V3.2, https://resource.heltec.cn/download/WiFi_LoRa_32_V3/Wi-Fi_LoRa32_V3.2_Pinmap.png — looked at (header pins, LoRa and OLED lists). Accessed 2026-11-29
4. Heltec Automation, schematic HTIT-WB32LA(F)_V3.1 (Altium, 2023-03-18, one sheet), https://resource.heltec.cn/download/WiFi_LoRa_32_V3/HTIT-WB32LA(F)_V3.1_Schematic_Diagram.pdf — JP2, JP3, U4 ESP32-S3FN8 nets, SX1262, OLED, power, Vext and battery circuits; rendered and zoomed. Accessed 2026-11-29
5. Espressif, arduino-esp32, variants/heltec_wifi_lora_32_V3/pins_arduino.h, https://raw.githubusercontent.com/espressif/arduino-esp32/master/variants/heltec_wifi_lora_32_V3/pins_arduino.h — LED 35, TX 43, RX 44, SDA 41, SCL 42, SS 8, MOSI 10, MISO 11, SCK 9, Vext 36, RST_OLED 21, SCL_OLED 18, SDA_OLED 17, RST_LoRa 12, BUSY_LoRa 13, DIO0 14. Accessed 2026-11-29
6. Espressif, ESP32-S3 Series Datasheet Version 2.2, https://documentation.espressif.com/esp32-s3_datasheet_en.pdf — tables 2-4 and 2-8, section 3 boot configurations, table 5-4; read as text. Accessed 2026-11-29

## Cross-check
Datasheet table 2.2-1 (J2: GND, 5V, Ve, Ve, RX, TX, RST, 0, 36, 35, 34, 33, 47, 48, 26, 21, 20, 19) against both pin maps (right column from the USB end) and schematic JP2 pins 1 to 18 (GND, VDD_5V, Vext, Vext, 44, 43, CHIP_PU, USER_Key, 36, 35, 34, 33, 47, 48, 26, 21, 20, 19): match on all 18.
Datasheet table 2.2-2 (J3: GND, 3V3, 3V3, 37, 46, 45, 42, 41, 40, 39, 38, 1, 2, 3, 4, 5, 6, 7) against both pin maps (left column from the USB end) and schematic JP3 pins 1 to 18: match on all 18.
LoRa and OLED GPIOs: V3.2 pin map lists, V3.1 schematic nets and the Arduino variant agree (NSS 8, SCK 9, MOSI 10, MISO 11, RST 12, BUSY 13, DIO1 14; OLED SDA 17, SCL 18, RST 21).

Differences found:
- The datasheet's J2 table gives "U0RXD" for both pin 5 and pin 6 in the function column; the names RX/TX, the pin maps (U0RXD GPIO44, U0TXD GPIO43) and the schematic resolve it: pin 5 = GPIO44 = RX, pin 6 = GPIO43 = TX.
- The datasheet's J3 table writes "ADC1_CH03" for GPIO1 where the "3" is the footnote mark; note 3 and the pin maps say ADC1_CH0.
- The Arduino variant names the radio interrupt DIO0 (kept from the SX1276 boards); pin map and schematic say DIO1, which is used here.
- The Arduino variant's default I2C (SDA 41, SCL 42) is a second bus on the header, not the OLED bus (17, 18).
- The schematic names the headers JP2/JP3, the datasheet and pin maps J2/J3; J2/J3 is used.

## Choices
- Drawn from the display side, the side Heltec's pin maps show; the doc says so.
- Position ids J2 and J3 with Heltec's physical pin numbers (1 at the USB end).
- Two `inner` blocks (LoRa, OLED) for the GPIOs that are not on the headers; the doc and the notes say that they are not headers. Types: SPI and I2C lines `data`; reset, BUSY and DIO1 `signal`. The ids use the prefix LR to stay within eight characters.
- On-board functions of header pins (GPIO0, 1, 21, 35, 36, 37) are in the function text and pin notes of those pins, not repeated as inner entries.
- Ve pins `power`; RST `signal`; all GPIOs `io`.
- The polarity of GPIO36 and GPIO37 is taken from the V3.1 schematic (P-channel switches with pull-ups: low = on).

## Spot-check
| number | name | type | evidence |
|---|---|---|---|
| J2.2 | 5V | power | Heltec datasheet table 2.2-1 No. 2: 5V, P, 5V Power Supply; pin map: 5V, physical pin 2 of Header J2 at the USB end; schematic JP2 pin 2 VDD_5V (VUSB through F1 6V 500mA) |
| J2.3 | Ve | power | Heltec datasheet table 2.2-1 No. 3: Ve, Output 3.3V, power supply for external sensor; schematic JP2 pins 3 and 4 Vext (AO7801 from VDD_3V3, gate Vext_Ctrl) |
| J2.7 | RST | signal | Heltec datasheet table 2.2-1 No. 7: RST, CHIP_PU, connected to RST switch; pin map: RST, RST_SW |
| J2.9 | GPIO36 | io | Heltec datasheet table 2.2-1 No. 9: 36, GPIO36, Vext Ctrl; schematic: Vext_Ctrl on chip GPIO36, R12 10K to VDD_3V3; pins_arduino.h Vext = 36 |
| J2.16 | GPIO21 | io | Heltec datasheet table 2.2-1 No. 16: 21, GPIO21, OLED RST; pin map: GPIO21 OLED_RST; pins_arduino.h RST_OLED = 21 |
| J3.2 | 3V3 | power | Heltec datasheet table 2.2-2 No. 2: 3V3, 3.3V Power Supply; pin map: 3V3, physical pin 2 of Header J3; schematic JP3 pins 2 and 3 VDD_3V3 |
| J3.12 | GPIO1 | io | Heltec datasheet table 2.2-2 No. 12: 1, GPIO1, ADC1_CH0, TOUCH1, Read VBAT Voltage, note 3: 100/(100+390) * VBAT; schematic: ADC_IN on GPIO1, R14 390K, R17 100K |
| J3.18 | GPIO7 | io | Heltec datasheet table 2.2-2 No. 18: 7, GPIO7, ADC1_CH6, TOUCH7; pin map: GPIO7, physical pin 18 at the antenna end |
| LR.NSS | GPIO8 | data | Heltec V3.2 pin map, LoRa block: GPIO8 LoRa_NSS; schematic V3.1: LoRa_NSS on chip GPIO8; pins_arduino.h SS = 8 |
| LR.DIO1 | GPIO14 | signal | Heltec V3.2 pin map, LoRa block: GPIO14 DIO1; schematic V3.1: DIO1 on chip GPIO14; pins_arduino.h DIO0 = 14 |
| OLED.SDA | GPIO17 | data | Heltec V3.2 pin map, OLED block: GPIO17 OLED_SDA; schematic V3.1: OLED_SDA on chip GPIO17, 10K pull-up to Vext; pins_arduino.h SDA_OLED = 17 |

UNVERIFIED: nothing on the 36 header pins or the nine on-board assignments for V3/V3.1. Not checked: the V3.2 schematic (battery measurement and Vext circuit of that revision), and the original V3 (pre-3.1) schematic, which is a 3.7 MB scan that was not opened.
