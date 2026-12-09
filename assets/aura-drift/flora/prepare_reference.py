"""Prepare the Aura Drift tree reference images for the image-to-3D step.

The Codex CLI generator writes a 1024x1024 RGBA PNG whose tree body sits at alpha 251..253
instead of 255 and whose antialiased edge carries a coloured fringe. Both are cleaned here, the
tree is trimmed to its content and centred on a transparent square with a 5 percent margin, the
same preparation the landmark pack uses. Run it from the repository root:

    python assets/aura-drift/flora/prepare_reference.py --id alpine_spruce

It rewrites ``<id>/reference.png`` in place and prints the numbers that go into
``<id>/generation.json``.
"""

import argparse
import json
import os

import numpy as np
from PIL import Image

SIZE = 1024
MARGIN = 0.05
ALPHA_CLEAR = 16
ALPHA_TRIM = 24
ALPHA_SOLID = 250
HALO_PASSES = 24


def defringe(rgb, solid):
    """Pull the colour of the near-solid pixels into the translucent halo.

    The generator leaves a coloured fringe in the antialiased edge pixels. Every pixel that is
    not solid takes the average colour of its solid neighbours, so the halo keeps the colour of
    the tree instead of the fringe.
    """
    filled = rgb.astype(np.float32).copy()
    known = solid.copy()
    padded = np.pad(filled, ((1, 1), (1, 1), (0, 0)), mode="edge")
    for _ in range(HALO_PASSES):
        acc = np.zeros_like(filled)
        count = np.zeros(known.shape, np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            neighbour = padded[1 + dy: 1 + dy + known.shape[0], 1 + dx: 1 + dx + known.shape[1]]
            shift_known = np.pad(known, 1, mode="constant")[1 + dy: 1 + dy + known.shape[0], 1 + dx: 1 + dx + known.shape[1]]
            acc += neighbour * shift_known[..., None]
            count += shift_known
        fresh = (~known) & (count > 0)
        if not fresh.any():
            break
        filled[fresh] = acc[fresh] / count[fresh][..., None]
        known = known | fresh
    return filled


def prepare(path):
    image = Image.open(path).convert("RGBA")
    alpha = np.asarray(image.getchannel("A"))
    rgb = np.asarray(image)[..., :3]

    solid = alpha >= ALPHA_SOLID
    cleaned_rgb = defringe(rgb, solid)
    new_alpha = np.where(alpha >= ALPHA_SOLID, 255, alpha)
    new_alpha = np.where(new_alpha < ALPHA_CLEAR, 0, new_alpha)

    out = Image.fromarray(np.dstack([cleaned_rgb.astype(np.uint8), new_alpha.astype(np.uint8)]), "RGBA")
    box = out.getchannel("A").point(lambda a: 255 if a > ALPHA_TRIM else 0).getbbox()
    if box is None:
        raise SystemExit(f"{path}: no content above alpha {ALPHA_TRIM}")
    cropped = out.crop(box)
    side = int(SIZE * (1.0 - 2.0 * MARGIN))
    scale = min(side / cropped.width, side / cropped.height)
    resized = cropped.resize((max(1, int(cropped.width * scale)), max(1, int(cropped.height * scale))), Image.LANCZOS)
    canvas = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    canvas.paste(resized, ((SIZE - resized.width) // 2, (SIZE - resized.height) // 2), resized)
    canvas.save(path)

    final = np.asarray(canvas.getchannel("A"))
    return {
        "size": list(canvas.size),
        "mode": canvas.mode,
        "alpha_zero": int((final == 0).sum()),
        "alpha_solid": int((final == 255).sum()),
        "alpha_soft": int(((final > 0) & (final < 255)).sum()),
        "fill_percent": round(100.0 * (final > 0).sum() / (SIZE * SIZE), 1),
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--id", required=True, help="tree id, for example alpine_spruce")
    args = parser.parse_args()
    here = os.path.dirname(os.path.abspath(__file__))
    path = os.path.join(here, args.id, "reference.png")
    if not os.path.exists(path):
        raise SystemExit(f"missing {path}")
    print(json.dumps(prepare(path), indent=2))


if __name__ == "__main__":
    main()
