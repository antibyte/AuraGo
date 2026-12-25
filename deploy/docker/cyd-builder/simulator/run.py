"""One immutable CYD image in, bounded newline JSON events out. Container only."""
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import resource
import socket
import struct
import subprocess
import sys
import threading
import time
import zlib

from nvs import seed

ROOT = Path(__file__).resolve().parent
LOCK = threading.Lock()
SECONDS = 15
CONTROL = os.fdopen(0, "rb", closefd=False)


def emit(kind, **fields):
    with LOCK:
        print(json.dumps(dict(type=kind, **fields), separators=(",", ":")), flush=True)


def read_exact(reader, count):
    data = reader.read(count)
    if len(data) != count:
        raise EOFError
    return data


def connect_panel(child):
    for _ in range(300):
        if child.poll() is not None:
            raise EOFError
        try:
            sock = socket.create_connection(("127.0.0.1", 8791), timeout=1)
            break
        except ConnectionRefusedError:
            time.sleep(.05)
    else:
        raise TimeoutError
    sock.settimeout(30)
    key = base64.b64encode(os.urandom(16))
    sock.sendall(b"GET /ws HTTP/1.1\r\nHost: 127.0.0.1:8791\r\nUpgrade: websocket\r\n"
                 b"Connection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: " + key + b"\r\n\r\n")
    reader = sock.makefile("rb")
    reply = reader.readline(512)
    if b" 101 " not in reply:
        raise ValueError("upgrade failed")
    accept = base64.b64encode(hashlib.sha1(key + b"258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest())
    headers = []
    for _ in range(32):
        line = reader.readline(512)
        if line == b"\r\n":
            break
        headers.append(line.strip().partition(b":")[2].strip())
    if accept not in headers:
        raise ValueError("invalid handshake")
    return sock, reader


def frames(reader, area):
    previous, sent = None, 0
    while True:
        opcode, size = read_exact(reader, 2)
        if size in (126, 127):
            size = int.from_bytes(read_exact(reader, 2 if size == 126 else 8), "big")
        if size > 2 << 20 or opcode == 136:
            return
        data = read_exact(reader, size)
        if opcode == 130 and data[:1] == b"\x01" and len(data) == 5 + area * 2:
            w, h = struct.unpack_from("<HH", data, 1)
            now = time.monotonic()
            # RGB DMA scans even a static display continuously. Avoid buffering
            # identical 1 MiB JSON frames behind an interactive tap.
            if w * h == area and (data != previous or now - sent >= 1):
                previous, sent = data, now
                pixels = data[5:]
                packed = zlib.compress(pixels, 1)
                if len(packed) < len(pixels):
                    emit("frame_zlib", width=w, height=h, pixels=base64.b64encode(packed).decode())
                else:
                    emit("frame", width=w, height=h, pixels=base64.b64encode(pixels).decode())


def relay(listener, peers):
    # At most one connection, always to the same user-approved destination.
    while True:
        conn, _ = listener.accept()
        with conn:
            peers.append(conn)
            emit("connect")
            try:
                while data := conn.recv(16384):
                    emit("data", pixels=base64.b64encode(data).decode())
            except OSError:
                pass
            finally:
                peers.pop()
                emit("disconnect")


def commands(child, sock, peers):
    try:
        # A daemon must never hold the interpreter's standard stream lock
        # while it waits for another tap during shutdown.
        while line := CONTROL.readline(32768):
            event = json.loads(line)
            if event.get("type") in ("data", "disconnect"):
                if peers:
                    try:
                        if event["type"] == "data":
                            peers[0].sendall(base64.b64decode(event["pixels"], validate=True))
                        else:
                            peers[0].shutdown(socket.SHUT_RDWR)
                    except (OSError, IndexError):
                        pass
                continue
            body = json.dumps(dict(t="touch", x=event["x"], y=event["y"], down=int(event["down"]))).encode()
            mask = os.urandom(4)
            sock.sendall(bytes([129, 128 + len(body)]) + mask +
                         bytes(b ^ mask[i % 4] for i, b in enumerate(body)))
    finally:
        child.terminate()


def background(target, *args):
    threading.Thread(target=target, args=args, daemon=True).start()


def main():
    hdr = json.loads(CONTROL.readline(2048))
    board = hdr["board"]
    if not re.fullmatch("[a-z0-9-]{1,48}", board):
        raise ValueError("profile")
    profile = json.loads((ROOT / "boards" / (board + ".json")).read_text())
    display = profile["display"]
    w, h = display["width"], display["height"]
    flash = profile["flash_mb"]
    if not 0 < hdr["size"] <= flash << 20:
        raise ValueError("image")
    Path("merged.bin").write_bytes(read_exact(CONTROL, hdr["size"]))
    if hdr.get("revision") != (ROOT / "revision").read_text().strip():
        emit("unsupported")
        return
    s3 = profile["chip"] == "esp32s3"
    rom = "esp32s3_rev0_rom.elf" if s3 else "esp32_rev300_rom.elf"
    interact = hdr.get("interactive", False)
    target = hdr.get("target", "") if interact else ""
    argv = [str(ROOT / "esp32sim"), "--chip", profile["chip"], "--board",
            "waveshare-lcd4b" if s3 else "cyd", "--flash-mb", str(flash), "--boot", "rom",
            "--rom", str(ROOT / "rom" / rom), "--flash-image", "merged.bin", "--console", "both",
            "--wifi", "ssid=AuraGoTest", "--net", "nat" if target else "none"]
    if s3:
        argv += ["--psram-mb", "8"]
    if not hdr.get("setup"):
        Path("test.nvs").write_bytes(seed(board, w, h, display.get("offset_rotation", 0),
                                         profile["touch"]["needs_calibration"]))
        argv += ["--flash-at", "0x9000=test.nvs"]
    argv += ["--web", "8791", "--web-dir", str(ROOT)] if interact else ["--max-seconds", str(SECONDS)]
    peers = []
    if target:
        background(relay, socket.create_server(("127.0.0.1", 8792), backlog=1), peers)
    env = dict(CYD_SIM_BOARD=board, CYD_SIM_TARGET=target)
    with subprocess.Popen(argv, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                          stderr=subprocess.PIPE, env=env) as child:
        try:
            if interact:
                panel, reader = connect_panel(child)
                background(commands, child, panel, peers)
                background(frames, reader, w * h)
            # UART is untrusted. Only the emulator's separate stderr can prove
            # that the virtual clock actually reached the observation deadline.
            clock = []

            def report():
                while line := child.stderr.readline(4096):
                    match = re.search(rb"^\[emu\] stop: Halted .*emulated ([0-9.]+)s", line)
                    if match:
                        clock.append(float(match[1]))

            thread = threading.Thread(target=report)
            thread.start()
            total = 0
            boot = None
            while line := child.stdout.readline(4096):
                total += len(line)
                if total > (16 << 20 if interact else 512 << 10):
                    emit("limitation")
                    return
                match = re.search(rb"\[\s*([0-9]+\.[0-9]+)\]\[I\] boot complete,", line)
                if match:
                    boot = float(match[1])
                emit("serial", text=line.decode("utf8", "replace").rstrip("\r\n"))
            thread.join()
            if child.wait() == 0 and clock and clock[-1] >= SECONDS and (
                    boot is None or boot + 5 <= clock[-1]):
                emit("complete", text=f"peak_rss_kib={resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss}")
        finally:
            if child.poll() is None:
                child.kill()


if __name__ == "__main__":
    main()
