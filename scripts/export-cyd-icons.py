#!/usr/bin/env python3
"""Deterministic display exports of the checked-in ImageGen atlases (Pillow)."""
import argparse
import hashlib
import io
import json
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

from cyd_icon_motion import animate, measure_offsets

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "assets/cyd-icons/sources"
OUTPUT = ROOT / "ui/img/cyd-icons"
STYLES = ("playful", "modern", "comic", "sober")
TONES = ("color", "mono")
SIZES = (24, 32, 48, 64)
ORIGINAL_ROWS = (
    "home menu back forward up down search settings add close",
    "folder file save trash check error warning info lock unlock",
    "wifi ethernet bluetooth server cloud upload download sync power cpu",
    "bulb outlet switch thermometer humidity fan heater door window motion",
    "battery battery_charging energy solar sun moon cloudy rain snow wind",
    "play pause stop volume mute microphone camera bell message clock",
)
EXPANSION_ROWS = (
    "garage air_quality air_conditioner dishwasher faucet smoke_detector blinds washing_machine vacuum_robot coffee_machine",
    "sunrise sunset fog leaf flower tree ev_charger wind_turbine water_pump thunderstorm",
    "antenna ssd memory usb shield key router database printer bug",
    "music_note headphones calendar location heart shopping_cart radio gamepad alarm_clock hourglass",
    "cat dog fish smile sad sleep gopher robot bird rocket",
)
ORIGINAL_MOTIFS = " ".join(ORIGINAL_ROWS).split()
EXPANSION_MOTIFS = " ".join(EXPANSION_ROWS).split()
SECOND_ROWS = (
    "fridge oven sofa bed stairs mailbox shower candle kettle sprinkler",
    "rainbow mountain cactus umbrella snowflake tent campfire compass tornado sailboat",
    "laptop monitor mouse keyboard sd_card circuit_board radar satellite_dish traffic_light spinner",
    "book ticket gift cutlery shopping_bag film vinyl equalizer stopwatch heartbeat",
    "car bicycle train airplane paw rabbit butterfly hot_air_balloon submarine lighthouse",
)
SECOND_MOTIFS = " ".join(SECOND_ROWS).split()
SECOND_FRAMES = [name for row in SECOND_ROWS for name in row.split()[-4:]]
MOTIFS = ORIGINAL_MOTIFS + EXPANSION_MOTIFS + SECOND_MOTIFS
MOTION = ("wifi upload download bulb fan battery_charging".split(),
          "rain snow wind volume microphone bell".split())
EXPANSION_FRAMES = ("blinds washing_machine vacuum_robot coffee_machine ev_charger "
                    "wind_turbine water_pump thunderstorm router database printer bug radio gamepad "
                    "alarm_clock hourglass gopher robot bird rocket").split()
EXPANSION_MOTION = [EXPANSION_FRAMES[i:i + 5] for i in range(0, len(EXPANSION_FRAMES), 5)]


def separate_staggered_cells(image, name):
    # The balloon sits higher than the bottom of the stopwatch. Open the
    # reviewed transparent seams before taking straight projections. Never
    # discard, resample or move part of a symbol relative to the rest of it.
    seams = {
        "comic-color-expansion-2": (722, 722, 716, 731, 715),
        "comic-mono-expansion-2": (718, 724, 718, 731, 718),
        "modern-color-expansion-2": (725, 725, 725, 731, 715),
    }
    if name not in seams:
        return image
    width, height = image.size
    assert (width, height) == (1774, 887)
    train = name == "comic-color-expansion-2"
    out = Image.new("RGBA", (width + (20 if train else 0), height + 24))
    left = 0
    for right, cut in zip((1070, 1244, 1400, 1570, width), seams[name]):
        assert image.getchannel("A").crop((left, cut, right, cut + 1)).getextrema()[1] < 8
        out.paste(image.crop((left, 0, right, cut)), (left, 0))
        if train and left == 0:
            # The nose of the plane overhangs the locomotive's lower edge.
            for top, bottom, x in ((cut, 838, 536), (838, height, 552)):
                assert image.getchannel("A").crop((x, top, x + 1, bottom)).getextrema()[1] < 8
                out.paste(image.crop((0, top, x, bottom)), (0, top + 24))
                out.paste(image.crop((x, top, right, bottom)), (x + 20, top + 24))
        else:
            out.paste(image.crop((left, cut, right, height)), (left + (20 if train else 0), cut + 24))
        left = right
    return out


def cells(path, cols, rows):
    image = Image.open(path).convert("RGBA")
    assert image.getextrema()[3][0] == 0, f"Missing transparency: {path}"
    image = separate_staggered_cells(image, path.stem)
    min_gap = 1 if "-expansion-2" in path.name else 2
    alpha = image.getchannel("A")
    # Generated sheets have slightly unequal margins. Split only in transparent
    # gutters, never at a nominal grid line through the neighbouring icon.
    def cuts(length, count, horizontal, mask=alpha):
        blank = []
        for i in range(length):
            strip = mask.crop((i, 0, i + 1, mask.height) if horizontal else (0, i, mask.width, i + 1))
            blank.append(strip.getextrema()[1] < 8)
        gaps, start = [], None
        for i, empty in enumerate(blank + [False]):
            if empty and start is None:
                start = i
            if not empty and start is not None:
                if start > 0 and i < length and i - start >= min_gap:
                    gaps.append((start + i) // 2)
                start = None
        boundaries = [0]
        for n in range(1, count):
            target = length * n / count
            # These reviewed atlases put rain drops below the nominal first row.
            if not horizontal and n == 1 and path.name in (
                "modern-mono-motion-1.png", "comic-mono-motion-1.png", "sober-mono-motion-1.png"
            ):
                target = length * 0.21
            candidates = [g for g in gaps if abs(g - target) < length / count * 0.45 and g > boundaries[-1]]
            assert candidates, f"Missing {'column' if horizontal else 'row'} gutter {n}: {path}"
            boundaries.append(min(candidates, key=lambda g: abs(g - target)))
        return boundaries + [length]
    ys = cuts(image.height, rows, False)
    boxes = []
    original_xs = cuts(image.width, cols, True) if "-expansion-" not in path.name else None
    for y in range(rows):
        # New sheets align each row independently. A detached drop or water-flow
        # dash in one row must not force a cut through a different row's artwork.
        mask = alpha.crop((0, ys[y], image.width, ys[y + 1])) if original_xs is None else alpha
        xs = original_xs if original_xs is not None else cuts(image.width, cols, True, mask)
        boxes.extend((xs[x], ys[y], xs[x + 1], ys[y + 1]) for x in range(cols))
    width, height = max(b[2] - b[0] for b in boxes), max(b[3] - b[1] for b in boxes)
    result = []
    for box in boxes:
        cell = image.crop(box)
        padded = Image.new("RGBA", (width, height))
        padded.paste(cell, ((width - cell.width) // 2, (height - cell.height) // 2))
        result.append(padded)
    return result


def export(frames, size, tone):
    masks = [f.getchannel("A").point(lambda v: v if v >= 8 else 0) for f in frames]
    union = masks[0]
    for mask in masks[1:]:
        union = ImageChops.lighter(union, mask)
    box = union.getbbox()
    assert box, "Empty icon"
    # Rotating the whole square must also stay inside the requested icon area.
    extent = max(box[2] - box[0], box[3] - box[1])
    scale = (size * 0.70) / extent
    width, height = max(1, round((box[2] - box[0]) * scale)), max(1, round((box[3] - box[1]) * scale))
    result = []
    for frame, mask in zip(frames, masks):
        frame.putalpha(mask)
        # Fix pass order and premultiply once to preserve the original PNG bytes.
        small = frame.crop(box).convert("RGBa")
        small = small.resize((width, small.height), Image.Resampling.LANCZOS)
        small = small.resize((width, height), Image.Resampling.LANCZOS).convert("RGBA")
        if tone == "mono":
            alpha = small.getchannel("A")
            small = Image.new("RGBA", small.size, (255, 255, 255, 0))
            small.putalpha(alpha)
        else:
            r, g, b, a = small.split()
            # Match the generator's high-bit RGB565 conversion, expanded for browser PNGs.
            r = r.point(lambda v: ((v >> 3) << 3) | (v >> 5))
            g = g.point(lambda v: ((v >> 2) << 2) | (v >> 6))
            b = b.point(lambda v: ((v >> 3) << 3) | (v >> 5))
            small = Image.merge("RGBA", (r, g, b, a))
        out = Image.new("RGBA", (size, size))
        out.paste(small, ((size - width) // 2, (size - height) // 2))
        result.append(out)
    return result


def write(path, raw, check):
    if check:
        assert path.read_bytes() == raw, f"Stale export: {path}"
    else:
        if path.is_file() and path.read_bytes() == raw:
            return
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(raw)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--contact-sheets", type=Path)
    args = parser.parse_args()
    manifest = {"version": 1, "files": {}}
    assert len(MOTIFS) == len(set(MOTIFS)) == 160
    assert len(EXPANSION_FRAMES) == len(set(EXPANSION_FRAMES)) == 20
    assert len(SECOND_FRAMES) == len(set(SECOND_FRAMES)) == 20
    variants = len(STYLES) * len(TONES) * 2 * len(MOTIFS)
    offsets = {}
    section = 20 + 44 * ((len(MOTIFS) + 9) // 10)
    preview = Image.new("RGB", (880, section * len(STYLES)), "#202833")
    for style in STYLES:
        top = STYLES.index(style) * section
        ImageDraw.Draw(preview).text((8, top+4), f"{style} / colour | monochrome / 32 px", "white")
        preview.paste("#F4F6F9", (0, top+20, 440, top+section))
        for tone in TONES:
            masters = {name: [cell] for name, cell in zip(ORIGINAL_MOTIFS, cells(SOURCE / f"{style}-{tone}.png", 10, 6))}
            masters.update({name: [cell] for name, cell in zip(EXPANSION_MOTIFS, cells(SOURCE / f"{style}-{tone}-expansion-1.png", 10, 5))})
            for group, names in enumerate(MOTION):
                atlas = cells(SOURCE / f"{style}-{tone}-motion-{group}.png", 6, 6)
                for row, name in enumerate(names):
                    masters[name] = atlas[row * 6:(row + 1) * 6]
                    if style == "playful" and tone == "mono" and name == "download":
                        masters[name] = cells(SOURCE / "playful-mono-download-repair.png", 6, 6)[12:18]
                    # The still image must show the complete symbol, e.g. all Wi-Fi arcs.
                    start = 3 if name in ("wifi", "upload", "bulb", "battery_charging", "volume", "microphone", "rain") else 0
                    masters[name] = masters[name][start:] + masters[name][:start]
            for group, names in enumerate(EXPANSION_MOTION):
                atlas = cells(SOURCE / f"{style}-{tone}-expansion-1-motion-{group}.png", 6, 5)
                for row, name in enumerate(names):
                    masters[name] = atlas[row * 6:(row + 1) * 6]
            atlas = cells(SOURCE / f"{style}-{tone}-expansion-2.png", 10, 5)
            for name, cell in zip(SECOND_MOTIFS, atlas):
                masters[name] = animate(name, cell, style, tone) if name in SECOND_FRAMES else [cell]
            for size in SIZES:
                thumbnails = []
                for name in MOTIFS:
                    frames = export(masters[name], size, tone)
                    if len(frames) == 6:
                        if size == 64 and name not in SECOND_FRAMES:
                            shifts = measure_offsets(name, frames)
                            if any(dx or dy for dx, dy in shifts):
                                offsets[f"{style}/{tone}/{name}"] = shifts
                        # A monochrome sequence must move in alpha too, not just change colour.
                        unique = {frame.getchannel("A").tobytes() if tone == "mono" else frame.tobytes() for frame in frames}
                        assert len(unique) > 1, f"Static animation: {style}/{tone}/{name}/{size}"
                    thumbnails.append(frames[0])
                    for number, frame in enumerate(frames):
                        buffer = io.BytesIO()
                        frame.save(buffer, format="PNG", optimize=False, compress_level=9)
                        raw = buffer.getvalue()
                        key = f"{style}/{tone}/{name}/{size}/{number}.png"
                        write(OUTPUT / key, raw, args.check)
                        manifest["files"][key] = {"sha256": hashlib.sha256(raw).hexdigest(), "bytes": len(raw)}
                if size == 32:
                    for index, frame in enumerate(thumbnails):
                        x = TONES.index(tone)*440 + (index % 10)*44 + 6
                        preview.paste(frame, (x, top + 26 + (index // 10)*44), frame)
                if args.contact_sheets:
                    for bg, color in (("light", "#f4f4f4"), ("dark", "#202833")):
                        pitch = size + 12
                        sheet = Image.new("RGB", (pitch * 10, pitch * ((len(MOTIFS) + 9) // 10)), color)
                        for index, frame in enumerate(thumbnails):
                            if tone == "mono" and bg == "light":
                                frame = frame.copy()
                                alpha = frame.getchannel("A")
                                frame.paste((28, 38, 48), (0, 0, size, size))
                                frame.putalpha(alpha)
                            sheet.paste(frame, ((index % 10) * pitch + 6, (index // 10) * pitch + 6), frame)
                        path = args.contact_sheets / f"{style}-{tone}-{size}-{bg}.png"
                        path.parent.mkdir(parents=True, exist_ok=True)
                        sheet.save(path)
    assert len(manifest["files"]) == 13440
    buf = io.BytesIO()
    preview.save(buf, format="PNG", compress_level=9)
    write(ROOT / "assets/cyd-icons/preview.png", buf.getvalue(), args.check)
    # One row per motif makes measured anchor changes reviewable.
    rows = [f'  "{key}": {json.dumps(value)}' for key, value in sorted(offsets.items())]
    write(ROOT / "internal/cydcreator/icon_offsets.json", ("{\n" + ",\n".join(rows) + "\n}\n").encode(), args.check)
    manifest_raw = (json.dumps(manifest, indent=2, sort_keys=True) + "\n").encode()
    assert len(manifest_raw) <= 2 << 20, "Icon manifest exceeds the loader limit"
    write(OUTPUT / "manifest.json", manifest_raw, args.check)
    write(ROOT / "assets/cyd-icons/export-manifest.json", (json.dumps({
        "version": 1, "sets": 16, "motifs": MOTIFS, "styles": STYLES, "tones": TONES,
        "sizes": SIZES, "variants": variants, "png_files": len(manifest["files"]), "fps": 6,
        "source_sha256": {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(SOURCE.glob("*.png"))},
        "runtime_manifest_sha256": hashlib.sha256(manifest_raw).hexdigest(),
    }, indent=2) + "\n").encode(), args.check)
    print(f"{'Verified' if args.check else 'Exported'} 16 sets, {variants} variants, {len(manifest['files'])} PNGs")


if __name__ == "__main__":
    main()
