# TubeWatch

## Purpose

Follow YouTube channels without a Google account: new videos, optional notifications and summaries.

## Ownership

- Files in `ui/js/desktop/apps/`: `tubewatch.js`. Styles in `ui/css/`: `desktop-app-tubewatch.css`.

## Local Contracts

- `tubewatch.js` reads its state through `ctx.api` with `If-None-Match`: the shell exposes the response `ETag` as `body.version` and reports `304` as an error with `status 304`, so an unchanged state costs no payload. All open TubeWatch windows share one refresh timer (`refreshSubscribers`) and one in-flight state request (`sharedState`); a mutation refreshes the peers. Every successful mutation calls `invalidateSharedState()` first (new generation, cleared `etag`, dropped in-flight request), so a state request that started before the mutation cannot answer the sidebar with a stale `304`: `loadSharedState` reports `stale` for such an answer and `refresh()` repeats it.
- The loaded list is capped at 200 videos (`LIST_CAP`): "Load more" is hidden at the cap, and an automatic refresh keeps the loaded rows instead of dropping them.
- A seen mark is applied only after the request succeeded (`seenPending`, `st.mutation`); the "New" view filters on `seen`, and a refresh that raced a mutation is repeated.
- `paint()` reuses unchanged markup for bar, banners, sidebar and list and keeps both scroll positions; a lost focus moves to the search field or the list container instead of `document.body`. Dialogs keep their key trap on the document, so Escape and Tab survive a read-only switch.
- Read-only locks the email fields as well; channel actions show `aria-busy`, disable their menu while running and report `tubewatch.updated`. Import failure reasons map `invalid_channel_id`, `channel_limit` and `store_failed` to `tubewatch.import_error_*` with an `import_error_unknown` fallback in all 16 locales.

## Work Guidance

## Verification

- Verify `go test ./ui -run TubeWatch` with `AURAGO_RUN_BROWSER_SMOKE=1` (`TestDesktopTubeWatchContextMenuKeyboardBrowser`, `TestTubeWatchSourceRules`, `TestTubeWatchTranslations`).

## Child DOX Index

None.
