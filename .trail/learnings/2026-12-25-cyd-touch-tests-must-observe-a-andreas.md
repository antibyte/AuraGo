---
title: CYD touch tests must observe a screen change
author: Andreas
date: 2026-12-25
branch: main
cost: { minutes: 30, tokens: 251963 }
id: l-c4107672
scope: repo
status: active
src: agent
---

## Decided
In deploy/docker/cyd-builder/simulator/prepare.py, sample the GT911 INT level at GPIO_IN on both chips because LovyanGFX drives that pin during wakeup and checks it before reading contact data. Keep release readable until the guest observes it.
## Tried and ruled out
A successful boot and a nonempty frame hid a broken touch path. Updating only the I2C point registers worked on the polling 8048S070 but left the interrupt-driven models on the start screen.
## Watch out
TestCYDSimulationLive must see Details after a press and release of the reference button. For RGB, finish a scan at the DMA boundary before the VSYNC restart or the image drifts horizontally.
