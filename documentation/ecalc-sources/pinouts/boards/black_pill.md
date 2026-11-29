# black_pill — WeAct Studio Black Pill (STM32F411CEU6 / STM32F401CCU6) / WeAct Studio Black Pill (STM32F411CEU6 / STM32F401CCU6)

Kind: authoritative maker document for the board (WeAct Studio's repository: schematic V3.1, pinout diagram, board render, release notes) plus STMicroelectronics' datasheets for the pin functions and the 5 V tolerance
Pins: 44; types: power 6; ground 3; signal 1; data 2; io 32; nc 0
Status: complete for the two 20-pin headers and the SWD header of the WeAct board V2.0 to V3.1 (pin definition unchanged across these versions according to the release notes)

## Pins
FT = "5 V tolerant I/O", TC = "Standard 3.3 V I/O" in ST's table 7. "5 V tolerant" is written only where both datasheets mark the pin FT.

| number | name | function en | function de | type |
|---|---|---|---|---|
| P1.1 | 5V | 5 V rail, behind a Schottky diode from USB VBUS | 5-V-Schiene, hinter einer Schottky-Diode von USB-VBUS | power |
| P1.2 | GND | Ground (silk G) | Masse (Aufdruck G) | ground |
| P1.3 | 3V3 | 3.3 V rail (regulator output) | 3,3-V-Schiene (Reglerausgang) | power |
| P1.4 | PB10 | I2C2_SCL; SPI2_SCK; TIM2_CH3; 5 V tolerant | I2C2_SCL; SPI2_SCK; TIM2_CH3; 5-V-tolerant | io |
| P1.5 | PB2 | GPIO; BOOT1; 5 V tolerant | GPIO; BOOT1; 5-V-tolerant | io |
| P1.6 | PB1 | ADC1 channel 9; TIM3_CH4; TIM1_CH3N; 5 V tolerant (not as ADC input) | ADC1-Kanal 9; TIM3_CH4; TIM1_CH3N; 5-V-tolerant (nicht als ADC-Eingang) | io |
| P1.7 | PB0 | ADC1 channel 8; TIM3_CH3; TIM1_CH2N; 5 V tolerant (not as ADC input) | ADC1-Kanal 8; TIM3_CH3; TIM1_CH2N; 5-V-tolerant (nicht als ADC-Eingang) | io |
| P1.8 | PA7 | ADC1 channel 7; SPI1_MOSI; TIM3_CH2; flash MOSI; 5 V tolerant (not as ADC input) | ADC1-Kanal 7; SPI1_MOSI; TIM3_CH2; Flash-MOSI; 5-V-tolerant (nicht als ADC-Eingang) | io |
| P1.9 | PA6 | ADC1 channel 6; SPI1_MISO; TIM3_CH1; flash MISO; 5 V tolerant (not as ADC input) | ADC1-Kanal 6; SPI1_MISO; TIM3_CH1; Flash-MISO; 5-V-tolerant (nicht als ADC-Eingang) | io |
| P1.10 | PA5 | ADC1 channel 5; SPI1_SCK; TIM2_CH1; flash SCK; 5 V tolerant (not as ADC input) | ADC1-Kanal 5; SPI1_SCK; TIM2_CH1; Flash-SCK; 5-V-tolerant (nicht als ADC-Eingang) | io |
| P1.11 | PA4 | ADC1 channel 4; SPI1_NSS; USART2_CK; flash CS; 5 V tolerant (not as ADC input) | ADC1-Kanal 4; SPI1_NSS; USART2_CK; Flash-CS; 5-V-tolerant (nicht als ADC-Eingang) | io |
| P1.12 | PA3 | ADC1 channel 3; USART2_RX; TIM2_CH4; 5 V tolerant (not as ADC input) | ADC1-Kanal 3; USART2_RX; TIM2_CH4; 5-V-tolerant (nicht als ADC-Eingang) | io |
| P1.13 | PA2 | ADC1 channel 2; USART2_TX; TIM2_CH3; 5 V tolerant (not as ADC input) | ADC1-Kanal 2; USART2_TX; TIM2_CH3; 5-V-tolerant (nicht als ADC-Eingang) | io |
| P1.14 | PA1 | ADC1 channel 1; USART2_RTS; TIM2_CH2; 5 V tolerant (not as ADC input) | ADC1-Kanal 1; USART2_RTS; TIM2_CH2; 5-V-tolerant (nicht als ADC-Eingang) | io |
| P1.15 | PA0 | ADC1 channel 0; WKUP1; USART2_CTS; KEY button; F411: 3.3 V only | ADC1-Kanal 0; WKUP1; USART2_CTS; Taster KEY; F411: nur 3,3 V | io |
| P1.16 | NRST | Reset, active low; NRST button (silk R) | Reset, low-aktiv; Taster NRST (Aufdruck R) | signal |
| P1.17 | PC15 | GPIO; OSC32_OUT (32.768 kHz crystal on board); 3 mA max | GPIO; OSC32_OUT (32,768-kHz-Quarz auf der Platine); max. 3 mA | io |
| P1.18 | PC14 | GPIO; OSC32_IN (32.768 kHz crystal on board); 3 mA max | GPIO; OSC32_IN (32,768-kHz-Quarz auf der Platine); max. 3 mA | io |
| P1.19 | PC13 | GPIO; blue LED on board, lit when low; 3 mA max, 2 MHz max, sink only | GPIO; blaue LED auf der Platine, leuchtet bei low; max. 3 mA, max. 2 MHz, nur als Senke | io |
| P1.20 | VBAT | Backup supply input for RTC and backup registers (silk VB) | Pufferversorgungseingang für RTC und Backup-Register (Aufdruck VB) | power |
| P2.1 | PB12 | SPI2_NSS; I2C2_SMBA; TIM1_BKIN; 5 V tolerant | SPI2_NSS; I2C2_SMBA; TIM1_BKIN; 5-V-tolerant | io |
| P2.2 | PB13 | SPI2_SCK; TIM1_CH1N; 5 V tolerant | SPI2_SCK; TIM1_CH1N; 5-V-tolerant | io |
| P2.3 | PB14 | SPI2_MISO; TIM1_CH2N; 5 V tolerant | SPI2_MISO; TIM1_CH2N; 5-V-tolerant | io |
| P2.4 | PB15 | SPI2_MOSI; TIM1_CH3N; 5 V tolerant | SPI2_MOSI; TIM1_CH3N; 5-V-tolerant | io |
| P2.5 | PA8 | MCO_1; TIM1_CH1; I2C3_SCL; USART1_CK; 5 V tolerant | MCO_1; TIM1_CH1; I2C3_SCL; USART1_CK; 5-V-tolerant | io |
| P2.6 | PA9 | USART1_TX; TIM1_CH2; USB VBUS sense; 5 V tolerant | USART1_TX; TIM1_CH2; USB-VBUS-Erkennung; 5-V-tolerant | io |
| P2.7 | PA10 | USART1_RX; TIM1_CH3; USB ID; 5 V tolerant | USART1_RX; TIM1_CH3; USB-ID; 5-V-tolerant | io |
| P2.8 | PA11 | USB D- (wired to the USB socket); USART1_CTS; TIM1_CH4; 5 V tolerant | USB D- (an der USB-Buchse); USART1_CTS; TIM1_CH4; 5-V-tolerant | io |
| P2.9 | PA12 | USB D+ (wired to the USB socket); USART1_RTS; TIM1_ETR; 5 V tolerant | USB D+ (an der USB-Buchse); USART1_RTS; TIM1_ETR; 5-V-tolerant | io |
| P2.10 | PA15 | JTAG JTDI after reset; SPI1_NSS; TIM2_CH1; 5 V tolerant | Nach Reset JTAG JTDI; SPI1_NSS; TIM2_CH1; 5-V-tolerant | io |
| P2.11 | PB3 | JTAG JTDO/SWO after reset; SPI1_SCK; TIM2_CH2; 5 V tolerant | Nach Reset JTAG JTDO/SWO; SPI1_SCK; TIM2_CH2; 5-V-tolerant | io |
| P2.12 | PB4 | JTAG NJTRST after reset; SPI1_MISO; TIM3_CH1; 5 V tolerant | Nach Reset JTAG NJTRST; SPI1_MISO; TIM3_CH1; 5-V-tolerant | io |
| P2.13 | PB5 | SPI1_MOSI; TIM3_CH2; I2C1_SMBA; F411: 3.3 V only | SPI1_MOSI; TIM3_CH2; I2C1_SMBA; F411: nur 3,3 V | io |
| P2.14 | PB6 | I2C1_SCL; USART1_TX; TIM4_CH1; 5 V tolerant | I2C1_SCL; USART1_TX; TIM4_CH1; 5-V-tolerant | io |
| P2.15 | PB7 | I2C1_SDA; USART1_RX; TIM4_CH2; 5 V tolerant | I2C1_SDA; USART1_RX; TIM4_CH2; 5-V-tolerant | io |
| P2.16 | PB8 | I2C1_SCL; TIM4_CH3; 5 V tolerant | I2C1_SCL; TIM4_CH3; 5-V-tolerant | io |
| P2.17 | PB9 | I2C1_SDA; TIM4_CH4; SPI2_NSS; 5 V tolerant | I2C1_SDA; TIM4_CH4; SPI2_NSS; 5-V-tolerant | io |
| P2.18 | 5V | 5 V rail, behind a Schottky diode from USB VBUS | 5-V-Schiene, hinter einer Schottky-Diode von USB-VBUS | power |
| P2.19 | GND | Ground (silk G) | Masse (Aufdruck G) | ground |
| P2.20 | 3V3 | 3.3 V rail (regulator output) | 3,3-V-Schiene (Reglerausgang) | power |
| SWD.1 | 3V3 | 3.3 V rail | 3,3-V-Schiene | power |
| SWD.2 | SWDIO | SWD data, PA13 (JTMS); 5 V tolerant (silk DIO) | SWD-Daten, PA13 (JTMS); 5-V-tolerant (Aufdruck DIO) | data |
| SWD.3 | SWCLK | SWD clock, PA14 (JTCK); 5 V tolerant (silk SCK) | SWD-Takt, PA14 (JTCK); 5-V-tolerant (Aufdruck SCK) | data |
| SWD.4 | GND | Ground | Masse | ground |

## View
Board from the component side (MCU, crystals, buttons BOOT0, NRST and KEY, LEDs PWR and C13), portrait, USB-C socket at the top (`connector: top`), the 4-pin SWD header at the bottom edge. Basis:
- WeAct's top render `images/STM32F411-3D-Model-Render/top.jpg` (looked at): USB-C up; silk of the left column from the top B12, B13, B14, B15, A8, A9, A10, A11, A12, A15, B3, B4, B5, B6, B7, B8, B9, 5V, G, 3V3; right column from the top 5V, G, 3V3, B10, B2, B1, B0, A7, A6, A5, A4, A3, A2, A1, A0, R, C15, C14, C13, VB; SWD header at the bottom, from the left 3V3, DIO, SCK, GND. Square pads at the top left (B12), the top right (5V) and the SWD 3V3.
- The pinout diagram "STM32F4x1Cx v2.0+" in WeAct's README (looked at): the same view with the board pins 1 to 20 down the left side and 40 to 21 down the right side, the CPU pin number of each pad, and the SWD pads 3V3, PA13 (JTMS/SWDIO), PA14 (JTCK/SWCLK), GND from the left.

Lists (USB at the top):
- left (top to bottom): P2.1 … P2.20
- right (top to bottom): P1.1 … P1.20
- SWD header (left to right): SWD.1 … SWD.4, drawn as an inner block

## Header numbers
Schematic V3.1: P2 "Header 20": 1 PB12, 2 PB13, 3 PB14, 4 PB15, 5 PA8, 6 PA9, 7 PA10, 8 PA11, 9 PA12, 10 PA15, 11 PB3, 12 PB4, 13 PB5, 14 PB6, 15 PB7, 16 PB8, 17 PB9, 18 5V, 19 GND, 20 3.3V. P1 "Header 20": 1 5V, 2 GND, 3 3.3V, 4 PB10, 5 PB2, 6 PB1, 7 PB0, 8 PA7, 9 PA6, 10 PA5, 11 PA4, 12 PA3, 13 PA2, 14 PA1, 15 PA0, 16 NRST, 17 PC15, 18 PC14, 19 PC13, 20 VB. P3 "Header 4H" is the SWD header (3.3V, SWDIO, SWCLK, GND).
The pinout diagram counts 1 to 40 instead: board pin n = P2.n for 1 to 20, and board pin 41 − n = P1.n for the right side (40 = P1.1 … 21 = P1.20).

## Sources
1. WeAct Studio, repository WeActStudio.MiniSTM32F4x1, README.md, https://github.com/WeActStudio/WeActStudio.MiniSTM32F4x1 — board family (STM32F401CCU6, STM32F401CEU6, STM32F411CEU6), "Version V3.1, there are three keys, reset key, BOOT0 key, user key", 25 MHz and 32.768 kHz crystals, the warning about boards without logo and version number, ISP mode over PA9/PA10. Accessed 2026-11-29
2. WeAct Studio, pinout diagram, `images/STM32F4x1_PinoutDiagram_RichardBalint.png` in the same repository (drawn by Richard Balint, shown in WeAct's README) — board pins 1 to 40, CPU pins, functions, LED BLUE at PC13, the note "All pins are 5V tolerant on F401. Pins 10 and 41 on F411 are 3.3V only." Looked at. Accessed 2026-11-29
3. WeAct Studio, schematic `Hardware/MiniF4x1Cx_V31 SchDoc.pdf` (V3.1, 4/17/2021) — headers P1, P2, P3; KEY on PA0 through R1 330 Ω; blue LED D2 with R5 1.5 k between 3.3 V and PC13; D4 between VBUS and 5V; USB_DP PA12, USB_DN PA11; SWDIO PA13, SWCLK PA14; flash U3 on PA4 (F_CS), PA5 (SCK), PA6 (MISO), PA7 (MOSI); VBAT through D1 BAT54C; 32.768 kHz crystal on PC14/PC15. Text layer read (the page was not rendered). Accessed 2026-11-29
4. WeAct Studio, `Hardware/README.md` (release notes) — V3.1 "Bottom add short circuit pad, welding pad, `USB C` support output `5V`, support `USB Host`" and "Size unchanged, pin definition unchanged", V3.0 "Button KEY series 330Ω resistance", V2.2/V3.0 "add D4 diode (B5819WS SL)", V2.1 "Flash MISO pin changed from PB4 to PA6", V1.3 "Add user KEY (PA0)". Accessed 2026-11-29
5. WeAct Studio, top render `images/STM32F411-3D-Model-Render/top.jpg` — silk and pad positions; looked at. Accessed 2026-11-29
6. STMicroelectronics, STM32F411xC STM32F411xE datasheet, DocID026289 Rev 7 (December 2017), copy in WeAct's repository `Datasheet/STM32F411CEU6_Datasheet.pdf` — table 7 (FT, TC), table 8 pin definitions, UFQFPN48 column with I/O structure and functions, notes 2 to 4. Text extracted and read row by row. Accessed 2026-11-29
7. STMicroelectronics, STM32F401xB STM32F401xC datasheet, DocID024738 Rev 10 (December 2017), copy in WeAct's repository `Datasheet/STM32F401CCU6_Datasheet.pdf` — front page "All IO ports 5 V tolerant", table 7 (FT only), table 8 pin definitions, notes 2 to 4. Text extracted and read. Accessed 2026-11-29

## Cross-check
Schematic (3) against the pinout diagram (2) and the render (5): P2.1 to P2.20 equal the diagram's board pins 1 to 20 and the left silk from the top; P1.1 to P1.20 equal the diagram's board pins 40 to 21 and the right silk from the top. SWD: render and diagram agree on 3V3, DIO, SCK, GND from the left. Match on all 44.
CPU pin numbers printed in the diagram equal ST's UFQFPN48 column (PB12 = 25, PA0 = 10, PB5 = 41, PC13 = 2, NRST = 7, PA13 = 34).
5 V tolerance: ST's F411 table 8 gives TC for PA0-WKUP (pin 10) and PB5 (pin 41) and FT for every other I/O on the headers; ST's F401 table 8 gives FT for all, PA0 and PB5 included. This equals the diagram's note. Both datasheets carry note 4, "FT = 5 V tolerant except when in analog mode or oscillator mode (for PC14, PC15, PH0 and PH1)", and note 2 on PC13 to PC15 (3 mA, 2 MHz, 30 pF, not as a current source).

Differences found:
- ST's absolute maximum table of the F411 groups "FT and TC pins" under VDD + 4.0 V, while table 7 defines TC as "Standard 3.3 V I/O". The item follows table 7 and 8 and marks PA0 and PB5 of the F411 as 3.3 V only.
- Functions: the list keeps to functions that both datasheets show for the pin; F411-only functions (SPI4, SPI5, I2S4, I2S5) are left out.

## Choices
- Header ids P1 and P2 from the schematic; the diagram's 1 to 40 are named in the doc.
- The SWD header is an inner block SWD.1 to SWD.4, counted from left to right as drawn, like the Blue Pill item: a `bottom` list would make each pad as wide as the longest number of the board. The schematic calls it P3; its pin numbers were not confirmed, so they are not used.
- Names are the port names; silk short forms (B12, R, VB, G) are in `function` where they differ.
- "5 V tolerant" in `function` only where both chips are FT; PA0 and PB5 say "F411: 3.3 V only" and carry a pin note. ADC-capable pins say "not as ADC input" because of ST's note 4.
- STM32F401CEU6 boards were not checked against their own datasheet (the STM32F401xD/xE document was not read).

## Spot-check
| pin | catalog | source |
|---|---|---|
| P2.1 | PB12, top left | schematic P2.1; diagram board pin 1, CPU 25; render B12 |
| P2.13 | PB5, F411 3.3 V only | schematic P2.13; diagram CPU 41 and note; ST F411 TC, F401 FT |
| P2.18 | 5V | schematic P2.18; diagram board pin 18; render 5V |
| P1.1 | 5V, top right | schematic P1.1; diagram board pin 40; render 5V |
| P1.15 | PA0, KEY | schematic P1.15 and R1/SW1; diagram CPU 10; ST F411 TC |
| P1.16 | NRST | schematic P1.16; diagram board pin 25; render R |
| P1.19 | PC13, LED | schematic P1.19, D2; diagram LED BLUE |
| P1.20 | VBAT | schematic P1.20 VB; diagram VBAT; render VB |
| SWD.2 | SWDIO = PA13 | diagram; render DIO |

UNVERIFIED: nothing among the 44 pins. Weak points: the schematic was read from its text layer only (no render), so the LED polarity (3.3 V → R5 → D2 → PC13) and the place of D4 rest on the order of the extracted net names plus ST's rule that PC13 must not source current; copies of the board without the WeAct logo may differ; older WeAct versions before V2.0 were not checked. What the solder pad on the underside of V3.1 connects electrically is not established: the notes quote WeAct's release note verbatim and add no reading of it (whether bridging it bypasses D4 was not checked; the schematic was read as text only).
