---
title: "A library the package registry dropped is installed from its source commit, with the version unchanged"
author: Andreas
date: 2027-01-01
branch: ci-fixes-2027-01-01
id: l-a1cac2c0
scope: repo
status: active
src: agent
---

## Decided
The display library of the CYD Creator builder image comes from its upstream commit on GitHub, pinned by a hash over the content of the unpacked tree. The version stays the same. Apps, older installs and the template pin that exact version and build offline against the image, so a newer version would mean new reference builds for all boards and a look at a real board.

## Tried and ruled out
- Waiting for the package registry: it lists only five versions of the library now and answers 404 for ours.
- A hash of the archive: GitHub does not promise the same archive bytes forever, so an unrelated change on their side would break the build.
- The next version the registry still has: it changes the firmware of every app for a problem that only concerns the download.

## Watch out
The registry can drop any other pinned library the same way. A pull request build that failed hours before the push already showed it. The published image still contains the old package, so a throwaway container is a good place to compare a replacement file by file.

In the code: `ARG LOVYANGFX_VERSION` and the step below it in `deploy/docker/Dockerfile.cyd-builder`, `TestBuilderLibrariesMatchTheGenerator`. `.piopm` must be written by hand, otherwise `cyd-build` does not accept the folder as the pinned package.
