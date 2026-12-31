# Personal Radio

## Purpose

Personal station with local or generated music, spoken moderation and researched news.

## Ownership

- Files in `ui/js/desktop/apps/`: `personal-radio*.js`. Styles in `ui/css/`: `desktop-app-personal-radio.css`.
- Related guides: `internal/personalradio/AGENTS.md`.

## Local Contracts

- `personal-radio-player.js`, `personal-radio-runtime.js`,
  `personal-radio-settings.js` and `personal-radio.js` load in that order.
  Register `personalRadio` in the module loader's `APP_I18N_SECTIONS`; the
  desktop shell does not initially embed this app's translation prefix.
  Window disposal cancels only window work. The singleton desktop runtime owns
  playback, listener heartbeat and the mini control until explicit stop or
  pagehide; reopening must not create a second player.
- Show startup immediately in the central player with an explicit current task,
  actual ready tracks/minutes against both requirements, and the automatic-start
  explanation. Keep this visible throughout preparation, including after the
  opening. Do not use the small reserve/job label as the only startup feedback.
  Expose registry search, preparation and failure states. A zero minute reserve
  means automatic start with the required prepared track count; show available
  minutes without an invented 30-minute target or division by zero. Explain that
  matching existing music plays while new fitting music is produced in background.
- Use one Web Audio clock, bounded PCM windows and two prepared segments for
  initial music playback. A typed opening may play alone before `music_ready`,
  without priming/bypassing music preparation. A window that starts late plays
  from the elapsed offset; a fully elapsed window is dropped. A failed fetch
  still fails that segment. Fence asynchronous work by generation and server epoch.
  Never claim airtime from a server timer. Expired speech must not resume.
  A heartbeat rejected as `radio_device_busy` stops the local player, releases
  the desktop media session and dispatches `personal-radio-stopped`.
- Blend music into and out of speech on that clock. Keep speech clear above the
  ducked music; every third eligible moderation may retain a quiet outgoing music
  bed for up to 4.5 seconds. During overlaps, the newer segment owns the title
  and playback position.
- Keep Standard/Fruity tokens, reduced motion and all 16 locale dictionaries.
  The original Radio app, Noisemaker and Webamp retain their own lifecycles.
- The player window is a card deck: a state pill with the record, the current
  title with its playback position, the music reserve and three real tabs
  (`role="tablist"`, roving `tabindex`, arrow-key navigation, one
  `tabpanel`). The tab content scrolls independently of the transport and
  startup panel. The transport offers start, pause, skip and stop. Space/K,
  N and S are the playback shortcuts and must stay inactive while editing or
  inside a field.
  The library keeps the import genre across re-renders, filters by name and
  restores the focus of the action that changed a track. The four-step editor
  fills the app for both new and existing stations while playback continues.
  Fields scroll independently of the action footer. Existing stations keep
  the voice preview and station deletion in a separate danger area.
  `personalRadio.sections` labels the tab list and
  `personalRadio.playback_position` labels the scrub bar; both exist in all
  16 locale dictionaries.

## Work Guidance

## Verification

- Verify `TestPersonalRadioBrowser` for creating and saving a station in a
  resized window while audio plays. Also run `TestPersonalRadioAudioContinuityBrowser`,
  `TestPersonalRadioVoiceMixBrowser` and `TestPersonalRadioTranslations`.
  Backend ownership is documented in `internal/personalradio/AGENTS.md`.

## Child DOX Index

None.
