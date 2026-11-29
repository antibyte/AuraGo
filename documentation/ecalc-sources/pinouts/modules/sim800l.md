# sim800l — SIM800L GSM module, small red carrier board (12 pads) / SIM800L-GSM-Modul, kleine rote Trägerplatine (12 Pads)

Kind: cross-checked reproductions for the pad order (two vendor documents; the carrier board has no maker document) plus the module maker's hardware design document (SIMCom) for the signals and the supply demand
Pins: 12; types: power 1, ground 1, signal 8, data 2

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| NET | NET | Antenna pad (the wire antenna is soldered here) | Antennenpad (hier wird die Drahtantenne angelötet) | signal |
| VCC | VCC | Supply 3.4 to 4.4 V (4.0 V recommended), bursts up to 2 A | Versorgung 3,4 bis 4,4 V (empfohlen 4,0 V), Stromspitzen bis 2 A | power |
| RST | RST | Reset input, active low (at least 105 ms), 2.8 V level | Reset-Eingang, aktiv low (mindestens 105 ms), 2,8-V-Pegel | signal |
| RXD | RXD | UART data input of the module, 2.8 V level; goes to the controller's TX | UART-Dateneingang des Moduls, 2,8-V-Pegel; an TX des Controllers | data |
| TXD | TXD | UART data output of the module, 2.8 V level; goes to the controller's RX | UART-Datenausgang des Moduls, 2,8-V-Pegel; an RX des Controllers | data |
| GND | GND | Ground | Masse | ground |
| RING | RING | Ring indicator output (RI): low on an incoming call or message | Ruf-Ausgang (RI): low bei eingehendem Anruf oder eingehender Nachricht | signal |
| DTR | DTR | Data terminal ready input: high allows sleep, low wakes the serial port | DTR-Eingang: high erlaubt den Schlafmodus, low weckt die serielle Schnittstelle | signal |
| MIC+ | MIC+ | Microphone input, positive (electret microphone) | Mikrofoneingang, positiv (Elektretmikrofon) | signal |
| MIC- | MIC- | Microphone input, negative | Mikrofoneingang, negativ | signal |
| SPK+ | SPK+ | Speaker output, positive | Lautsprecherausgang, positiv | signal |
| SPK- | SPK- | Speaker output, negative | Lautsprecherausgang, negativ | signal |

The board prints no pin numbers; the pad "numbers" are the labels. (Both vendor figures number the pads 1 NET to 6 GND down the left row and 7 SPK- to 12 RING up the right row; that numbering is the vendors', not the board's.)

## View
Written for the board seen from the component side (the SIM800L module with its label facing you), antenna socket and the large capacitor at the top: `board`, `connector: none`. Left row top to bottom NET, VCC, RST, RXD, TXD, GND; right row top to bottom RING, DTR, MIC+, MIC-, SPK+, SPK-. The SIM card holder is on the other side (Last Minute Engineers).

Basis:
- Last Minute Engineers, figure "SIM800L Pinout" (image viewed): component side, antenna socket at the upper left, left row 1 NET, 2 VCC, 3 RST, 4 RXD, 5 TXD, 6 GND from the top, right row 12 RING, 11 DTR, 10 MIC+, 9 MIC-, 8 SPK+, 7 SPK- from the top.
- components101, figure "SIM800L Pinout" (photo with callouts, viewed): the same view and the same labels at the same pads.

## Sources
1. SIMCom, "SIM800H&SIM800L Hardware Design", V2.02, 2015-07-27, copy at https://www.electrokit.com/upload/product/41018/41018214/SIM800L-SIMCom.pdf — table 2 ("Power supply 3.4V ~4.4V"), pin description (TXD 32 O "Transmit data", RXD 31 I "Receive data", DTR 69 I, RI 68 O "Ring indicator", RESET 49 I "Reset input(Active low)", MIC1P/MIC1N, SPK1P/SPK1N, GSM_ANT 40), section 4.1 ("from 3.4V to 4.4V. Recommended voltage is 4.0V ... sufficient current up to 2A"; "Ensure that the input voltage never drops below 3.0V even when current consumption rises to 2A in the transmit burst"), section 4.2 and table 7 (RESET: VIH min 2.4 V, VIL max 0.6 V, low time 105 ms; "The typical value of RESET pin at High level is 2.8V"), section 4.3 (DTR: "The serial port will be active after DTR pin is pulled to low level for about 50ms"), table 10 and table 44 (VIH 2.1 to 3.1 V, VIL -0.3 to 0.7 V, VOH min 2.4 / typ 2.8 V), level matching ("If the voltage of UART is 3.3V, the following reference circuits are recommended"; "If the voltage of UART is 5V, the following reference circuits are recommended"), table 34 (NETLIGHT: 64 ms on / 800 ms off not registered; 64 ms on / 3000 ms off registered; 64 ms on / 300 ms off GPRS communication). Text layer read. Accessed 2026-11-29.
2. Last Minute Engineers, "Send Receive SMS & Call with SIM800L GSM Module & Arduino", https://lastminuteengineers.com/sim800l-gsm-module-arduino-tutorial/ with the figure https://lastminuteengineers.com/wp-content/uploads/arduino/SIM800L-GSM-Module-Pinout.png — pin list (NET antenna, VCC 3.4 to 4.4 V and not from the Arduino's 5 V or 3.3 V pins, RST low for 100 ms, RxD, TxD, GND, RING normally high and low on a call or text, DTR, MIC±, SPK±); about 2 A in bursts; divider of 10 kΩ and 20 kΩ on the RX line of a 5 V Arduino. Page text and figure read. Accessed 2026-11-29.
3. components101, "SIM800L GSM Module", https://components101.com/wireless/sim800l-gsm-module-pinout-datasheet-equivalent-circuit-specs with the figure https://components101.com/sites/default/files/component_pin/SIM800L-Pinout.jpg — pin table 1 NET to 12 RING with descriptions; supply 3.4 to 4.4 V. Page text and figure read. Accessed 2026-11-29.

## Cross-check
- Pad order: sources 2 and 3 agree pad by pad. Their figures use the same callout style, so they may not be fully independent; the components101 figure is a photo of a real board, the other a drawing.
- NET: both vendor documents call it the antenna pad. (A search excerpt of another site calls NET a network LED output; that page was not read and the claim is not used.)
- Supply and current: sources 1, 2 and 3 agree on 3.4 to 4.4 V; 2 A bursts in sources 1 and 2.
- Logic level: source 2 says "works with 3.3V signals"; SIMCom specifies a 2.8 V interface with at most 3.1 V at an input and draws matching circuits for 3.3 V and for 5 V. The item follows SIMCom.
- Reset time: 100 ms (sources 2 and 3) against at least 105 ms (source 1, table 7); SIMCom's figure is used.

## Choices
- Shape `board` with the two pad rows as `left` and `right`, `connector: none`, component side, antenna socket at the top; pad numbers = labels.
- RXD and TXD `data`; NET, RST, RING, DTR and the audio pads `signal`.
- Not covered: the blue SIM800L boards with a 5 V regulator and level shifter (EVB), SIM800C and SIM900 boards.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| NET | NET | signal | LME figure pin 1; components101 table "NET" |
| VCC | VCC | power | LME figure pin 2; components101 table; SIMCom section 4.1 |
| RST | RST | signal | LME figure pin 3; SIMCom RESET 49, active low |
| RXD | RXD | data | LME figure pin 4; SIMCom RXD 31 |
| TXD | TXD | data | LME figure pin 5; SIMCom TXD 32 |
| RING | RING | signal | LME figure pin 12; SIMCom RI 68 |
| DTR | DTR | signal | LME figure pin 11; SIMCom DTR 69 |

UNVERIFIED: no document of the carrier board's maker exists that I could find, and the two vendor figures may share an origin (same callout style). Which of the module's two audio channels the MIC and SPK pads use was not verified (the function texts name no channel). Clone boards differ; the labels on the board decide.
