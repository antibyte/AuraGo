# Sharp DMG-CPU / MGB (LR35902, SM83)

The SM83 is the CPU core inside this Game Boy chip, often called LR35902. The package also carries the LCD, audio, link, key matrix and memory signals. MD and MA belong to video RAM.

Drawing reference — Top view. The opposite face mirrors these positions. DMG and Pocket share the first 24 pins. Many other signals move, including audio, crystal and reset. VIN carries cartridge audio to the mixer. It is not a supply input.

## Evidence

Checked 2026-12-30. Gekkio, Game Boy Complete Technical Reference, appendix D. Nintendo DMG-CPU-06 and MGB schematics. Nintendo service manual, LCD signals.

- <https://gekkio.fi/files/gb-docs/gbctr.pdf#page=175>
- <https://raw.githubusercontent.com/Gekkio/gb-schematics/main/DMG-CPU-06/schematic/DMG-CPU-06.pdf#page=1>
- <https://www.hacktheplanet.be/philez/game-boy-emulator/Game%20Boy%20-%20Complete%20Technical%20Reference.pdf#page=65>
- <https://iceboy.a-singer.de/doc/dmg_cpu_connections.html>
- <https://markfixesstuff.com/wp-content/uploads/2026/11/Nintendo-Game-Boy-Technical-Manual-World-Class-Service.pdf#page=21>
- <https://gbdev.gg8.se/wiki/articles/Gameboy_and_Gameboy_Color_special_modes_and_features>
- <https://gbhwdb.gekkio.fi/consoles/dmg/>
- <https://www.hacktheplanet.be/philez/game-boy-emulator/Game%20Boy%20-%20Complete%20Technical%20Reference.pdf#page=29>
- <https://gbhwdb.gekkio.fi/consoles/dmg/G01440218.html>
- <https://gbhwdb.gekkio.fi/consoles/dmg/GM6058180.html>
- <https://markfixesstuff.com/wp-content/uploads/2026/11/Game-Boy-Pocket-MGB-CPU-Mainboard-Schematic.pdf#page=1>

The perimeter follows the pin numbers in the manufacturer’s top view. Count the contacts on each side before locating the first contact.

## Pin-compatible positions

- DMG-CPU B / DMG-CPU / DMG-CPU A / DMG-CPU C — QFP-80
- MGB — QFP-80

## DMG-CPU B / DMG-CPU / DMG-CPU A / DMG-CPU C

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | A0 | Address bit 0 | data |
| 2 | A1 | Address bit 1 | data |
| 3 | A2 | Address bit 2 | data |
| 4 | A3 | Address bit 3 | data |
| 5 | A4 | Address bit 4 | data |
| 6 | A5 | Address bit 5 | data |
| 7 | A6 | Address bit 6 | data |
| 8 | A7 | Address bit 7 | data |
| 9 | A8 | Address bit 8 | data |
| 10 | A9 | Address bit 9 | data |
| 11 | A10 | Address bit 10 | data |
| 12 | A11 | Address bit 11 | data |
| 13 | A12 | Address bit 12 | data |
| 14 | A13 | Address bit 13 | data |
| 15 | A14 | Address bit 14 | data |
| 16 | A15 | Address bit 15 | data |
| 17 | D0 | Data bit 0 | data |
| 18 | D1 | Data bit 1 | data |
| 19 | D2 | Data bit 2 | data |
| 20 | D3 | Data bit 3 | data |
| 21 | D4 | Data bit 4 | data |
| 22 | D5 | Data bit 5 | data |
| 23 | D6 | Data bit 6 | data |
| 24 | D7 | Data bit 7 | data |
| 25 | MD7 | Video RAM data bit 7 | data |
| 26 | MD6 | Video RAM data bit 6 | data |
| 27 | MD5 | Video RAM data bit 5 | data |
| 28 | MD4 | Video RAM data bit 4 | data |
| 29 | MD3 | Video RAM data bit 3 | data |
| 30 | MD2 | Video RAM data bit 2 | data |
| 31 | MD1 | Video RAM data bit 1 | data |
| 32 | GND | Ground | ground |
| 33 | MD0 | Video RAM data bit 0 | data |
| 34 | MA0 | Video RAM address bit 0 | data |
| 35 | MA1 | Video RAM address bit 1 | data |
| 36 | MA2 | Video RAM address bit 2 | data |
| 37 | MA3 | Video RAM address bit 3 | data |
| 38 | MA4 | Video RAM address bit 4 | data |
| 39 | MA5 | Video RAM address bit 5 | data |
| 40 | MA6 | Video RAM address bit 6 | data |
| 41 | MA7 | Video RAM address bit 7 | data |
| 42 | MA12 | Video RAM address bit 12 | data |
| 43 | /MCS | Video RAM chip select | signal |
| 44 | MA10 | Video RAM address bit 10 | data |
| 45 | /MRD | Video RAM read | signal |
| 46 | MA11 | Video RAM address bit 11 | data |
| 47 | MA9 | Video RAM address bit 9 | data |
| 48 | MA8 | Video RAM address bit 8 | data |
| 49 | /MWR | Video RAM write | signal |
| 50 | LD1 | LCD pixel shade bit 1 | data |
| 51 | LD0 | LCD pixel shade bit 0 | data |
| 52 | CPG | LCD contrast control | signal |
| 53 | CP | LCD shift clock | signal |
| 54 | ST | LCD horizontal start | signal |
| 55 | CPL | Latch LCD segment data | signal |
| 56 | FR | LCD polarity reversal | signal |
| 57 | S | LCD frame sync | signal |
| 58 | VDD | Positive supply | power |
| 59 | SO2 | Left audio output | signal |
| 60 | SO1 | Right audio output | signal |
| 61 | VIN | Cartridge audio input | signal |
| 62 | P15 | Select action buttons | io |
| 63 | P14 | Select directional pad | io |
| 64 | P13 | Start or down | io |
| 65 | P12 | Select or up | io |
| 66 | P11 | B or left | io |
| 67 | P10 | A or right | io |
| 68 | SCK | Link cable serial clock | signal |
| 69 | SIN | Link data input | data |
| 70 | SOUT | Link data output | data |
| 71 | /RES | Reset, active low | signal |
| 72 | GND | Ground | ground |
| 73 | CK2 | Crystal oscillator terminal 2 | signal |
| 74 | CK1 | Crystal oscillator terminal 1 | signal |
| 75 | PHI | Bus clock output | signal |
| 76 | T2 | Test input 2, normally grounded | signal |
| 77 | T1 | Test input 1, normally grounded | signal |
| 78 | /WR | Write strobe, active low | signal |
| 79 | /RD | Read strobe, active low | signal |
| 80 | /CS | Select external RAM | signal |

## MGB

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | A0 | Address bit 0 | data |
| 2 | A1 | Address bit 1 | data |
| 3 | A2 | Address bit 2 | data |
| 4 | A3 | Address bit 3 | data |
| 5 | A4 | Address bit 4 | data |
| 6 | A5 | Address bit 5 | data |
| 7 | A6 | Address bit 6 | data |
| 8 | A7 | Address bit 7 | data |
| 9 | A8 | Address bit 8 | data |
| 10 | A9 | Address bit 9 | data |
| 11 | A10 | Address bit 10 | data |
| 12 | A11 | Address bit 11 | data |
| 13 | A12 | Address bit 12 | data |
| 14 | A13 | Address bit 13 | data |
| 15 | A14 | Address bit 14 | data |
| 16 | A15 | Address bit 15 | data |
| 17 | D0 | Data bit 0 | data |
| 18 | D1 | Data bit 1 | data |
| 19 | D2 | Data bit 2 | data |
| 20 | D3 | Data bit 3 | data |
| 21 | D4 | Data bit 4 | data |
| 22 | D5 | Data bit 5 | data |
| 23 | D6 | Data bit 6 | data |
| 24 | D7 | Data bit 7 | data |
| 25 | /RES | Reset, active low | signal |
| 26 | VIN | Cartridge audio input | signal |
| 27 | SO1 | Right audio output | signal |
| 28 | SO2 | Left audio output | signal |
| 29 | MD7 | Video RAM data bit 7 | data |
| 30 | MD6 | Video RAM data bit 6 | data |
| 31 | MD5 | Video RAM data bit 5 | data |
| 32 | GND | Ground | ground |
| 33 | MD4 | Video RAM data bit 4 | data |
| 34 | MD3 | Video RAM data bit 3 | data |
| 35 | MD2 | Video RAM data bit 2 | data |
| 36 | MD1 | Video RAM data bit 1 | data |
| 37 | MD0 | Video RAM data bit 0 | data |
| 38 | SOUT | Link data output | data |
| 39 | SCK | Link cable serial clock | signal |
| 40 | SIN | Link data input | data |
| 41 | CPG | LCD contrast control | signal |
| 42 | CPL | Latch LCD segment data | signal |
| 43 | ST | LCD horizontal start | signal |
| 44 | LD0 | LCD pixel shade bit 0 | data |
| 45 | LD1 | LCD pixel shade bit 1 | data |
| 46 | CP | LCD shift clock | signal |
| 47 | FR | LCD polarity reversal | signal |
| 48 | S | LCD frame sync | signal |
| 49 | MA0 | Video RAM address bit 0 | data |
| 50 | MA1 | Video RAM address bit 1 | data |
| 51 | MA2 | Video RAM address bit 2 | data |
| 52 | MA3 | Video RAM address bit 3 | data |
| 53 | VDD | Positive supply | power |
| 54 | MA4 | Video RAM address bit 4 | data |
| 55 | MA5 | Video RAM address bit 5 | data |
| 56 | MA6 | Video RAM address bit 6 | data |
| 57 | MA7 | Video RAM address bit 7 | data |
| 58 | MA12 | Video RAM address bit 12 | data |
| 59 | /MCS | Video RAM chip select | signal |
| 60 | MA10 | Video RAM address bit 10 | data |
| 61 | /MRD | Video RAM read | signal |
| 62 | MA11 | Video RAM address bit 11 | data |
| 63 | MA9 | Video RAM address bit 9 | data |
| 64 | MA8 | Video RAM address bit 8 | data |
| 65 | /MWR | Video RAM write | signal |
| 66 | CK1 | Crystal oscillator terminal 1 | signal |
| 67 | CK2 | Crystal oscillator terminal 2 | signal |
| 68 | P15 | Select action buttons | io |
| 69 | P14 | Select directional pad | io |
| 70 | P13 | Start or down | io |
| 71 | P12 | Select or up | io |
| 72 | GND | Ground | ground |
| 73 | P11 | B or left | io |
| 74 | P10 | A or right | io |
| 75 | T2 | Test input 2, normally grounded | signal |
| 76 | T1 | Test input 1, normally grounded | signal |
| 77 | PHI | Bus clock output | signal |
| 78 | /WR | Write strobe, active low | signal |
| 79 | /RD | Read strobe, active low | signal |
| 80 | /CS | Select external RAM | signal |

## Key data

- type — Handheld console system chip
- interface — Game Boy · Game Boy Pocket
