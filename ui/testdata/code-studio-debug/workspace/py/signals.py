"""Call a function again and again, at most for a minute."""
import time


def receive(n):
    twice = n * 2
    return twice  # stop here


total = 0
for n in range(1, 1201):
    total += receive(n)
    time.sleep(0.05)  # pause here
print("total", total)
