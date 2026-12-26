# Storymaker motion library

## Purpose

Original layered SVG illustrations and scene sound design for the offline Storymaker catalog.

## Ownership

The illustration modules define drawing order, registration points, periods, search tags and motion. The sound recipes select recorded material from the local CC0 pack. `../lib/raster-catalog.mjs` owns packaging. The player and mixer own playback.

## Local Contracts

- Keep 100 distinct animated prop IDs and 100 additional sound IDs, including 20 loop beds. Preserve the previous entries.
- Compose artwork in a 120-unit square. Each layer has the same origin. Use bounded transforms about explicit pivots and scene time. Ship only passive atlas pixels and numeric tracks.
- Keep audio mono 48 kHz PCM16. Check source hashes, preserve credit links and measure the final bytes. Loops use a continuous join, with fades applied only at playback boundaries.

## Work Guidance

Review the complete contact sheet and seek both directions in the player. Keep display names in the catalog's sixteen-language order. Avoid paths and provider dependencies in stories.

## Verification

Run the catalog build and check, Storymaker asset and player tests, and the Go catalog and mixer tests.

## Child DOX Index

None.
