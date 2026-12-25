# Cyberwar world map authoring

## Purpose
Own the build of the world map of the Cyberwar chat theme.

## Ownership
- Authoring: `build_map.py`, `cities.txt` (own hand-written list: latitude, longitude, size, code, name), and
  `ne_110m_land.geojson` (Natural Earth land outlines at 1:110 million, public domain, unmodified,
  SHA-256 `9e0729ee253ca7d7a5c4ae9395fb1902264c5377c52e224d13dd85010e2835d9`).
- Runtime payload: `ui/img/cyberwar/world.json` and `ui/img/cyberwar/land.webp`.
- Runtime code: `ui/js/chat/cyberwar-map.js` and `cyberwar-scene.js`, owned by `ui/AGENTS.md`.

## Local Contracts
- `py -3.13 build_map.py` needs numpy, scipy, shapely, Pillow and tzdata, takes less than a minute and always writes the
  same bytes. It never reads from the network.
- The plane is Patterson's cylindrical projection in radians; the world repeats sideways without a seam. The same formula
  stands in `build_map.py` and in `AuraCyberwarMap.latitude`. Change both together.
- `world.json`: `unit`, `top`, `bottom`, `range`, `coast`, three `depths`, `nodes` (`[code, lat, lon, size]`) and `zones`
  (browser time zone to `[lat, lon]`). `land.webp`: red is the signed distance to the coast, green the city lights. It must stay
  lossless, otherwise the coast frays.
- New cities need a code of three capital letters that no other city uses.
- Keep both files together below 300 KB.

## Verification
- `go test -count=1 ./ui -run '(?i)cyberwar'`.

## Child DOX Index
None.
