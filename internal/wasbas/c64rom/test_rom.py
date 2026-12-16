# SPDX-License-Identifier: MIT
"""Run the binary images in an independent NMOS 6502 with a small test bus."""
import unittest

from py65.devices.mpu6502 import MPU

import build

IMAGES, SYM = build.build()


class Bus:
    def __init__(self):
        self.ram = bytearray(65536)
        self.ram[0xa000:0xc000] = IMAGES["basic.bin"]
        self.ram[0xe000:] = IMAGES["kernal.bin"]
        self.keys = [255] * 8
        self.cpu = MPU(memory=self, pc=None)
        self.output = bytearray()
        self.rows = 312

    def __getitem__(self, addr):
        if addr in (0xd011, 0xd012):
            row = (self.cpu.processorCycles // 63) % self.rows
            if addr == 0xd012:
                return row & 255
            return (self.ram[addr] & 127) | ((row >> 1) & 128)
        if addr == 0xdc01:
            value = 255
            for i, mask in enumerate(self.keys):
                if not self.ram[0xdc00] & (1 << i):
                    value &= mask
            return value
        if addr == 0xdd00:
            return self.ram[addr] | 192
        if 0xd020 <= addr <= 0xd02e:
            return self.ram[addr] | 0xf0
        return self.ram[addr]

    def __setitem__(self, addr, value):
        if 0xa000 <= addr < 0xc000 or addr >= 0xe000:
            raise AssertionError(f"unexpected ROM write at {addr:04x}")
        self.ram[addr] = value

    def word(self, p):
        return self[p] | self[p+1] << 8

    def run_to(self, addr, steps=400000):
        for _ in range(steps):
            if self.cpu.pc == addr:
                return
            if self.cpu.pc == 0xffd2:
                self.output.append(self.cpu.a)
            if self.cpu.disassemble[self[self.cpu.pc]][0] == "???":
                raise AssertionError(f"illegal opcode at {self.cpu.pc:04x}")
            self.cpu.step()
        raise AssertionError(f"time limit at {self.cpu.pc:04x}, output {self.output[-120:]}")

    def boot(self):
        self.run_to(SYM["await_key"])

    def enter(self, text):
        self.output.clear()
        for ch in text + "\r":
            self.ram[0x277] = ord(ch)
            self.ram[0xc6] = 1
            self.cpu.step()
            self.boot()
        return self.output.decode("latin1").replace("\r", "\n").replace("\x1d", " ")[len(text)+1:]

    def call(self, addr, a=0, x=0, y=0, carry=False):
        self.cpu.a, self.cpu.x, self.cpu.y = a, x, y
        self.cpu.p = (self.cpu.p & 254) | int(carry)
        self.cpu.stPushWord(0xc0fe)
        self.cpu.pc = addr
        self.run_to(0xc0ff)
        return self.cpu.a, self.cpu.x, self.cpu.y, self.cpu.p & 1


class Basic(unittest.TestCase):
    def setUp(self):
        self.bus = Bus()
        self.bus.boot()
        self.enter = self.bus.enter

    def test_cold(self):
        self.assertIn(b"READY.", self.bus.output)
        self.assertEqual(self.bus.word(0x2b), 0x801)
        self.assertEqual(self.bus.word(0x2d), 0x803)
        self.assertEqual(self.bus.word(0x37), 0xa000)
        self.assertEqual(self.bus[0x2a6], 1)
        self.assertEqual(self.bus.ram[0x42f:0x433], bytes([42]*4))

    def test_direct(self):
        self.assertIn(" 14 ", self.enter("PRINT 2+3*4"))
        self.assertIn(" 20 ", self.enter("?(2+3)*4"))
        self.assertIn(" 8 ", self.enter("?2^3"))
        self.assertIn("-6.66666667 ", self.enter("?-20/3"))
        self.assertIn(" 5 ", self.enter("?12 AND 5 OR 1"))
        self.enter("POKE53280,3:POKE53281,1")
        self.assertEqual(self.bus[0xd020], 243)
        self.assertIn(" 241 ", self.enter("?PEEK(53281)"))

    def test_edit_list_run(self):
        self.enter('20 PRINT "HELLO ";A')
        self.enter("10 A=7")
        self.enter("15 REM GOTO")
        self.enter("10 A=A+1")
        self.enter("30 IF A<8 THEN 10")
        self.enter("15")
        self.assertIn('10 A=A+1\n20 PRINT "HELLO ";A\n30 IF A<8 THEN 10', self.enter("LIST"))
        output = self.enter("RUN")
        self.assertEqual(output.count("HELLO"), 8, output)
        self.enter("NEW")
        self.assertEqual(self.bus.word(0x801), 0)
        self.assertEqual(self.bus.word(0x2d), 0x803)

    def test_token_format(self):
        self.enter('10 PRINT "A"')
        self.assertEqual(self.bus.ram[0x801:0x80d], bytes.fromhex("0B080A009920224122000000"))
        # Independently constructed PRG payload: 10 POKE 1024,65
        record = bytes.fromhex("0E080A0097313032342C3635000000")
        self.bus.ram[0x801:0x801+len(record)] = record
        self.bus.ram[0x2d:0x2f] = bytes([0x10, 8])
        self.enter("RUN")
        self.assertEqual(self.bus[1024], 65)

    def test_loops(self):
        self.enter("10 FOR I=3 TO 1 STEP -1:GOSUB 100:NEXT I")
        self.enter("20 END")
        self.enter("100 PRINT I*I;:RETURN")
        self.assertIn(" 9  4  1 ", self.enter("RUN"))
        self.assertIn(" 55 ", self.enter("S=0:FOR I=1TO10:S=S+I:NEXT:PRINT S"))

    def test_sys(self):
        self.bus.ram[0xc000:0xc006] = bytes.fromhex("A94120D2FF60")
        self.assertIn("A", self.enter("SYS49152"))
        self.assertEqual(self.bus[0x30c], 65)

    def test_data_and_arrays(self):
        self.enter('10 DATA 12,-3,"A,B"')
        self.enter("20 READ A,B,C$:PRINT A+B;C$")
        self.assertIn(" 9 A,B", self.enter("RUN"))
        self.assertIn(" 121 ", self.enter("DIM Z(20):Z(12)=11:PRINT Z(12)^2"))

    def test_text(self):
        self.enter('A$="ABC"')
        self.assertIn("ABC 3 ", self.enter("PRINT A$;LEN(A$)"))
        self.assertIn("BC", self.enter("PRINT RIGHT$(A$,2)"))
        self.assertIn("B", self.enter("PRINT MID$(A$,2,1)"))
        self.assertIn("AB", self.enter("PRINT LEFT$(A$,2)"))
        self.assertIn("A", self.enter("PRINT CHR$(65)"))

    def test_numeric(self):
        for command, expected in (("5/2", "2.5"), ("0.1+0.2", ".3"), ("65535", "65535"),
                                  ("32767+1", "32768"), ("INT(-2.5)", "-3"),
                                  ("SQR(81)", "9"), ("2^20", "1048576"),
                                  ("1/3", ".333333333"), ("SGN(-1)", "-1")):
            with self.subTest(command=command):
                self.assertEqual(self.enter("?" + command).splitlines()[0].strip(), expected)
        self.assertIn(" 1  1.5  2 ", self.enter("FOR I=1 TO 2 STEP .5:PRINT I;:NEXT"))

    def test_functions(self):
        for term, expected in (("SIN(0)", 0), ("COS(0)", 1), ("COS(1)", .5403),
                               ("SIN(1)", .8415), ("TAN(.25)", .2553), ("ATN(1)", .7854),
                               ("LOG(2)", .6931), ("EXP(1)", 2.7183)):
            with self.subTest(term=term):
                result = self.enter("?" + term).splitlines()[0]
                self.assertAlmostEqual(float(result), expected, delta=.002)
        value = float(self.enter("?RND(1)").splitlines()[0])
        self.assertTrue(0 <= value < 1)
        self.bus.ram[0xdc04:0xdc06] = bytes([128, 0])
        self.assertEqual(float(self.enter("?RND(0)").splitlines()[0]), .5)
        self.bus.ram[0xdc04:0xdc06] = bytes([0, 0])
        self.bus.ram[0xdc08] = 32
        self.assertEqual(float(self.enter("?RND(0)").splitlines()[0]), 32 / 65536)

    def test_comparison(self):
        self.enter('A$="ABC"')
        self.assertIn(" 9 ", self.enter('IF A$="ABC" THEN PRINT 9'))
        self.assertIn("-1 ", self.enter('PRINT ("A"<"B")'))
        self.assertIn(" 0 ", self.enter('PRINT ("ABC"<>"ABC")'))

    def test_fn_and_ranges(self):
        self.enter("10 DEF FN F(X)=X*X")
        self.enter("20 X=9:PRINT FN F(3);X")
        self.enter("30 END")
        self.assertIn(" 9  9 ", self.enter("RUN"))
        listing = self.enter("LIST 20-30")
        self.assertNotIn("10 DEF", listing)
        self.assertIn("30 END", listing)
        self.assertNotIn("30 END", self.enter("LIST 20"))

    def test_strings_and_exponents(self):
        self.enter('A$="A"')
        self.enter('A$=A$+"B"+CHR$(67)')
        self.assertIn("ABC", self.enter("?A$"))
        self.assertIn(" 1000 ", self.enter("PRINT 1E3"))
        self.assertIn(" 1E-03 ", self.enter("PRINT 1E-3"))
        self.assertIn(" .25 ", self.enter("PRINT 2^-2"))

    def test_float_storage(self):
        for value, expected in (("0", "0000000000"), ("1", "8100000000"),
                                ("1.5", "8140000000"), ("-2", "8280000000")):
            self.enter("A=" + value)
            cell = self.bus.word(45) + 2
            self.assertEqual(self.bus.ram[cell:cell+5], bytes.fromhex(expected))

    def test_errors(self):
        self.assertIn("SYNTAX  ERROR", self.enter("XYZ"))
        self.assertIn("DIVISION BY ZERO  ERROR", self.enter("PRINT 3/0"))
        self.assertIn("UNDEF'D STATEMENT", self.enter("GOTO 1234"))
        self.assertIn("DEVICE NOT PRESENT", self.enter('LOAD "X",8'))
        self.assertIn(" 10 ", self.enter("PRINT 4+6"))


class Kernal(unittest.TestCase):
    def setUp(self):
        self.b = Bus()
        self.b.boot()
        self.call = self.b.call

    def test_sizes_and_table(self):
        self.assertEqual(list(map(len, IMAGES.values())), [4096, 8192, 8192])
        for i in range(0xff81, 0xfff6, 3):
            self.assertIn(self.b[i], (0x4c, 0x6c), hex(i))
            addr = self.b.word(i+1)
            if self.b[i] == 0x6c:
                self.assertIn(addr, range(0x31a, 0x334, 2))
                addr = self.b.word(addr)
            self.assertGreaterEqual(addr, 0xe000)
            self.assertLess(addr, 0xff81)
        self.assertEqual(self.b.word(0xfffc), 0xfce2)
        self.assertEqual(self.b.word(0xfffa), 0xfe43)
        self.assertEqual(self.b.word(0xfffe), 0xff48)

    def test_other_video_system(self):
        b = Bus()
        b.rows = 263
        b.boot()
        self.assertEqual(b[0x2a6], 0)
        self.assertEqual(b.word(0xdc04), 0x4294)

    def test_cart(self):
        b = Bus()
        b.ram[0x8000:0x8009] = bytes.fromhex("00810082C3C2CD3830")
        b.run_to(0x8100)

    def test_vectors(self):
        old = self.b.word(0x326)
        self.call(0xff8d, x=0, y=12, carry=True)
        self.assertEqual(self.b.word(0xc12), old)
        self.b.ram[0xc12:0xc14] = b"\x00\xc0"
        self.b.ram[0xc000:0xc004] = bytes.fromhex("8D000460")
        self.call(0xff8d, x=0, y=12)
        self.call(0xffd2, 65)
        self.assertEqual(self.b[1024], 65)
        self.call(0xff8a)
        self.assertEqual(self.b.word(0x326), old)

    def test_screen(self):
        self.assertEqual(self.call(0xffed)[1:3], (40, 25))
        self.assertEqual(self.call(0xfff3)[1:3], (0, 0xdc))
        self.call(0xffd2, 147)
        self.call(0xfff0, x=4, y=7)
        self.assertEqual(self.call(0xfff0, carry=True)[1:3], (4, 7))
        self.call(0xffd2, 28)
        self.assertEqual(self.call(0xffd2, 65, 17, 18), (65, 17, 18, 0))
        self.assertEqual(self.b[1024+167], 1)
        self.assertEqual(self.b[0xd800+167], 2)
        self.call(0xffd2, 18)
        self.call(0xffd2, 66)
        self.assertEqual(self.b[1024+168], 130)
        self.call(0xfff0, x=24, y=39)
        self.call(0xffd2, 67)
        self.assertEqual(self.b[1024+127], 1)
        self.assertEqual(self.b[0xd800+127], 2)
        self.assertEqual(self.b[1024+959], 131)
        self.assertEqual(self.call(0xfff0, carry=True)[1:3], (24, 0))

    def test_time_and_interrupts(self):
        self.call(0xffdb, 255, 25, 79)
        self.assertEqual(self.call(0xffde)[:3], (255, 25, 79))
        self.call(0xffea)
        self.assertEqual(self.call(0xffde)[:3], (0, 0, 0))
        cpu = self.b.cpu
        cpu.a, cpu.x, cpu.y = 31, 32, 33
        cpu.p &= ~4
        sp = cpu.sp
        cpu.irq()
        self.b.run_to(0xc0ff)
        self.assertEqual((cpu.a, cpu.x, cpu.y, cpu.sp), (31, 32, 33, sp))
        self.assertEqual(self.b[0xa2], 1)
        cpu.nmi()
        self.b.run_to(0xc0ff)
        self.assertEqual(cpu.sp, sp)
        self.b.ram[0xc100:0xc102] = b"\x00\xea"
        cpu.pc = 0xc100
        self.b.boot()
        self.assertIn(b"READY.", self.b.output)

    def test_scan_queue(self):
        self.assertEqual(self.call(0xffe4)[0], 0)
        self.b.keys[1] &= ~4
        self.call(0xff9f)
        self.call(0xff9f)
        self.assertEqual(self.b[0xc6], 1)
        self.assertEqual(self.call(0xffe4)[0], ord("A"))
        self.b.keys[1] = 255
        self.call(0xff9f)
        self.b.keys[7] &= ~8
        self.b.keys[1] &= ~128
        self.call(0xff9f)
        self.assertEqual(self.call(0xffe4)[0], 34)
        self.b.keys[7] &= ~128
        self.call(0xffea)
        self.call(0xffe1)
        self.assertTrue(self.b.cpu.p & 2)

    def test_memory_limits(self):
        for addr, expected in ((0xff99, (0, 160)), (0xff9c, (0, 8))):
            self.assertEqual(self.call(addr, carry=True)[1:3], expected)
            self.call(addr, x=12, y=56)
            self.assertEqual(self.call(addr, carry=True)[1:3], (12, 56))

    def test_logical_files(self):
        for number, dev in ((1, 0), (2, 3)):
            self.call(0xffba, number, dev, 0)
            self.assertEqual(self.call(0xffc0)[3], 0)
            self.assertEqual(self.call(0xffc0)[::3], (2, 1))
        self.assertEqual(self.b[0x98], 2)
        self.assertEqual(self.call(0xffc6, x=1)[3], 0)
        self.assertEqual(self.call(0xffc9, x=2)[3], 0)
        self.assertEqual(self.call(0xffc9, x=1)[::3], (7, 1))
        self.call(0xffc3, 1)
        self.assertEqual(self.b[0x259], 2)
        self.call(0xffe7)
        self.assertEqual(self.b[0x98], 0)
        self.assertEqual(self.call(0xffc6, x=2)[::3], (3, 1))

    def test_drive_absent(self):
        self.call(0xffba, 1, 8, 1)
        self.call(0xffbd, 1, 0, 2)
        for addr in [0xffc0, 0xffd5, 0xffd8]:
            self.assertEqual(self.call(addr)[::3], (5, 1))
            self.assertEqual(self.call(0xffb7)[0], 128)
            self.assertEqual(self.b[0xdd00] & 56, 0)


if __name__ == "__main__":
    unittest.main()
