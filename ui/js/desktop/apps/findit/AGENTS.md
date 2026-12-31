# FindIt

## Purpose

Find parts, equipment and storage locations; manage stock and project reservations.

## Ownership

- Files in `ui/js/desktop/apps/`: `findit*.js`. Styles in `ui/css/`: `desktop-app-findit.css`.
- Related guides: `internal/findit/AGENTS.md`, `assets/findit/AGENTS.md`.

## Local Contracts

- Keep a single new-item entry in the header, with column selection, saved searches and CSV in the workbench menu. Shared favorite changes use `set_favorite`, the displayed item version and the ordinary command receipt. Readers can filter and compare. Keep favorite and comparison buttons separate from the item selection control.
- `findit-compare.js` owns the window's two-to-four item comparison across filters and pages. Fetch current items when opening, keep incompatible fields separate, display unknown values and preserve zero and false. `findit-locations.js` owns location editing and contents. Keep its search, direct/subtree scope and pagination separate from the workbench filter. QR, deep links, breadcrumbs and ordinary selection open the same view. Returning from a part restores the previous location.
- Arrow/Enter/Space item navigation belongs only to the active list/grid. Ignore already-handled events, dialogs, editable elements and unrelated controls; never move background focus while a dialog is open. Verify `TestDesktopFindItBrowser`.
- `findit.js` composes the lazy-loaded `findit-model.js`, dialogs, item, project, template, CSV and workflow modules. Each window owns its AbortController, drafts and observers; narrow mode follows the app host width, and close/disposal ignores late responses. Keep the list server-paginated and load complete location/template catalogs through bounded pages.
- API calls use `/api/desktop/findit`. Keep quantity values as decimal strings, send a stable
  `request_id` for every command, and retain it for an exact uncertain retry. Project/location,
  BOM and reservation forms keep submitted drafts open for an explicit retry or cancel after
  an unacknowledged write failure; replay the same payload with the same request ID. Once a
  write is acknowledged, a later refresh error must not retry the mutation. Create the item and opening
  stock separately; preserve the item ID and offer stock retry if the second command fails.
  Opening-stock receipts and uncertain stock/reservation commands survive FindIt window recreation
  in tab session storage with their exact immutable payloads and request IDs. Opening stock is keyed
  by item and request ID; remove only the matching acknowledged receipt. The bounded command queue
  never evicts unresolved writes, blocks a new mutation for the same item/project scope, and resolves
  only after acknowledgement or a definitive domain rejection. Other command request IDs remain
  window-scoped.
  Photo uploads accept JPEG, PNG or WebP within the server size limit; explicit photos/icons
  override the bundled realistic sprite atlas.
- Item package names refer to the physical electronic package (DIP-16, TQFP-100), not carton size. Typed template fields drive property filters and editor controls. Locations form the storage tree. Project edits require the backend lifecycle; only released BOMs can reserve stock, cancellation releases remaining holds, and completion does not consume them. The pick list groups active reservations by storage path; release and consume remain explicit.
- QR labels cover both items and locations. Accept only validated same-origin FindIt deep links or printed I-/L- identifiers; opening a record never mutates stock. Label visibility uses `status.can_print`, independently of FindIt read-only status. Camera/upload scanning uses the shared QR dialog. Keep print layouts at 50×30 mm and A4.
- Import/export flows preview and validate mapped CSV before all-or-nothing import. Keep row skip/resolution decisions explicit, paginate the full preview, and preserve request IDs for uncertain retries. Admin activation uses the status `config_revision`; settings drafts do not alter other desktop configuration.
- The workbench list addresses its columns by key, never by position: header and body cells carry `data-column`, and narrow layouts hide columns by that key so a user-selected column set keeps its meaning. The table marks the selected record with `aria-current` on the row; a plain table row does not carry `aria-selected`. Numeric columns are right-aligned with tabular figures, the location column truncates instead of wrapping, and a missing package renders a bare em dash rather than an empty badge frame.
- Every workbench filter stays reachable at narrow widths. The location filter belongs to the filter panel alongside category, package and template, because the sidebar tree is hidden on small screens; clearing filters resets it together with the others. The status bar reports the time the data was actually loaded, not the time the view was rendered.
- Keep visible copy in `ui/lang/findit/*.json` across all sixteen locales. The FindIt modules translate through a local helper, so they are registered in `desktopLocalI18nHelpers` in `ui/i18n_lint_test.go` under the `findit.` prefix; a new FindIt module needs that entry, otherwise the static i18n check reads its bare keys as global ones. Verify `go test ./ui -run TestDesktopFindIt -count=1`, JavaScript syntax checks for every `findit*.js`, and the real-handler browser flow `AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run TestDesktopFindItBrowser -count=1`. The backend contract is `internal/findit/AGENTS.md`.

## Work Guidance

## Verification

## Child DOX Index

None.
