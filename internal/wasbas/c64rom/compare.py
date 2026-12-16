# SPDX-License-Identifier: MIT
"""Compare observable results with privately supplied C64 BASIC/KERNAL images."""
import argparse
from pathlib import Path

from py65.devices.mpu6502 import MPU

from test_rom import Bus


class Reference(Bus):
    """The stock keyboard wait loop is at $E5CD on the tested ROM revision."""

    def __init__(self, basic, kernal):
        super().__init__()
        if len(basic) != 8192 or len(kernal) != 8192:
            raise ValueError("two 8 KiB ROM images required")
        self.ram[0xa000:0xc000] = basic
        self.ram[0xe000:] = kernal
        self.cpu = MPU(memory=self, pc=None)

    def __getitem__(self, addr):
        if addr in (0xdc0d, 0xdd0d):
            return 0
        if addr == 0xd019:
            return 1
        return super().__getitem__(addr)

    def __setitem__(self, addr, value):
        if not (0xa000 <= addr < 0xc000 or addr >= 0xe000):
            super().__setitem__(addr, value)

    def boot(self):
        self.run_to(0xe5cd, 2500000)


def output(bus, command):
    # The reference editor echoes through its own internal routine. The new
    # one uses the public vector. Remove only the typed line and the extra
    # carriage returns around the prompt. Compare the remaining output.
    bus.enter(command)
    text = bus.output.decode("latin1").replace("\r", "\n").replace("\x1d", " ")
    if not isinstance(bus, Reference):
        text = text.removeprefix(command + "\n")
    return text.strip("\n").removesuffix("READY.").strip("\n")


CASES = (
    "10 FOR I=1 TO 5", "20 PRINT I*I", "30 NEXT I", "LIST", "RUN", "NEW",
    '20 PRINT "HELLO ";A', "10 A=A+1", "30 IF A<8 THEN 10", "15 REM HI",
    "15", "LIST", "RUN", "NEW", "PRINT 2+3*4", "PRINT -2^2", "?5/2",
    "?0.1+0.2", "?65535", "?32767+1", "?1=1", "?2>=1", "?PEEK(43)",
    "POKE53280,3", "?PEEK(53280)", "SYS65517", 'A$="ABC"', "PRINT LEN(A$)",
    'IF A$="ABC" THEN PRINT 9', "?SQR(81)", "?INT(-2.5)", "?3 AND 6",
    "?SIN(0)", "?1/3", "?2^20", "PRINT 4/0", "?SIN(1)", "?COS(1)", "?TAN(.25)",
    "?ATN(1)", "?LOG(2)", "?EXP(1)", "?SQR(2)", "?1/7", "?5.25+3.75", "?ABS(-4)",
    'PRINT RIGHT$(A$,2)', 'PRINT MID$(A$,2,1)', "PRINT CHR$(65)", "?1<>2",
    "NEW", "A=1.5", "?A", "?A*4", 'A$="C64"', 'B$="ROM"', 'PRINT A$+" "+B$',
    'A$=A$+"!"', "?A$", "DIM X(3)", "X(3)=2.5", "?X(3)", "NEW",
    "10 DATA 3,4,5", "20 READ X,Y,Z", "30 GOSUB 100:END", "100 PRINT X+Y+Z:RETURN",
    "LIST 10-30", "RUN", "NEW", "10 A=2", "20 ON A GOTO 40,50", '40 PRINT "NO":END',
    '50 PRINT "YES"', "RUN", "NEW", "10 FOR X=1 TO 3", "20 FOR Y=1 TO 2",
    "30 PRINT X*Y;", "40 NEXT Y,X", "RUN", "NEW", "?7 AND 3", "?NOT 0",
    "?INT(5/2)", "?2^-2", "?1.5*1.5", "?VAL(\"42\")", "?ASC(\"Z\")", "PRINT 1E3",
    "DEF FN F(X)=X*X", "PRINT FN F(3)", "PRINT 42", "PRINT FRE(0)", "NEW",
    "10 DEF FN F(X)=X+1", "20 PRINT FN F(3)", "RUN", "NEW", "PRINT PEEK(44)",
)


def compare(basic, kernal):
    ref = Reference(basic, kernal)
    new = Bus()
    ref.boot()
    new.boot()
    mismatches = 0
    for cmd in CASES:
        expected = output(ref, cmd)
        actual = output(new, cmd)
        same_code = ref.ram[2049:ref.word(45)] == new.ram[2049:new.word(45)]
        same_state = all(ref[p] == new[p] for p in (43, 44, 45, 46, 0xd020, 0xd021))
        if expected != actual or not same_code or not same_state:
            print(f"{cmd!r}: reference {expected!r}, ROM {actual!r}, "
                  f"program equal {same_code}, pointers and colors equal {same_state}")
            mismatches += 1
    print(f"{len(CASES)-mismatches}/{len(CASES)} command comparisons matched")
    return mismatches


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("basic", type=Path)
    cli.add_argument("kernal", type=Path)
    args = cli.parse_args()
    raise SystemExit(int(compare(args.basic.read_bytes(), args.kernal.read_bytes()) != 0))
