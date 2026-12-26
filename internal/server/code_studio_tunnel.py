# One connection of a workspace, carried over stdin and stdout.
#
# Arguments: port host [host ...], or the path of a Unix socket. The first host that takes
# the connection wins. The first byte of the output is "+" or, when none did, "-". Then
# both directions are frames: a length of four bytes (big endian) and as many bytes of
# data. The length 0 ends one direction, which a connection can do while the other one
# goes on. The end of stdin means that the connection was given up: this process then
# ends in any case.
#
# An output that ends without a frame of length 0 was cut off, not completed.
import os
import select
import socket
import sys
import threading
import time

CHUNK = 65536


def connect(target, hosts):
    if target.startswith("/"):
        conn = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        try:
            conn.connect(target)
        except OSError:
            return None
        return conn
    for host in hosts:
        try:
            conn = socket.create_connection((host, int(target)), 10)
        except OSError:
            continue
        conn.settimeout(None)
        conn.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        return conn
    return None


def put(data):
    view = memoryview(data)
    while view:
        view = view[os.write(1, view):]


class Upload(threading.Thread):
    """stdin to the connection."""

    def __init__(self, conn):
        super().__init__(daemon=True)
        self.conn = conn
        self.moved = 0
        self.finished = threading.Event()

    def take(self, size):
        data = os.read(0, size)
        if not data:
            self.conn.close()
            os._exit(0)
        self.moved += len(data)
        return data

    def run(self):
        refused = False
        while True:
            head = b""
            while len(head) < 4:
                head += self.take(4 - len(head))
            left = int.from_bytes(head, "big")
            if left == 0:
                try:
                    self.conn.shutdown(socket.SHUT_WR)
                except OSError:
                    pass
                self.finished.set()
            while left:
                data = self.take(min(left, CHUNK))
                left -= len(data)
                try:
                    if not refused:
                        self.conn.sendall(data)
                except OSError:
                    refused = True  # an answer can still arrive


def watch(upload):
    """Ends the process when stdin has no writer any more and nothing moves: a thread
    that waits for the connection does not see that."""
    poll = select.poll()
    poll.register(0, 0)
    while not poll.poll():
        pass
    seen = -1
    while seen != upload.moved:
        seen = upload.moved
        time.sleep(2)
    os._exit(0)


def main():
    conn = connect(sys.argv[1], sys.argv[2:])
    if conn is None:
        put(b"-")
        return
    put(b"+")
    upload = Upload(conn)
    upload.start()
    threading.Thread(target=watch, args=(upload,), daemon=True).start()
    try:
        while True:
            data = conn.recv(CHUNK)
            put(len(data).to_bytes(4, "big") + data)
            if not data:
                break
        upload.finished.wait()
    except OSError:
        os._exit(1)
    os._exit(0)


main()
