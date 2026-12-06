"""Manifest metadata for the scenery B kits (forest, industry, glacier, metro); MIT, AuraGo contributors.

Tags drive the triangle budget in the validator (scatter 450, default 1200, hero 4500) and tell the
runtime which props are instanced in bulk (``scatter``) or read from far away (``tall``).
Radius and height are measured from the GLBs by ``kit/manifest.py``.
"""

PROPS = {
    "forest": {
        "oak": {"tags": ["scatter"]},
        "birch": {"tags": ["scatter"]},
        "mushroom_cluster": {"tags": ["hero"]},
        "log_pile": {"tags": []},
        "hunting_hide": {"tags": []},
        "fern_glade": {"tags": ["scatter"]},
        "watermill": {"tags": ["hero", "tall"]},
        "forest_bridge": {"tags": ["hero", "tall"]},
        "lookout_tower": {"tags": ["hero", "tall", "far"]},
        "forest_sawmill": {"tags": ["hero", "tall"]},
        "forest_woodcart": {"tags": []},
        "forest_berry_bush": {"tags": ["scatter"]},
        "forest_sapling": {"tags": ["scatter"]},
    },
    "industry": {
        "silo": {"tags": ["hero", "tall"]},
        "smokestack": {"tags": ["tall"]},
        "pipes": {"tags": ["scatter"]},
        "forklift": {"tags": []},
        "pylon": {"tags": ["tall"]},
        "cooling_tower": {"tags": ["hero", "tall", "far"]},
        "chem_tank": {"tags": ["hero"]},
        "pipe_bridge": {"tags": ["hero", "tall"]},
        "gasometer": {"tags": ["hero", "tall", "far"]},
        "industry_mixer": {"tags": ["hero"]},
        "industry_barrel_stack": {"tags": []},
        # Slab and planters are man-made: no scatter tag, so the runtime aligns them to the road.
        "industry_weed_patch": {"tags": []},
        "industry_shrub": {"tags": ["scatter"]},
    },
    "glacier": {
        "ice_block": {"tags": ["scatter"]},
        "ice_arch": {"tags": []},
        "snow_pine": {"tags": ["scatter"]},
        "igloo": {"tags": []},
        "research_station": {"tags": ["hero"]},
        "ice_spire": {"tags": ["scatter", "tall"]},
        "snow_cat": {"tags": ["hero"]},
        "snow_fence": {"tags": []},
        "glacier_bridge": {"tags": ["hero", "tall"]},
        "radio_mast": {"tags": ["hero", "tall", "far"]},
        "glacier_hot_spring": {"tags": []},
        "flag_markers": {"tags": []},
        "glacier_snow_grass": {"tags": ["scatter"]},
        "glacier_arctic_willow": {"tags": ["scatter"]},
    },
    "metro": {
        "skyscraper_a": {"tags": ["tall"]},
        "skyscraper_b": {"tags": ["tall"]},
        "skyscraper_c": {"tags": ["tall"]},
        "billboard": {"tags": ["tall"]},
        "street_lamp": {"tags": ["scatter"]},
        "food_truck": {"tags": []},
        "taxi": {"tags": []},
        "metro_entrance": {"tags": ["hero"]},
        "arcade_kiosk": {"tags": ["hero", "tall"]},
        "holo_arrow": {"tags": ["scatter"]},
        "metro_viaduct": {"tags": ["hero", "tall"]},
        "ferris_wheel": {"tags": ["hero", "tall", "far"]},
        "metro_steam_vent": {"tags": []},
        "metro_bus_stop": {"tags": []},
        "metro_planter_grass": {"tags": []},
        "metro_hedge": {"tags": []},
    },
}
