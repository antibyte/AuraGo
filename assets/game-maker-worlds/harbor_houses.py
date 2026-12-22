"""The eight harbour buildings (MIT): design name -> builder(mesh)."""
from harbor_houses_fort import naval_quarters
from harbor_houses_huts import beach_hut, stilt_house
from harbor_houses_towers import lighthouse, watchtower
from harbor_houses_town import tavern, warehouse
from harbor_houses_yard import shipyard

DESIGNS = {
    'beach-hut': beach_hut,
    'stilt-house': stilt_house,
    'warehouse': warehouse,
    'tavern': tavern,
    'shipyard': shipyard,
    'watchtower': watchtower,
    'lighthouse': lighthouse,
    'naval-quarters': naval_quarters,
}
