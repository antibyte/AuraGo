#!/usr/bin/env bash
# Builds the pictures of the Voxel World theme. usage: build.sh <step...>; steps in order:
#   grids | test city mirror fore clouds ship sloop ui | pack ui-pack
# BLENDER, PYTHON and WORK (scratch folder) can be set from outside.
set -euo pipefail
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
BLENDER=${BLENDER:-blender} PYTHON=${PYTHON:-python3}
WORK=${WORK:-$(cd "$HERE/../../.." && pwd)/disposable/_voxel-harbour}
if command -v cygpath >/dev/null; then HERE=$(cygpath -m "$HERE"); WORK=$(cygpath -m "$WORK"); fi
N=$WORK/work O=$WORK/out ALL=sky,sunA,sunB,sunC,lamp
mkdir -p "$N" "$O" "$WORK/look"
cd "$WORK"
render() { "$BLENDER" -b --factory-startup -P "$HERE/render.py" -- "$@" 2>&1 | grep -E "^(faces|done|total)|Error|Trace"; }
flat() { # name, width and height in cells: straight view of an interface part, 3 pixels per cell
  render --npz "$N/$1.npz" --out "$O/ui-$1" --ortho "$2" --eye "$(($2 / 2)),-600,$(($3 / 2))" --at "$(($2 / 2)),0,$(($3 / 2))" --lights sky,sunB --w $(($2 * 3)) --h $(($3 * 3)) --spp 96 --bounces 5
}
for step in "$@"; do
  echo "== $step"
  case $step in
    grids) "$PYTHON" "$HERE/city.py"; "$PYTHON" "$HERE/far.py"; for part in ship sloop fore clouds; do "$PYTHON" "$HERE/extras.py" $part; done; "$PYTHON" "$HERE/uikit.py" ;;
    test) render --npz "$N/city.npz" "$N/far.npz" --out "$WORK/look/test" --water --lights sky,sunC --w 1200 --h 675 --spp 12 --bounces 4; "$PYTHON" "$HERE/grade.py" look/test look/test gold ;;
    city) render --npz "$N/city.npz" "$N/far.npz" --out "$O/city" --water --lights depth,mask,$ALL --w 3072 --h 1728 --spp 56 --bounces 6 ;;
    mirror) render --npz "$N/city.npz" "$N/far.npz" --out "$O/mirror" --mirror --clip 0 --lights $ALL --w 1536 --h 864 --spp 24 --bounces 4 ;;
    fore) render --npz "$N/fore.npz" --out "$O/fore" --lights $ALL,mask --w 1920 --h 1080 --spp 32 --bounces 6 ;;
    clouds) render --npz "$N/clouds.npz" --out "$O/clouds" --ortho 1408 --eye 704,-2000,150 --at 704,0,150 --lights sky,sunA,sunB,sunC --w 4224 --h 900 --spp 32 --bounces 10 --leaf .55 --bevel .01 ;;
    ship) render --npz "$N/ship.npz" --out "$O/ship" --eye 190,-560,60 --at 0,0,42 --fov 14.5 --lights $ALL,mask --w 640 --h 640 --spp 48 --bounces 5 ;;
    sloop) render --npz "$N/sloop.npz" --out "$O/sloop" --eye 170,-520,60 --at 0,0,28 --fov 9 --lights $ALL,mask --w 384 --h 384 --spp 48 --bounces 5 ;;
    ui) flat frame 128 148; flat frame-plain 128 128; flat panel 72 72; flat shelf 360 42 ;;
    pack) "$PYTHON" "$HERE/pack.py" "$O" "$N" ;;
    ui-pack) "$PYTHON" "$HERE/uipack.py" "$O" ;;
    *) echo "unknown step: $step" >&2; exit 2 ;;
  esac
done
