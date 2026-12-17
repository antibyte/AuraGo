# HUD portrait atlas

OpenAI ImageGen created the original transparent master `portraits.png` for Voxel Territory.
Read each row from healthy to critically wounded. The rows show open and
closed eyes with the helmet, then open and closed eyes without it.
Keep the full-size alpha channel when preparing `portraits.webp` for the game.

## Generation prompt

Create a single square high-resolution transparent PNG sprite atlas for a cinematic historical video game's small HUD portrait. A perfectly regular 4-column by 4-row grid of 16 individual cutouts of the SAME original fictional adult male soldier's head, facing STRAIGHT FORWARD. Photorealistic detailed game render, handsome rugged weary 32-year-old with close cropped dirty blond hair, a short stubble beard, expressive hazel eyes and square jaw. Crisp soft light from upper left, warm skin against gunmetal, subtle rim light, realistic clear eyes, strong readability at 100px. A mid-1940s worn olive-grey steel helmet with a small tan painted double chevron on front and a short brim. No other insignia. Just the whole head including ears and helmet, plus very short neck with just a hint of khaki collar. No shoulders. Every frame the same proportions, same fixed camera and identical eye line and head scale. Center each head in its own exactly equal sized cell with 7% margin of clean transparent space on ALL sides. No frame lines, no backdrop, no numbers, no text, no shadows behind.

COLUMNS are damage stages, progressing left to right in EACH row:
Column 1 healthy alert calm determined focused face.
Column 2 lightly grazed and slightly dusty, starting to frown.
Column 3 bruised cheek, small red scrape on left brow, mud streak on cheek, teeth slightly clenched, visibly strained.
Column 4 exhausted pale and in pain, deep furrowed brow, smudged dirt, lip cut and thin dark red trickle from brow, mouth slightly open breathing hard, no gore.
ROWS are matching helmet and blinking states:
Row 1 all four with helmet, eyes open looking at viewer.
Row 2 identical to row 1 with helmet but both eyelids fully CLOSED for a blink on all four faces.
Row 3 identical to row 1 but BAREHEADED with short cropped hair visible (no helmet), eyes open looking at viewer.
Row 4 identical to row 3, BAREHEADED but both eyelids fully CLOSED for a blink on all four faces.
Ensure a strict complete 4 x 4 arrangement. Keep each of the 16 heads distinct and fully visible. Leave all unused space genuinely transparent.
