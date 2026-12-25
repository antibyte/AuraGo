"""Create a private ESP-IDF NVS page for a CYD simulation, never a device identity."""
import struct
import zlib


def crc(data):
    return zlib.crc32(data, 0xffffffff)


def seed(board, width, height, rotation, resistive):
    # IDF accepts single-page (v1) string and legacy blob entries. Empty pages
    # and unused bytes must stay erased. An entry uses two bitmap bits.
    image = bytearray([255]) * 0x5000
    struct.pack_into('<II', image, 0, 0xfffffffe, 0)
    struct.pack_into('<I', image, 28, crc(image[4:28]))
    cursor = 0

    def add(namespace, kind, key, value):
        nonlocal cursor
        entry = bytearray([255]) * 32
        span = 1 if kind == 1 else 1 + (len(value) + 31) // 32
        struct.pack_into('<BBB', entry, 0, namespace, kind, span)
        struct.pack_into('16s', entry, 8, key.encode('ascii'))
        if kind == 1:
            entry[24] = value
        else:
            struct.pack_into('<HxxI', entry, 24, len(value), crc(value))
            entry[26:28] = bytes([255, 255])
        struct.pack_into('<I', entry, 4, crc(entry[:4] + entry[8:]))
        pos = 64 + cursor * 32
        image[pos:pos+32] = entry
        if span > 1:
            image[pos+32:pos+32+len(value)] = value
        for slot in range(cursor, cursor + span):
            image[32 + slot // 4] &= ~(1 << (2 * (slot % 4)))
        cursor += span

    add(0, 1, 'cyd_wifi', 1)
    add(1, 0x21, 'ssid', b'AuraGoTest\0')
    if resistive:
        add(0, 1, 'cyd_sys', 2)
        key = 2166136261
        for byte in board.encode('ascii') + struct.pack('<III', rotation, width, height):
            key = ((key ^ byte) * 16777619) & 0xffffffff

        # XPT2046 raw samples are in [200,3900) in the emulator. Convert
        # native screen coordinates to LovyanGFX panel memory coordinates.
        x = [width / 3700, 0, -200 * width / 3700]
        y = [0, height / 3700, -200 * height / 3700]
        if rotation & 2:
            x = [-x[0], 0, width - 1 - x[2]]
        if rotation in (1, 2, 4, 7):
            y = [0, -y[1], height - 1 - y[2]]
        if rotation & 1:
            x, y = y, x
        add(2, 0x41, 'tcal', struct.pack('<II6f', 0x31414354, key, *x, *y))
    return image
