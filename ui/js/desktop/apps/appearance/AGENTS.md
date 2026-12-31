# Icons and Fonts

## Purpose

Install icon themes and desktop fonts, preview them and choose an icon for any app. The app ids `icons` and `fonts` share one script, so they share this guide.

## Ownership

- Files in `ui/js/desktop/apps/`: `appearance.js`. Styles in `ui/css/`: `desktop-app-appearance.css`.
- Related guides: `internal/desktop/AGENTS.md`, `assets/desktop-icon-themes/AGENTS.md`.

## Local Contracts

- `builtin://icons` and `builtin://fonts` share the lazy `appearance.js` module and `desktop-app-appearance.css`. The launcher ID may be aliased. Keep selection, filters, sample and cancellation per window. Use the shared Desktop file picker, private appearance endpoint and ordered settings writer. Catalog previews are local. Only explicit installation fetches upstream resources. Preserve both context menus, alias search and paging, editable font samples, read-only previews, confirmation before removal and the narrow-window selector.
- Refresh the app picker when the registry changes, keeping a valid target. Load private font samples only for visible rows and the selected preview. Disconnect the observer on redraw and disposal. Verify `TestDesktopAppearance*` with the browser smoke opt-in.
- Settings icon themes include Tela, Candy, Fluent and Buuf plus installed sets from bootstrap. The font selector uses the same library. Tela and Fluent each persist their own folder color. The picker reads generated manifest palettes, with backend parity enforced by `TestDesktopAdditionalIconAssets`. Serialize settings saves so fast selections keep their order. Failed saves restore the previous state. Theme/color/scheme changes update open decorative icons without replacing controls or focus.

## Work Guidance

## Verification

## Child DOX Index

None.
