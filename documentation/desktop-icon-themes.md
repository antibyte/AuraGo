# Desktop icons and fonts

Papirus remains the default. Settings → Appearance also offers WhiteSur,
Windows XP, Tela, Candy, Fluent, Buuf, Voxel Harbour, Night Sketchbook, Paper Theatre
and Mother of Pearl. Tela and Fluent each
remember their own folder color (`standard` initially). Selecting a complete Desktop design
applies that design's icon preset atomically. Individual app overrides persist.
Registry version 6 adds installed resources with a pre-migration backup.

## Install and use icons and fonts

Open **Icons** or **Fonts** from the Desktop app list. Installation is scoped
to this AuraGo Desktop registry. Nothing is written to the operating system's
font folders, icon directories or other users' browser profiles.
If a project already uses the ID `icons` or `fonts`, it keeps its files,
shortcuts and ID. AuraGo assigns a separate, stable ID to the built-in launcher.

- **Library** lists the installed and bundled choices. Preview a set or type
  your own sample and adjust its size. **Apply** changes the Desktop setting.
  You can also select installed entries in **Settings → Appearance**. Font
  samples load as you scroll. If a preview fails, choose **Retry** to load it again.
- **Icons → By app** lets you select any user-facing built-in or installed
  app, search a set by icon name, then click the artwork to save it. Right-click
  a Start menu entry or an app shortcut and choose **Change icon** to go
  directly to its picker. **Use image** accepts PNG, JPEG, SVG, WebP or ICO
  up to 8 MiB. The browser scales the image proportionally onto a transparent
  192 × 192 canvas. Only a normalized PNG is saved.
- Explicit app choices survive theme changes. **Reset** returns an app to
  automatic selection. **Remove** deletes the selected installed resource
  and restores the default for any dependent setting or icon. Bundled sets
  stay available. Read-only desktops can browse and preview.
- **Discover** displays local previews, download sizes and source/license
  links. **Install** is the only catalog operation that requests files from
  GitHub. Choose **Apply** once AuraGo has verified and installed the download.
  The server must have HTTPS access to `codeload.github.com` and
  `raw.githubusercontent.com` for the respective downloads. Installed
  resources continue to work offline.

### Local files and matching

**Add pack** accepts ZIP, TAR, TAR.GZ/TGZ, TAR.BZ2 and TAR.XZ archives with a
[freedesktop icon theme](https://specifications.freedesktop.org/icon-theme/latest/).
Keep `index.theme` and the referenced directories together. A surrounding
directory is fine. For archives containing multiple variants, the importer
selects a single main theme. Use separate archives to install distinct variants.

The importer reads `Directories`, `ScaledDirectories`, `Inherits`, fixed,
threshold and scalable size ranges, and scale factors. Static SVG and PNG
are supported. Legacy XPM2 rows and XPM3 string tables with common colors
are converted to PNG. Setup programs and active or externally linked SVG
content are excluded. Aliases are resolved only inside the archive.
The shell maps familiar Linux names such as `system-file-manager` and
`utilities-terminal` to Desktop apps. It prefers a directory with matching
size and scale, then the closest physical size. Missing icons fall through to
installed parents, an installed `hicolor` theme and the bundled artwork.
The desktop retries failed index loads while keeping available parent icons.
Opening the set's preview also retries a missing index. For large themes,
the importer prioritizes coverage before storing extra high-resolution PNGs
within the pixel limit.
A manually selected icon pins the chosen file even when the global set changes.

**Add font** accepts individual TTF, OTF, WOFF or WOFF2 faces. The browser
loads them as private FontFace entries. The selection applies to Desktop
interface text. Applications that set a specific font, document formatting,
code editors and sandboxed frames retain their own typography.

### Storage, limits and catalog maintenance

The Desktop registry stores the library, icon indexes, app choices and resource
bytes in `desktop_appearance`. Bootstrap includes only descriptors and choices.
The admin-only `/api/desktop/appearance` endpoint serves the index, fonts and
artwork by opaque IDs. A package and its index are committed together.
Identical file content reuses the installed entry. A local file matching
a pinned release also appears as installed in **Discover**, even if you
renamed the file before import. The library accepts up to
128 packages and 384 MiB of stored resource data. The upload limits are
80 MiB per archive and 16 MiB per font. Expanded archives, entry counts,
individual images and decoded pixel counts have separate bounds.

The optional sets are [Numix Circle](https://github.com/numixproject/numix-icon-theme-circle),
[La Capitaine](https://github.com/keeferrourke/la-capitaine-icon-theme),
[Paper](https://github.com/snwh/paper-icon-theme) and
[Moka](https://github.com/snwh/moka-icon-theme). Font files come from
[Google Fonts](https://github.com/google/fonts/tree/main/ofl).
`internal/desktop/appearance_catalog.go` pins the revision, expected byte count
and SHA-256 per download. Update these together after reviewing the upstream
license and testing a real import. The endpoint accepts a catalog ID only.
Keep local artwork, rendered type samples and attribution in
`ui/img/desktop-appearance/` aligned with the catalog.

Run `go test ./internal/desktop ./internal/server ./ui -run DesktopAppearance`.
Set `AURAGO_RUN_BROWSER_SMOKE=1` for the interactive Chrome fixture.

## Bundled theme sources and reproduction

The reviewed selection is in `assets/desktop-icon-themes/`. `sources.json` pins
full revisions and SHA-256 hashes, and each theme JSON maps individual semantic
names to source paths or original AuraGo supplements. No Linux installer runs.

| Theme | Revision | Imported artwork |
| --- | --- | --- |
| [Tela](https://github.com/vinceliuice/Tela-icon-theme) | `a1fffc5bfab716bd022dd228ee96fe3965cdb33d` | GPL-3.0 |
| [Candy](https://github.com/EliverLara/candy-icons) | `8d21022f3b77d6a3b44f9a4a1ed26d6a974c41f6` | GPL-3.0 |
| [Fluent](https://github.com/vinceliuice/Fluent-icon-theme) | `c8a244f571ef8fb47812bdc9dbce76546cedce69` | GPL-3.0 |
| [Buuf For Many Desktops](https://git.disroot.org/eudaimon/buuf-nestort) | `ba218523983aec90f1e9facaefeeeeecdcf6d6a5` | CC BY-NC-SA 2.5 |

Acquire the first three archives from
`https://codeload.github.com/<owner>/<repository>/tar.gz/<full-revision>` and name
them `tela.tar.gz`, `candy.tar.gz`, `fluent.tar.gz`. For Buuf, fetch its original
Git repository, then run `git archive --format=tar --output=buuf.tar <revision>`.
The importer refuses different checksums. Archive acquisition is a developer
step, never a browser or application startup operation.

```sh
python scripts/import-desktop-icon-themes.py --source-dir /path/to/archives
python scripts/import-desktop-icon-themes.py --check
python scripts/import-desktop-icon-themes.py --check --source-dir /path/to/archives
python scripts/test-desktop-icon-import.py
node scripts/test-desktop-icon-resolver.mjs
npm run build:ui
npm run check:ui
npm run test:ui-regressions
go test ./internal/desktop ./ui -run 'Desktop.*Icon|DesktopSDK' -count=1
AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run DesktopAdditionalIcons -count=1
go run ./cmd/assetpack -out disposable/_iconpack -stage disposable/_iconstage
```

The offline check verifies coverage, aliases, input/output hashes, local paths,
SVG safety, PNG transparency support, license notices and regular output files.
The archive-backed check additionally reproduces every output byte. Decoded PNG
transparency and backend/frontend palette parity are tested in Go. Generated
artwork is deduplicated across roles within the same theme/license; each use keeps
its source, link chain, original hash and modifications in `provenance.json`.
Reviewed control-only color corrections preserve upstream geometry while making
small Candy and Fluent controls legible on their intended surface.
All outputs and `.txt` license notices travel through the versioned web resource
set. The importer only prunes unreferenced generated images inside its four owned
output directories.

Voxel Harbour, the set of the Voxel World design, is original AuraGo artwork
(MIT) and not part of this import. Its sheets were generated with an image model
from the prompts in `assets/voxel-harbour/icons/prompts.json`.
`py -3 scripts/build-voxel-harbour-icons.py` cuts, scales and combines them into
`ui/img/voxel-harbour/`, and `--check` verifies the committed output. The script
needs Pillow, NumPy and SciPy. Workflow: `assets/voxel-harbour/AGENTS.md`.

Night Sketchbook, the set of the Electronic Dreams design, is original AuraGo
artwork (MIT) as well: ink drawings cut out of cream paper. Its sheets were
generated from `assets/night-sketchbook/icons/prompts.json`.
`py -3 scripts/build-night-sketchbook-icons.py` builds
`ui/img/night-sketchbook/`, and `--check` verifies the committed output. Workflow:
`assets/night-sketchbook/AGENTS.md`.

Paper Theatre, the set of the Crazy design, is original AuraGo artwork (MIT)
too: engraved objects cut out of paper and coloured with flat ink. Its sheets were
generated from `assets/paper-theatre/icons/prompts.json`.
`py -3 scripts/build-paper-theatre-icons.py` builds `ui/img/paper-theatre/`, and
`--check` verifies the committed output. File types and actions are drawn by the
script with the bundled Special Elite. Workflow: `assets/paper-theatre/AGENTS.md`.

Mother of Pearl, the set of the Giger design, is original AuraGo artwork (MIT)
as well: smooth pearl hulls over dark bone with amber light. Its sheets were
generated from `assets/giger-dock/icons/prompts.json`.
`py -3 scripts/build-giger-dock-icons.py` builds `ui/img/giger-dock/`, and
`--check` verifies the committed output. Workflow: `assets/giger-dock/AGENTS.md`.

## License evidence

Tela/Fluent retain upstream COPYING and AUTHORS (including the Numix, Papirus
and Paper source credits). Candy retains its LICENSE and Eliver Lara attribution.
Buuf's original revision includes `index.theme`, which declares CC BY-NC-SA 2.5,
and a README crediting Paul Davey (Mattahan), OxayotlTheGreat and robson-66, with
eudaimon's remix. The [original artist's Buuf publication](https://www.deviantart.com/mattahan/art/Buuf-37966044)
also expressly describes the 2.5 license. Those original files and the full
[license text](https://creativecommons.org/licenses/by-nc-sa/2.5/legalcode.en)
are packaged beside the selected transparent PNGs. Inherited system icon themes
and unreviewed placeholder files are not part of the selection.

Buuf's noncommercial condition applies to the imported assets in this resource
set, including redistribution. They are not relicensed under AuraGo's MIT.
Original AuraGo additions are separately identified as MIT; they do not change
the upstream license. The allowlists identify rejected invalid upstream motifs.

## Rendering contract

Manifest version 2 keeps the existing `icons`/`aliases` shape and adds
`actions.light`, `actions.dark`, `action_aliases`, `folder_colors` and
`folder_variants.<color>`. Older manifests remain valid. The shared
`ui/js/desktop/icon-theme-resolver.js` is bundled into both the Desktop shell
and SDK, so aliases and roles use the same resolution rules for bundled
themes. Private library assets stay in the shell. Embedded SDK frames use
the bundled Papirus fallback when the selected set is private.

`iconMarkup` and `AuraDesktop.ui.icon(name, {size, usage})` accept `icon`,
`folder` and `action`. File managers and dialogs mark directories explicitly;
a document file and a Documents directory can share a semantic name without
sharing their color treatment. SDK buttons request `action` automatically.
Changing icons never changes labels, focusable controls or their hit targets.
Arbitrary embedded third-party application interiors remain independent.

On theme/color/scheme changes the shell rerenders tracked decorative icons in
place, including open windows and menus. It broadcasts `aurago.desktop.appearance`
with a monotonically increasing revision through current document-bound
MessagePorts. The SDK clears context/icon caches, refreshes rendered icons,
rejects old-port messages and suppresses stale async render results. Failed
image loads and missing manifests reveal a readable local fallback; the previous
theme image is removed. SDK source is `sdk-runtime.js`; `aura-desktop-sdk.js` is
generated by the normal UI bundle builder.

## Acceptance evidence

`TestDesktopAdditionalIconsAppearanceBrowser` covers four themes, both schemes,
taskbar/dock, open Files/Settings/Writer/Sheets, folder/file separation, fast
settings writes, failed saves, missing assets/manifests, return to legacy sets,
and unchanged mobile hit targets/keyboard focus. The SDK channel test exercises
real MessageChannels, delayed context responses and replaced ports. Browser
screenshots are written to ignored `ui/reports/desktop-icon-themes/`.
