# pinouts — summary

671 items in ten groups, one record per item in the folder of its group (the counts below are per group, items in the YAML and records in the folder agree). Items whose pins could not be verified are not in the catalog: CEE 2P+E and 3P+N+E, JST-XH balance plug, speakON NL4, the full-size SD card and the plain ULN2803 (the ULN2803A is in the catalog). Tried in the first round and left out because they could not be verified to the standard: unbranded CP2102 and CH340 USB to TTL adapter boards (conflicting layouts), the small CAN transceiver boards, the 1-channel relay board (sources disagree on NO and NC and on the active level), the AMS1117 and XL4015 regulator modules, the Sunton ESP32-2432S024 (direction of its connectors not readable anywhere), the Digispark (maker site unreachable), the pin order of connector P1 of the Guition JC2432W328 (the item exists, that connector is not drawn), and the Arduino Due and Arduino Zero (no record in this folder). Left out in the second round, because they could not be verified with its cases: the TL071 (Texas Instruments' datasheet contradicts itself on whether pins 1 and 5 of the DIP are offset null or not connected, and no second maker's sheet could be opened), the XR2206 (no maker document reachable), and the ATmega32A as a named part of the `atmega32` item (its datasheet could not be opened, so the item rests on the ATmega32 and ATmega16 sheets). Where the place, number or GPIO of a pin is not verified, the item's notes say so. Each file names which view its drawing is
written for and on what that rests.

| Folder | Items | Main sources |
| --- | --- | --- |
| `data/` | 19 | USB-IF specifications (USB 2.0, USB 3.x, Type-C 2.5); makers and cable vendors for HDMI, DisplayPort, VGA, RJ45 and RS-232, whose standards were not read; the DDWG DVI specification; device manuals for SCART; IBM, Dell and Euresys for PS/2 and S-Video; interface makers and Black Box for CAN and D-Sub 25; SanDisk, Kingston and Cactus for microSD; 47 CFR Part 68 for RJ11 |
| `audio/` | 8 | Neutrik, Amphenol and ITT Cannon drawings for XLR; the MIDI Association for MIDI; maker documents for the jacks; Rane, Mackie and Yamaha for the 6.35 mm jack; Mackie, Garmin and RS Components for the RCA plug; ESTA's DMX512 draft for the 5-pin XLR; Doepfer for the Eurorack bus |
| `pc_power/` | 17 | PCI Express CEM figures, Intel's 4-wire fan specification, PSU and board makers; Intel's ATX 3 guide and front-panel and USB header specifications; ASRock and MSI manuals; Corsair for 12VHPWR |
| `boards/` | 61 | Arduino, Espressif, the NodeMCU project and Raspberry Pi documents, including their figures; SparkFun for the Pro Mini and the Pro Micro; the micro:bit Educational Foundation; WEMOS/LOLIN; ST's STM32F103 datasheet for the Blue Pill (a clone board); the ESP32-CAM has no maker document; added later: Arduino's Nano, UNO R4 and MKR pinouts and core files, LILYGO, Waveshare, Heltec, M5Stack, Seeed Studio, WeAct with ST datasheets, PJRC, Adafruit, Nice Technologies, NoLogo and Wireless-Tag, with Espressif's ESP32-C3, C6 and ESP32-S3 documents; mirrored maker packages of Sunton and Guition, Wireless-Tag's datasheet, and the independent firmware board definitions (rzeldent, openHASP, ESPHome, Arduino_GFX, RIOT-OS) for the display boards |
| `modules/` | 73 | Waveshare, SparkFun and Adafruit schematics, pinout guides and header photographs for the serial adapters, Ai-Thinker, Ebyte/Nordic and Aosong documents for the ESP-01, nRF24L01 and DHT22 modules, vendor documents for the HC-SR04; for the other modules, chip makers' datasheets plus two vendor documents for the unbranded modules; Pololu, Adafruit, DFRobot, WIZnet, Ai-Thinker, HopeRF and Ebyte where a maker document exists; also Elechouse, Waveshare, SparkFun, LCDWiki (QDtech), XLITX, TOPLITE, SIMCom and Espressif |
| `displays/` | 27 | Display modules and panels (character, graphic, OLED, TFT, e-paper, LED matrix, segment, TM1638 and Nextion); the 15 displays of the former modules file moved here from `modules/`, the 12 added in `displays_more.yaml`; the sources are named in each file |
| `debug/` | 13 | ARM, SEGGER, Microchip, FTDI, SparkFun, Adafruit and Seeed documents; several independent sources for OBD-II and hobby servos; MikroElektronika and Digilent for the module and bus connectors; for the three adapters added, photos of opened clones (stm32-base.org, ShillehTek, ubld.it) for the ST-Link V2 clone, Fischl's circuit and Microchip's AN2519 for the USBasp, and SparkFun's board file for the FTDI Basic |
| `ics/` | 311 | The makers' datasheets for the package drawn: Intel, STC, Silicon Labs, Prolific, Nuvoton, Zilog, Commodore / MOS Technology, Rockwell, Western Design Center, Motorola, Texas Instruments, onsemi, Nexperia (attempted, mostly refused), STMicroelectronics, NXP and Philips, Microchip and Atmel, Renesas (Intersil), Maxim and Analog Devices, Vishay, Winbond, WCH, FTDI, Infineon and International Rectifier, Toshiba and Titan Micro; each file cites the datasheet its drawing rests on, and a second maker's datasheet only where the item's source names one |
| `discretes/` | 137 | Small-signal and power transistors, MOSFETs, thyristors and triacs, diodes, Zener and TVS diodes, bridges and LEDs, plus the TO-92, SOT-23 and SOT-223 example lists; the six examples (TO-92, SOT-23, SOT-223, IRF540N, TIP120, BT136) moved here from `ics/`; the sources are named in each file |
| `vehicle_mains/` | 5 | Erich Jaeger and M&K for the trailer sockets, TE Connectivity for Type 2, the ISO 10487-1 preview (complete normative text) for the car radio connector |

## Package and header conventions

Each microcontroller entry identifies a package. A shared drawing covers only parts with the listed functions in common. Alternate functions are selected examples. QFP and QFN drawings show perimeter pins counter-clockwise from the upper left, with underside connections documented separately. Serial modules use a particular manufacturer drawing or header number. A matching USB bridge chip alone does not establish a board pinout.

## Weakest points

- **Standards not read:** HDMI, VESA DisplayPort, TIA-232, TIA-568, IEEE 802.3, SAE J1962, ISO 15031-3 and AES14 are paywalled. The items rest on independent
  reproductions, as each file says.
- **`displayport`:** the view is implied: it rests on device-port pictures plus one caption, and no maker drawing could be opened. The sink side's CONFIG ground rule is left out.
- **`usb_micro_b`:** the receptacle is the mirror image of the labelled plug figure.
- **`rj45`:** pictures only, no text states the view; four documents agree.
- **`hdmi_a`:** the HEAC polarity of pins 14 and 19 differs between sources (+ on 14 chosen). The +5 V current is 50 or 55 mA, and the notes state both.
- **PoE polarity:** sources conflict, so the item states only which pins form each pole.
- **`molex_4`:** one Maxtor drawing plus the mirror rule; the side of the cut corners is the least certain detail.
- **`sata_data`, `sata_power`:** the direction of the L step rests on one Intel figure, one Gigabyte drawing and the SATA-IO row order.
- **`eps_8`, `fan_3`:** the view is derived from the connector family.
- **`xlr`:** the drawn key is the latch. AES14 itself was not read; pin functions rest on Rane, Shure and Mackie, geometry on the makers' drawings.
- **`qwiic`:** both makers' schematics say pin 1 = GND, but SparkFun's cable drawing says pin 1 = SCL. GND was chosen, and a note warns. JST's catalogue could not be read, so
  `qwiic` and `grove` state the sequence of the pins, not which physical end is pin 1.
- **`servo`:** the wire colours rest on a few makers, and the numbers `S`, `+`, `-` are used because Parallax and SparkFun number in opposite directions.
- **`nrf24l01`, `hc_sr04`:** `nrf24l01` shows the order Ebyte documents for its E01 modules (unbranded modules have no maker document); `hc_sr04` rests on two vendor documents, no original maker.
- **`dht22`:** one Aosong edition prints GND at pin 3; it is resolved as NC from the other edition and both connection diagrams.
- **`mikrobus`:** the standard has no pin numbers; 1 to 16 are Microchip's. **`pmod`:** only the generic layout; the current Digilent specification could not be opened, so the per-type tables are left out.
- **`arm_jtag_20`, `arm_swd_10`, `avr_isp_6`:** the side of the key comes from drawings; Arm's overview says it is no specification. SEGGER differs on JTAG pins 14 to 20 (5 V output on 19, in the notes).
- **`esp8266_nodemcu`:** a text file in the project's repository swaps D1 and D2 against the schematic, the pin map and the firmware documents; those three were followed. Clones differ. No ESP-12E datasheet was read.
- **`raspberry_pi_40`:** SPI1 and PWM on GPIO18 to GPIO21 were checked only against the BCM2711.
- **`l78xx`:** st.com could not be reached; ST's PDFs were read on third-party hosts (rev 34 of 2016 and rev 19 of 2008). The lead order agrees in both.
- **`bc547`:** onsemi's sheet is marked obsolete, and no other maker was checked.
- **`lm386`:** the DIP assignment rests on TI's single pin table and the PDIP layout figure (Figure 11-1, which confirms pins 2 to 6) only; TI's pin figure is captioned for the MSOP and SOIC packages alone.
- **`mcp23017`:** the figure was read from the PDF text layer, not from an image; Table 2-1 and the package drawing agree.
- **`to92`, DS18B20 variant:** it rests on Dallas's 2000 preliminary datasheet. The current Analog Devices sheet could not be opened, so the order should be checked against it before the variant is relied on.
- **`sn75176`:** the SN75176B rests on TI's datasheets alone; no second maker was read.
- **`uln2803`:** TI's revision G pin table copies the ULN2003A numbers; the pin figure was followed, and the ST datasheet for the ULN2801A to ULN2804A shares its drawing.
- **`sot223`, AMS1117 note:** the AMS1117 has the leads 1 to 3 of the LM1117; its datasheet marks the tab as output only on the TO-252 version, so the tab connection in SOT-223 is not stated and must be checked on the part.
- **`to92`, TMP36 variant:** it rests on Analog Devices' datasheet alone, whose one TO-92 figure serves the TMP35, TMP36 and TMP37; the output of pin 2 is described for the TMP36 only.
- **`sot23`, `sot223`:** the pin numbers of the onsemi parts come from onsemi alone. Diodes Incorporated prints the function letters at the leads but no pin numbers, so it confirms the positions only. The LM1117 in `sot223` rests on TI alone.
- **`tip120`, `bt136`:** one maker each (onsemi for TIP120, WeEn for BT136), each for its own part; there is no second source.
- **`to92`:** TI's table and its generic outline disagree on the TL431's pin numbers; the named figure and onsemi agree, so positions are used and the notes give TI's numbers.

- **`trailer_7`, `trailer_13`:** the positions come from the maker's renders (Jaeger); the key position is unverified, so no key is drawn. The 13-pin angles are approximate (about 7 degrees), the contact numbers exact; contacts 11 and 13 have no wire id (white/black, white/red).
- **`type2`:** one maker document (TE 108-94323); the voltages and currents there are TE's assembly ratings. The angles are rounded from a small render (about 5 degrees), and CP signalling is not covered.
- **`iso10487_a`, `iso10487_b`:** the standard itself; A4 and A7 follow the standard, not the common folklore.
- **`ps2`:** the six pin positions are measured on a generic mini-DIN drawing of a connector maker; the IBM and Dell figures are not dimensioned.
- **`s_video`:** the four pin positions come from the same kind of generic drawing, and no source says which ground belongs to Y and which to C.
- **`esp32_cam`:** no Ai-Thinker document could be opened; the layout comes from two tutorial sites and a copy of the board schematic, and clones may differ.
- **`blue_pill`:** a clone board with no maker document; the layout comes from stm32-base.org and the Zephyr figure, and clones differ in regulator and USB pull-up.
- **`eurorack_power`:** no source numbers the header in a view, so the column of the odd pins is undocumented; no wiring depends on it, since both pins of a row carry the same signal.
- **`pcie_12vhpwr`:** the sideband contacts S1 to S4 are drawn at the size of the power contacts, an approximation; the real ones are smaller.
- **`pro_micro`:** the RAW range of the 3.3 V model rests on the schematic's 16 V maximum alone, the factory state of jumper J1 is not stated, and the swapped PB1 and PB3 pins on some USB-C clones rest on one community wiki that was read only as a fetch summary, so the catalog does not state them.
- **`arduino_nano_every`, `arduino_nano_33_iot`, `arduino_nano_esp32`, `arduino_nano_rp2040`, `arduino_nano_33_ble`, `arduino_mkr_wifi_1010`, `arduino_uno_r4_minima`:** the schematics were not read, so their header designators and the on-board use of some pins are not stated; the 5 V minimum of VIN and the 7 mA per pin of the Nano 33 IoT come from the pinout legend alone, and the per-pin current limit of the Nano RP2040 Connect is not stated beyond the 50 mA sum.
- **`arduino_nano_esp32`:** how the board itself uses B0 and B1 beyond Espressif's boot table is not described.
- **`arduino_uno_r4_minima`:** the WiFi pinout was read as text only, and what BOOT does beyond mode selection and the Serial name of D0 and D1 are not stated.
- **`arduino_nano_33_ble`:** the Sense Rev2 and the BLE Rev2 were not checked, and the BLE Sense pinout was read as text only.
- **`arduino_mkr_wifi_1010`:** the state of the jumper behind the 5V pin and the lower limit of VIN are unverified.
- **`esp32_2432s028r`:** the connectors and silk of the Micro-USB and USB-C revision are not verified (notes only); GPIO22 on CN1.3 is seen on later boards but open in the V0.1 schematic; the order of P4.1 and P4.2 rests on macsbug's annotated photo alone; the RGB LED colours disagree between sources, and the 3.3 V current at CN1 is not stated.
- **`esp32_3248s035`:** the schematic puts the touch interrupt of the C version on GPIO21, but ESP3D alone reports a routing mistake, and GPIO22 on CN1.3 of some boards also rests on ESP3D alone, so the catalog states neither; the order of P4.1 and P4.2 rests on macsbug alone; the RGB LED colours are not in the schematic.
- **`esp32_2432s032`:** which physical pin of P4 is VO1 is not marked on the photographed board; the RGB LED colours come from one board definition; the touch interrupt is unverified on real C boards; the charging IC and the battery limits are not named.
- **`jc2432w328`:** no maker document exists; the pin order of P1 is not in the catalog, CN1.2 is typed `nc` because the board prints IO22 twice while the user page says IO21, what the speaker pins are electrically is not verified, and the user page disagrees on IO35 of P3.
- **`esp32_2424s012`:** which pin of the battery connector is BAT+ is not verified; the touch controller type rests on firmware definitions; no supply current is stated.
- **`esp32_1732s019`:** the touch controller of the C version (GT911) is named by one board definition only; the flash and PSRAM sizes rest on one definition; no supply current is stated.
- **`esp32_8048s043`, `esp32_4827s043`:** P2 pin 1 is GPIO19 in the schematic, but the silk of the two photographed sister boards prints IO18, and this was not measured, so the catalog lists P2.1 under the neutral name "IO19/IO18" with type `nc` and claims no GPIO for it; whether current boards still follow the V1.0 schematic and whether R17 is fitted on a C board are unverified. For `esp32_4827s043`, no photo of a board with this name and readable silk was looked at, and its socket places rest on the maker's figure and the sister board.
- **`esp32_8048s070`:** the end at which pin 1 lies is not verified for any socket, which of the three 1.25 mm sockets is P2, P3 and P4 is not known, the order of the two contacts of P6 is not verified, and the silk at P2 pin 1 could not be read.
- **`esp32_8048s050`:** the pin-1 end of P1, P5 and P6 is not verified, that of P2 to P4 rests on dots in a small render and on the sister board, and the silk beside P2 pin 1 could not be read.
- **`jc4827w543`:** no schematic exists, so the dot as pin 1 is not confirmed; the pin numbers of P1, P6 and P7 are not readable; the microSD MOSI and MISO lines rest on one board definition against a self-contradictory vendor table.
- **`esp32_devkit_v1`:** the schematic copy is not confirmed as DOIT's unchanged file, since DOIT's own archive was not opened; the VIN range and the 3V3 current are not stated, because the sources and the clones differ.
- **`esp32_c3_supermini`, `lolin_s3_mini`:** the current rating of the regulator is not stated; for the SuperMini, boards of other makers under the same name were not compared.
- **`lolin_s2_mini`:** the labels of the underside were not checked, since the underside photo was not viewed, and the regulator's current rating is not stated.
- **`ttgo_t_display`:** later production batches, which use another USB bridge, were not compared.
- **`lilygo_t_display_s3`:** whether the board can be fed through the 5V pin is not checked, and the Touch and MIDI variants are described only from the README table.
- **`esp32_s3_zero`:** whether the board may be fed through 3V3 is not stated, and the solder pads are placed by side only.
- **`lolin_c3_mini`:** other board revisions between V1.0.0 and V2.1.0 were not looked for.
- **`esp32_c6_devkitc1`:** the V1.2 and V1.3 schematics were not opened, so their differences rest on the guide's revision notes.
- **`heltec_wifi_lora32_v3`:** the V3.2 schematic (battery measurement and Vext of that revision) was not checked, and the original V3 schematic, a scan, was not opened.
- **`wt32_eth01`:** the six RMII lines are not seen in a board schematic and follow from the chip's fixed EMAC pins; what GPIO16 switches exactly and what drives LINK are not stated; later board versions were not compared.
- **`m5_atom_lite`:** the left-to-right order of the HY2.0-4P contacts is taken from the label row of M5Stack's figure; the schematic image shows no revision.
- **`rp2040_zero`:** the current limit of the 3V3 regulator is not stated, since the RT9013 datasheet was not read, and the underside pads are not drawn.
- **`xiao_esp32c3`:** the usable current of the 3V3 pin is not established, because Seeed gives 700 mA and 500 mA.
- **`xiao_esp32s3`:** the 5V connection to VBUS rests on the wiki text and the figure, because the board schematics were not read, and no current limit for the pins is stated.
- **`xiao_rp2040`:** the diode between VBUS and the regulator input was read from a small render of the schematic, and the underside pads are not drawn because Seeed's back figure and the silk disagree.
- **`xiao_samd21`:** the diode between VBUS and the 5V pin rests on the 2019 schematic v1.0, a newer board revision was not checked, and no Microchip datasheet was read.
- **`black_pill`:** the schematic was read from its text layer only, so the LED polarity and the place of D4 rest on the order of the net names; copies without the WeAct logo may differ, versions before V2.0 were not checked, and the STM32F401CCU6 boards were not checked against their own datasheet. The notes quote WeAct's V3.1 release note about the solder pad on the underside (5 V output on the USB-C socket, USB host) verbatim; what the pad connects, and whether it bypasses D4, is not established.
- **`teensy_40`:** the voltage and current limits are PJRC's statements, since NXP's IMXRT1062 datasheet was not read.
- **`teensy_41`:** the IMXRT1062 datasheet and the Teensy 4.1 schematic were not read, and the positions of the Ethernet header's six pads are not stated.
- **`nice_nano`:** Nordic's specification was read as an HTML page through a fetch summary, so the 3.3 V logic level rests on the maker's 3.3V label and the chip limit; other clones were not checked.
- **`feather_huzzah32`, `feather_rp2040`:** the regulator's 500 mA peak is Adafruit's statement, since the regulator datasheet was not read; the Adafruit FAQ on pin limits with Wi-Fi was not read for the HUZZAH32, and revisions before D were not compared for the Feather RP2040.
- **`stlink_v2_clone`:** no maker document exists; the side of the notch rests on one photo of one opened dongle, whether a given dongle's print matches its board cannot be known from documents, further layouts may exist, and the current of the 3.3 V and 5 V pins is not stated.
- **`usbasp_10`:** the side of the notch is derived, since neither source draws the box header; the circuit diagram is small and its wires were traced on an enlarged crop; clone boards were not read.
- **`ftdi_basic`:** the board file was read as extracted coordinates, not as a drawing; the 3.3 V version and the current at pin 3 were not read.
- **`oled_ssd1306_i2c`:** which pin order a given unbranded board has is decided by its silk; whether a clone has a regulator and tolerates 5 V bus levels is disputed by the vendors, and the regulator and pull-ups were verified only on one schematic (named for the MC096VX, linked from LCDWiki's MC096GX page, whose table and photo are GND-first).
- **`lcd1602`:** whether a module has a backlight resistor on board is not verified, and the input level of other HD44780-compatible controllers was not read.
- **`lcd_i2c_backpack`:** no original board maker document exists; whether a clone has pull-ups on SDA and SCL, which chip type it carries and its port mapping are unverified.
- **`tft_ili9341_spi`:** the layout of other revisions and clones, how the LED pin is wired on a given revision, and whether the SD slot works on the shared SPI bus are not verified; the position of the SD pads rests on one photo.
- **`tft_st7735_18`:** the layout of clones and of revisions other than V1.1 is not verified, the output of the CE6209 on a given board is not known, and the SD pad positions rest on two photos.
- **`tft_st7789_13`:** the SPI mode 3 requirement rests on a library source and a forum post, not on a maker document; whether a clone pulls BLK up is not known; no 7-pin 1.54 inch board was found in a vendor document.
- **`tft_gc9a01`:** the eight-pin order rests on one maker's documents, and the seven-pin order in the notes rests on AZ-Delivery alone; no vendor statement on the logic level of this board was found.
- **`ws2812b`:** only the 2013 datasheet was read, so later revisions and clones may differ in timing and ratings; the wire colours of strips are not stated.
- **`max7219_matrix`:** the FC-16 board rests on one source, and no schematic of either board was read.
- **`tm1637_display`:** no maker document exists, the pull-ups on CLK and DIO are not verified, and operation at 3.3 V is stated by one vendor source, outside the chip maker's range.
- **`oled_ssd1306_spi`:** whether 7-pin boards with another pin order exist was not checked, and the LCDWiki pin pictures were not opened, so the view rests on the figure of Last Minute Engineers.
- **`nokia5110`:** which order a given board has is decided by its silk; the backlight circuit of any board is not verified, the way up of the display in the VCC-first board is unverified, and the third order rests on one photo and is not drawn.
- **`keypad_4x4`:** look-alike keypads of other makers were not covered, and the earlier Parallax figures were not read.
- **`epaper_waveshare`:** the polarity of BUSY is not stated on the pages read, and the position of the connector on other module sizes is not verified.
- **`seven_segment_1digit`, `seven_segment_4digit`:** the displays of other makers under the same type number were not read; XLITX draws only pin 1, so the places of the other pins rest on another maker's drawing of the same package and on the description of Last Minute Engineers.
- **`led_matrix_1088`:** the printed side face is not identified, since the projection of the TOPLITE drawing is not stated, so the pin 1 edge must be found by testing; no maker datasheet with a package drawing was read for the 1088AS.
- **`l298n_module`:** no maker document exists; the regulator's 0.5 A, from one source, is not in the catalog, the output polarity for each input level is not stated, and clones may differ.
- **`stepstick`:** boards of other makers in this format are not covered; Trinamic's datasheet was not read and the other two chip datasheets only for their limits; whether the solder jumper from the unlabelled sixth pad of the TMC2208 SilentStepStick to CLK (schematic v1.2) is closed on delivery was not checked, and which side of a board faces up depends on how its headers were soldered.
- **`uln2003_board`:** no maker document exists; the pin order of the 5-pin motor socket and the wire colours for IN1 to IN4 are not in the catalog, and which jumper pin is tied to "+" was not determined.
- **`pca9685_module`:** clone boards were not checked (parts, capacitor voltage, reverse-polarity FET), and the pull-down value at OE was not read.
- **`tb6612fng_module`:** the pin order of unbranded boards is not verified, and the SparkFun variant rests on the schematic and the photo, since SparkFun's hookup guide could not be opened.
- **`relay_module`:** no maker document exists; the input current (the vendors' 15 to 20 mA contradicts Handson's own schematic) is not in the catalog, the advice to leave the VCC pin of the jumper header unconnected and its being the same net as the control header's VCC have one source each, and the clearance and creepage distances were not verified.
- **`bts7960_module`:** no maker document exists; the logic thresholds at the header and the continuous current of the board are not stated by any maker.
- **`drv8833_module`:** boards of other makers with the DRV8833 were not covered, and TI's input thresholds were not read, so the logic levels are Pololu's statements.
- **`l9110s_module`:** no maker document exists; the assignment of OA and OB to the two screws of each terminal rests on SunFounder alone, and the input pull resistors were not read.
- **`irf520_module`:** no maker document exists; whether the VCC pin is connected on a given board is disputed by the vendors, and the current at a given gate voltage is known from two vendor measurements only.
- **`max485_module`:** no maker document exists; the order B, A, GND of the bus header rests on ProtoSupplies alone, and the resistor values rest on one vendor's schematic.
- **`mcp2515_module`:** no maker document exists, and clones differ in crystal frequency (8 or 16 MHz) and layout.
- **`microsd_module`:** no maker document exists; the regulator type and the behaviour on a 3.3 V supply are not stated by the sources, and the 74LVC125A datasheet was not opened.
- **`level_shifter_4ch`:** copies of the board were not read, and the electrical limits of the channels beyond the product page were not checked.
- **`enc28j60_module`:** no original maker document exists; which header column the left silk name belongs to rests on the print layout and one figure, and the WOL connection was not traced.
- **`tp4056_module`:** no maker document exists; which protection IC a given clone carries is not known (the DW01A figures apply only if it is one), the behaviour after a protection trip rests on one source and is not in the catalog, whether charging with a load connected is safe is disputed between two sources, that 1.2 kΩ suits a 1000 mAh cell is one source's statement, and IN- and OUT- being one node rests on one schematic.
- **`max98357a_module`:** clone boards were not read, and the position of the terminal holes relative to the header pins is approximated.
- **`dfplayer_mini`:** the maker contradicts itself on which of IO_1 and IO_2 is previous and which is next, the polarity of the speaker pins differs between the figures and the tables, and clone modules were not read.
- **`inmp441_module`:** no module maker document exists; the wiring of CHIPEN and of any pull-down resistor on the module was not found.
- **`lm2596_module`:** no board maker document exists and no plan-view drawing with all four labels was found; the layout is combined from two perspective photos, and the trimmer direction of a clone is not known.
- **`mt3608_module`:** no board maker document exists and no schematic was read, so VIN- and VOUT- both being ground rests on components101 and the chip's circuit.
- **`pcm5102_module`:** no board maker document exists; the names of the nine-hole side header rest on one publisher's photo and schematic, and the lower limit of VIN is not verified.
- **`pam8403_module`:** no board maker document exists; which channel each output pair belongs to rests on one photo, and the vendors disagree on whether the module has protection.
- **`pam8403_pot_module`:** no board maker document exists, and what the potentiometer's switch switches was not found in a source.
- **`gy_521`:** no board maker document exists; the pull-down on AD0 rests on one source, and the pull-up values and the regulator of clones are not confirmed.
- **`bme280_module`:** no maker document exists; the address jumper rests on one source, and boards without a regulator may exist.
- **`bmp280_module`:** no maker document exists; whether clones carry the pull-up on CSB and the pull-down on SDO is not confirmed, and Handson's pinout picture prints +3.3V/5V against its own text and Bosch's limit.
- **`dht11_module`:** no maker document exists for either carrier; the pull-up value differs between sources (1 kΩ and 10 kΩ) and is not given.
- **`hc_sr501`:** no maker document exists; the trimmer direction and the delay range differ between the vendors, so neither is stated as a fact.
- **`ky_040`:** no maker document exists; the number of detents and the pull-up on SW differ between clones and were not confirmed for all boards.
- **`ds3231_zs042`:** no maker document exists; the charging circuit was not checked on a schematic, and clones may lack the charging parts.
- **`ads1115_module`:** no maker document exists; the resistor values rest on two articles, not on a schematic that was viewed.
- **`ina219_module`:** no maker document exists for the clones; the pull-ups on SCL and SDA and the addresses beyond 0x40 and 0x41 are not confirmed on the board.
- **`hx711_module`:** no board document or schematic exists; the logic level of DT on a 5 V supply is not confirmed, and the load-cell wire colours differ between the two vendors.
- **`vl53l0x_module`:** no maker document exists; which side AZ-Delivery's drawing shows is not confirmed, the 2.8 V regulator rests on one site, and the advice not to drive XSHUT from 5 V is an inference.
- **`max6675_module`:** no board maker document and no schematic exists.
- **`gy_302`:** no maker document and no schematic exists; whether every board has the regulator, the pull-ups and a pull-down on ADDR is not confirmed.
- **`ky_023`:** no maker document exists; the potentiometer value differs (5 kΩ or B10K), and the position of the three inner pins rests on one figure.
- **`mq_gas_module`:** the blue board has no maker document; on Joy-IT's photo only GND is fully legible, and other MQ types and carriers were not verified.
- **`soil_moisture_cap`:** no maker document and no schematic exists; whether every board carries the 3.3 V regulator, which sets the output range at 5 V, is not confirmed.
- **`tiny_rtc_ds1307`:** no maker document exists and no schematic was read; the two documents differ on the backup cell (one says it is charged from VCC), that charging path rests on one sentence of one vendor manual, and the pull-ups on SDA, SCL and SQ are not confirmed.
- **`acs712_module`:** no maker document or schematic exists; the terminal polarity rests on one figure, and the newer Allegro datasheet revision was not read.
- **`gy_291`:** no maker document exists; whether clones have the pull-up on CS and the pull-down on SDO of the SunFounder schematic is not confirmed, and a newer ADXL345 revision was not read.
- **`hc05`:** no maker document exists for the ZS-040 carrier; boards marked ZS-040 exist with EN at the regulator enable (two sources) and with EN as the AT mode input (two sources), the label does not tell them apart, no schematic of either was read, and clones may use KEY in place of EN.
- **`hc06`:** no maker document exists for the ZS-040 carrier; the pin order rests on photos and third-party figures.
- **`rc522`:** no board maker document exists; the wiring of the interface-select pins on the board was not verified, and clones differ.
- **`gy_neo6mv2`:** no board maker document exists; the supply range rests on one vendor's regulator and 5 V wiring, and the series resistors on TX and RX are not verified.
- **`ra02_sx1278`:** the link between the pad numbers and the positions rests on the table order together with the figures, and the reset polarity is not stated.
- **`sim800l`:** no carrier maker document exists; the two vendor figures may share an origin, and which audio channel the MIC and SPK pads use is not verified.
- **`rfm95w`:** the link between pad numbers and positions rests on the order of section 1.4 with figure 2, and HopeRF's current datasheet revision was not compared.
- **`ebyte_e32`:** the manual's figures could not be viewed (the PDF is encrypted), so the view rests on the product page's figure of the E32-433T20D.
- **`cc1101_module`:** no maker document exists for unbranded modules; the order shown is Ebyte's for the E07-M1101D only, and Ebyte's PDF manual was not opened.
- **`pn532_module`:** the board schematic was not read, so RSTO as the chip's RSTOUT_N and the parts of the level shifter are not confirmed beyond Elechouse's text; unbranded copies were not examined.
- **`jc3248w535`:** which contact of P5 and P6 is the schematic's pin 1 is not verified, so P5 is named by its silk; the battery divider is 33 kΩ in the schematic and 68 kΩ on the photographed board; the schematic's touch labels are the reverse of its own connector, and the connector was followed; the charger, the regulator and later board revisions are not verified.
- **`jc8048w550`:** the pin 1 of P6 and P7 is not verified, and the 0 Ω links R17 and R21 to R23 and R31 are not confirmed on every version; the amplifier and charger types are not named; the silk comes from the maker's render, since no photo of a board was read; the I2S bit clock is GPIO0 in the schematic but GPIO19 in the maker's sketch.
- **`wt32_sc01_plus`:** the pin 1 of J4 is not marked on the figure; the RS-485 transceiver type is not named beyond the schematic's IC485; whether boards without the RS-485 parts exist is not verified; the silk of a real board was not read pin by pin, so the pin-1 ends rest on the maker's figure.
- **`pcf8574`:** the address range of the PCF8574A rests on NXP alone, since Texas Instruments' sheet covers only the PCF8574.
- **`ds1307`, `ds3231`:** no edition newer than DS1307 REV 100208 and DS3231 Rev 10 was read, because analog.com did not answer.
- **`mcp2515`:** whether a datasheet revision newer than DS20001801J exists was not checked.
- **`mcp2551`:** the remark that the 120 Ω termination sits at both bus ends is general CAN practice, not from this datasheet.
- **`w25q32`:** the older FV and BV generations were not read, and whether `/WP` and `/HOLD` may be left open is not verified.
- **`ch340g`:** no drawing of the SOP-16 was seen, since the maker's PDF could not be rendered; pin 1 at the marked corner and the counter-clockwise order are the package convention.
- **`ft232rl`:** no version newer than 2.07 was read, because ftdichip.com answered HTTP 403; the 5 V tolerance of the inputs with a 3.3 V VCCIO is not stated.
- **`max7219`:** the order of the individual DIG and SEG pins rests on one figure, seen as an image, and no revision newer than Rev 4 was read.
- **`mcp3208`:** whether a revision newer than DS21298E exists was not checked.
- **`tb6612fng`:** the view is inferred from the counter-clockwise numbering, since the block diagram has no caption; Toshiba's own server was not reachable, so only the Pololu and Adafruit copies were read.
- **`attiny84`:** the older 8006K datasheet, read for comparison, was read from the text layer only.
- **`attiny2313`:** the consequence of the RSTDISBL fuse (only parallel high-voltage programming left) is inferred, since the datasheet does not say it in these words.
- **`pic16f628a`:** the input voltage limits of the port pins, from the absolute maximum ratings, were not read.
- **`pic12f675`:** the clock frequencies that belong to the supply minima D001B to D001D are not stated, because their conditions are garbled in the text layer.
- **`atmega32`:** the ATmega32A datasheet could not be opened, so the item rests on the ATmega32 and ATmega16 sheets and does not name the A part.
- **`pcf8591`:** only the 1998 Philips specification was read, from a distributor copy; NXP's current data sheet was not read, so newer electrical data are not covered.
- **`sn74hc164`, `sn74hc573`, `sn74hc244`, `sn74hc125`, `cd4060`, `cd4040`, `cd4093`, `cd4081`, `cd4071`, `cd4069`, `sn74hc393`, `sn74hc157`, `sn74hc273`, `sn74hc374`, `sn74hc574`, `sn74hc541`, `cd4094`:** no second maker's DIP drawing was read, because onsemi lists no DIP for these parts and only confirms the numbering; Nexperia's datasheets answered HTTP 403.
- **`sn74hc573`:** the pin order of the SN74HC373 was not read; the note says only that it differs, on onsemi's word.
- **`cd4066`:** the CD4016B datasheet was not read, and no DIP figure of the SN74HC4066 was read, because TI's current figure is captioned for SOIC and TSSOP only.
- **`cd74hc4067`, `cd4052`, `cd4053`, `cd4047`, `sn74hc148`, `sn74hc153`, `sn74hc175`, `sn74hc193`:** only Texas Instruments' sheets were read, because no second maker's sheet could be opened; the onsemi, NXP and Nexperia addresses tried returned error or HTML pages.
- **`sn74hc125`:** TI's SN74HC126 datasheet was not read, so the note on the 74HC126 rests on onsemi's sheet alone.
- **`cd4060`, `cd4040`, `cd4071`, `cd4081`, `cd4093`, `cd4094`, `cd4026`, `cd4046`, `cd4047`:** the pin figure was read by eye from a scanned page of TI's older sheet, enlarged or rendered; where onsemi's pin assignment was read, it gives the same numbers.
- **`cd4071`:** TI's terminal assignment and its functional diagram give the input letters of each OR pair in the other order; the terminal assignment was followed, and nothing electrical depends on it.
- **`cd4094`:** onsemi's sheet shows two outputs called QS, and the mark that tells them apart is lost in its text layer, so Q'S rests on TI's figure.
- **`cd4049`:** onsemi's MC14050B-specific page was not read (the combined MC14049B/MC14050B document was), and the Nexperia datasheets were not served.
- **`sn74hc151`:** TI's datasheet has no pin function table, so the names rest on its figure and function table.
- **`sn74hc283`:** the SN74HC283 datasheet was not read; the item rests on TI's CD74HC283 sheet, and its figure on a rendered image of one page.
- **`sn74hc123`:** the SN74HC123 datasheet was not read; the item rests on TI's CD74HC123 sheet, and its overbars rest on one rendered page.
- **`cd4026`:** the behaviour of DISPLAY ENABLE OUT and the recommended supply range were not read.
- **`cd4046`:** the advice to tie INHIBIT to VSS when it is unused is derived, not quoted from the datasheet.
- **`cd4047`:** negative-edge triggering through `-TRIGGER` is not described.
- **`l79xx`:** ST's newest revision (Rev 23 or later) could not be opened; Rev 22 was read from a distributor's copy.
- **`lm337`:** the TI revision read is SLVS047L of January 2015, the one that TI's link served.
- **`lm2596`:** the ON/OFF threshold differs between TI (about 1.3 V) and onsemi (typically 1.6 V); the notes give TI's figure and name onsemi's limit.
- **`tl072`:** only TI's datasheets were read, for both parts; ST's sheets could not be fetched, and onsemi has no TL072 datasheet at its usual address.
- **`ne5532`:** the supply limits differ between TI (±18 V absolute maximum) and onsemi (±22 V); the notes state both.
- **`tl494`:** onsemi's current revision lists the SOIC-16 only, so the DIP numbering rests on TI's figure; one TI table calls the output terminals drain and source, while the pin names and test circuits show transistors, and the catalog says collector and emitter.
- **`uc3842`:** the UC3844 and UC3845 rest on TI's sheet alone, since onsemi's sheet covers only the 3842 and 3843.
- **`ir2110`:** whether the 14-lead DIP has no leads at positions 4, 8 and 14 is inferred from the unlabelled positions of the figure.
- **`ir2110`, `ir2104`:** the absolute-maximum tables were read from partly scrambled text layers, and only Infineon's sheets were read.
- **`opto_6n137`:** no second maker's datasheet was read (onsemi and Broadcom did not open); the advice on pin 7 follows the truth table, not a sentence of the sheet.
- **`opto_4n35`:** no second maker's datasheet was read (onsemi and Lite-On did not open); the advice on the base is general practice.
- **`moc3021`:** no second maker's datasheet was read, and the zero-cross behaviour rests on the sheet's description, not on a measurement.
- **`tda2030`:** ST's own server could not be reached, so the ST sheets were read from two distributor copies; the revision of the TDA2030 sheet is unknown, and TI's tab statement is indirect.
- **`icl7660`:** only one maker's datasheet was read (Analog Devices' could not be fetched), and the figures were read from the text layer, not as images.
- **`lm3914`:** only one maker's datasheet was read, and the typical application figures were not viewed.

## Judgement calls on types

Read these before relying on the colours: `V-` and `VCC-` of the op-amps and `COM` of the ULN2003A are `power`, `ANODE` of the TL431 is `ground`. The flash lines of the ESP32
(GPIO6 to GPIO11) and the NodeMCU are `data`, not `io`, so they do not look like free pins. GPIO0 and GPIO1 of the Raspberry Pi are `nc` (reserved for the HAT EEPROM, marked
"do not connect"). Manufacturer pins of OBD-II are `nc` although they can be live, which the function text says.

The judgement calls of the pinouts added in this round, where their records state them: the motor outputs of the L298N, TB6612FNG and L9110S modules are `signal`, as the outputs of `l293d`, and so are the current-sense and fault pins of the BTS7960 and the two sense pins of the DRV8833, which the board ties to ground by default. The bridge outputs of the amplifier modules (MAX98357A, PAM8403, DFPlayer, the speaker outputs of the display boards) are `signal`, because none of them is ground. The two relay contacts of the relay module are `signal`, since they are neither supply nor ground. B- of the TP4056 board is `power`, not `ground`, because it is the negative pole of the cell and is cut from the board ground when the protection trips; IN- and OUT- are `ground`. The flash lines of the ESP-12F and the WROOM-32D modules are `data` with a leave-free note, as the flash lines of the ESP32 and NodeMCU items are. On microcontroller modules the UART pins (RXD and TXD) are `io`, like their other GPIO pins. On the display boards the SPI and colour lines, the pixel clock and the I2C lines are `data`, and the chip selects, data/command, backlight, reset, interrupt and LED lines are `signal`. B0 and B1 of the Arduino Nano ESP32 are `signal`, not `io`, because they are strapping pins with an LED on them; REC of the Nano RP2040 Connect and BOOT of the UNO R4 are `signal`; AREF of the Nano RP2040 Connect is `nc`, as its datasheet says NC. The PROGRAM and ON/OFF pads of the Teensy boards are `signal` and VBAT is `power`. CS of the MAX7219 is `signal`, since it is the LOAD strobe and not a true chip select. V- of the IRF520 module is `signal` (the switched side), with V+ as `power`. The two terminal contacts of the INA219 and the ACS712 are `power`, because they carry the load current. On the display boards added in the second round, the connector GPIOs are `io`; on the Guition JC3248W535, P2.1 (GPIO5) is `io` but not called free, because the battery divider is tied to it, and on the Guition JC8048W550, GPIO17 and GPIO18 are `io` with their shared functions in the text, not called free. The battery minus contact of both Guition boards is `ground`, because the schematic ties it to GND, and the plus contact is `power`. On the WT32-SC01 Plus, the EN and GPIO0 pins of the debug connector are `signal` as the reset and boot lines of the downloader, and the two RS-485 bus lines are `data`, because they are bus lines of the transceiver and not GPIOs.

The judgement calls of the ICs added in this round, where their records state them: the VEE of the analog multiplexers CD4052B and CD4053B is `power`, their channel and common terminals are `io`, and their inhibit and select pins are `signal`; VSS of the CD4066B is `ground`, and its notes say it is also the lower limit of the signal range. The floating supply pins of the gate drivers, VB and VS of the IR2110 and IR2104, are `power`, with VS typed like the V- of an op-amp and not as ground, because it swings to hundreds of volts. The main terminals of the MOC3021 optotriac are `signal`, as T1 and T2 of the `bt136` item are. The oscillator and reset pins of the microcontrollers are `signal` (XTAL1 and XTAL2 of the ATmega32, OSC1 and OSC2 of the PIC16F877A, and the reset pins of the AVR and PIC items), while the port bits that share the oscillator pins (RA6 and RA7 of the PIC16F628A, GP4 and GP5 of the PIC12F675) are `io`. The LM2596's Output is `signal`, not `power`, because it is the switch node, and the output of the ICL7660 is `power`, as a converter output is a supply rail. The EMIT OUT of the LM311 is `signal`, not `ground`, because TI brings the emitter out as an output; the switch and driver pins of the MC34063 and the output transistor pins of the TL494 are `signal`, since they are not supply rails. The negative supplies of the op-amps, of the LM337 and the V- of the LM3914 are `power`, and the zener pin of the CD4046B is `signal`, since it is not a supply pin. In the counters and registers, the counted or stored outputs form a binary word and are `data` (CD4040B, CD4060B, SN74HC193), while the decoded outputs of the CD4017B stay `signal`; the four single buffers of the SN74HC125 are `signal`, and the octal bus parts use `data`. On the TM1637, the segment, digit and key-scan lines are `signal`, and DIO and CLK are `data`, as in the `tm1637_display` module item.
