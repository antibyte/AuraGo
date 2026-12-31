# Layerling

## Purpose

Local interactive 3D CAD with Desktop projects and optional agent control.

## Ownership

- Files in `ui/js/desktop/apps/`: `layerling.js`. Styles in `ui/css/`: `desktop-app-layerling.css`.

## Local Contracts

- The editor's second view is a separate named browser window. Grant popup
  permission only to Layerling's generated iframe through its explicit
  `allowPopups` option; generic generated apps and Store frames remain
  popup-blocked. Keep the second-view route and visible canvas covered by
  `TestLayerlingDesktopBrowser`.

## Work Guidance

## Verification

## Child DOX Index

None.
