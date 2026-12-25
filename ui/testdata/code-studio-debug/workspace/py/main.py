"""Fill a list, look at it and end with code 3."""
import json
import os
import sys


class Satellite:
    def __init__(self, ident, altitude):
        self.ident = ident
        self.altitude = altitude

    @property
    def far(self):
        return self.altitude > 500


def add(satellites, satellite):
    satellites[satellite.ident] = satellite
    return len(satellites)  # stop here


def main():
    satellites = {}
    numbers = [n * n for n in range(10_000)]
    count = add(satellites, Satellite("hubble", 535))
    text = json.dumps({"count": count, "squares": len(numbers)})  # into the standard library
    print(text, sys.argv[1:], os.environ.get("ORBIT_MODE"))
    print("going down", file=sys.stderr)
    sys.exit(3)


if __name__ == "__main__":
    main()
