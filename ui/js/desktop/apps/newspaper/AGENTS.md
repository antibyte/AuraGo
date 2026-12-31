# Newspaper

## Purpose

Read the sourced personal daily newspaper and manage its delivery.

## Ownership

- Files in `ui/js/desktop/apps/`: `newspaper.js`. Styles in `ui/css/`: `desktop-app-newspaper.css`.
- Related guides: `internal/newspaper/AGENTS.md`.

## Local Contracts

- Keep one native audio player per window across reader redraws. Bind its source to the selected revision. Creation overrides, per-channel delivery formats and the single saved Chromecast with local daily or one-time playback use the server's Newspaper APIs. Disable mutations in read-only mode and keep archived playback available.
- Show the recording's localized failure reason beside its retry button, including model failures and spending limits.
- `newspaper.js` owns one window reader for today's immutable edition, articles, archive and preferences. When only an earlier issue exists, keep it readable and offer creation of today's issue; do not offer today's correction flow on older issues. Closing the window cancels only UI work; the server owns ongoing research and delivery.
- Preferences include section-bound RSS feeds. A new revision can carry an optional correction note; the reader displays it on the published issue without changing older revisions.
- Show configured research capabilities and actionable setup reasons separately from last-attempt errors. Preserve optional run counters (candidates/read pages/accepted stories) and missing-topic labels after completion or failure. Escape topic labels like all other external text; older run JSON without counters must remain readable. Config exposes `max_searches` with default 32 and range 1–64. Verify `TestNewspaperResearchTranslations` and `TestNewspaperConfigResearchBrowser` alongside the reader matrix.
- Escape all source text and allow only safe HTTP(S) source links. Show actual publication and source times, partial coverage, single-source disclosure, run progress and delivery uncertainty. Keep the same issue when moving between views and preserve reading position.
- A redraw must not steal reader input: restore focus, text selection and the confirmation code across repaints, and keep the unsaved-changes hint in step with the draft. Cite sources as numbered markers that match the numbered source list, and report delivery status as a coloured chip. Run counters stay visible after completion or failure. Verify with `TestDesktopNewspaperBrowser`.
- Show localized email-confirmation bounce suppression, rejection, configuration failure, uncertainty and cooldown messages from structured API codes. Send code first saves the selected sender account and recipient address, without saving unrelated draft preferences; never send through a stale stored account. Do not render raw AgentMail response text or repeat a blocked send automatically.
- Load `desktop-app-newspaper.css` lazily, use both Desktop themes, all 16 `newspaper.*` locale entries and the Papirus/WhiteSur Newspaper icons. Verify with `TestDesktopNewspaperBrowser` and `TestNewspaperTranslations`.
- The paper surface is print-like (masthead with ears and folio line, column rules, justified hyphenated excerpts with drop caps, Ressort flow, colophon); app controls (publish meta, PDF, revision, audio/Cast, delivery, research tools) live in desk cards outside `.np-paper`. Teasers are articles whose headline button carries `data-story` (stretched click area). Articles offer previous/next navigation (Alt+←/→). Verify with `TestDesktopNewspaperBrowser`.

## Work Guidance

## Verification

## Child DOX Index

None.
