"""A server that needs its port for itself."""
import http.server
import sys
import threading
import time

try:
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 8123), http.server.BaseHTTPRequestHandler)
except OSError:
    sys.exit("the port is taken")
threading.Thread(target=server.serve_forever, daemon=True).start()
print("orbit on http://localhost:8123", flush=True)
while True:
    time.sleep(0.02)  # stop here
