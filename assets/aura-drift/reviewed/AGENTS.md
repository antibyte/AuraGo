# Reviewed Aura Drift geometry

## Purpose
Retain reviewed NC AI reconstructions of original Aura Drift ImageGen concepts as compact offline build inputs for the
scenery kits and shared props. (The eight cars left this folder: they are the Tripo models in `../cars/`.)

## Ownership
- `<group>.json.gz` (`shared`, `scenery-<biome>`): native glTF-frame mesh replacements consumed by `kit/reviewed_assets.py`
  after the procedural builder.
- `sources.json`: concept and reconstruction hashes and request identifiers of the 20 retained props.
- `check.py`: standard-library coverage, provenance and geometry self-check.

## Local Contracts
- Deterministic gzip (`mtime=0`), sorted JSON keys, local vertices/faces/linear vertex colours. Rebuilding needs no network.
- Replace only listed mesh data and reviewed pivots; preserve native node names, parents, attachment anchors and audience
  animation.
- The grandstand retains procedural seating and spectators inside its reconstructed outer frame.

## Work Guidance
- Review all views before replacing shipped models. Keep original reconstruction files intact.
- Fit scenery to its existing placement bounds and verify pack and per-object budgets.

## Verification
- Regenerate with `generate.py`, run `node scripts/test-aura-drift-assets.mjs`, compare two exports by SHA-256.
- `python assets/aura-drift/reviewed/check.py` verifies all 20 retained inputs without Blender or network access.
