import unittest

import pytest

from main import Satellite, add


@pytest.mark.parametrize("altitude, far", [(418, False), (535, True)])
def test_far(altitude, far):
    satellite = Satellite("x", altitude)
    assert satellite.far == far  # stop in pytest


def test_fails():
    assert add({}, Satellite("x", 1)) == 2


class ReadTest(unittest.TestCase):
    def test_a(self):
        count = add({}, Satellite("x", 1))
        self.assertEqual(count, 1)  # stop in unittest

    def test_b(self):
        self.fail("this test was not asked for")
