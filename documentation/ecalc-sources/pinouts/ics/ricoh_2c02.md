# Ricoh RP2C02 / RP2C07 / 2C03–2C05

The PPU draws NES backgrounds and sprites. The CPU accesses registers over D0–D7, while the PPU fetches graphics on a separate bus with multiplexed low address bits.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. Pins 14–17 and 21 change function on RGB hardware. A composite video amplifier cannot be wired to the same signals as the three RGB channels and sync.

## Evidence

Checked 2026-12-30. NESdev PPU pinout, revision list and package photographs. Martin Korth, Everynes, CPU and PPU pinouts.

- <https://www.nesdev.org/wiki/PPU_pinout>
- <https://www.nesdev.org/wiki/PPU_variants>
- <https://d1.amobbs.com/bbs_upload782111/files_28/ourdev_551332.pdf#page=103>

## Pin-compatible positions

- RP2C02G-0 / RC2C02C / RP2C02 / RP2C02A / RP2C02B / RP2C02C / RP2C02D / RP2C02D-0 / RP2C02E / RP2C02E-0 / RP2C02H-0 / RP2C07 / RP2C07-0 / RP2C07A-0 — DIP-40 / CDIP-40
- RC2C03 / RC2C03B / RC2C03C / RC2C05-01 / RC2C05-02 / RC2C05-03 / RC2C05-04 / RC2C05-99 / RP2C03B / RP2C03C / RP2C04 0001 / RP2C04 0002 / RP2C04 0003 / RP2C04 0004 — CDIP-40. The RGB PPU sends colour on pins 14–16 and composite sync on pin 21. Unlike composite PPUs, pin 17 is ground.

## RP2C02G-0 NTSC · DIP-40

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | R/W | Read high, write low | signal |
| 2 | D0 | CPU data bit 0 | data |
| 3 | D1 | CPU data bit 1 | data |
| 4 | D2 | CPU data bit 2 | data |
| 5 | D3 | CPU data bit 3 | data |
| 6 | D4 | CPU data bit 4 | data |
| 7 | D5 | CPU data bit 5 | data |
| 8 | D6 | CPU data bit 6 | data |
| 9 | D7 | CPU data bit 7 | data |
| 10 | A2 | CPU register address bit 2 | data |
| 11 | A1 | CPU register address bit 1 | data |
| 12 | A0 | CPU register address bit 0 | data |
| 13 | /CS | Chip select, active low | signal |
| 14 | EXT0 | External pixel bit 0 | data |
| 15 | EXT1 | External pixel bit 1 | data |
| 16 | EXT2 | External pixel bit 2 | data |
| 17 | EXT3 | External pixel bit 3 | data |
| 18 | CLK | System clock | signal |
| 19 | /INT | Vertical blank interrupt to CPU NMI | signal |
| 20 | GND | Ground | ground |
| 21 | VOUT | Composite video output | signal |
| 22 | /RST | Reset, active low | signal |
| 23 | /WR | PPU memory write | signal |
| 24 | /RD | PPU memory read | signal |
| 25 | A13 | PPU address bit 13 | data |
| 26 | A12 | PPU address bit 12 | data |
| 27 | A11 | PPU address bit 11 | data |
| 28 | A10 | PPU address bit 10 | data |
| 29 | A9 | PPU address bit 9 | data |
| 30 | A8 | PPU address bit 8 | data |
| 31 | AD7 | Multiplexed PPU address and data bit 7 | data |
| 32 | AD6 | Multiplexed PPU address and data bit 6 | data |
| 33 | AD5 | Multiplexed PPU address and data bit 5 | data |
| 34 | AD4 | Multiplexed PPU address and data bit 4 | data |
| 35 | AD3 | Multiplexed PPU address and data bit 3 | data |
| 36 | AD2 | Multiplexed PPU address and data bit 2 | data |
| 37 | AD1 | Multiplexed PPU address and data bit 1 | data |
| 38 | AD0 | Multiplexed PPU address and data bit 0 | data |
| 39 | ALE | Address latch strobe | signal |
| 40 | VCC | Positive supply | power |

## RC2C03 RGB · CDIP-40

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | R/W | Read high, write low | signal |
| 2 | D0 | CPU data bit 0 | data |
| 3 | D1 | CPU data bit 1 | data |
| 4 | D2 | CPU data bit 2 | data |
| 5 | D3 | CPU data bit 3 | data |
| 6 | D4 | CPU data bit 4 | data |
| 7 | D5 | CPU data bit 5 | data |
| 8 | D6 | CPU data bit 6 | data |
| 9 | D7 | CPU data bit 7 | data |
| 10 | A2 | CPU register address bit 2 | data |
| 11 | A1 | CPU register address bit 1 | data |
| 12 | A0 | CPU register address bit 0 | data |
| 13 | /CS | Chip select, active low | signal |
| 14 | RED | Analog red video | signal |
| 15 | GREEN | Analog green video | signal |
| 16 | BLUE | Analog blue video | signal |
| 17 | GND | Ground | ground |
| 18 | CLK | System clock | signal |
| 19 | /INT | Vertical blank interrupt to CPU NMI | signal |
| 20 | GND | Ground | ground |
| 21 | CSYNC | Composite sync output | signal |
| 22 | /RST | Reset, active low | signal |
| 23 | /WR | PPU memory write | signal |
| 24 | /RD | PPU memory read | signal |
| 25 | A13 | PPU address bit 13 | data |
| 26 | A12 | PPU address bit 12 | data |
| 27 | A11 | PPU address bit 11 | data |
| 28 | A10 | PPU address bit 10 | data |
| 29 | A9 | PPU address bit 9 | data |
| 30 | A8 | PPU address bit 8 | data |
| 31 | AD7 | Multiplexed PPU address and data bit 7 | data |
| 32 | AD6 | Multiplexed PPU address and data bit 6 | data |
| 33 | AD5 | Multiplexed PPU address and data bit 5 | data |
| 34 | AD4 | Multiplexed PPU address and data bit 4 | data |
| 35 | AD3 | Multiplexed PPU address and data bit 3 | data |
| 36 | AD2 | Multiplexed PPU address and data bit 2 | data |
| 37 | AD1 | Multiplexed PPU address and data bit 1 | data |
| 38 | AD0 | Multiplexed PPU address and data bit 0 | data |
| 39 | ALE | Address latch strobe | signal |
| 40 | VCC | Positive supply | power |

## Key data

- type — Picture processing unit
- interface — NES · Famicom · VS. System
