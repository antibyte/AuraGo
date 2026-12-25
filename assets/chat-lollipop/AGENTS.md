# Candy valley authoring

## Purpose
Own the valley pictures with their relief, the gummy bear and the biscuit train of the Lollipop chat theme.

## Ownership
- Valley: `build_valley.py` (entry), `valley_shapes.py`, `valley_look.py`, `pack_valley.py`.
- Bear: `build_bear.py` (entry), `bear_sdf.py`, `bear_face.py`, `bear_rig.py`, `bear_render.py`.
- Train: `build_train.py` (entry), `train_mesh.py`, `train_parts.py`, `train_paint.py`, `train_glb.py`, `train_render.py`.
- Runtime payload: `ui/3d/chat-lollipop/v1/`. Runtime code: `ui/js/chat/lollipop-{world,folk,scene}.js`, owned by
  `ui/AGENTS.md`.

## Local Contracts
- Geometry, materials and textures are made by the scripts alone. The only pictures are the two generated sky sheets named
  in `ui/img/lollipop/CREDITS.md`. No downloaded models, textures or fonts.
- The valley is rendered once per layer (`hills`, `bridge`, `ground`, `left`, `right`) from the chat's camera. Lollipop
  discs, chocolate, train, bears and clouds are never in the layers; the runtime draws them.
- `valley.json` carries camera, sun, track, river, fall and lollipops to the runtime; `relief.bin` holds the depth of all
  layers as 16-bit values in the order of `layers`. Pack both together with the pictures, never one alone.
- The bear's joints have an identity rest rotation: arm up is Z, legs X, head turn Y, nod X. Train nodes `wheel*`, `rod*`
  and `funnel_top` drive wheels, rods and steam; the locomotive is 1.000 long, a wagon 0.650. Change both sides together.
- The train build stops when a surface faces inwards: such walls are invisible in the browser.
- Build into a scratch folder, look at the result, then replace the shipped files. Intermediate files stay outside the
  repository.

## Verification
- `go test -count=1 ./ui -run TestLollipopEmbeddedAssetsAndLocales`.
- `$env:AURAGO_RUN_BROWSER_SMOKE='1'; go test -count=1 ./ui -run LollipopBrowserSmoke`.

## Child DOX Index
None.
