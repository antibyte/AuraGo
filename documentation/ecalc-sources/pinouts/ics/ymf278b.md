# Yamaha YMF278B · OPL4

The OPL4 combines FM synthesis with PCM playback from external sample memory. The MSX MoonSound cartridge uses these capabilities to play multi-channel arrangements.

Drawing reference — Top view. The opposite face mirrors these positions. DO0 carries FM, DO1 carries PCM and DO2 carries the mix. They feed a digital audio converter. The package has 24 pins per long side and 16 per short side. Leave both test inputs open.

## Evidence

Checked 2026-12-30. Yamaha YMF278B OPL4, pin layout and descriptions on pages 2–4. YMF278B-F and YMF278B-S mechanical drawings.

- <https://www.quarter-dev.info/archives/yamaha/YMF278B.pdf#page=2>
- <https://www.quarter-dev.info/archives/yamaha/YMF278B.pdf#page=3>
- <https://www.quarter-dev.info/archives/yamaha/YMF278B.pdf#page=4>
- <https://www.quarter-dev.info/archives/yamaha/YMF278B.pdf#page=19>
- <https://map.grauw.nl/resources/sound/yamaha_ymf278b.pdf#page=2>

The perimeter follows the pin numbers in the manufacturer’s top view. Count the contacts on each side before locating the first contact.

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | A0 | CPU register address bit 0 | data |
| 2 | A1 | CPU register address bit 1 | data |
| 3 | A2 | CPU register address bit 2 | data |
| 4 | /CS | Chip select, active low | signal |
| 5 | /RD | Read strobe, active low | signal |
| 6 | /WR | Write strobe, active low | signal |
| 7 | /IC | Initial clear with pull-up | signal |
| 8 | VDD | +5 V supply | power |
| 9 | /IRQ | Open-drain interrupt output | signal |
| 10 | D0 | Data bit 0 | data |
| 11 | D1 | Data bit 1 | data |
| 12 | D2 | Data bit 2 | data |
| 13 | D3 | Data bit 3 | data |
| 14 | D4 | Data bit 4 | data |
| 15 | D5 | Data bit 5 | data |
| 16 | D6 | Data bit 6 | data |
| 17 | D7 | Data bit 7 | data |
| 18 | VSS | Ground | ground |
| 19 | CLKO | 16.9344 MHz clock output | signal |
| 20 | BCO | DAC bit clock | signal |
| 21 | LRO | Left/right clock for DAC | signal |
| 22 | DO0 | FM digital output | data |
| 23 | DO1 | PCM digital output | data |
| 24 | DO2 | Mixed FM and PCM output | data |
| 25 | /MCS0 | Sample memory select 0 | signal |
| 26 | /MCS1 | Sample memory select 1 | signal |
| 27 | /MCS2 | Sample memory select 2 | signal |
| 28 | /MCS3 | Sample memory select 3 | signal |
| 29 | /MCS4 | Sample memory select 4 | signal |
| 30 | /MCS5 | Sample memory select 5 | signal |
| 31 | NC | No connection | nc |
| 32 | VDD | +5 V supply | power |
| 33 | NC | No connection | nc |
| 34 | NC | No connection | nc |
| 35 | NC | No connection | nc |
| 36 | /MCS6 | Sample memory select 6 | signal |
| 37 | VSS | Ground | ground |
| 38 | /MCS7 | Sample memory select 7 | signal |
| 39 | /MCS8 | Sample memory select 8 | signal |
| 40 | /MCS9 | Sample memory select 9 | signal |
| 41 | MD4 | Sample memory data bit 4 | data |
| 42 | MD3 | Sample memory data bit 3 | data |
| 43 | MD5 | Sample memory data bit 5 | data |
| 44 | MD2 | Sample memory data bit 2 | data |
| 45 | WCO | DAC word clock | signal |
| 46 | MD6 | Sample memory data bit 6 | data |
| 47 | MD1 | Sample memory data bit 1 | data |
| 48 | MD7 | Sample memory data bit 7 | data |
| 49 | MD0 | Sample memory data bit 0 | data |
| 50 | /MRD | External memory read | signal |
| 51 | MA16 | Sample memory address bit 16 | data |
| 52 | MA0 | Sample memory address bit 0 | data |
| 53 | MA15 | Sample memory address bit 15 | data |
| 54 | MA1 | Sample memory address bit 1 | data |
| 55 | VDD | +5 V supply | power |
| 56 | MA14 | Sample memory address bit 14 | data |
| 57 | MA2 | Sample memory address bit 2 | data |
| 58 | MA13 | Sample memory address bit 13 | data |
| 59 | MA3 | Sample memory address bit 3 | data |
| 60 | MA12 | Sample memory address bit 12 | data |
| 61 | MA4 | Sample memory address bit 4 | data |
| 62 | MA11 | Sample memory address bit 11 | data |
| 63 | MA5 | Sample memory address bit 5 | data |
| 64 | MA10 | Sample memory address bit 10 | data |
| 65 | VSS | Ground | ground |
| 66 | /MWR | External memory write | signal |
| 67 | MA6 | Sample memory address bit 6 | data |
| 68 | MA9 | Sample memory address bit 9 | data |
| 69 | MA7 | Sample memory address bit 7 | data |
| 70 | MA8 | Sample memory address bit 8 | data |
| 71 | MA17 | Sample memory address bit 17 | data |
| 72 | VDD | +5 V supply | power |
| 73 | MA18 | Sample memory address bit 18 | data |
| 74 | MA19 | Sample memory address bit 19 | data |
| 75 | MA20 | Sample memory address bit 20 | data |
| 76 | XO | Crystal oscillator output | signal |
| 77 | XI | Crystal input or master clock | signal |
| 78 | VSS | Ground | ground |
| 79 | /TST1 | Test input 1, leave open | signal |
| 80 | /TST2 | Test input 2, leave open | signal |

## Key data

- type — FM and wavetable sound generator
- interface — OPL4 · MSX
