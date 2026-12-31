# Wikipedia

## Purpose

Search and read the offline Wikipedia edition installed on this AuraGo.

## Ownership

- Files in `ui/js/desktop/apps/`: `local-wikipedia*.js`. Styles in `ui/css/`: `desktop-app-local-wikipedia.css`.
- Related guides: `internal/localwiki/AGENTS.md`.

## Local Contracts

- `local-wikipedia-views.js` precedes `local-wikipedia.js`; both use
  `desktop-app-local-wikipedia.css` and `--vd-mat-*` / `--vd-theme-*` tokens
  (no per-theme overrides). The builtin `local-wikipedia` app ("Wikipedia",
  icon `book`, category `office`) requires the `local_wikipedia` capability.
  All sixteen locales own `desktop.app_local_wikipedia` and
  `desktop.local_wikipedia_*`; views use literal keys.
- `LocalWikipediaApp` keeps one instance per window with an `AbortController`;
  disposal aborts requests, clears the 200 ms suggestion debounce, the status
  poll (1 s while the edition loads, 3 s while downloading/verifying, 15 s while
  unavailable, 5 s after a failed poll while reading, 5 min while readable),
  and the live theme `MutationObserver`/timers, and blanks the frame. Only
  `status.readable` decides whether content is shown.
- The article iframe loads `/api/desktop/local-wikipedia/content/<path>` with
  `sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"`,
  matching the server CSP (`script-src 'none'`, `object-src 'none'`, `base-uri 'none'`,
  `connect-src 'none'`): no ZIM script runs. Same-origin access reads the
  title and the `aurago-local-wikipedia-error` marker, adopts links (`ping`
  and `attributionsrc` go, external `http(s)` links get `target="_blank"
  rel="noopener noreferrer"`, `mailto:` stays, other schemes and same-origin
  links outside the content route lose their `href`), and applies the active
  theme. The known Kiwix internal landing title is replaced by the localized
  Wikipedia home title in the reader, iframe title, document title and matching heading.
  Hide only the non-interactive Kiwix parent label. Preserve article headings, links
  and the source archive. Ordinary articles retain their original title.
  The Desktop theme color scheme is applied via `<style id="aurago-lw-theme">`,
  `data-lw-scheme`, and `skin-theme-clientpref-day`/`night` (`resolveArticleTheme`
  and `ensureContrast` enforce >= 4.5:1 contrast for text, headings, and links;
  dark mode neutralizes inline light surfaces and inverts math/`.mw-invert`
  artwork). A `MutationObserver` on `html`/`body` plus `aurago:desktop-settings`
  updates the open article live without reloading. The app owns back/forward
  history (200 entries; app navigations use `location.replace`, entries are
  recorded on `load`, a redirect leaves one entry); paths with `.`/`..` segments
  are never addressed.
- Results and suggestions render escaped text only; Enter without an active
  suggestion searches; the toolbar is one tab stop (arrows, Home, End). Admin
  actions open `/config#local_wikipedia` in a new tab only when the status
  reports `can_manage`. Result titles and error text keep text contrast: no
  plain accent or coral text (too light on Fruity light).

### App theme bridge

- Wikipedia (`local-wikipedia`) chrome and article iframe (`.lw-frame` +
  injected `#aurago-lw-theme`, `data-lw-scheme`, `skin-theme-clientpref-*`)
  follow the active Desktop theme's `--vd-mat-*` / `--vd-theme-*` colors with
  contrast-checked links and dark-mode math/invert filters, updating live on
  theme changes without reloading the frame.

## Work Guidance

## Verification

- Verify `TestLocalWikipediaTranslations`, `TestLocalWikipediaViewHelpers`,
  `TestDesktopLocalWikipediaModuleContract`, `TestDesktopLocalWikipediaRegistration`
  and, with `AURAGO_RUN_BROWSER_SMOKE=1`, `TestDesktopLocalWikipediaBrowser` (fake
  API) and `TestDesktopLocalWikipediaShellBrowser` (real shell through
  `desktopAuditBrowserWithAPI`, 4.5:1 text contrast; screenshots in
  `reports/local-wikipedia*/`). Server contract: `internal/localwiki/AGENTS.md`.

## Child DOX Index

None.
