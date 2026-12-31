# SVG Magic

## Purpose

Convert images to editable SVG with Unlimited-SVG.

## Ownership

- Files in `ui/js/desktop/apps/`: `svg-magic.js`. Styles in `ui/css/`: `desktop-app-svg-magic.css`.
- Related guides: `internal/svggen/AGENTS.md`.

## Local Contracts

- Load `js/shared/svg-magic-status.js` before `svg-magic.js` and use `desktop-app-svg-magic.css`. Poll automatic setup, show VRAM recovery as progress and use the shared conversion gate. Refresh status immediately after a memory failure. Accept one PNG or JPEG from the browser or a resolved Desktop path. Keep the pre-run `conversion_notice` visible: the model redraws the image, can change its appearance, and current preprocessing composites transparency onto white; preview background controls do not change output. Do not promise faithful or alpha-preserving conversion without a verified backend mode. Keep the notice in all sixteen `svg_magic` locales and verify it before generation in `TestDesktopSVGMagicBrowser`.
- Replace the right-hand progress display with the first `preview` and update its image object URL on each subsequent draft. Keep the latest preview on failure and show the reason above it. Only a final `result` enables copy, download, comparison and the Desktop save dialog. Revoke superseded URLs and discard drafts on cancellation, replacement and disposal. Verify `TestDesktopSVGMagicBrowser` at both widths.

## Work Guidance

## Verification

## Child DOX Index

None.
