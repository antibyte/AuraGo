# SPDX-License-Identifier: MIT
"""Boundary cases from reference runs. No original ROM required."""
import unittest
from test_rom import Bus


class Compatibility(unittest.TestCase):
    def setUp(self):
        self.b = Bus()
        self.b.boot()

    def expect(self, command, expected=""):
        self.assertEqual(self.b.enter(command).strip("\n").removesuffix("READY.").strip("\n"),
                         expected, command)

    def test_integer_storage(self):
        for command, number in (("-1.1", -2), ("1.9", 1), ("-32768", -32768), ("32767", 32767)):
            self.expect("A%=" + command)
            addr = self.b.word(45)
            self.assertEqual(self.b.ram[addr:addr+4], b"\xc1\x80" + number.to_bytes(2, "big", signed=True))
            self.expect("?A%", f"{number: d} ")
        for n in ("32768", "-32769"):
            self.expect("A%=" + n, "?ILLEGAL QUANTITY  ERROR")
        self.expect("?A%", " 32767 ")

    def test_array_format(self):
        self.expect("DIM M%(1,2)")
        base = self.b.word(47)
        self.assertEqual(self.b.word(49) - base, 21)
        self.assertEqual(self.b.ram[base:base+9], bytes.fromhex("cd8015000200030002"))
        self.expect("M%(0,1)=513")
        self.assertEqual(self.b.ram[base+9:base+21], bytes.fromhex("000000000201000000000000"))
        self.expect("M%(1,2)=-1.1")
        self.expect("?M%(1,2)", "-2 ")
        self.expect("?M%(0,1)", " 513 ")

    def test_array_relocation(self):
        self.expect("DIM A(2,2),A%(3),A$(4)")
        self.expect('A$(1)="C64"')
        self.expect("A%(3)=-2")
        self.expect("A(2,1)=X+5")
        self.expect('A$(2)=A$(1)+B$+"!"')
        self.expect("Z=123")
        self.expect("?A(2,1);A(1,2);A%(3);A$(2)", " 5  0 -2 C64!")
        self.expect("A(0,A(1,2))=77")
        self.expect("?A(0,0)", " 77 ")
        self.expect("A(1,1)=X+Z")
        self.expect("?A(1,1)", " 123 ")
        self.expect("?A%(3)", "-2 ")

    def test_dimensions(self):
        self.expect("X(10,10)=42")
        self.expect("?X(10,10)", " 42 ")
        self.expect("DIM X(3,3)", "?REDIM'D ARRAY  ERROR")
        for cmd in ("?X(1)", "?X(11,10)", "?X(1,11)", "?X(256,0)"):
            self.expect(cmd, "?BAD SUBSCRIPT  ERROR")
        self.expect("?X(-1,1)", "?ILLEGAL QUANTITY  ERROR")
        before = self.b.word(49)
        self.expect("DIM Y(255,255)", "?OUT OF MEMORY  ERROR")
        self.assertEqual(self.b.word(49), before)
        self.expect("?X(10,10)", " 42 ")
        self.expect("DIM Y(1,1,1)")
        self.expect("Y(1,0,1)=3")
        self.expect("?Y(1,0,1)", " 3 ")

    def test_string_heap_and_missing_variables(self):
        before = self.b.word(47)
        self.expect("?Z;Z$;Z%", " 0  0 ")
        self.assertEqual(self.b.word(47), before)
        self.expect('A$="OLD":A$="CURRENT"')
        self.expect('DIM T$(2):T$(1)="ONE":T$(2)="TWO"')
        self.expect('T$(1)="FIRST":B$="B"')
        self.expect('C$="AB":C$=C$+"CD"')
        self.b.enter("?FRE(0)")
        self.assertEqual(self.b.word(51), 0xa000 - len("CURRENTFIRSTTWOBABCD"))
        self.expect("?A$;T$(1);T$(2);B$;C$", "CURRENTFIRSTTWOBABCD")
        self.b.enter("?FRE(0)")
        self.expect("?C$;T$(2)", "ABCDTWO")

    def test_ranges_do_not_write(self):
        self.expect("POKE49152,94")
        for cmd in ("?PEEK(-1)", "?PEEK(65536)", "POKE49152,-1", "POKE49152,256",
                    "POKE114688,2", "?ASC(\"\")", "?CHR$(256)", "?MID$(\"ABC\",0)",
                    "?LEFT$(\"ABC\",-1)", "?LOG(0)", "?SQR(-1)", "SYS65536"):
            with self.subTest(cmd=cmd):
                self.expect(cmd, "?ILLEGAL QUANTITY  ERROR")
                self.assertEqual(self.b[0xc000], 94)

    def test_error_recovery(self):
        for cmd, message in (("NEXT", "NEXT WITHOUT FOR"), ("RETURN", "RETURN WITHOUT GOSUB"),
                             ("?1+", "SYNTAX"), ("READ X", "OUT OF DATA"),
                             ('A="ABC"', "TYPE MISMATCH"), ("A$=1", "TYPE MISMATCH")):
            self.expect(cmd, "?" + message + "  ERROR")
        self.expect("10 GOTO 42")
        self.expect("RUN", "?UNDEF'D STATEMENT  ERROR IN 10")
        self.expect("PRINT 1+1", " 2 ")

    def test_time_string(self):
        self.expect("?TI$", "000000")
        for stamp, value in (("123456", 2717760), ("235959", 5183940), ("000000", 0)):
            self.expect('TI$="' + stamp + '"')
            self.expect("?TI$", stamp)
            self.expect("?TI", f" {value} ")
        self.expect('TI$="12A456"', "?ILLEGAL QUANTITY  ERROR")
        self.expect('TI$="12"', "?ILLEGAL QUANTITY  ERROR")
        self.expect("?TI$", "000000")

    def test_small_fractions_and_strings(self):
        for expr, value in ((".001", " 1E-03 "), (".01", " .01 "), ("1E-4", " 1E-04 "),
                            ("1E-11", " 1E-11 "), ("1E-12", " 1E-12 "),
                            ("-.00001", "-1E-05 "), ('"A"="A"', "-1 "), ('"B"<"A"', " 0 ")):
            self.expect("?" + expr, value)


if __name__ == "__main__":
    unittest.main()
