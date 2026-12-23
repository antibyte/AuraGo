#!/usr/bin/env bash
# Usage: run.sh <graphite|walnut|silver>
# Renders every sprite of one finish (three Blender processes) and packs them into ui/img/synth-studio/<finish>/.
# BLENDER = blender executable, KIT_WORK = folder for the raw renders (default: the system temp folder).
set -eu
here="$(cd "$(dirname "$0")" && pwd)"
blender="${BLENDER:-blender}"
finish="$1"
cheek=""
[ "$finish" = walnut ] && cheek=cheek
render() { timeout 600 "$blender" -b -P "$here/render.py" -- "$finish" "$@" 2>&1 | grep -E "Error|Traceback|File " || true; }
render knob-l knob-m knob-s screw &
render fader-v fader-h key-up key-down key-lit pad-up pad-lit &
render wkey-up wkey-down bkey-up bkey-down $cheek &
wait
python "$here/pack.py" "$finish" | tail -n 1
