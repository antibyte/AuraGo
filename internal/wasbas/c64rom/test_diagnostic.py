# SPDX-License-Identifier: MIT
"""Execute the exportable PRG, including a negative control, on py65."""
import unittest

import build
from test_rom import Bus


class DiagnosticBus:
    """Supply only the extra bus operations needed by diagnostic.s."""
    broken_mirror = False
    shadow = 0x5a

    def __getitem__(self, addr):
        if addr == 0xa000 and self.ram[1] & 3 != 3:
            return self.shadow
        if addr == 0xd02f:
            return 255
        return super().__getitem__(addr)

    def __setitem__(self, addr, value):
        if addr == 0xa000:
            self.shadow = value
            return
        if addr == 0xd060 and not self.broken_mirror:
            addr = 0xd020
        if addr == 0xdc12:
            addr = 0xdc02
        super().__setitem__(addr, value)


class Machine(DiagnosticBus, Bus):
    pass


def run_program(bus):
    bus.boot()
    image = build.diagnostic()
    start = int.from_bytes(image[:2], "little")
    end = start + len(image) - 2
    bus.ram[start:end] = image[2:]
    bus.ram[45:47] = end.to_bytes(2, "little")
    bus.ram[0xc000] = 0
    bus.enter("RUN")
    return bus.output.decode("latin1").replace("\r", "\n")


class SelfTest(unittest.TestCase):
    def test_program(self):
        bus = Machine()
        text = run_program(bus)
        self.assertIn("ALL 16 GROUPS PASSED", text)
        self.assertEqual(text.count("OK"), 16)
        self.assertEqual(bus[0xc000], 165)
        self.assertEqual(bus[0xd020] & 15, 5)
        self.assertEqual(bus.shadow, 0x5a)
        self.assertEqual(bus.ram[0xc010:0xc01a], b"\x01" * 10)

    def test_fault_is_detected(self):
        bus = Machine()
        bus.broken_mirror = True
        text = run_program(bus)
        self.assertIn("05 VIC-II MIRROR", text)
        self.assertIn("FAIL", text)
        self.assertNotIn("PASSED", text)
        self.assertEqual(bus[0xc000], 255)
        self.assertEqual(bus[0xd020] & 15, 2)


if __name__ == "__main__":
    unittest.main()
