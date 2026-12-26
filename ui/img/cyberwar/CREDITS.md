# Cyberwar assets

The Cyberwar chat theme draws everything itself in 2D. Its only pictures are the map data and one still for browsers without
WebGL2. All files are embedded and served locally.

| Files | Source | Preparation |
| --- | --- | --- |
| `world.json`, `land.webp` | Land outlines: [Natural Earth](https://www.naturalearthdata.com/) 1:110m land, public domain. Time zones: `zone.tab` of the IANA time zone database, public domain. Cities: own list. | Built by `assets/chat-cyberwar/build_map.py`. |
| `poster.webp` | AuraGo renderer capture of the running scene. | 1920x1080, WebP. |
| `../chat-ui-icons/theme-cyberwar.png` | Original AuraGo icon. | |

The traffic on the map is an animation. It shows the agent's own tool calls as arcs, but the cities at their ends are chosen
at random. They do not name real servers, visitors or attackers.
