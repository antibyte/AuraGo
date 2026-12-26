"""Sprite timing and registration for the CYD icon exporter."""

from PIL import Image, ImageChops, ImageDraw


# Use the stationary part of the poster, never the centre of mass of the
# animation. In particular a waving hand, a drop or a turbine blade can move
# several pixels without the head, cloud or mast moving at all.
ANCHORS = {
    # left, top, right, bottom as percentages of the visible poster
    "wifi": (28, 76, 72, 108),
    "download": (-6, 70, 106, 108),
    "upload": (-6, 70, 106, 108),
    "bulb": (22, 46, 78, 108),
    "volume": (-6, -6, 51, 106),
    "microphone": (-6, -6, 65, 106),
    "rain": (-6, -6, 106, 56),
    "thunderstorm": (-6, -6, 106, 49),
    "wind_turbine": (27, 62, 73, 108),
    "router": (-6, 40, 106, 108),
    "printer": (-6, -6, 106, 70),
    "vacuum_robot": (8, -6, 92, 63),
    "alarm_clock": (-6, 23, 106, 106),
    "gopher": (7, -6, 88, 52),
    "robot": (-6, 29, 106, 106),
    "bird": (61, -6, 108, 91),
    "rocket": (14, -6, 86, 62),
}


def measure_offsets(name, frames):
    """Match fixed silhouettes at 64px. Store shifts in 1/256 of a tile."""
    masks = [frame.getchannel("A") for frame in frames]
    reference = masks[0]
    assert reference.size == (64, 64)
    if name == "snow":
        # A rotating sixfold silhouette can match a neighbouring spoke.
        # Its centre of ink stays on the rotation axis in every phase.
        def centre(mask):
            weights = list(mask.get_flattened_data())
            total = sum(weights)
            return (sum(i % 64 * v for i, v in enumerate(weights)) / total,
                    sum(i // 64 * v for i, v in enumerate(weights)) / total)
        cx, cy = centre(reference)
        return [(round(4*(cx-x)), round(4*(cy-y))) for x, y in map(centre, masks[1:])]
    l, t, r, b = reference.point(lambda a: 255 if a >= 96 else 0).getbbox()
    x0, y0, x1, y1 = ANCHORS.get(name, (-6, -6, 106, 106))
    box = (round(l + (r-l)*x0/100), round(t + (b-t)*y0/100),
           round(l + (r-l)*x1/100), round(t + (b-t)*y1/100))
    target = reference.crop(box)
    shifts = []
    for mask in masks[1:]:
        def loss(dx, dy):
            part = mask.crop((box[0]-dx, box[1]-dy, box[2]-dx, box[3]-dy))
            hist = ImageChops.difference(target, part).histogram()
            return sum(value * count for value, count in enumerate(hist) if count)

        # Coarse search, then refine the minimum independently on both axes.
        # Resolve ambiguous matches towards zero, including exact repeats.
        x = y = 0
        for step, span in ((2, 10), (1, 2)):
            _, _, x, y = min((loss(i, j), abs(i)+abs(j), i, j)
                             for i in range(x-span, x+span+1, step)
                             for j in range(y-span, y+span+1, step))
        def refine(i, j):
            a, mid, c = loss(x-i, y-j), loss(x, y), loss(x+i, y+j)
            return round(2 * (a-c) / (a+c-2*mid)) if mid < min(a, c) else 0

        shifts.append((4*x + refine(1, 0), 4*y + refine(0, 1)))
    return shifts


def animate(name, cell, style, tone):
    """Six phases from one master. Frame zero doubles as the still icon."""
    # Faint antialiasing outside the drawing must not set the pivot.
    ink = cell.getchannel("A").point(lambda a: 255 if a >= 40 else 0)
    art = cell.crop(ink.getbbox())
    w, h = art.size
    margin = 24
    frames = []
    for phase in range(6):
        tile = Image.new("RGBA", (w + 2*margin, h + 2*margin))
        tile.paste(art, (margin, margin))
        frames.append(tile)
        if phase == 0 and name not in ("spinner", "traffic_light", "heartbeat", "lighthouse",
                                      "shower", "sprinkler", "kettle", "tornado"):
            continue

        def replace(box, layer, dx=0, dy=0):
            left, top, right, bottom = (round(v) + margin for v in box)
            tile.paste((0, 0, 0, 0), (left, top, right, bottom))
            tile.paste(layer, (left + round(dx), top + round(dy)))

        def dim(shape, strength):
            alpha = tile.getchannel("A")
            tile.putalpha(ImageChops.subtract(alpha, ImageChops.multiply(alpha, shape.point(
                lambda value: round(value * strength)))))

        def mask():
            return Image.new("L", tile.size)

        def point(x, y):
            return margin + round(x*w), margin + round(y*h)

        # A continuous six-step wave. Use only in the moving layer.
        wave = (0, 1, 1, 0, -1, -1)[phase]
        if name in ("candle", "campfire"):
            # Flame height and lean vary independently, fixed at the wick/logs.
            base = round(h * (.35 if name == "candle" else .62))
            height = round(base * (1, .84, .96, .72, .87, .92)[phase])
            fire = art.crop((0, 0, w, base)).resize((w, height), Image.Resampling.LANCZOS)
            replace((0, 0, w, base), fire, wave * w * .024, base-height)
        elif name in ("shower", "sprinkler", "kettle", "satellite_dish", "tornado", "heartbeat"):
            # A travelling band follows the water, steam, signal or ECG trace.
            f = mask()
            draw = ImageDraw.Draw(f)
            if name == "satellite_dish":
                draw.polygon([point(.37, 0), point(1, 0), point(1, .62)], 255)
                dim(f, (0, .35, .89, .78, .5, .15)[phase])
            elif name == "heartbeat":
                draw.rectangle((point(0, 0), point(1, 1)), 255)
                x = (phase + 2) % 6 / 5
                draw.rectangle((point(x-.14, 0), point(x+.14, 1)), 0)
                dim(f, .52)
            else:
                start, end = {"shower": (.60, 1), "sprinkler": (0, .45),
                              "kettle": (0, .29), "tornado": (0, 1)}[name]
                shower_pipe = (style == "comic" or (style, tone) in (("playful", "mono"), ("sober", "color")))
                right = .78 if name == "shower" and shower_pipe else 1
                left = .65 if name == "kettle" and (tone == "mono" or style in ("playful", "sober")) else 0
                if name == "kettle" and not left:
                    right = .34
                for y in range(round(h*start), round(h*end)):
                    z = round(6*(y/h-start)/(end-start))
                    if name in ("kettle", "sprinkler"):
                        z = -z
                    draw.line((margin+round(w*left), margin+y, margin+round(w*right), margin+y),
                              (0, 50, 165, 255, 165, 50)[(z-phase) % 6])
                dim(f, .66)
        elif name in ("compass", "stopwatch", "radar", "vinyl"):
            # Rotate the dial inside its rim. Keep the case and buttons fixed.
            cx, cy = point(.5, 1-w/(2*h) if name in ("compass", "stopwatch") else .5)
            radius = round(w * {"compass": .302, "stopwatch": .286, "radar": .413, "vinyl": .46}[name])
            angle = (0, -32, -40, -8, 24, 28)[phase] if name == "compass" else -60*phase
            disc = mask()
            ImageDraw.Draw(disc).ellipse((cx-radius, cy-radius, cx+radius, cy+radius), 255)
            rotated = tile.rotate(angle, Image.Resampling.BICUBIC, center=(cx, cy))
            tile.paste(rotated, mask=disc)
        elif name == "spinner":
            f = mask()
            draw = ImageDraw.Draw(f)
            for i, opacity in enumerate((0, 221, 193, 149, 98, 48)):
                a = 60*(phase+i)-120
                draw.pieslice((point(-.3, -.3), point(1.3, 1.3)), a, a+60, opacity)
            dim(f, .93)
        elif name == "traffic_light":
            # Hold each signal for two beats, keeping the outer shell steady.
            for i in range(3):
                f = mask()
                cx, cy = point(.5, .217+i*.283)
                if i == phase//2:
                    if tone == "mono":
                        r = round(h * (.082 if phase % 2 else .066))
                        ImageDraw.Draw(tile).ellipse((cx-r, cy-r, cx+r, cy+r), (16, 46, 70, 255))
                    continue
                r = round(h*.132)
                ImageDraw.Draw(f).ellipse((cx-r, cy-r, cx+r, cy+r), 255)
                dim(f, .74 if phase % 2 else .88)
        elif name == "equalizer":
            # Each channel keeps its own baseline as its level changes.
            for i in range(5):
                left, right = round(w*i/5), round(w*(i+1)/5)
                height = round(h * (1, .81, .55, .4, .58, .92)[(phase + 2*i) % 6])
                bar = art.crop((left, 0, right, h)).resize((right-left, height), Image.Resampling.LANCZOS)
                replace((left, 0, right, h), bar, 0, h-height)
        elif name == "butterfly":
            # Two wings fold towards the fixed body.
            for left, right in ((0, round(w*.44)), (round(w*.56), w)):
                width = round((right-left) * (1, .87, .53, .34, .57, .9)[phase])
                wing = art.crop((left, 0, right, h)).resize((width, h), Image.Resampling.LANCZOS)
                replace((left, 0, right, h), wing, right-width if left == 0 else 0)
        elif name == "lighthouse":
            f = mask()
            draw = ImageDraw.Draw(f)
            for x, intensity in ((0, (phase+3) % 6), (.68, phase)):
                draw.rectangle((point(x, 0), point(x+.32, .48)), (0, 62, 174, 255, 174, 62)[intensity])
            dim(f, .94)
        elif name == "submarine":
            # Air bubbles travel away from the hull.
            draw = ImageDraw.Draw(tile)
            for i in (0, 3):
                t = (phase+i) % 6
                x, y = point(.78+.035*t, .34-.067*t)
                r = 3 + t
                draw.ellipse((x-r, y-r, x+r, y+r), (64, 190, 245, 255-23*t))
        elif name in ("sailboat", "hot_air_balloon"):
            # Some colour masters have waves joined to the hull. Keep those
            # silhouettes intact. Separate waves remain at the waterline.
            base = h
            if name == "sailboat":
                alpha = art.getchannel("A")
                for y in range(round(.76*h), round(.90*h)):
                    if alpha.crop((0, y, w, y+1)).getextrema()[1] < 48:
                        base = y
                        break
            distance = (0, -5, -9, -10, -7, -3)[phase]
            replace((0, 0, w, base), art.crop((0, 0, w, base)), 0, distance)
        else:
            raise ValueError(f"No motion for {name}")
    return frames
