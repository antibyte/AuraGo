# Desktop 3D companions

Open the Desktop pet picker and select a companion. The picker has no filter
and lists every companion; 3D entries are recognizable by their 3D preview
image, and the chess King and Queen each share one card with a white/black
toggle.
Twenty-seven of the 31 sprite pets have separate 3D entries; the chess King and Queen add four model-only entries (white and black). Adding models preserves the
current selection and size; 1.5–2.0 makes the human figures easier to see. The
scale slider covers 0.5 to 2.0 in steps of 0.1 and starts at 0.5; the server
clamps a stored scale to 0.25–3.0.

The catalog includes Punk, Zombert, Green, Hoodie, Professor, Silver, Rexi,
Purple Tentacle, Butler, Manager, Kommandantin, Vampir, Assistentin,
Terminator, Glibbi, Zorbit, Indiana Jones, Hana, Pippin, Pavlo, Buddy,
Minka and Kroko, the chess King and Queen in white and black (3D only; each white/black pair is one card with a white/black toggle), plus OpenPets Default, Clippy, Tux and Dobby.
The original sprites remain selectable and serve as WebGL-failure fallbacks.
The MCP, Snoopy, Wall-E and Webbi 3D versions are retired; saved selections of
these models resolve to their original sprites. Existing workspace files remain intact.

Each model has thirty packaged movements plus seven gestures built locally for
its skeleton. Zombert also has seven zombie clips. Companions follow the pointer
and respond to AuraGo's thinking, working, testing, completion and error events.
When left alone, they breathe, peek to either side, stretch and take walks.
With gravity off they can follow curved paths. Most pets sometimes skip along
the way. Zombert keeps its own walking style.

- Click, or focus the character and press Enter/Space, to greet.
- Double-click to dance. The dance selection includes a side-to-side shimmy.
- Stroke the pet back and forth with the pointer to invite a high five.
  Depending on the model, it raises a hand, paw, wing or tentacle.
  Repeated strokes can prompt a spin, dance or other playful reaction.
- Drag to pick it up. Release to place it, or enable gravity to let it land on
  the dock/taskbar.
- Right-click and choose **Bow**, **Stretch** or **Spin** to try the new moves.
  Greeting, nodding, dancing, sitting, sleeping and standing up remain available.
  Rest poses return to idle automatically.
- Speech bubbles show the existing pet/agent messages. The foreground setting
  controls whether windows cover the companion.

The renderer, textures and motions load only for the selected model. Rendering
pauses in hidden tabs; reduced-motion preferences stop continuous animation and
pointer tracking. Loading hides the fallback sprite. Missing resources or WebGL
context loss restore it. No external service, login or paid API is needed during
playback.

## Rigs and movements

Twenty humanoids use thirty pinned Mesh2Motion body movements each. Punk
retains its authored 71-joint rig and violet eyes; eighteen use 53 connected
VARCO body/finger joints. Vampir has 69 joints: the original body skeleton plus
two eight-segment tentacle chains. Human arm/finger weights do not deform its
surface. Smooth curve weights keep the cups and curled tips attached; original
procedural tentacle gestures layer over the body clips. The cape stays on the
body rather than following human hands.

Zombert adds seven VARCO Animate zombie clips to its thirty body movements: idle, walk, slow walk,
twitch walk, drag run, fall and get up. They are retargeted onto its 53-joint skeleton and turned to
face forward. Its `motions.json` may carry optional `pools` that replace the default clip choices for
that pet only: walking mostly uses the zombie gaits, idling mostly uses zombie-idle, and falling uses
the zombie fall clip (once, without a loop). Beats such as the greeting wave stay. Roaming speed
follows each walking clip's measured ground speed. Other pets use the shared clip selection.

Eleven non-humanoids use original procedural movements matched to their
anatomy. Buddy, Minka and Kroko preserve VARCO's native 29-joint quadruped skin
weights. Rexi has hind legs, forelimbs, jaw and flexible tail. Purple Tentacle
and Glibbi have flexible bases/tips. Birds have wings and feet, Pavlo has a
seven-part tail fan, and Clippy bends its wire body. These gestures share the
desktop controls but differ from human movements.

Body parts animate; facial expressions, lip-sync, cloth/hair simulation and
screen-content understanding are outside these rigs. The generated surface
can retain small source imperfections. The long robes of the chess King and Queen stretch open between the legs in the wide-stride clips (jog, run-female, kneeling); this is a known limitation. The companions do not operate windows.

## Sources and reproducibility

Runtime models have about 50,000 triangles, at most 71 joints and packed
textures up to 1024 pixels. Original cloud outputs,
editable Blender sources, prompts,
references, rig landmarks and generation hashes live under
`assets/desktop-pets/<folder>/`; runtime exports live under `ui/3d/pets/`.
Zombert's zombie clips are rebuilt by `node scripts/build-zombert-varco-motions.mjs` from the compact
sources in `assets/desktop-pets/zombert/varco-motions/`; the raw VARCO downloads are never committed.
The active VARCO models use built-in ImageGen references. Retained source
folders include the four retired models and their original provenance. The
retired Wall-E source used an existing sprite and a Blender reconstruction.
`generation.json` records this distinction and the generation tasks. The chess pets' `varco-rigged.glb` and `source.blend` stay local and git-ignored; their meshes and references are in `assets/chess-3d/figures/`.

Build and verification commands are in `assets/desktop-pets/AGENTS.md`.
Mesh2Motion animation artwork is CC0 and its retargeting code is MIT; see
`licences/mesh2motion/NOTICE.md`. The original creature motion code/data and Vampir's tentacle layer are
GPL-3.0-only. Those licenses and private cloud visibility do not relabel the
character designs or the original OpenPets artwork notices.
