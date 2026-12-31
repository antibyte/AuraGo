# People

## Purpose

Address book with knowledge graph integration and birthdays.

## Ownership

- Files in `ui/js/desktop/apps/`: `people.js`. Styles in `ui/css/`: `desktop-app-people.css`.

## Local Contracts

- `people.js` - Address-book app. KG toggle, active label, and card badge
  use `desktop.people_kg`. Content empty-state load failures use
  `desktop.load_failed` via `t(inst.context, key)`. Save and delete
  notifies use `desktop.request_failed`. Exposes
  `window.PeopleApp`. Below 600px of app width, groups, KG and birthdays
  remain reachable in a compact navigation strip; `.vd-people-browse` scrolls
  filters and results together vertically when the keyboard reduces the viewport.
  List fields stack into readable rows; the separate detail overlay preserves
  the browse scroll position on close. Never hide the only filter controls on
  phones. Verify touch access with `TestDesktopMobileRegressionsBrowser`.
  Cards and list rows are `role="button"` with a tab stop: Enter and Space open
  the contact, Escape closes the detail panel and returns focus to the card
  without scrolling it. The relationship filter and the search query combine;
  a query without hits shows `desktop.people_no_results_title` with a
  `desktop.people_clear_search` reset, not the empty address book. The result
  counter, the sidebar counts and the birthday notice use
  `desktop.people_results_count`, `desktop.people_results_count_one`,
  `desktop.people_results_filtered` and `desktop.people_no_birthdays` in all
  sixteen locales. Knowledge-graph persons are read only: they show
  `desktop.people_kg_readonly` instead of the edit and delete actions. The
  add/edit dialog traps Tab, closes on Escape, marks the name field invalid
  when it is empty and disables the save button while the request runs.
  Detail-panel phone and mobile numbers are dial buttons (`data-people-dial`)
  that call `openApp('sip-phone', { dial: number })` from the app context and
  open the phone with the number preselected — never raw `tel:` links; the
  tooltip is `desktop.people_dial` in all sixteen locales and the button
  shares the email-link styling plus `:focus-visible` feedback.
  Verify with `TestDesktopPeopleUxBrowser`, `TestDesktopPeopleDialI18n`,
  `TestContactPrivacyControlsBrowser` and
  `TestDesktopSIPPhoneBrowser`.

### Texts and formats

- People birthday countdowns in the sidebar, cards, list, and detail
  use `desktop.people_today`, `desktop.people_tomorrow`, and
  `desktop.people_days_until_birthday`. Do not hardcode `d` or `days`
  there.
- People KG toggle, active label, and card badge use
  `desktop.people_kg`. Do not hardcode `KG` there.
- People `t` takes `(context, key)`.
- People save/delete notifies use `desktop.request_failed`. People uses
  `t(context, key)`. Do not dump `err.message` there.

### App theme bridge

- People status badges keep semantic colors (`#e8a020` / `#6495ed` / `#32cd32`);
  danger stays `#e74c3c`. Accent-on-white remains on primary People buttons.

## Work Guidance

## Verification

- `go test ./ui/ -run TestDesktopPeopleDaysI18n`
- `go test ./ui/ -run TestDesktopPeopleKgI18n`

## Child DOX Index

None.
