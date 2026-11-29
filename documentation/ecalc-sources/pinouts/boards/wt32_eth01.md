# wt32_eth01 — Wireless-Tag WT32-ETH01 / Wireless-Tag WT32-ETH01

Kind: maker document for the header pins (Wireless-Tag's datasheet V1.1 with pin tables and board photos, read as a copy hosted by a distributor); the Ethernet assignments rest on two independent sources (the board's variant file in Espressif's Arduino core and ESPHome's documentation) plus Espressif's ESP32 datasheet, in which the RMII data pins are fixed
Pins: 35; types: power 3; ground 5; signal 5; data 8; io 14; nc 0
Status: complete for the 26 header pins of board V1.2; the on-board Ethernet block is confirmed without a schematic

## Pins
| number | name | function en | function de | type |
|---|---|---|---|---|
| DBG.1 | EN | Chip enable, active high; pulled high on the board (silk EN) | Chip-Freigabe, high-aktiv; auf der Platine nach high gezogen (Aufdruck EN) | signal |
| DBG.2 | GND | Ground | Masse | ground |
| DBG.3 | 3V3 | 3.3 V supply (silk 3V3) | 3,3-V-Versorgung (Aufdruck 3V3) | power |
| DBG.4 | GPIO1 | UART0 TXD (TXD0), for flashing and debugging (silk TX0) | UART0 TXD (TXD0), zum Flashen und Debuggen (Aufdruck TX0) | io |
| DBG.5 | GPIO3 | UART0 RXD (RXD0), for flashing and debugging (silk RX0) | UART0 RXD (RXD0), zum Flashen und Debuggen (Aufdruck RX0) | io |
| DBG.6 | GPIO0 | Boot strapping pin, low at reset = flash mode; on the board the 50 MHz clock input of the Ethernet interface (silk IO0) | Boot-Strapping-Pin, low beim Reset = Flash-Modus; auf der Platine der 50-MHz-Takteingang der Ethernet-Schnittstelle (Aufdruck IO0) | signal |
| P.1 | EN | Chip enable, active high; pulled high on the board (silk EN) | Chip-Freigabe, high-aktiv; auf der Platine nach high gezogen (Aufdruck EN) | signal |
| P.2 | GPIO32 | Silk CFG. ADC1_CH4, TOUCH9; I2C SCL in the Arduino core | Aufdruck CFG. ADC1_CH4, TOUCH9; I2C SCL im Arduino-Core | io |
| P.3 | GPIO33 | Silk 485_EN. RS485 enable in the maker's firmware; ADC1_CH5, TOUCH8; I2C SDA in the Arduino core | Aufdruck 485_EN. RS485-Freigabe in der Hersteller-Firmware; ADC1_CH5, TOUCH8; I2C SDA im Arduino-Core | io |
| P.4 | GPIO5 | Silk RXD. UART2 RXD (RXD2), with an indicator LED; strapping pin | Aufdruck RXD. UART2 RXD (RXD2), mit Anzeige-LED; Strapping-Pin | io |
| P.5 | GPIO17 | Silk TXD. UART2 TXD (TXD2), with an indicator LED | Aufdruck TXD. UART2 TXD (TXD2), mit Anzeige-LED | io |
| P.6 | GND | Ground | Masse | ground |
| P.7 | 3V3 | 3.3 V supply; feed either 3V3 or 5V, not both (silk 3V3) | 3,3-V-Versorgung; entweder 3V3 oder 5V speisen, nicht beides (Aufdruck 3V3) | power |
| P.8 | GND | Ground | Masse | ground |
| P.9 | 5V | 5 V supply; feed either 5V or 3V3, not both (silk 5V) | 5-V-Versorgung; entweder 5V oder 3V3 speisen, nicht beides (Aufdruck 5V) | power |
| P.10 | LINK | Network connection indicator pin (silk LINK) | Anzeige-Pin der Netzwerkverbindung (Aufdruck LINK) | signal |
| P.11 | GND | Ground | Masse | ground |
| P.12 | GPIO39 | Input only. Silk IO39. ADC1_CH3, SENSOR_VN | Nur Eingang. Aufdruck IO39. ADC1_CH3, SENSOR_VN | io |
| P.13 | GPIO36 | Input only. Silk IO36. ADC1_CH0, SENSOR_VP | Nur Eingang. Aufdruck IO36. ADC1_CH0, SENSOR_VP | io |
| P.14 | GPIO15 | Silk IO15. Strapping pin (MTDO). ADC2_CH3, TOUCH3; SPI MISO in the Arduino core | Aufdruck IO15. Strapping-Pin (MTDO). ADC2_CH3, TOUCH3; SPI MISO im Arduino-Core | io |
| P.15 | GPIO14 | Silk IO14. ADC2_CH6, TOUCH6; SPI MOSI in the Arduino core | Aufdruck IO14. ADC2_CH6, TOUCH6; SPI MOSI im Arduino-Core | io |
| P.16 | GPIO12 | Silk IO12. Strapping pin (MTDI). ADC2_CH5, TOUCH5; SPI SCK in the Arduino core | Aufdruck IO12. Strapping-Pin (MTDI). ADC2_CH5, TOUCH5; SPI SCK im Arduino-Core | io |
| P.17 | GPIO35 | Input only. Silk IO35. ADC1_CH7 | Nur Eingang. Aufdruck IO35. ADC1_CH7 | io |
| P.18 | GPIO4 | Silk IO4. ADC2_CH0, TOUCH0 | Aufdruck IO4. ADC2_CH0, TOUCH0 | io |
| P.19 | GPIO2 | Silk IO2. Strapping pin. ADC2_CH2, TOUCH2 | Aufdruck IO2. Strapping-Pin. ADC2_CH2, TOUCH2 | io |
| P.20 | GND | Ground | Masse | ground |
| ETH.MDC | GPIO23 | On board: management clock MDC of the LAN8720A | Auf der Platine: Management-Takt MDC des LAN8720A | data |
| ETH.MDIO | GPIO18 | On board: management data MDIO of the LAN8720A | Auf der Platine: Management-Daten MDIO des LAN8720A | data |
| ETH.TXD0 | GPIO19 | On board: RMII transmit data 0 (EMAC_TXD0) | Auf der Platine: RMII-Sendedaten 0 (EMAC_TXD0) | data |
| ETH.TXD1 | GPIO22 | On board: RMII transmit data 1 (EMAC_TXD1) | Auf der Platine: RMII-Sendedaten 1 (EMAC_TXD1) | data |
| ETH.TXEN | GPIO21 | On board: RMII transmit enable (EMAC_TX_EN) | Auf der Platine: RMII-Sendefreigabe (EMAC_TX_EN) | data |
| ETH.RXD0 | GPIO25 | On board: RMII receive data 0 (EMAC_RXD0) | Auf der Platine: RMII-Empfangsdaten 0 (EMAC_RXD0) | data |
| ETH.RXD1 | GPIO26 | On board: RMII receive data 1 (EMAC_RXD1) | Auf der Platine: RMII-Empfangsdaten 1 (EMAC_RXD1) | data |
| ETH.CRS | GPIO27 | On board: RMII carrier sense / receive data valid (EMAC_RX_DV) | Auf der Platine: RMII-Trägererkennung / Empfangsdaten gültig (EMAC_RX_DV) | data |
| ETH.PWR | GPIO16 | On board: power pin of the Ethernet part (ETH_PHY_POWER); the Ethernet drivers switch it on | Auf der Platine: Power-Pin des Ethernet-Teils (ETH_PHY_POWER); die Ethernet-Treiber schalten ihn ein | signal |

The last nine rows (ETH.*) are not header pins. They are the board's own connections to the LAN8720A, drawn as an inner block; their `number` is a label made for the catalog, their `name` the GPIO. GPIO0 (header pin DBG.6) is the tenth Ethernet line: the 50 MHz reference clock input (EMAC_TX_CLK in the datasheet, clock mode GPIO0_IN in both sources).

Other board facts (datasheet): LED1 power, LED3 on RXD2 (IO5), LED4 on TXD2 (IO17); RJ45 with a green link LED and a yellow activity LED; operating voltage 5 V or 3.3 V, average current 80 mA, supply current minimum 500 mA; note 1: the module enables high level by default.

## View
Component side (WT32-S1 module, LAN8720A, RJ45 socket). The datasheet's photo shows it with the antenna at the top and the RJ45 socket at the bottom. Basis:
- Datasheet V1.1, section 3.2, product images (rendered and zoomed). Component side: silk EN, GND, 3V3 at the antenna end of the left row and TX0, RX0, IO0 at the antenna end of the right row. Underside (board print "WT32-ETH01 V1.2"), where every pad is labelled: left row, top to bottom, TX0, RX0, IO0, GND, IO39, IO36, IO15, IO14, IO12, IO35, IO4, IO2, GND; right row EN, GND, 3V3, EN, CFG, 485_EN, RXD, TXD, GND, 3V3, GND, 5V, LINK. The underside is the mirror image of the component side, so on the component side the EN row is on the left and the TX0 row on the right.
- The two tables of section 3.3 list the pins in the same order as the silk: table 1 (EN1, GND, 3V3, TXD, RXD, IO0) and table 2 (EN1, CFG, 485_EN, RXD, TXD, GND, 3V3, GND, 5V, LINK, GND, IO39, IO36, IO15, IO14, IO12, IO35, IO4, IO2, GND).

The catalog turns the component side by 180 degrees (a rotation, not a mirror) so that the RJ45 socket is at the top (`connector: top`, the board has no USB socket): left P.20 to P.11, DBG.6, DBG.5, DBG.4; right P.10 to P.1, DBG.3, DBG.2, DBG.1, top to bottom.

## Sources
1. Wireless-Tag Technology, "WT32-ETH01 Datasheet", Version 1.1, 23 October 2019, read as the copy at https://shop.robotclass.ru/image/data/datasheets/WT32-ETH01.pdf (Wireless-Tag's own page http://www.wireless-tag.com/portfolio/wt32-eth01/ returned HTTP 404) — table 1 product specifications, section 3.2 product images, section 3.3 table 1 (debugging/burning interfaces) and table 2 (IO descriptions) with notes 1 to 3, sections 3.4 and 4; read as text, photos rendered and zoomed. Accessed 2026-11-29
2. Espressif, arduino-esp32, variants/wt32-eth01/pins_arduino.h (header: Variant WT32-ETH01, Vendor Wireless-Tag), https://raw.githubusercontent.com/espressif/arduino-esp32/master/variants/wt32-eth01/pins_arduino.h — ETH_PHY_ADDR 1, ETH_PHY_POWER 16, ETH_PHY_MDC 23, ETH_PHY_MDIO 18, ETH_PHY_TYPE ETH_PHY_LAN8720, ETH_CLK_MODE ETH_CLOCK_GPIO0_IN; IO32 CFG, IO33 485_EN, RXD2 5, TXD2 17; MOSI 14, MISO 15, SCK 12, SDA 33, SCL 32. Accessed 2026-11-29
3. ESPHome, "Ethernet Component", https://esphome.io/components/ethernet.html — configuration "Wireless Tag WT32-ETH01": type LAN8720, mdc_pin GPIO23, mdio_pin GPIO18, clk pin GPIO0 mode CLK_EXT_IN, phy_addr 1, power_pin GPIO16. Accessed 2026-11-29
4. Espressif, ESP32 Series Datasheet Version 5.3, https://documentation.espressif.com/esp32_datasheet_en.pdf — table 2-1: GPIO19 EMAC_TXD0, GPIO22 EMAC_TXD1, GPIO21 EMAC_TX_EN, GPIO25 EMAC_RXD0, GPIO26 EMAC_RXD1, GPIO27 EMAC_RX_DV, GPIO0 EMAC_TX_CLK; input-only pins; section 3 boot configurations; table 5-3. Accessed 2026-11-29

## Cross-check
Header pins: the datasheet's two tables and the silk on its photos agree on all 26 pins, and the Arduino variant's comments (IO32 CFG, IO33 485_EN, IO5 RXD, IO17 TXD, IO1 TX0, IO3 RX0) agree with table 2.
Ethernet: the Arduino variant and ESPHome agree on PHY type LAN8720, address 1, MDC GPIO23, MDIO GPIO18, power GPIO16 and the clock on GPIO0 as an input. The six RMII data and control lines are not named by either; they follow from the ESP32 datasheet, where the EMAC functions sit on fixed pins.

Differences found:
- The datasheet writes the silk names with footnote marks run together ("3V32", "5V2", "IO393", "IO363"); the notes 1 to 3 resolve them to 3V3, 5V, IO39 and IO36.
- Table 2 calls pin 15 "I014" (with a capital I and a zero); it is IO14.
- Table 1 calls the flashing pins TXD and RXD (IO1 TXD0, IO3 RXD0); the board prints TX0 and RX0 there and keeps RXD/TXD for the UART2 pair of table 2. The function text gives the silk.

## Choices
- Drawn with the RJ45 socket as the connector block at the top, to match the other ESP boards; the doc says that the board has no USB socket.
- Position ids DBG.1 to DBG.6 and P.1 to P.20: the datasheet numbers the pins inside two tables and prints no header names, so each table got a prefix. "IO" was avoided as a prefix because the silk uses IOnn for GPIO numbers.
- One `inner` block (ETH) for the PHY lines that are not on the headers; the doc and the notes say that it is not a header. GPIO0 is a header pin and is described there (type `signal`, as GPIO0 of the ESP32-CAM, because it is not free).
- Names GPIOn for the IO pins with the silk in the function text, as on the other ESP32 boards; EN, LINK, 3V3, 5V, GND as printed.
- LINK `signal`; EN `signal`; the Ethernet lines `data` except the power pin (`signal`).

## Spot-check
| number | name | type | evidence |
|---|---|---|---|
| DBG.1 | EN | signal | Wireless-Tag datasheet V1.1, table 1 pin 1: EN1, active-high enable; photo of the underside (V1.2): EN at the antenna end of the row that continues GND, 3V3, EN, CFG |
| DBG.4 | GPIO1 | io | Wireless-Tag datasheet V1.1, table 1 pin 4: TXD, IO1, TXD0; photo: silk TX0 at the antenna end of the other row; pins_arduino.h TXD0 = TX0 = 1 |
| DBG.6 | GPIO0 | signal | Wireless-Tag datasheet V1.1, table 1 pin 6: IO0; photo: IO0 third from the antenna; pins_arduino.h ETH_CLK_MODE = ETH_CLOCK_GPIO0_IN; ESPHome: clk pin GPIO0, CLK_EXT_IN |
| P.2 | GPIO32 | io | Wireless-Tag datasheet V1.1, table 2 pin 2: CFG, IO32; photo: CFG below the second EN; pins_arduino.h IO32 CFG pin |
| P.4 | GPIO5 | io | Wireless-Tag datasheet V1.1, table 2 pin 4: RXD, IO5, RXD2; section 4.2: LED3 on RXD2 (IO5); pins_arduino.h RXD2 = RXD = 5 |
| P.9 | 5V | power | Wireless-Tag datasheet V1.1, table 2 pin 9: 5V, 5V power supply, note 2; photo: 5V second from the RJ45 end |
| P.10 | LINK | signal | Wireless-Tag datasheet V1.1, table 2 pin 10: LINK, network connection indicator pin; photo: LINK at the RJ45 end |
| P.12 | GPIO39 | io | Wireless-Tag datasheet V1.1, table 2 pin 12: IO39, input only (note 3); photo: IO39 below GND in the IO0 row |
| P.20 | GND | ground | Wireless-Tag datasheet V1.1, table 2 pin 20: GND; photo: GND at the RJ45 end of the IO0 row |
| ETH.MDC | GPIO23 | data | pins_arduino.h (variant wt32-eth01, vendor Wireless-Tag): ETH_PHY_MDC 23; ESPHome ethernet page, WT32-ETH01: mdc_pin GPIO23 |
| ETH.PWR | GPIO16 | signal | pins_arduino.h: ETH_PHY_POWER 16; ESPHome ethernet page, WT32-ETH01: power_pin GPIO16 |
| ETH.TXD0 | GPIO19 | data | ESP32 datasheet v5.3 table 2-1: GPIO19 EMAC_TXD0 (the RMII pins are fixed in the chip); pins_arduino.h: ETH_PHY_TYPE ETH_PHY_LAN8720 |

UNVERIFIED: the six RMII lines ETH.TXD0, ETH.TXD1, ETH.TXEN, ETH.RXD0, ETH.RXD1 and ETH.CRS were not seen in a board schematic (none was found); they follow from the chip's fixed EMAC pins. What GPIO16 switches exactly (oscillator enable or PHY supply) is not stated. Board versions after V1.2 were not compared. What drives LINK electrically is not described by the maker.
