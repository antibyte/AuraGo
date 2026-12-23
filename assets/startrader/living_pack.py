# Step 6 of the StarTrader model pack: the star whale, the mining rocks, the music and the recorded effects.
# Run it after ship_pack.py, which writes the manifest from scratch.
#   py -3.13 assets/startrader/living_pack.py --models <work>    out/*.glb + spr/* of living/build.py, pack.py, render.py
#   py -3.13 assets/startrader/living_pack.py --audio <final>    sfx/*.ogg + music/*.ogg of audio/chain.py, music.py
#   py -3.13 assets/startrader/living_pack.py --mix              only rewrite the audio list from audio/mix.json
#   py -3.13 assets/startrader/living_pack.py --check
import json
import os
import re
import shutil
import sys

from PIL import Image

import ship_pack as sp

HERE = os.path.dirname(os.path.abspath(__file__))
AUDIO = os.path.join(sp.PACK, "audio")
ROCKS = {"vein-ore": "ore", "vein-crystal": "crystal", "vein-gems": "gems", "vein-ice": "ice", "volatile": "volatile"}
STINGS = {"win": "sting_win-1.ogg", "loss": "sting_loss-1.ogg"}


def load(path):
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def models(work):
    manifest = load(os.path.join(sp.PACK, "manifest.json"))
    for name in ("whale.glb", "rocks.glb"):
        shutil.copy(os.path.join(work, "out", name), os.path.join(sp.PACK, name))
    for pid, src in dict(ROCKS, whale="whale").items():
        meta = load(os.path.join(work, "spr", src + ".json"))
        row = {"file": "whale.glb" if pid == "whale" else "rocks.glb", "node": pid.replace("-", "_"), "source": "tripo",
               "length": meta["length"], "width": meta["width"], "height": meta["height"], "sprites": {}}
        for view in ("top", "side"):
            if view not in meta:
                continue
            out = "%s-%s.webp" % (pid, view)
            Image.open(os.path.join(work, "spr", "%s-%s.png" % (src, view))).save(
                os.path.join(sp.SPRITES, out), "WEBP", quality=88, method=6, alpha_quality=100)
            row["sprites"][view] = dict(file=out, **meta[view])
        manifest["props"][pid] = row
    with open(os.path.join(sp.PACK, "LICENSE.txt"), "w", encoding="utf-8", newline="\n") as fh:
        fh.write(sp.LICENSE)
    files = {f["name"]: f for f in manifest["files"]}
    for name in ("LICENSE.txt", "whale.glb", "rocks.glb"):
        files[name] = sp.file_entry(name)
    manifest["files"] = [files[n] for n in sorted(files)]
    manifest["pictures"] = [{"name": n, "bytes": os.path.getsize(os.path.join(sp.SPRITES, n)),
                             "sha256": sp.sha(os.path.join(sp.SPRITES, n))} for n in sorted(os.listdir(sp.SPRITES))]
    sp.write_manifest(manifest)


def audio_list():
    """The list the game reads. Gains and loop points: audio/mix.json. Takes: the numbered files of a name."""
    mix = load(os.path.join(HERE, "audio", "mix.json"))
    sfx = {}
    for name in sorted(os.listdir(os.path.join(AUDIO, "sfx"))):
        base = re.fullmatch(r"([a-z_]+)-(\d+)\.ogg", name)
        if base and name not in STINGS.values():
            sfx.setdefault(base.group(1), {"files": [], "gainDb": mix["sfx"].get(base.group(1), 0)})["files"].append("sfx/" + name)
    for name in mix["sfx"]:
        if name not in sfx and name not in STINGS:
            raise SystemExit("mix.json names an effect without a file: " + name)
    stings = {k: {"file": "sfx/" + v, "gainDb": mix["sfx"].get(k, 0)} for k, v in STINGS.items()}
    names = [r["file"] for r in list(mix["music"].values()) + list(stings.values())] + [f for r in sfx.values() for f in r["files"]]
    files = [{"name": n, "bytes": os.path.getsize(os.path.join(AUDIO, n)), "sha256": sp.sha(os.path.join(AUDIO, n))} for n in sorted(names)]
    return {"version": 1, "music": mix["music"], "stings": stings, "sfx": sfx, "files": files}


def audio(final):
    if final:
        for kind in ("music", "sfx"):
            dst = os.path.join(AUDIO, kind)
            os.makedirs(dst, exist_ok=True)
            for name in sorted(os.listdir(os.path.join(final, kind))):
                if name.endswith(".ogg"):
                    shutil.copy(os.path.join(final, kind, name), os.path.join(dst, name))
    with open(os.path.join(AUDIO, "manifest.json"), "w", encoding="utf-8", newline="\n") as fh:
        json.dump(audio_list(), fh, indent=1)
        fh.write("\n")


def check():
    bad = []
    if load(os.path.join(AUDIO, "manifest.json")) != audio_list():
        bad.append("audio/manifest.json is stale, run living_pack.py --mix")
    listed = {f["name"] for f in audio_list()["files"]}
    for kind in ("music", "sfx"):
        bad += ["unlisted " + n for n in os.listdir(os.path.join(AUDIO, kind)) if kind + "/" + n not in listed]
    props = load(os.path.join(sp.PACK, "manifest.json"))["props"]
    bad += ["missing prop " + p for p in list(ROCKS) + ["whale"] if p not in props]
    print("\n".join(bad) if bad else "living pack up to date: %d audio files" % len(listed))
    return 1 if bad else 0


if __name__ == "__main__":
    mode, arg = (sys.argv + ["", ""])[1:3]
    if mode == "--models" and arg:
        models(arg)
    elif mode == "--audio" and arg:
        audio(arg)
    elif mode == "--mix":
        audio(None)
    elif mode != "--check":
        raise SystemExit(__doc__ or "usage: living_pack.py --models <work> | --audio <final> | --mix | --check")
    raise SystemExit(check())
