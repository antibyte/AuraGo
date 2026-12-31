# Pet Picker

## Purpose

Choose and manage the desktop pet companions.

## Ownership

- Files in `ui/js/desktop/apps/`: `pet-picker.js`. Styles in `ui/css/`: `desktop-app-pet-picker.css`.
- Related guides: `assets/desktop-pets/AGENTS.md`, `internal/desktop/pets_assets/AGENTS.md`.

## Local Contracts

- `pet-picker.js` - Pet catalog, scale/enabled/always-on-top settings, and
  ZIP import. All 31 separate model pets with subcategory `3d` use version-bound
  posters through `PetRuntime.modelAssetFolder(id)`; unknown IDs keep sprite
  previews. 3D source/runtime ownership is `../../../../../assets/desktop-pets/AGENTS.md`.
  Every preview loops over 6 s with CSS only: model cards swap the poster for the
  pre-rendered `preview.webp` once visible (never a live model or the fallback
  sprite), 2D cards play idle and waving rows. One `IntersectionObserver` per
  grid pauses off-screen cards; disconnect it on re-render and cleanup.
  Pet selection buttons expose the name, variant and pressed state. Distinguish
  duplicate labels with their position. Translate only `default_description`
  from the server with `desktop.pet_desc_<id>`. Escape names and custom text.
  Verify `TestDesktopPetPickerAccessibleChoicesBrowser` and `TestDesktopPetChromeI18n`.
  Scale text uses `desktop.pet_scale_value`. Load,
  activate, settings, and import notifies use
  `desktop.request_failed`. Invalid ZIP names stay on
  `desktop.pet_import_invalid`. Exposes `window.PetPickerApp`.
  The companion shell runtime `core/pet-runtime.js` uses
  `desktop.pet_aria_label` for the fallback sprite label.

### Texts and formats

- Pet fallback `aria-label` uses `desktop.pet_aria_label`. After a pet
  loads, keep `display_name` / `id`. Pet Picker scale text uses
  `desktop.pet_scale_value` with `{{value}}`. Do not hardcode
  `Desktop pet` or `1.0x` there.
- Pet Picker load, activate, settings, and import notifies use
  `desktop.request_failed`. Call Pet `t(key)` with no fallback
  string as the second argument. Leave `desktop.pet_import_invalid`
  for a bad ZIP name. Leave `pet-runtime.js` setting toasts.

## Work Guidance

## Verification

- `go test ./ui/ -run TestDesktopPetChromeI18n`

## Child DOX Index

None.
