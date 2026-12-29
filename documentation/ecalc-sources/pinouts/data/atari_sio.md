# Atari 800XL · SIO

Atari serial I/O bus with separate clock and data lines for both directions and an audio return.

Drawing reference — Computer pins. The opposite face mirrors these positions. Computer face with the wider edge below. Contact 12 is open on the 800XL but carries +12 V on the original 400 and 800.

## Evidence

Atari 800XL Field Service Manual, fig. 1-9 · Atari SIO protocol reference

- <https://hardwarecomputerist.atariverse.com/media/pdf/manual/Atari%20800XL%20-%20Service%20%28Rev.%202%29.pdf>
- <https://www.atarimax.com/jindroush.atari.org/asio.html>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | CLK_IN | Peripheral clock to computer | signal |
| 2 | CLK_OUT | Computer clock to peripheral | signal |
| 3 | DATA_IN | Serial data to computer | data |
| 4 | GND | Ground | ground |
| 5 | DATA_OUT | Serial data from computer | data |
| 6 | GND | Ground | ground |
| 7 | /COMMAND | Command frame active | signal |
| 8 | MOTOR_CTL | Cassette motor control | signal |
| 9 | /PROCEED | Peripheral proceed request | signal |
| 10 | +5V/RDY | System ready supply | power |
| 11 | AUDIO_IN | External audio input | signal |
| 12 | NC | No connection | nc |
| 13 | /INT | Interrupt request, active low | signal |

## Key data

- type — Atari · 6 + 7
- interface — SIO / POKEY
