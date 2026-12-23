---
title: Fritz Deluxe keeps operator access separate from agent permissions
author: Andreas
date: 2026-12-23
branch: main
id: l-6cb8f2b9
scope: repo
status: active
src: agent
---

## Decided

Treat the person operating Fritz Deluxe and the automation agent as separate principals. An administrator may connect to the router even on installations that intentionally leave all agent tools disabled.

## Tried and ruled out

Sharing the integration flags would require granting router controls to automation in order to use the desktop. Copying an operator profile into the integration would create the same problem in the other direction.

## Watch out

The pre-existing read-only widget still follows integration policy. Test the disabled-agent case before accepting a new operator action. Keep the Desktop read-only and FRITZ!Box account checks in force.

In the code: internal/fritzbox/desktop.go, internal/server/desktop_fritz_deluxe.go and TestDesktopFritzDeluxeIndependentGuestAccess.
