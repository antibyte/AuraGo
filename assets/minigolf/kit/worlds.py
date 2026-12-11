"""World registry of the mini golf kit (MIT License, see ../LICENSE).

Plain Python, no ``bpy``: which worlds the kit knows, which of them are built, what their terrain is and which
budgets their courses get. ``WORLDS`` lists every world; ``WORLD_ORDER`` is the order the generator builds them and
the menu shows them (a world joins it once its prop, course data, portal and scene modules exist).
``TERRAIN`` says what the gaps and ponds of a world are filled with: ``lagoon``, ``jungle``, ``lava`` and ``ice``
are liquids with a surface, ``void`` is a chasm through the island (no liquid volume, no shore). ``SEA_Z`` is the
height of that liquid surface around the island (``terrain.WATER_Z``, the sea slab of the manifest); a cup has to
stay above it (``layout.build``), because the runtime reports ``water`` before ``cup``. The Mars world has no liquid
at all: every gap and every pond of it is a chasm.

The three worlds of the first release keep their budgets; the newer worlds get larger ones (longer courses with
loops and chasms). The asset test checks every course against the budget of its own world.
"""

WORLDS = ("pirate", "temple", "moon", "volcano", "frost", "mars")
WORLD_ORDER = ("pirate", "temple", "moon", "volcano", "frost", "mars")
COURSES_PER_WORLD = 6

TERRAIN = {"pirate": "lagoon", "temple": "jungle", "moon": "void", "volcano": "lava", "frost": "ice", "mars": "void"}
SEA_Z = -1.15          # surface height of the liquid worlds (runtime y); the sea slab of the manifest ends here

_FIRST_RELEASE = {"bytes": 1280 * 1024, "triangles": 36000, "mesh_nodes": 32, "placements": 220,
                  "length": (10.0, 35.0), "par": (2, 5), "max_half": 20.0, "max_gap": 8.0}
_LARGE = {"bytes": 1536 * 1024, "triangles": 44000, "mesh_nodes": 40, "placements": 260,
          "length": (10.0, 55.0), "par": (2, 6), "max_half": 24.0, "max_gap": 12.0}
BUDGETS = {"pirate": dict(_FIRST_RELEASE), "temple": dict(_FIRST_RELEASE), "moon": dict(_FIRST_RELEASE),
           "volcano": dict(_LARGE), "frost": dict(_LARGE), "mars": dict(_LARGE)}


def require(world):
    """``world`` when the kit knows it, else ``ValueError``."""
    if world not in WORLDS:
        raise ValueError("unknown world %r (known: %s)" % (world, ", ".join(WORLDS)))
    return world


def is_void(world):
    """True when the gaps and ponds of ``world`` are chasms without a liquid surface (moon, mars)."""
    return TERRAIN[require(world)] == "void"


def budget(world):
    """The budgets of ``world``: bytes, triangles, mesh_nodes, placements, length, par, max_half, max_gap."""
    return BUDGETS[require(world)]


def pick(table, world, what):
    """``table[world]`` with a clear error when the table has no entry for the world."""
    try:
        return table[world]
    except KeyError:
        raise ValueError("%s has no entry for the %s world" % (what, world)) from None
