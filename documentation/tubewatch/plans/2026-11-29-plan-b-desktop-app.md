# TubeWatch Plan B: Desktop App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the TubeWatch Virtual Desktop app: registration, the window UI with add, import and settings flows, styles, icon, all 16 locales and the UI tests. The app sits on top of Plan A's `/api/desktop/tubewatch/` API.

**Architecture:** The UI is one lazily loaded vanilla-JS module, `ui/js/desktop/apps/tubewatch.js`, which exposes `window.TubeWatchApp = { render, dispose }`. It keeps state per window and builds its markup from escaped strings. Events are delegated through `data-act`. Dialogs use an in-app layer (a form with a focus trap). State refreshes every 60 s and after each action, and the module listens for the `aurago:desktop-policy` read-only flag. One stylesheet paints everything from the `--vd-mat-*` materials. Registration follows Newspaper: a manifest row in the existing `media` category, loader assets and an i18n section, `appGlobalName`, a render branch, a window-size preset and a regenerated `main.bundle.js`. Locale keys go into `ui/lang/desktop/<locale>.json`, as Newspaper's do.

**Tech Stack:** Go tests (`go test ./ui`, `./internal/desktop`), vanilla ES2020 JS (`Intl`, `AbortController`), CSS container queries, Node (`npm run build:ui`, one-off locale merge script), go-rod smoke test (`AURAGO_RUN_BROWSER_SMOKE=1`).

---

## Contract deviations

None. The plan uses three readings of the contract that do not change any name or shape:

- **Locale files.** The locale section follows the Newspaper layout. The 88 `tubewatch.*` keys and `desktop.app_tubewatch` go into `ui/lang/desktop/<locale>.json`, and the loader entry `tubewatch: ['tubewatch']` serves them through `/api/i18n?sections=tubewatch`. The i18n store builds a section from the key prefix (`internal/i18n/i18n.go:172-193`).
- **Channel view.** When a channel is selected, the list asks for `videos?filter=all&channel=<UC>`.
- **Seen marks.** In read-only mode the UI does not send `POST videos/{id}/seen` when a video is opened or expanded. It sends no mutation at all in that mode.

Plan A must land first so the live app has data. The tests below run against fakes and do not need Plan A.

## Repo rules (from the contract)

- **Impact analysis.** Run GitNexus impact analysis before you edit an existing function: `node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "<symbol>" --direction upstream --repo .`, run from the repository root.
  - Report the callers and the risk level.
  - Warn on HIGH or CRITICAL, and keep the edit to the additive lines shown in the task.
  - Treat `UNKNOWN` as unresolved and confirm it with a text search.
- **Change check.** Run `node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .` before every commit. Changes from other sessions may appear and are not ours. A result with `partial` or `truncated` set must be re-run.
- **Commits.** Commit only this task's paths, through the temporary-index recipe in each task. Commit after every task and do not push.
- **Shared files.** Before editing a shared file (locale JSON, `types.go`, the core shell JS, `main.bundle.js`, `ui/i18n_lint_test.go`), run `git diff HEAD --name-only -- <files>`. If it prints anything, stop and report. Never commit foreign hunks.
- **Tests.** Run only the essential tests. Use grouped `-run '(?i)(a|b)'` patterns and count the `--- PASS` lines as evidence.
- **Shipped UI.**
  - Load no external assets.
  - Class names start with `tw-` and contain no `ad` substring; nothing may start with `cc-`.
  - Paint from `--vd-mat-*` with fallbacks, and support both Desktop themes.
  - Status text goes into `role="status"` regions.
  - Escape every piece of external text.
  - Open only `https://www.youtube.com` links built from validated IDs, with `noopener,noreferrer`.
  - Never call `alert`, `confirm` or `prompt`.
  - `dispose` stops the timer, aborts open requests and removes document listeners.
  - Every JS file stays under 1100 lines.
- **Sources and scripts.**
  - Write no `\u` escape sequences in sources, because the Write tool decodes them. Use literal characters.
  - Write scripts with the Write tool, not heredocs.
  - Keep scratch files in `C:\disposable\tubewatch\`.
- **Bundle.** Regenerate `ui/js/desktop/bundles/main.bundle.js` and commit it together with the core-file change.

## File structure

| Path | Action | Responsibility |
| --- | --- | --- |
| `ui/lang/desktop/{cs,da,de,el,en,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json` | Modify (append) | `desktop.app_tubewatch` plus 88 `tubewatch.*` keys |
| `ui/i18n_lint_test.go` | Modify | Register the `tr` helper of `tubewatch.js` and the dynamic key prefixes |
| `ui/desktop_tubewatch_i18n_test.go` | Create | Locale completeness, placeholders, no English copies |
| `ui/js/desktop/apps/tubewatch.js` | Create | The whole app UI (about 420 lines) |
| `ui/css/desktop-app-tubewatch.css` | Create | Styles: materials, both themes, narrow and touch layouts, focus |
| `ui/desktop_tubewatch_source_test.go` | Create | Lifecycle, safety and class-prefix rules |
| `internal/desktop/types.go` | Modify (after `:827`, the `teevee` row) | Manifest row in `media` |
| `internal/desktop/tubewatch_app_test.go` | Create | Registration test |
| `ui/img/desktop-icons/tubewatch.svg` | Create | Self-made icon |
| `ui/js/desktop/core/module-loader.js` | Modify (`:726-729`, `:897`) | Lazy assets and i18n section |
| `ui/js/desktop/core/desktop-foundation.js` | Modify (`:668`) | `appGlobalName` |
| `ui/js/desktop/core/menus-and-routing.js` | Modify (`renderAppContent` `:1576`; branch after `:2028-2034`) | Render branch |
| `ui/js/desktop/core/window-shell-runtime.js` | Modify (`appWindowSize` `:1327`; after `:1343`) | Window size preset |
| `ui/js/desktop/bundles/main.bundle.js` | Regenerate | Generated shell bundle |
| `ui/desktop_tubewatch_wiring_test.go` | Create | Loader, routing and bundle markers |
| `ui/desktop_tubewatch_browser_test.go` | Create | One rod smoke with fake API data |

Category choice: **`media`**. TubeWatch is about watching video channels, like TeeVee (`media`, `types.go:827`), Radio and Gallery. Summaries are optional, so `ai` (Newspaper's category) would misplace the main use. `TestDesktopStartMenuCategoriesStayInSync` stays green because no category changes.

## Tasks

### Task 1: Locale strings for 16 languages and i18n lint registration

**Files:**
- Modify: `ui/lang/desktop/*.json` (16 files; each currently ends at line 13506 with `}`)
- Modify: `ui/i18n_lint_test.go` (`desktopLocalI18nHelpers` `:1060-1128`, `desktopDynamicI18nPrefixes` `:1135-1190`)
- Create: `ui/desktop_tubewatch_i18n_test.go`
- Scratch (not committed): `C:\disposable\tubewatch\merge-tubewatch-i18n.mjs`

- [ ] **Step 1: Shared-file check**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo
git diff HEAD --name-only -- ui/lang/desktop ui/i18n_lint_test.go
```
Expected: no output. If any path prints, stop and report.

- [ ] **Step 2: Write the failing test** `ui/desktop_tubewatch_i18n_test.go`

```go
package ui

import (
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"testing"
)

// TubeWatch keeps its words in the Newspaper layout: tubewatch.* keys plus desktop.app_tubewatch in every
// lang/desktop/<locale>.json. Every locale carries every key with the same {{placeholders}} and copies at most three
// English values.
func TestTubeWatchTranslations(t *testing.T) {
	t.Parallel()
	read := func(lang string) map[string]string {
		data, err := os.ReadFile(filepath.Join("lang", "desktop", lang+".json"))
		if err != nil {
			t.Fatalf("read %s: %v", lang, err)
		}
		values := map[string]string{}
		if err := json.Unmarshal(data, &values); err != nil {
			t.Fatalf("parse %s: %v", lang, err)
		}
		return values
	}
	placeholder := regexp.MustCompile(`\{\{\w+\}\}`)
	marks := func(s string) string {
		found := placeholder.FindAllString(s, -1)
		sort.Strings(found)
		return strings.Join(found, ",")
	}
	en := read("en")
	var keys []string
	for key := range en {
		if strings.HasPrefix(key, "tubewatch.") {
			keys = append(keys, key)
		}
	}
	if len(keys) < 88 {
		t.Fatalf("en has %d tubewatch.* keys, want at least 88", len(keys))
	}
	for _, lang := range []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"} {
		values := read(lang)
		if values["desktop.app_tubewatch"] != "TubeWatch" {
			t.Errorf("%s: desktop.app_tubewatch = %q", lang, values["desktop.app_tubewatch"])
		}
		copied := 0
		for _, key := range keys {
			value := strings.TrimSpace(values[key])
			switch {
			case value == "":
				t.Errorf("%s missing %s", lang, key)
			case marks(value) != marks(en[key]):
				t.Errorf("%s %s has placeholders %q, want %q", lang, key, marks(value), marks(en[key]))
			case lang != "en" && value == en[key]:
				copied++
			}
		}
		if copied > 3 {
			t.Errorf("%s copies %d English TubeWatch strings; translate them", lang, copied)
		}
	}
}
```

- [ ] **Step 3: Run it to verify that it fails**

```bash
go test ./ui -run '(?i)TubeWatchTranslations' -count=1
```
Expected: `FAIL` with `en has 0 tubewatch.* keys, want at least 88`.

- [ ] **Step 4: Register the helper and the dynamic prefixes in `ui/i18n_lint_test.go`**

Run impact on the readers of these test variables first: `localI18nHelperKeys` and `desktopDynamicI18nPrefixKeys`. `UNKNOWN` is expected for test helpers. Confirm it with `grep -n "desktopLocalI18nHelpers\|desktopDynamicI18nPrefixes" ui/*.go`.

Edit 1. The new line pads the key with 26 spaces, so its value starts in the same column as the chibi-sensei rows above it.
old:
```go
	"js/desktop/apps/chibi-sensei/chibi-sensei.js":          {name: "t", prefix: "chibi_sensei."},
	"cfg/ruview.js": {name: "tr", prefix: "ruview."},
```
new:
```go
	"js/desktop/apps/chibi-sensei/chibi-sensei.js":          {name: "t", prefix: "chibi_sensei."},
	"js/desktop/apps/tubewatch.js":                          {name: "tr", prefix: "tubewatch."},
	"cfg/ruview.js": {name: "tr", prefix: "ruview."},
```
Edit 2:
old:
```go
	"homedash.icon.",
}
```
new:
```go
	"homedash.icon.",
	"tubewatch.error.",
	"tubewatch.st_",
	"tubewatch.r_",
	"tubewatch.mode_",
	"tubewatch.len_",
	"tubewatch.model_",
	"tubewatch.no_",
}
```
Then run `gofmt -l ui/i18n_lint_test.go`. Expected: no output. If gofmt lists the file, run `gofmt -w ui/i18n_lint_test.go` and check that `git diff` only touches these lines.

- [ ] **Step 5: Write the merge script** `C:\disposable\tubewatch\merge-tubewatch-i18n.mjs` (use the Write tool)

The 16 blocks below are the complete TubeWatch content of each locale file. The script writes key `k` as `"tubewatch.k"` and maps `app` to `"desktop.app_tubewatch"`. It validates every block (same key set, same placeholders, 16 locales) before writing anything, and it refuses keys that already exist.

```js
// Appends the TubeWatch locale blocks to ui/lang/desktop/<locale>.json (Newspaper layout). Run once.
import { readFileSync, writeFileSync } from 'node:fs';

const ROOT = 'C:/Users/Andi/Documents/repo/AuraGo/ui/lang/desktop/';
const BLOCKS = {
  en: {
    app: "TubeWatch", add: "Add channel", import: "Import CSV", check: "Check now", settings: "Settings", seen_all: "Mark all seen", new: "New", all: "All", channels: "Channels",
    ch_error: "Feed problem", paused: "Paused", ch_menu: "Channel options", pause: "Pause", resume: "Resume", remove: "Remove", shorts: "Include Shorts", mode: "Mode",
    mode_list: "List only", mode_notify: "Notify", mode_summarize: "Summarize", remove_ask: "Remove {{name}} with its videos and summaries?",
    empty: "No videos here yet.", more: "Load more", play: "Open video", summary: "Summary", open_channel: "Open channel on YouTube", summarize: "Summarize now", tldr: "In short:",
    st_queued: "Queued", st_transcript: "Fetching transcript", st_summarizing: "Summarizing", st_done: "Summary ready", st_no_transcript: "No transcript", st_failed: "Failed", st_skipped: "Skipped", delivery_failed: "Delivery failed",
    r_daily_limit: "daily limit reached", r_too_long: "video too long", r_not_published: "not published yet", r_no_captions: "no captions",
    r_llm_failed: "model error", r_invalid_summary: "invalid summary", r_transcript_failed: "transcript error", r_disabled: "switched off",
    add_input: "Handle (@), channel URL or video URL", find: "Find channel", import_done: "Import finished: {{added}} added, {{duplicates}} duplicates, {{failed}} failed.",
    poll: "Check interval (minutes)", lang: "Summary language", length: "Summary length", len_short: "Short", len_medium: "Medium", len_detailed: "Detailed", model: "Model", model_main: "Main LLM", model_helper: "Helper LLM",
    deliver: "Send summaries to", deliver_none: "Only this app", email: "Email", email_account: "Email account", email_to: "Recipient address", stt: "Speech-to-text fallback",
    stt_max: "Speech-to-text max. video length (minutes)", cap: "Automatic summaries per day (0 = none)", saved: "Settings saved.",
    no_ytdlp: "yt-dlp is missing: caption transcripts are skipped.", no_yepapi: "YepAPI is off: the paid transcript step is skipped.",
    no_stt: "Speech-to-text is unavailable: the audio step is skipped.", no_helper: "No helper LLM is configured.",
    paused_rate: "YouTube is limiting requests. Checks resume at {{time}}.", paused_server: "YouTube reports server errors. Checks resume at {{time}}.",
    readonly: "Read-only desktop: changes are disabled.", checking: "Checking {{count}} channels now.", marked: "{{count}} videos marked as seen.", requested: "Summary requested.", added: "Added {{name}}.", removed: "Channel removed.",
    "error.invalid_input": "Please check the input.", "error.not_found": "Not found.", "error.duplicate": "This channel is already in your list.",
    "error.resolve_failed": "No YouTube channel was found for this input.", "error.consent_required": "YouTube asked for cookie consent. Try again later.",
    "error.read_only": "The desktop is read-only.", "error.disabled": "TubeWatch is turned off.", "error.rate_limited": "YouTube is limiting requests. Try again later.",
    "error.too_large": "The file is too large (max. 1 MiB).", "error.not_listed": "This video is no longer listed.", "error.unavailable": "TubeWatch is not reachable right now.", "error.internal": "Something went wrong."
  },
  cs: {
    app: "TubeWatch", add: "Přidat kanál", import: "Importovat CSV", check: "Zkontrolovat nyní", settings: "Nastavení", seen_all: "Označit vše jako zhlédnuté", new: "Nové", all: "Vše", channels: "Kanály",
    ch_error: "Problém se zdrojem", paused: "Pozastaveno", ch_menu: "Možnosti kanálu", pause: "Pozastavit", resume: "Obnovit", remove: "Odebrat", shorts: "Zahrnout Shorts", mode: "Režim",
    mode_list: "Jen seznam", mode_notify: "Upozornit", mode_summarize: "Shrnout", remove_ask: "Odebrat {{name}} včetně videí a shrnutí?",
    empty: "Zatím tu nejsou žádná videa.", more: "Načíst další", play: "Otevřít video", summary: "Shrnutí", open_channel: "Otevřít kanál na YouTube", summarize: "Shrnout nyní", tldr: "Ve zkratce:",
    st_queued: "Ve frontě", st_transcript: "Načítání přepisu", st_summarizing: "Probíhá shrnutí", st_done: "Shrnutí připraveno", st_no_transcript: "Bez přepisu", st_failed: "Selhalo", st_skipped: "Přeskočeno", delivery_failed: "Doručení selhalo",
    r_daily_limit: "denní limit vyčerpán", r_too_long: "video je příliš dlouhé", r_not_published: "zatím nezveřejněno", r_no_captions: "bez titulků",
    r_llm_failed: "chyba modelu", r_invalid_summary: "neplatné shrnutí", r_transcript_failed: "chyba přepisu", r_disabled: "vypnuto",
    add_input: "Handle (@), URL kanálu nebo URL videa", find: "Najít kanál", import_done: "Import dokončen: přidáno {{added}}, duplicit {{duplicates}}, selhalo {{failed}}.",
    poll: "Interval kontroly (minuty)", lang: "Jazyk shrnutí", length: "Délka shrnutí", len_short: "Krátké", len_medium: "Střední", len_detailed: "Podrobné", model: "Model", model_main: "Hlavní LLM", model_helper: "Pomocný LLM",
    deliver: "Posílat shrnutí do", deliver_none: "Jen v této aplikaci", email: "E-mail", email_account: "E-mailový účet", email_to: "Adresa příjemce", stt: "Záložní převod řeči na text",
    stt_max: "Max. délka videa pro převod řeči na text (minuty)", cap: "Automatická shrnutí za den (0 = žádná)", saved: "Nastavení uloženo.",
    no_ytdlp: "Chybí yt-dlp: přepisy z titulků se přeskočí.", no_yepapi: "YepAPI je vypnuté: placený krok přepisu se přeskočí.",
    no_stt: "Převod řeči na text není k dispozici: zvukový krok se přeskočí.", no_helper: "Není nastaven žádný pomocný LLM.",
    paused_rate: "YouTube omezuje požadavky. Kontroly pokračují v {{time}}.", paused_server: "YouTube hlásí chyby serveru. Kontroly pokračují v {{time}}.",
    readonly: "Plocha jen pro čtení: změny jsou vypnuté.", checking: "Kontrola kanálů: {{count}}.", marked: "Označeno jako zhlédnuté: {{count}}.", requested: "Shrnutí vyžádáno.", added: "Přidáno: {{name}}.", removed: "Kanál odebrán.",
    "error.invalid_input": "Zkontrolujte zadání.", "error.not_found": "Nenalezeno.", "error.duplicate": "Tento kanál už máte v seznamu.",
    "error.resolve_failed": "Pro toto zadání nebyl nalezen žádný kanál YouTube.", "error.consent_required": "YouTube požaduje souhlas s cookies. Zkuste to později.",
    "error.read_only": "Plocha je jen pro čtení.", "error.disabled": "TubeWatch je vypnutý.", "error.rate_limited": "YouTube omezuje požadavky. Zkuste to později.",
    "error.too_large": "Soubor je příliš velký (max. 1 MiB).", "error.not_listed": "Toto video už v seznamu není.", "error.unavailable": "TubeWatch je teď nedostupný.", "error.internal": "Něco se pokazilo."
  },
  da: {
    app: "TubeWatch", add: "Tilføj kanal", import: "Importér CSV", check: "Tjek nu", settings: "Indstillinger", seen_all: "Markér alle som set", new: "Nye", all: "Alle", channels: "Kanaler",
    ch_error: "Feedproblem", paused: "Sat på pause", ch_menu: "Kanalindstillinger", pause: "Sæt på pause", resume: "Genoptag", remove: "Fjern", shorts: "Medtag Shorts", mode: "Tilstand",
    mode_list: "Kun liste", mode_notify: "Giv besked", mode_summarize: "Opsummér", remove_ask: "Fjern {{name}} med alle videoer og opsummeringer?",
    empty: "Ingen videoer her endnu.", more: "Indlæs flere", play: "Åbn video", summary: "Opsummering", open_channel: "Åbn kanalen på YouTube", summarize: "Opsummér nu", tldr: "Kort fortalt:",
    st_queued: "I kø", st_transcript: "Henter transskription", st_summarizing: "Opsummerer", st_done: "Opsummering klar", st_no_transcript: "Ingen transskription", st_failed: "Mislykkedes", st_skipped: "Sprunget over", delivery_failed: "Levering mislykkedes",
    r_daily_limit: "dagsgrænse nået", r_too_long: "videoen er for lang", r_not_published: "endnu ikke udgivet", r_no_captions: "ingen undertekster",
    r_llm_failed: "modelfejl", r_invalid_summary: "ugyldig opsummering", r_transcript_failed: "transskriptionsfejl", r_disabled: "slået fra",
    add_input: "Handle (@), kanal-URL eller video-URL", find: "Find kanal", import_done: "Import færdig: {{added}} tilføjet, {{duplicates}} dubletter, {{failed}} mislykkedes.",
    poll: "Tjekinterval (minutter)", lang: "Opsummeringens sprog", length: "Opsummeringens længde", len_short: "Kort", len_medium: "Mellem", len_detailed: "Detaljeret", model: "Model", model_main: "Hoved-LLM", model_helper: "Hjælpe-LLM",
    deliver: "Send opsummeringer til", deliver_none: "Kun denne app", email: "E-mail", email_account: "E-mailkonto", email_to: "Modtageradresse", stt: "Tale-til-tekst som reserve",
    stt_max: "Maks. videolængde for tale-til-tekst (minutter)", cap: "Automatiske opsummeringer pr. dag (0 = ingen)", saved: "Indstillinger gemt.",
    no_ytdlp: "yt-dlp mangler: transskriptioner fra undertekster springes over.", no_yepapi: "YepAPI er slået fra: det betalte transskriptionstrin springes over.",
    no_stt: "Tale-til-tekst er ikke tilgængelig: lydtrinnet springes over.", no_helper: "Der er ingen hjælpe-LLM konfigureret.",
    paused_rate: "YouTube begrænser forespørgsler. Tjek genoptages kl. {{time}}.", paused_server: "YouTube melder serverfejl. Tjek genoptages kl. {{time}}.",
    readonly: "Skrivebeskyttet skrivebord: ændringer er slået fra.", checking: "Tjekker {{count}} kanaler nu.", marked: "{{count}} videoer markeret som set.", requested: "Opsummering anmodet.", added: "{{name}} tilføjet.", removed: "Kanal fjernet.",
    "error.invalid_input": "Kontrollér indtastningen.", "error.not_found": "Ikke fundet.", "error.duplicate": "Denne kanal er allerede på din liste.",
    "error.resolve_failed": "Der blev ikke fundet nogen YouTube-kanal for denne indtastning.", "error.consent_required": "YouTube beder om samtykke til cookies. Prøv igen senere.",
    "error.read_only": "Skrivebordet er skrivebeskyttet.", "error.disabled": "TubeWatch er slået fra.", "error.rate_limited": "YouTube begrænser forespørgsler. Prøv igen senere.",
    "error.too_large": "Filen er for stor (maks. 1 MiB).", "error.not_listed": "Denne video er ikke længere på listen.", "error.unavailable": "TubeWatch kan ikke nås lige nu.", "error.internal": "Noget gik galt."
  },
  de: {
    app: "TubeWatch", add: "Kanal hinzufügen", import: "CSV importieren", check: "Jetzt prüfen", settings: "Einstellungen", seen_all: "Alle als gesehen markieren", new: "Neu", all: "Alle", channels: "Kanäle",
    ch_error: "Feed-Problem", paused: "Pausiert", ch_menu: "Kanaloptionen", pause: "Pausieren", resume: "Fortsetzen", remove: "Entfernen", shorts: "Shorts einbeziehen", mode: "Modus",
    mode_list: "Nur auflisten", mode_notify: "Benachrichtigen", mode_summarize: "Zusammenfassen", remove_ask: "{{name}} mit allen Videos und Zusammenfassungen entfernen?",
    empty: "Hier gibt es noch keine Videos.", more: "Mehr laden", play: "Video öffnen", summary: "Zusammenfassung", open_channel: "Kanal auf YouTube öffnen", summarize: "Jetzt zusammenfassen", tldr: "Kurz gesagt:",
    st_queued: "In der Warteschlange", st_transcript: "Transkript wird geladen", st_summarizing: "Wird zusammengefasst", st_done: "Zusammenfassung bereit", st_no_transcript: "Kein Transkript", st_failed: "Fehlgeschlagen", st_skipped: "Übersprungen", delivery_failed: "Zustellung fehlgeschlagen",
    r_daily_limit: "Tageslimit erreicht", r_too_long: "Video zu lang", r_not_published: "noch nicht veröffentlicht", r_no_captions: "keine Untertitel",
    r_llm_failed: "Modellfehler", r_invalid_summary: "ungültige Zusammenfassung", r_transcript_failed: "Transkriptfehler", r_disabled: "ausgeschaltet",
    add_input: "Handle (@), Kanal-URL oder Video-URL", find: "Kanal suchen", import_done: "Import abgeschlossen: {{added}} hinzugefügt, {{duplicates}} Duplikate, {{failed}} fehlgeschlagen.",
    poll: "Prüfintervall (Minuten)", lang: "Sprache der Zusammenfassung", length: "Länge der Zusammenfassung", len_short: "Kurz", len_medium: "Mittel", len_detailed: "Ausführlich", model: "Modell", model_main: "Haupt-LLM", model_helper: "Helfer-LLM",
    deliver: "Zusammenfassungen senden an", deliver_none: "Nur diese App", email: "E-Mail", email_account: "E-Mail-Konto", email_to: "Empfängeradresse", stt: "Sprache-zu-Text als Rückfalloption",
    stt_max: "Maximale Videolänge für Sprache-zu-Text (Minuten)", cap: "Automatische Zusammenfassungen pro Tag (0 = keine)", saved: "Einstellungen gespeichert.",
    no_ytdlp: "yt-dlp fehlt: Untertitel-Transkripte werden übersprungen.", no_yepapi: "YepAPI ist aus: Der kostenpflichtige Transkriptschritt wird übersprungen.",
    no_stt: "Sprache-zu-Text ist nicht verfügbar: Der Audioschritt wird übersprungen.", no_helper: "Es ist kein Helfer-LLM eingerichtet.",
    paused_rate: "YouTube begrenzt Anfragen. Die Prüfungen laufen ab {{time}} weiter.", paused_server: "YouTube meldet Serverfehler. Die Prüfungen laufen ab {{time}} weiter.",
    readonly: "Schreibgeschützter Desktop: Änderungen sind deaktiviert.", checking: "{{count}} Kanäle werden jetzt geprüft.", marked: "{{count}} Videos als gesehen markiert.", requested: "Zusammenfassung angefordert.", added: "{{name}} hinzugefügt.", removed: "Kanal entfernt.",
    "error.invalid_input": "Bitte prüfen Sie die Eingabe.", "error.not_found": "Nicht gefunden.", "error.duplicate": "Dieser Kanal ist bereits in Ihrer Liste.",
    "error.resolve_failed": "Für diese Eingabe wurde kein YouTube-Kanal gefunden.", "error.consent_required": "YouTube verlangt eine Cookie-Zustimmung. Bitte später erneut versuchen.",
    "error.read_only": "Der Desktop ist schreibgeschützt.", "error.disabled": "TubeWatch ist ausgeschaltet.", "error.rate_limited": "YouTube begrenzt Anfragen. Bitte später erneut versuchen.",
    "error.too_large": "Die Datei ist zu groß (max. 1 MiB).", "error.not_listed": "Dieses Video ist nicht mehr in der Liste.", "error.unavailable": "TubeWatch ist gerade nicht erreichbar.", "error.internal": "Etwas ist schiefgelaufen."
  },
  el: {
    app: "TubeWatch", add: "Προσθήκη καναλιού", import: "Εισαγωγή CSV", check: "Έλεγχος τώρα", settings: "Ρυθμίσεις", seen_all: "Σήμανση όλων ως παρακολουθημένων", new: "Νέα", all: "Όλα", channels: "Κανάλια",
    ch_error: "Πρόβλημα ροής", paused: "Σε παύση", ch_menu: "Επιλογές καναλιού", pause: "Παύση", resume: "Συνέχιση", remove: "Αφαίρεση", shorts: "Συμπερίληψη Shorts", mode: "Λειτουργία",
    mode_list: "Μόνο λίστα", mode_notify: "Ειδοποίηση", mode_summarize: "Σύνοψη", remove_ask: "Αφαίρεση του {{name}} μαζί με τα βίντεο και τις συνόψεις του;",
    empty: "Δεν υπάρχουν ακόμη βίντεο εδώ.", more: "Φόρτωση περισσότερων", play: "Άνοιγμα βίντεο", summary: "Σύνοψη", open_channel: "Άνοιγμα του καναλιού στο YouTube", summarize: "Σύνοψη τώρα", tldr: "Με λίγα λόγια:",
    st_queued: "Σε αναμονή", st_transcript: "Λήψη απομαγνητοφώνησης", st_summarizing: "Σύνοψη σε εξέλιξη", st_done: "Η σύνοψη είναι έτοιμη", st_no_transcript: "Χωρίς απομαγνητοφώνηση", st_failed: "Απέτυχε", st_skipped: "Παραλείφθηκε", delivery_failed: "Η αποστολή απέτυχε",
    r_daily_limit: "συμπληρώθηκε το ημερήσιο όριο", r_too_long: "πολύ μεγάλο βίντεο", r_not_published: "δεν έχει δημοσιευτεί ακόμη", r_no_captions: "χωρίς υπότιτλους",
    r_llm_failed: "σφάλμα μοντέλου", r_invalid_summary: "μη έγκυρη σύνοψη", r_transcript_failed: "σφάλμα απομαγνητοφώνησης", r_disabled: "απενεργοποιημένο",
    add_input: "Αναγνωριστικό (@), URL καναλιού ή URL βίντεο", find: "Εύρεση καναλιού", import_done: "Η εισαγωγή ολοκληρώθηκε: {{added}} προστέθηκαν, {{duplicates}} διπλότυπα, {{failed}} απέτυχαν.",
    poll: "Διάστημα ελέγχου (λεπτά)", lang: "Γλώσσα σύνοψης", length: "Μήκος σύνοψης", len_short: "Σύντομη", len_medium: "Μεσαία", len_detailed: "Αναλυτική", model: "Μοντέλο", model_main: "Κύριο LLM", model_helper: "Βοηθητικό LLM",
    deliver: "Αποστολή συνόψεων σε", deliver_none: "Μόνο σε αυτή την εφαρμογή", email: "Ηλ. ταχυδρομείο", email_account: "Λογαριασμός email", email_to: "Διεύθυνση παραλήπτη", stt: "Εναλλακτική μετατροπή ομιλίας σε κείμενο",
    stt_max: "Μέγ. διάρκεια βίντεο για ομιλία σε κείμενο (λεπτά)", cap: "Αυτόματες συνόψεις ανά ημέρα (0 = καμία)", saved: "Οι ρυθμίσεις αποθηκεύτηκαν.",
    no_ytdlp: "Λείπει το yt-dlp: οι απομαγνητοφωνήσεις από υπότιτλους παραλείπονται.", no_yepapi: "Το YepAPI είναι ανενεργό: το επί πληρωμή βήμα απομαγνητοφώνησης παραλείπεται.",
    no_stt: "Η ομιλία σε κείμενο δεν είναι διαθέσιμη: το βήμα ήχου παραλείπεται.", no_helper: "Δεν έχει ρυθμιστεί βοηθητικό LLM.",
    paused_rate: "Το YouTube περιορίζει τα αιτήματα. Οι έλεγχοι συνεχίζονται στις {{time}}.", paused_server: "Το YouTube αναφέρει σφάλματα διακομιστή. Οι έλεγχοι συνεχίζονται στις {{time}}.",
    readonly: "Επιφάνεια εργασίας μόνο για ανάγνωση: οι αλλαγές είναι απενεργοποιημένες.", checking: "Έλεγχος καναλιών: {{count}}.", marked: "Σημειώθηκαν ως παρακολουθημένα: {{count}}.", requested: "Ζητήθηκε σύνοψη.", added: "Προστέθηκε: {{name}}.", removed: "Το κανάλι αφαιρέθηκε.",
    "error.invalid_input": "Ελέγξτε την καταχώριση.", "error.not_found": "Δεν βρέθηκε.", "error.duplicate": "Αυτό το κανάλι υπάρχει ήδη στη λίστα σας.",
    "error.resolve_failed": "Δεν βρέθηκε κανάλι YouTube για αυτή την καταχώριση.", "error.consent_required": "Το YouTube ζήτησε συναίνεση για cookies. Δοκιμάστε ξανά αργότερα.",
    "error.read_only": "Η επιφάνεια εργασίας είναι μόνο για ανάγνωση.", "error.disabled": "Το TubeWatch είναι απενεργοποιημένο.", "error.rate_limited": "Το YouTube περιορίζει τα αιτήματα. Δοκιμάστε ξανά αργότερα.",
    "error.too_large": "Το αρχείο είναι πολύ μεγάλο (μέγ. 1 MiB).", "error.not_listed": "Αυτό το βίντεο δεν βρίσκεται πλέον στη λίστα.", "error.unavailable": "Το TubeWatch δεν είναι διαθέσιμο αυτή τη στιγμή.", "error.internal": "Κάτι πήγε στραβά."
  },
  es: {
    app: "TubeWatch", add: "Añadir canal", import: "Importar CSV", check: "Comprobar ahora", settings: "Ajustes", seen_all: "Marcar todo como visto", new: "Nuevos", all: "Todos", channels: "Canales",
    ch_error: "Problema con el feed", paused: "En pausa", ch_menu: "Opciones del canal", pause: "Pausar", resume: "Reanudar", remove: "Quitar", shorts: "Incluir Shorts", mode: "Modo",
    mode_list: "Solo listar", mode_notify: "Avisar", mode_summarize: "Resumir", remove_ask: "¿Quitar {{name}} con sus vídeos y resúmenes?",
    empty: "Aún no hay vídeos aquí.", more: "Cargar más", play: "Abrir vídeo", summary: "Resumen", open_channel: "Abrir el canal en YouTube", summarize: "Resumir ahora", tldr: "En resumen:",
    st_queued: "En cola", st_transcript: "Obteniendo transcripción", st_summarizing: "Resumiendo", st_done: "Resumen listo", st_no_transcript: "Sin transcripción", st_failed: "Falló", st_skipped: "Omitido", delivery_failed: "Error de envío",
    r_daily_limit: "límite diario alcanzado", r_too_long: "vídeo demasiado largo", r_not_published: "aún no publicado", r_no_captions: "sin subtítulos",
    r_llm_failed: "error del modelo", r_invalid_summary: "resumen no válido", r_transcript_failed: "error de transcripción", r_disabled: "desactivado",
    add_input: "Identificador (@), URL del canal o URL de un vídeo", find: "Buscar canal", import_done: "Importación terminada: {{added}} añadidos, {{duplicates}} duplicados, {{failed}} fallidos.",
    poll: "Intervalo de comprobación (minutos)", lang: "Idioma del resumen", length: "Longitud del resumen", len_short: "Corto", len_medium: "Medio", len_detailed: "Detallado", model: "Modelo", model_main: "LLM principal", model_helper: "LLM auxiliar",
    deliver: "Enviar resúmenes a", deliver_none: "Solo esta app", email: "Correo electrónico", email_account: "Cuenta de correo", email_to: "Dirección del destinatario", stt: "Voz a texto como respaldo",
    stt_max: "Duración máx. para voz a texto (minutos)", cap: "Resúmenes automáticos al día (0 = ninguno)", saved: "Ajustes guardados.",
    no_ytdlp: "Falta yt-dlp: se omiten las transcripciones de subtítulos.", no_yepapi: "YepAPI está desactivado: se omite el paso de transcripción de pago.",
    no_stt: "Voz a texto no está disponible: se omite el paso de audio.", no_helper: "No hay ningún LLM auxiliar configurado.",
    paused_rate: "YouTube está limitando las solicitudes. Las comprobaciones se reanudan a las {{time}}.", paused_server: "YouTube informa de errores del servidor. Las comprobaciones se reanudan a las {{time}}.",
    readonly: "Escritorio de solo lectura: los cambios están desactivados.", checking: "Comprobando {{count}} canales ahora.", marked: "{{count}} vídeos marcados como vistos.", requested: "Resumen solicitado.", added: "{{name}} añadido.", removed: "Canal quitado.",
    "error.invalid_input": "Revisa la entrada.", "error.not_found": "No encontrado.", "error.duplicate": "Este canal ya está en tu lista.",
    "error.resolve_failed": "No se encontró ningún canal de YouTube para esta entrada.", "error.consent_required": "YouTube pide consentimiento de cookies. Inténtalo más tarde.",
    "error.read_only": "El escritorio es de solo lectura.", "error.disabled": "TubeWatch está desactivado.", "error.rate_limited": "YouTube está limitando las solicitudes. Inténtalo más tarde.",
    "error.too_large": "El archivo es demasiado grande (máx. 1 MiB).", "error.not_listed": "Este vídeo ya no está en la lista.", "error.unavailable": "TubeWatch no está disponible ahora mismo.", "error.internal": "Algo salió mal."
  },
  fr: {
    app: "TubeWatch", add: "Ajouter une chaîne", import: "Importer un CSV", check: "Vérifier maintenant", settings: "Paramètres", seen_all: "Tout marquer comme vu", new: "Nouveautés", all: "Tout", channels: "Chaînes",
    ch_error: "Problème de flux", paused: "En pause", ch_menu: "Options de la chaîne", pause: "Mettre en pause", resume: "Reprendre", remove: "Supprimer", shorts: "Inclure les Shorts", mode: "Mode",
    mode_list: "Liste seulement", mode_notify: "Notifier", mode_summarize: "Résumer", remove_ask: "Supprimer {{name}} avec ses vidéos et résumés ?",
    empty: "Aucune vidéo pour l'instant.", more: "Charger plus", play: "Ouvrir la vidéo", summary: "Résumé", open_channel: "Ouvrir la chaîne sur YouTube", summarize: "Résumer maintenant", tldr: "En bref :",
    st_queued: "En attente", st_transcript: "Récupération de la transcription", st_summarizing: "Résumé en cours", st_done: "Résumé prêt", st_no_transcript: "Pas de transcription", st_failed: "Échec", st_skipped: "Ignoré", delivery_failed: "Échec de l'envoi",
    r_daily_limit: "limite quotidienne atteinte", r_too_long: "vidéo trop longue", r_not_published: "pas encore publiée", r_no_captions: "pas de sous-titres",
    r_llm_failed: "erreur du modèle", r_invalid_summary: "résumé invalide", r_transcript_failed: "erreur de transcription", r_disabled: "désactivé",
    add_input: "Identifiant (@), URL de chaîne ou URL de vidéo", find: "Trouver la chaîne", import_done: "Import terminé : {{added}} ajoutées, {{duplicates}} doublons, {{failed}} échecs.",
    poll: "Intervalle de vérification (minutes)", lang: "Langue du résumé", length: "Longueur du résumé", len_short: "Court", len_medium: "Moyen", len_detailed: "Détaillé", model: "Modèle", model_main: "LLM principal", model_helper: "LLM auxiliaire",
    deliver: "Envoyer les résumés à", deliver_none: "Seulement cette app", email: "E-mail", email_account: "Compte e-mail", email_to: "Adresse du destinataire", stt: "Repli sur la reconnaissance vocale",
    stt_max: "Durée max. pour la reconnaissance vocale (minutes)", cap: "Résumés automatiques par jour (0 = aucun)", saved: "Paramètres enregistrés.",
    no_ytdlp: "yt-dlp est absent : les transcriptions par sous-titres sont ignorées.", no_yepapi: "YepAPI est désactivé : l'étape de transcription payante est ignorée.",
    no_stt: "La reconnaissance vocale est indisponible : l'étape audio est ignorée.", no_helper: "Aucun LLM auxiliaire n'est configuré.",
    paused_rate: "YouTube limite les requêtes. Reprise des vérifications à {{time}}.", paused_server: "YouTube signale des erreurs serveur. Reprise des vérifications à {{time}}.",
    readonly: "Bureau en lecture seule : les modifications sont désactivées.", checking: "Vérification de {{count}} chaînes en cours.", marked: "{{count}} vidéos marquées comme vues.", requested: "Résumé demandé.", added: "{{name}} ajoutée.", removed: "Chaîne supprimée.",
    "error.invalid_input": "Veuillez vérifier la saisie.", "error.not_found": "Introuvable.", "error.duplicate": "Cette chaîne est déjà dans votre liste.",
    "error.resolve_failed": "Aucune chaîne YouTube trouvée pour cette saisie.", "error.consent_required": "YouTube demande un consentement aux cookies. Réessayez plus tard.",
    "error.read_only": "Le bureau est en lecture seule.", "error.disabled": "TubeWatch est désactivé.", "error.rate_limited": "YouTube limite les requêtes. Réessayez plus tard.",
    "error.too_large": "Le fichier est trop volumineux (max. 1 Mio).", "error.not_listed": "Cette vidéo n'est plus dans la liste.", "error.unavailable": "TubeWatch est injoignable pour le moment.", "error.internal": "Une erreur s'est produite."
  },
  hi: {
    app: "TubeWatch", add: "चैनल जोड़ें", import: "CSV आयात करें", check: "अभी जाँचें", settings: "सेटिंग्स", seen_all: "सभी को देखा हुआ चिह्नित करें", new: "नए", all: "सभी", channels: "चैनल",
    ch_error: "फ़ीड में समस्या", paused: "रुका हुआ", ch_menu: "चैनल विकल्प", pause: "रोकें", resume: "फिर शुरू करें", remove: "हटाएँ", shorts: "Shorts शामिल करें", mode: "मोड",
    mode_list: "केवल सूची", mode_notify: "सूचना दें", mode_summarize: "सारांश बनाएँ", remove_ask: "{{name}} को उसके वीडियो और सारांशों सहित हटाएँ?",
    empty: "यहाँ अभी कोई वीडियो नहीं है।", more: "और लोड करें", play: "वीडियो खोलें", summary: "सारांश", open_channel: "YouTube पर चैनल खोलें", summarize: "अभी सारांश बनाएँ", tldr: "संक्षेप में:",
    st_queued: "कतार में", st_transcript: "ट्रांसक्रिप्ट लाया जा रहा है", st_summarizing: "सारांश बन रहा है", st_done: "सारांश तैयार", st_no_transcript: "कोई ट्रांसक्रिप्ट नहीं", st_failed: "विफल", st_skipped: "छोड़ा गया", delivery_failed: "भेजना विफल",
    r_daily_limit: "दैनिक सीमा पूरी", r_too_long: "वीडियो बहुत लंबा", r_not_published: "अभी प्रकाशित नहीं", r_no_captions: "कोई कैप्शन नहीं",
    r_llm_failed: "मॉडल त्रुटि", r_invalid_summary: "अमान्य सारांश", r_transcript_failed: "ट्रांसक्रिप्ट त्रुटि", r_disabled: "बंद",
    add_input: "हैंडल (@), चैनल URL या वीडियो URL", find: "चैनल खोजें", import_done: "आयात पूरा: {{added}} जोड़े गए, {{duplicates}} डुप्लिकेट, {{failed}} विफल।",
    poll: "जाँच अंतराल (मिनट)", lang: "सारांश की भाषा", length: "सारांश की लंबाई", len_short: "छोटा", len_medium: "मध्यम", len_detailed: "विस्तृत", model: "मॉडल", model_main: "मुख्य LLM", model_helper: "सहायक LLM",
    deliver: "सारांश भेजने का माध्यम", deliver_none: "केवल यह ऐप", email: "ईमेल", email_account: "ईमेल खाता", email_to: "प्राप्तकर्ता का पता", stt: "वैकल्पिक स्पीच-टू-टेक्स्ट",
    stt_max: "स्पीच-टू-टेक्स्ट के लिए अधिकतम वीडियो अवधि (मिनट)", cap: "प्रतिदिन स्वचालित सारांश (0 = कोई नहीं)", saved: "सेटिंग्स सहेजी गईं।",
    no_ytdlp: "yt-dlp उपलब्ध नहीं है: कैप्शन ट्रांसक्रिप्ट छोड़े जाते हैं।", no_yepapi: "YepAPI बंद है: सशुल्क ट्रांसक्रिप्ट चरण छोड़ा जाता है।",
    no_stt: "स्पीच-टू-टेक्स्ट उपलब्ध नहीं है: ऑडियो चरण छोड़ा जाता है।", no_helper: "कोई सहायक LLM कॉन्फ़िगर नहीं है।",
    paused_rate: "YouTube अनुरोध सीमित कर रहा है। जाँच {{time}} पर फिर शुरू होगी।", paused_server: "YouTube सर्वर त्रुटियाँ बता रहा है। जाँच {{time}} पर फिर शुरू होगी।",
    readonly: "केवल-पढ़ने वाला डेस्कटॉप: बदलाव बंद हैं।", checking: "अभी {{count}} चैनल जाँचे जा रहे हैं।", marked: "{{count}} वीडियो देखे हुए चिह्नित किए गए।", requested: "सारांश का अनुरोध किया गया।", added: "{{name}} जोड़ा गया।", removed: "चैनल हटाया गया।",
    "error.invalid_input": "कृपया इनपुट जाँचें।", "error.not_found": "नहीं मिला।", "error.duplicate": "यह चैनल पहले से आपकी सूची में है।",
    "error.resolve_failed": "इस इनपुट के लिए कोई YouTube चैनल नहीं मिला।", "error.consent_required": "YouTube ने कुकी सहमति माँगी है। बाद में फिर कोशिश करें।",
    "error.read_only": "डेस्कटॉप केवल-पढ़ने के लिए है।", "error.disabled": "TubeWatch बंद है।", "error.rate_limited": "YouTube अनुरोध सीमित कर रहा है। बाद में फिर कोशिश करें।",
    "error.too_large": "फ़ाइल बहुत बड़ी है (अधिकतम 1 MiB)।", "error.not_listed": "यह वीडियो अब सूची में नहीं है।", "error.unavailable": "TubeWatch अभी उपलब्ध नहीं है।", "error.internal": "कुछ गलत हो गया।"
  },
  it: {
    app: "TubeWatch", add: "Aggiungi canale", import: "Importa CSV", check: "Controlla ora", settings: "Impostazioni", seen_all: "Segna tutto come visto", new: "Nuovi", all: "Tutti", channels: "Canali",
    ch_error: "Problema con il feed", paused: "In pausa", ch_menu: "Opzioni del canale", pause: "Metti in pausa", resume: "Riprendi", remove: "Rimuovi", shorts: "Includi gli Shorts", mode: "Modalità",
    mode_list: "Solo elenco", mode_notify: "Notifica", mode_summarize: "Riassumi", remove_ask: "Rimuovere {{name}} con i suoi video e riassunti?",
    empty: "Ancora nessun video qui.", more: "Carica altri", play: "Apri video", summary: "Riassunto", open_channel: "Apri il canale su YouTube", summarize: "Riassumi ora", tldr: "In breve:",
    st_queued: "In coda", st_transcript: "Recupero trascrizione", st_summarizing: "Riassunto in corso", st_done: "Riassunto pronto", st_no_transcript: "Nessuna trascrizione", st_failed: "Non riuscito", st_skipped: "Saltato", delivery_failed: "Invio non riuscito",
    r_daily_limit: "limite giornaliero raggiunto", r_too_long: "video troppo lungo", r_not_published: "non ancora pubblicato", r_no_captions: "nessun sottotitolo",
    r_llm_failed: "errore del modello", r_invalid_summary: "riassunto non valido", r_transcript_failed: "errore di trascrizione", r_disabled: "disattivato",
    add_input: "Handle (@), URL del canale o URL di un video", find: "Trova canale", import_done: "Importazione completata: {{added}} aggiunti, {{duplicates}} duplicati, {{failed}} non riusciti.",
    poll: "Intervallo di controllo (minuti)", lang: "Lingua del riassunto", length: "Lunghezza del riassunto", len_short: "Breve", len_medium: "Media", len_detailed: "Dettagliata", model: "Modello", model_main: "LLM principale", model_helper: "LLM ausiliario",
    deliver: "Invia i riassunti a", deliver_none: "Solo questa app", email: "E-mail", email_account: "Account e-mail", email_to: "Indirizzo del destinatario", stt: "Ripiego sul riconoscimento vocale",
    stt_max: "Durata max. per il riconoscimento vocale (minuti)", cap: "Riassunti automatici al giorno (0 = nessuno)", saved: "Impostazioni salvate.",
    no_ytdlp: "yt-dlp manca: le trascrizioni dai sottotitoli vengono saltate.", no_yepapi: "YepAPI è disattivato: il passaggio di trascrizione a pagamento viene saltato.",
    no_stt: "Il riconoscimento vocale non è disponibile: il passaggio audio viene saltato.", no_helper: "Nessun LLM ausiliario configurato.",
    paused_rate: "YouTube sta limitando le richieste. I controlli riprendono alle {{time}}.", paused_server: "YouTube segnala errori del server. I controlli riprendono alle {{time}}.",
    readonly: "Desktop in sola lettura: le modifiche sono disattivate.", checking: "Controllo di {{count}} canali in corso.", marked: "{{count}} video segnati come visti.", requested: "Riassunto richiesto.", added: "{{name}} aggiunto.", removed: "Canale rimosso.",
    "error.invalid_input": "Controlla l'input.", "error.not_found": "Non trovato.", "error.duplicate": "Questo canale è già nel tuo elenco.",
    "error.resolve_failed": "Nessun canale YouTube trovato per questo input.", "error.consent_required": "YouTube chiede il consenso ai cookie. Riprova più tardi.",
    "error.read_only": "Il desktop è in sola lettura.", "error.disabled": "TubeWatch è disattivato.", "error.rate_limited": "YouTube sta limitando le richieste. Riprova più tardi.",
    "error.too_large": "Il file è troppo grande (max. 1 MiB).", "error.not_listed": "Questo video non è più nell'elenco.", "error.unavailable": "TubeWatch non è raggiungibile al momento.", "error.internal": "Qualcosa è andato storto."
  },
  ja: {
    app: "TubeWatch", add: "チャンネルを追加", import: "CSV をインポート", check: "今すぐ確認", settings: "設定", seen_all: "すべて視聴済みにする", new: "新着", all: "すべて", channels: "チャンネル",
    ch_error: "フィードの問題", paused: "一時停止中", ch_menu: "チャンネルのオプション", pause: "一時停止", resume: "再開", remove: "削除", shorts: "ショートを含める", mode: "モード",
    mode_list: "一覧のみ", mode_notify: "通知", mode_summarize: "要約", remove_ask: "{{name}} を動画と要約ごと削除しますか？",
    empty: "まだ動画はありません。", more: "さらに読み込む", play: "動画を開く", summary: "要約", open_channel: "YouTube でチャンネルを開く", summarize: "今すぐ要約", tldr: "要するに:",
    st_queued: "待機中", st_transcript: "文字起こしを取得中", st_summarizing: "要約中", st_done: "要約完了", st_no_transcript: "文字起こしなし", st_failed: "失敗", st_skipped: "スキップ", delivery_failed: "送信失敗",
    r_daily_limit: "1日の上限に達しました", r_too_long: "動画が長すぎます", r_not_published: "未公開", r_no_captions: "字幕なし",
    r_llm_failed: "モデルエラー", r_invalid_summary: "無効な要約", r_transcript_failed: "文字起こしエラー", r_disabled: "オフ",
    add_input: "ハンドル (@)、チャンネル URL、または動画 URL", find: "チャンネルを検索", import_done: "インポート完了: 追加 {{added}} 件、重複 {{duplicates}} 件、失敗 {{failed}} 件。",
    poll: "確認間隔（分）", lang: "要約の言語", length: "要約の長さ", len_short: "短め", len_medium: "標準", len_detailed: "詳細", model: "モデル", model_main: "メイン LLM", model_helper: "ヘルパー LLM",
    deliver: "要約の送信先", deliver_none: "このアプリのみ", email: "メール", email_account: "メールアカウント", email_to: "宛先アドレス", stt: "音声認識によるフォールバック",
    stt_max: "音声認識の最大動画長（分）", cap: "1日あたりの自動要約数（0 = なし）", saved: "設定を保存しました。",
    no_ytdlp: "yt-dlp がありません: 字幕からの文字起こしはスキップされます。", no_yepapi: "YepAPI はオフです: 有料の文字起こし手順はスキップされます。",
    no_stt: "音声認識を利用できません: 音声の手順はスキップされます。", no_helper: "ヘルパー LLM が設定されていません。",
    paused_rate: "YouTube がリクエストを制限しています。{{time}} に確認を再開します。", paused_server: "YouTube がサーバーエラーを報告しています。{{time}} に確認を再開します。",
    readonly: "読み取り専用のデスクトップ: 変更は無効です。", checking: "{{count}} チャンネルを確認しています。", marked: "{{count}} 本の動画を視聴済みにしました。", requested: "要約をリクエストしました。", added: "{{name}} を追加しました。", removed: "チャンネルを削除しました。",
    "error.invalid_input": "入力内容を確認してください。", "error.not_found": "見つかりません。", "error.duplicate": "このチャンネルはすでにリストにあります。",
    "error.resolve_failed": "この入力に該当する YouTube チャンネルが見つかりません。", "error.consent_required": "YouTube が Cookie への同意を求めています。後でもう一度お試しください。",
    "error.read_only": "デスクトップは読み取り専用です。", "error.disabled": "TubeWatch はオフになっています。", "error.rate_limited": "YouTube がリクエストを制限しています。後でもう一度お試しください。",
    "error.too_large": "ファイルが大きすぎます（最大 1 MiB）。", "error.not_listed": "この動画はリストにありません。", "error.unavailable": "現在 TubeWatch に接続できません。", "error.internal": "問題が発生しました。"
  },
  nl: {
    app: "TubeWatch", add: "Kanaal toevoegen", import: "CSV importeren", check: "Nu controleren", settings: "Instellingen", seen_all: "Alles als bekeken markeren", new: "Nieuw", all: "Alle", channels: "Kanalen",
    ch_error: "Feedprobleem", paused: "Gepauzeerd", ch_menu: "Kanaalopties", pause: "Pauzeren", resume: "Hervatten", remove: "Verwijderen", shorts: "Shorts meenemen", mode: "Modus",
    mode_list: "Alleen weergeven", mode_notify: "Melden", mode_summarize: "Samenvatten", remove_ask: "{{name}} met alle video's en samenvattingen verwijderen?",
    empty: "Hier zijn nog geen video's.", more: "Meer laden", play: "Video openen", summary: "Samenvatting", open_channel: "Kanaal op YouTube openen", summarize: "Nu samenvatten", tldr: "Kort gezegd:",
    st_queued: "In de wachtrij", st_transcript: "Transcript ophalen", st_summarizing: "Bezig met samenvatten", st_done: "Samenvatting klaar", st_no_transcript: "Geen transcript", st_failed: "Mislukt", st_skipped: "Overgeslagen", delivery_failed: "Bezorging mislukt",
    r_daily_limit: "daglimiet bereikt", r_too_long: "video te lang", r_not_published: "nog niet gepubliceerd", r_no_captions: "geen ondertitels",
    r_llm_failed: "modelfout", r_invalid_summary: "ongeldige samenvatting", r_transcript_failed: "transcriptfout", r_disabled: "uitgeschakeld",
    add_input: "Handle (@), kanaal-URL of video-URL", find: "Kanaal zoeken", import_done: "Import voltooid: {{added}} toegevoegd, {{duplicates}} dubbel, {{failed}} mislukt.",
    poll: "Controle-interval (minuten)", lang: "Taal van de samenvatting", length: "Lengte van de samenvatting", len_short: "Kort", len_medium: "Gemiddeld", len_detailed: "Uitgebreid", model: "Model", model_main: "Hoofd-LLM", model_helper: "Hulp-LLM",
    deliver: "Samenvattingen sturen naar", deliver_none: "Alleen deze app", email: "E-mail", email_account: "E-mailaccount", email_to: "Adres van ontvanger", stt: "Spraak-naar-tekst als terugval",
    stt_max: "Max. videolengte voor spraak-naar-tekst (minuten)", cap: "Automatische samenvattingen per dag (0 = geen)", saved: "Instellingen opgeslagen.",
    no_ytdlp: "yt-dlp ontbreekt: transcripts uit ondertitels worden overgeslagen.", no_yepapi: "YepAPI staat uit: de betaalde transcriptstap wordt overgeslagen.",
    no_stt: "Spraak-naar-tekst is niet beschikbaar: de audiostap wordt overgeslagen.", no_helper: "Er is geen hulp-LLM ingesteld.",
    paused_rate: "YouTube beperkt verzoeken. Controles gaan verder om {{time}}.", paused_server: "YouTube meldt serverfouten. Controles gaan verder om {{time}}.",
    readonly: "Alleen-lezen bureaublad: wijzigingen zijn uitgeschakeld.", checking: "{{count}} kanalen worden nu gecontroleerd.", marked: "{{count}} video's als bekeken gemarkeerd.", requested: "Samenvatting aangevraagd.", added: "{{name}} toegevoegd.", removed: "Kanaal verwijderd.",
    "error.invalid_input": "Controleer de invoer.", "error.not_found": "Niet gevonden.", "error.duplicate": "Dit kanaal staat al in je lijst.",
    "error.resolve_failed": "Voor deze invoer is geen YouTube-kanaal gevonden.", "error.consent_required": "YouTube vraagt om cookietoestemming. Probeer het later opnieuw.",
    "error.read_only": "Het bureaublad is alleen-lezen.", "error.disabled": "TubeWatch staat uit.", "error.rate_limited": "YouTube beperkt verzoeken. Probeer het later opnieuw.",
    "error.too_large": "Het bestand is te groot (max. 1 MiB).", "error.not_listed": "Deze video staat niet meer in de lijst.", "error.unavailable": "TubeWatch is nu niet bereikbaar.", "error.internal": "Er is iets misgegaan."
  },
  no: {
    app: "TubeWatch", add: "Legg til kanal", import: "Importer CSV", check: "Sjekk nå", settings: "Innstillinger", seen_all: "Merk alle som sett", new: "Nye", all: "Alle", channels: "Kanaler",
    ch_error: "Feedproblem", paused: "Satt på pause", ch_menu: "Kanalvalg", pause: "Sett på pause", resume: "Fortsett", remove: "Fjern", shorts: "Ta med Shorts", mode: "Modus",
    mode_list: "Bare liste", mode_notify: "Varsle", mode_summarize: "Oppsummer", remove_ask: "Fjerne {{name}} med alle videoer og oppsummeringer?",
    empty: "Ingen videoer her ennå.", more: "Last inn flere", play: "Åpne video", summary: "Oppsummering", open_channel: "Åpne kanalen på YouTube", summarize: "Oppsummer nå", tldr: "Kort fortalt:",
    st_queued: "I kø", st_transcript: "Henter transkripsjon", st_summarizing: "Oppsummerer", st_done: "Oppsummering klar", st_no_transcript: "Ingen transkripsjon", st_failed: "Mislyktes", st_skipped: "Hoppet over", delivery_failed: "Levering mislyktes",
    r_daily_limit: "daglig grense nådd", r_too_long: "videoen er for lang", r_not_published: "ikke publisert ennå", r_no_captions: "ingen undertekster",
    r_llm_failed: "modellfeil", r_invalid_summary: "ugyldig oppsummering", r_transcript_failed: "transkripsjonsfeil", r_disabled: "slått av",
    add_input: "Handle (@), kanal-URL eller video-URL", find: "Finn kanal", import_done: "Import fullført: {{added}} lagt til, {{duplicates}} duplikater, {{failed}} mislyktes.",
    poll: "Sjekkintervall (minutter)", lang: "Språk for oppsummering", length: "Lengde på oppsummering", len_short: "Kort", len_medium: "Middels", len_detailed: "Detaljert", model: "Modell", model_main: "Hoved-LLM", model_helper: "Hjelpe-LLM",
    deliver: "Send oppsummeringer til", deliver_none: "Bare denne appen", email: "E-post", email_account: "E-postkonto", email_to: "Mottakeradresse", stt: "Tale-til-tekst som reserve",
    stt_max: "Maks. videolengde for tale-til-tekst (minutter)", cap: "Automatiske oppsummeringer per dag (0 = ingen)", saved: "Innstillinger lagret.",
    no_ytdlp: "yt-dlp mangler: transkripsjoner fra undertekster hoppes over.", no_yepapi: "YepAPI er av: det betalte transkripsjonstrinnet hoppes over.",
    no_stt: "Tale-til-tekst er ikke tilgjengelig: lydtrinnet hoppes over.", no_helper: "Ingen hjelpe-LLM er konfigurert.",
    paused_rate: "YouTube begrenser forespørsler. Sjekkene fortsetter kl. {{time}}.", paused_server: "YouTube melder serverfeil. Sjekkene fortsetter kl. {{time}}.",
    readonly: "Skrivebeskyttet skrivebord: endringer er slått av.", checking: "Sjekker {{count}} kanaler nå.", marked: "{{count}} videoer merket som sett.", requested: "Oppsummering bestilt.", added: "{{name}} lagt til.", removed: "Kanal fjernet.",
    "error.invalid_input": "Kontroller inndataene.", "error.not_found": "Ikke funnet.", "error.duplicate": "Denne kanalen er allerede i listen din.",
    "error.resolve_failed": "Fant ingen YouTube-kanal for disse inndataene.", "error.consent_required": "YouTube ber om samtykke til informasjonskapsler. Prøv igjen senere.",
    "error.read_only": "Skrivebordet er skrivebeskyttet.", "error.disabled": "TubeWatch er slått av.", "error.rate_limited": "YouTube begrenser forespørsler. Prøv igjen senere.",
    "error.too_large": "Filen er for stor (maks. 1 MiB).", "error.not_listed": "Denne videoen er ikke lenger i listen.", "error.unavailable": "TubeWatch kan ikke nås akkurat nå.", "error.internal": "Noe gikk galt."
  },
  pl: {
    app: "TubeWatch", add: "Dodaj kanał", import: "Importuj CSV", check: "Sprawdź teraz", settings: "Ustawienia", seen_all: "Oznacz wszystkie jako obejrzane", new: "Nowe", all: "Wszystkie", channels: "Kanały",
    ch_error: "Problem z feedem", paused: "Wstrzymany", ch_menu: "Opcje kanału", pause: "Wstrzymaj", resume: "Wznów", remove: "Usuń", shorts: "Uwzględniaj Shorts", mode: "Tryb",
    mode_list: "Tylko lista", mode_notify: "Powiadamiaj", mode_summarize: "Streszczaj", remove_ask: "Usunąć {{name}} wraz z filmami i streszczeniami?",
    empty: "Nie ma tu jeszcze filmów.", more: "Wczytaj więcej", play: "Otwórz film", summary: "Streszczenie", open_channel: "Otwórz kanał w YouTube", summarize: "Streść teraz", tldr: "W skrócie:",
    st_queued: "W kolejce", st_transcript: "Pobieranie transkrypcji", st_summarizing: "Tworzenie streszczenia", st_done: "Streszczenie gotowe", st_no_transcript: "Brak transkrypcji", st_failed: "Niepowodzenie", st_skipped: "Pominięto", delivery_failed: "Dostarczenie nie powiodło się",
    r_daily_limit: "osiągnięto dzienny limit", r_too_long: "film jest za długi", r_not_published: "jeszcze nieopublikowany", r_no_captions: "brak napisów",
    r_llm_failed: "błąd modelu", r_invalid_summary: "nieprawidłowe streszczenie", r_transcript_failed: "błąd transkrypcji", r_disabled: "wyłączone",
    add_input: "Uchwyt (@), URL kanału lub URL filmu", find: "Znajdź kanał", import_done: "Import zakończony: dodano {{added}}, duplikaty: {{duplicates}}, błędy: {{failed}}.",
    poll: "Interwał sprawdzania (minuty)", lang: "Język streszczenia", length: "Długość streszczenia", len_short: "Krótkie", len_medium: "Średnie", len_detailed: "Szczegółowe", model: "Model", model_main: "Główny LLM", model_helper: "Pomocniczy LLM",
    deliver: "Wysyłaj streszczenia do", deliver_none: "Tylko ta aplikacja", email: "E-mail", email_account: "Konto e-mail", email_to: "Adres odbiorcy", stt: "Zamiana mowy na tekst jako rezerwa",
    stt_max: "Maks. długość filmu dla zamiany mowy na tekst (minuty)", cap: "Automatyczne streszczenia dziennie (0 = brak)", saved: "Ustawienia zapisane.",
    no_ytdlp: "Brak yt-dlp: transkrypcje z napisów są pomijane.", no_yepapi: "YepAPI jest wyłączone: płatny krok transkrypcji jest pomijany.",
    no_stt: "Zamiana mowy na tekst jest niedostępna: krok audio jest pomijany.", no_helper: "Nie skonfigurowano pomocniczego LLM.",
    paused_rate: "YouTube ogranicza żądania. Sprawdzanie zostanie wznowione o {{time}}.", paused_server: "YouTube zgłasza błędy serwera. Sprawdzanie zostanie wznowione o {{time}}.",
    readonly: "Pulpit tylko do odczytu: zmiany są wyłączone.", checking: "Sprawdzanie kanałów: {{count}}.", marked: "Oznaczono jako obejrzane: {{count}}.", requested: "Zlecono streszczenie.", added: "Dodano {{name}}.", removed: "Kanał usunięty.",
    "error.invalid_input": "Sprawdź wprowadzone dane.", "error.not_found": "Nie znaleziono.", "error.duplicate": "Ten kanał jest już na Twojej liście.",
    "error.resolve_failed": "Nie znaleziono kanału YouTube dla tych danych.", "error.consent_required": "YouTube prosi o zgodę na pliki cookie. Spróbuj później.",
    "error.read_only": "Pulpit jest tylko do odczytu.", "error.disabled": "TubeWatch jest wyłączony.", "error.rate_limited": "YouTube ogranicza żądania. Spróbuj później.",
    "error.too_large": "Plik jest za duży (maks. 1 MiB).", "error.not_listed": "Tego filmu nie ma już na liście.", "error.unavailable": "TubeWatch jest teraz niedostępny.", "error.internal": "Coś poszło nie tak."
  },
  pt: {
    app: "TubeWatch", add: "Adicionar canal", import: "Importar CSV", check: "Verificar agora", settings: "Definições", seen_all: "Marcar tudo como visto", new: "Novos", all: "Todos", channels: "Canais",
    ch_error: "Problema no feed", paused: "Em pausa", ch_menu: "Opções do canal", pause: "Pausar", resume: "Retomar", remove: "Remover", shorts: "Incluir Shorts", mode: "Modo",
    mode_list: "Só listar", mode_notify: "Notificar", mode_summarize: "Resumir", remove_ask: "Remover {{name}} com os seus vídeos e resumos?",
    empty: "Ainda não há vídeos aqui.", more: "Carregar mais", play: "Abrir vídeo", summary: "Resumo", open_channel: "Abrir o canal no YouTube", summarize: "Resumir agora", tldr: "Em resumo:",
    st_queued: "Em fila", st_transcript: "A obter transcrição", st_summarizing: "A resumir", st_done: "Resumo pronto", st_no_transcript: "Sem transcrição", st_failed: "Falhou", st_skipped: "Ignorado", delivery_failed: "Falha no envio",
    r_daily_limit: "limite diário atingido", r_too_long: "vídeo demasiado longo", r_not_published: "ainda não publicado", r_no_captions: "sem legendas",
    r_llm_failed: "erro do modelo", r_invalid_summary: "resumo inválido", r_transcript_failed: "erro de transcrição", r_disabled: "desligado",
    add_input: "Identificador (@), URL do canal ou URL de um vídeo", find: "Procurar canal", import_done: "Importação concluída: {{added}} adicionados, {{duplicates}} duplicados, {{failed}} falhados.",
    poll: "Intervalo de verificação (minutos)", lang: "Idioma do resumo", length: "Extensão do resumo", len_short: "Curto", len_medium: "Médio", len_detailed: "Detalhado", model: "Modelo", model_main: "LLM principal", model_helper: "LLM auxiliar",
    deliver: "Enviar resumos para", deliver_none: "Só esta app", email: "E-mail", email_account: "Conta de e-mail", email_to: "Endereço do destinatário", stt: "Recurso a voz para texto",
    stt_max: "Duração máx. para voz para texto (minutos)", cap: "Resumos automáticos por dia (0 = nenhum)", saved: "Definições guardadas.",
    no_ytdlp: "O yt-dlp não está disponível: as transcrições por legendas são ignoradas.", no_yepapi: "O YepAPI está desligado: o passo de transcrição pago é ignorado.",
    no_stt: "Voz para texto indisponível: o passo de áudio é ignorado.", no_helper: "Nenhum LLM auxiliar configurado.",
    paused_rate: "O YouTube está a limitar pedidos. As verificações retomam às {{time}}.", paused_server: "O YouTube reporta erros de servidor. As verificações retomam às {{time}}.",
    readonly: "Ambiente de trabalho só de leitura: as alterações estão desativadas.", checking: "A verificar {{count}} canais agora.", marked: "{{count}} vídeos marcados como vistos.", requested: "Resumo pedido.", added: "{{name}} adicionado.", removed: "Canal removido.",
    "error.invalid_input": "Verifique o valor introduzido.", "error.not_found": "Não encontrado.", "error.duplicate": "Este canal já está na sua lista.",
    "error.resolve_failed": "Não foi encontrado nenhum canal do YouTube para este valor.", "error.consent_required": "O YouTube pediu consentimento de cookies. Tente mais tarde.",
    "error.read_only": "O ambiente de trabalho é só de leitura.", "error.disabled": "O TubeWatch está desligado.", "error.rate_limited": "O YouTube está a limitar pedidos. Tente mais tarde.",
    "error.too_large": "O ficheiro é demasiado grande (máx. 1 MiB).", "error.not_listed": "Este vídeo já não está na lista.", "error.unavailable": "O TubeWatch não está acessível neste momento.", "error.internal": "Algo correu mal."
  },
  sv: {
    app: "TubeWatch", add: "Lägg till kanal", import: "Importera CSV", check: "Kontrollera nu", settings: "Inställningar", seen_all: "Markera alla som sedda", new: "Nya", all: "Alla", channels: "Kanaler",
    ch_error: "Flödesproblem", paused: "Pausad", ch_menu: "Kanalalternativ", pause: "Pausa", resume: "Återuppta", remove: "Ta bort", shorts: "Ta med Shorts", mode: "Läge",
    mode_list: "Bara lista", mode_notify: "Avisera", mode_summarize: "Sammanfatta", remove_ask: "Ta bort {{name}} med alla videor och sammanfattningar?",
    empty: "Inga videor här ännu.", more: "Läs in fler", play: "Öppna video", summary: "Sammanfattning", open_channel: "Öppna kanalen på YouTube", summarize: "Sammanfatta nu", tldr: "Kort sagt:",
    st_queued: "I kö", st_transcript: "Hämtar transkription", st_summarizing: "Sammanfattar", st_done: "Sammanfattning klar", st_no_transcript: "Ingen transkription", st_failed: "Misslyckades", st_skipped: "Hoppades över", delivery_failed: "Leveransen misslyckades",
    r_daily_limit: "dagsgränsen nådd", r_too_long: "videon är för lång", r_not_published: "inte publicerad än", r_no_captions: "inga undertexter",
    r_llm_failed: "modellfel", r_invalid_summary: "ogiltig sammanfattning", r_transcript_failed: "transkriptionsfel", r_disabled: "avstängd",
    add_input: "Handtag (@), kanal-URL eller video-URL", find: "Hitta kanal", import_done: "Import klar: {{added}} tillagda, {{duplicates}} dubbletter, {{failed}} misslyckade.",
    poll: "Kontrollintervall (minuter)", lang: "Sammanfattningens språk", length: "Sammanfattningens längd", len_short: "Kort", len_medium: "Medel", len_detailed: "Detaljerad", model: "Modell", model_main: "Huvud-LLM", model_helper: "Hjälp-LLM",
    deliver: "Skicka sammanfattningar till", deliver_none: "Bara den här appen", email: "E-post", email_account: "E-postkonto", email_to: "Mottagaradress", stt: "Tal-till-text som reserv",
    stt_max: "Max. videolängd för tal-till-text (minuter)", cap: "Automatiska sammanfattningar per dag (0 = inga)", saved: "Inställningarna sparades.",
    no_ytdlp: "yt-dlp saknas: transkriptioner från undertexter hoppas över.", no_yepapi: "YepAPI är av: det betalda transkriptionssteget hoppas över.",
    no_stt: "Tal-till-text är inte tillgängligt: ljudsteget hoppas över.", no_helper: "Ingen hjälp-LLM är konfigurerad.",
    paused_rate: "YouTube begränsar förfrågningar. Kontrollerna fortsätter kl. {{time}}.", paused_server: "YouTube rapporterar serverfel. Kontrollerna fortsätter kl. {{time}}.",
    readonly: "Skrivskyddat skrivbord: ändringar är avstängda.", checking: "Kontrollerar {{count}} kanaler nu.", marked: "{{count}} videor markerade som sedda.", requested: "Sammanfattning begärd.", added: "{{name}} har lagts till.", removed: "Kanalen har tagits bort.",
    "error.invalid_input": "Kontrollera inmatningen.", "error.not_found": "Hittades inte.", "error.duplicate": "Den här kanalen finns redan i din lista.",
    "error.resolve_failed": "Ingen YouTube-kanal hittades för den här inmatningen.", "error.consent_required": "YouTube ber om samtycke till cookies. Försök igen senare.",
    "error.read_only": "Skrivbordet är skrivskyddat.", "error.disabled": "TubeWatch är avstängt.", "error.rate_limited": "YouTube begränsar förfrågningar. Försök igen senare.",
    "error.too_large": "Filen är för stor (max. 1 MiB).", "error.not_listed": "Den här videon finns inte längre i listan.", "error.unavailable": "TubeWatch går inte att nå just nu.", "error.internal": "Något gick fel."
  },
  zh: {
    app: "TubeWatch", add: "添加频道", import: "导入 CSV", check: "立即检查", settings: "设置", seen_all: "全部标为已看", new: "新视频", all: "全部", channels: "频道",
    ch_error: "订阅源问题", paused: "已暂停", ch_menu: "频道选项", pause: "暂停", resume: "继续", remove: "移除", shorts: "包含 Shorts", mode: "模式",
    mode_list: "仅列出", mode_notify: "通知", mode_summarize: "摘要", remove_ask: "要移除 {{name}} 及其视频和摘要吗？",
    empty: "这里还没有视频。", more: "加载更多", play: "打开视频", summary: "摘要", open_channel: "在 YouTube 上打开频道", summarize: "立即生成摘要", tldr: "简而言之：",
    st_queued: "排队中", st_transcript: "正在获取字幕文本", st_summarizing: "正在生成摘要", st_done: "摘要已就绪", st_no_transcript: "无字幕文本", st_failed: "失败", st_skipped: "已跳过", delivery_failed: "发送失败",
    r_daily_limit: "已达每日上限", r_too_long: "视频过长", r_not_published: "尚未发布", r_no_captions: "无字幕",
    r_llm_failed: "模型错误", r_invalid_summary: "摘要无效", r_transcript_failed: "转录错误", r_disabled: "已关闭",
    add_input: "标识名 (@)、频道网址或视频网址", find: "查找频道", import_done: "导入完成：新增 {{added}} 个，重复 {{duplicates}} 个，失败 {{failed}} 个。",
    poll: "检查间隔（分钟）", lang: "摘要语言", length: "摘要长度", len_short: "简短", len_medium: "适中", len_detailed: "详细", model: "模型", model_main: "主 LLM", model_helper: "辅助 LLM",
    deliver: "摘要发送到", deliver_none: "仅本应用", email: "电子邮件", email_account: "邮箱账户", email_to: "收件人地址", stt: "语音转文字兜底",
    stt_max: "语音转文字的最长视频时长（分钟）", cap: "每日自动摘要数（0 = 不生成）", saved: "设置已保存。",
    no_ytdlp: "缺少 yt-dlp：将跳过字幕转录。", no_yepapi: "YepAPI 已关闭：将跳过付费转录步骤。",
    no_stt: "语音转文字不可用：将跳过音频步骤。", no_helper: "未配置辅助 LLM。",
    paused_rate: "YouTube 正在限制请求。将于 {{time}} 恢复检查。", paused_server: "YouTube 报告服务器错误。将于 {{time}} 恢复检查。",
    readonly: "只读桌面：已禁用更改。", checking: "正在检查 {{count}} 个频道。", marked: "已将 {{count}} 个视频标为已看。", requested: "已请求摘要。", added: "已添加 {{name}}。", removed: "频道已移除。",
    "error.invalid_input": "请检查输入内容。", "error.not_found": "未找到。", "error.duplicate": "该频道已在你的列表中。",
    "error.resolve_failed": "未找到与此输入对应的 YouTube 频道。", "error.consent_required": "YouTube 要求同意 Cookie。请稍后重试。",
    "error.read_only": "桌面为只读。", "error.disabled": "TubeWatch 已关闭。", "error.rate_limited": "YouTube 正在限制请求。请稍后重试。",
    "error.too_large": "文件过大（最大 1 MiB）。", "error.not_listed": "该视频已不在列表中。", "error.unavailable": "暂时无法连接 TubeWatch。", "error.internal": "出了点问题。"
  }
};

const order = Object.keys(BLOCKS.en);
const marks = s => (s.match(/\{\{\w+\}\}/g) || []).sort().join(',');
const full = k => (k === 'app' ? 'desktop.app_tubewatch' : 'tubewatch.' + k);
if (Object.keys(BLOCKS).length !== 16 || order.length !== 89) throw new Error('need 16 locales with 89 keys each');
for (const [lang, block] of Object.entries(BLOCKS)) {
  const missing = order.filter(k => !(k in block)), extra = Object.keys(block).filter(k => !order.includes(k));
  if (missing.length || extra.length) throw new Error(`${lang}: missing [${missing}] extra [${extra}]`);
  for (const k of order) if (marks(block[k]) !== marks(BLOCKS.en[k])) throw new Error(`${lang}.${k}: placeholders differ`);
}
for (const [lang, block] of Object.entries(BLOCKS)) {
  const file = ROOT + lang + '.json';
  const text = readFileSync(file, 'utf8');
  const existing = JSON.parse(text);
  const clash = order.map(full).filter(k => k in existing);
  if (clash.length) throw new Error(`${lang}: already has ${clash.join(', ')}`);
  const end = text.search(/\n\}\s*$/);
  if (end < 0) throw new Error(`${lang}: unexpected end of file`);
  const lines = order.map(k => `  ${JSON.stringify(full(k))}: ${JSON.stringify(block[k])}`);
  const out = text.slice(0, end) + ',\n' + lines.join(',\n') + '\n}\n';
  JSON.parse(out);
  writeFileSync(file, out, 'utf8');
  console.log(`${lang}: +${lines.length} keys`);
}
```

- [ ] **Step 6: Run the merge**

```bash
mkdir -p /c/disposable/tubewatch
node /c/disposable/tubewatch/merge-tubewatch-i18n.mjs
```
Expected: 16 lines, from `en: +89 keys` through `zh: +89 keys`. Then run `git diff --stat -- ui/lang/desktop`. Expected: 16 files, each `89 insertions(+), 1 deletion(-)`, where the deletion is the old last line gaining a comma.

- [ ] **Step 7: Run the tests**

```bash
go test ./ui -run '(?i)(TubeWatchTranslations|Translations_AllKeysPresentInAllLanguages|Translations_AllJSONFilesParse|Translations_NoNestedStructures|DesktopDynamicI18nPrefixKeysExistInAllLanguages|DesktopUsedI18nKeysExistInAllLanguages|StaticI18nKeysExistInEnglishBundle)' -count=1 -v 2>&1 | grep -E '^(--- |ok|FAIL)'
```
Expected: 7 `--- PASS` lines and `ok  	aurago/ui`.

- [ ] **Step 8: Change check and commit**

Run `node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .` and review it: only the files above are ours. Then commit:
```bash
cd /c/Users/Andi/Documents/repo/AuraGo
paths="ui/lang/desktop/cs.json ui/lang/desktop/da.json ui/lang/desktop/de.json ui/lang/desktop/el.json ui/lang/desktop/en.json ui/lang/desktop/es.json ui/lang/desktop/fr.json ui/lang/desktop/hi.json ui/lang/desktop/it.json ui/lang/desktop/ja.json ui/lang/desktop/nl.json ui/lang/desktop/no.json ui/lang/desktop/pl.json ui/lang/desktop/pt.json ui/lang/desktop/sv.json ui/lang/desktop/zh.json ui/i18n_lint_test.go ui/desktop_tubewatch_i18n_test.go"
old=$(git rev-parse HEAD); export GIT_INDEX_FILE=$(mktemp); git read-tree HEAD
git update-index --add -- $paths; tree=$(git write-tree)
new=$(git commit-tree "$tree" -p "$old" -m "feat(tubewatch): desktop strings in all 16 locales" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>")
unset GIT_INDEX_FILE; git update-ref refs/heads/main "$new" "$old"; git reset -q -- $paths
```

### Task 2: App module (`tubewatch.js`) and stylesheet

**Files:**
- Create: `ui/js/desktop/apps/tubewatch.js`, `ui/css/desktop-app-tubewatch.css`
- Test: `ui/desktop_tubewatch_source_test.go`

- [ ] **Step 1: Write the failing test** `ui/desktop_tubewatch_source_test.go`

```go
package ui

import (
	"regexp"
	"strings"
	"testing"
)

// The TubeWatch module keeps the Desktop app rules: the dispose lifecycle (timer, requests, document listeners), the
// read-only policy, a status live region, YouTube-only links opened without an opener, no native dialogs or storage,
// materials with focus and narrow layouts, and tw- classes that neither ad blockers nor cookie blockers hide.
func TestTubeWatchSourceRules(t *testing.T) {
	t.Parallel()
	js := rawDesktopAssetText(t, "js/desktop/apps/tubewatch.js")
	css := rawDesktopAssetText(t, "css/desktop-app-tubewatch.css")
	for _, want := range []string{
		"window.TubeWatchApp = { render, dispose }", "instances.delete(windowId)", "clearInterval(st.timer)", "st.controller.abort()",
		"document.removeEventListener('aurago:desktop-policy', onPolicy)", `role="status"`,
		"window.open(url, '_blank', 'noopener,noreferrer')", "u.hostname === 'www.youtube.com'", "ctx.confirmDialog(",
	} {
		if !strings.Contains(js, want) {
			t.Errorf("tubewatch.js is missing %q", want)
		}
	}
	for _, forbidden := range []string{"window.confirm(", "window.alert(", "window.prompt(", "localStorage", "sessionStorage", "eval(", "new Function(", "http://", "insertAdjacentHTML"} {
		if strings.Contains(js, forbidden) {
			t.Errorf("tubewatch.js must not use %q", forbidden)
		}
	}
	for _, want := range []string{"--vd-mat-bar", "--vd-mat-side", "--vd-mat-card", "--vd-mat-btn", "--vd-mat-primary", "--vd-mat-field", "--vd-mat-selected", ":focus-visible", "@container tw", "@media (pointer:coarse)"} {
		if !strings.Contains(css, want) {
			t.Errorf("desktop-app-tubewatch.css is missing %q", want)
		}
	}
	blocked := regexp.MustCompile(`(^|[^A-Za-z0-9_-])(ad|cc)-[a-z]`)
	classes := regexp.MustCompile(`\btw-[a-z0-9-]+`)
	for name, source := range map[string]string{"tubewatch.js": js, "desktop-app-tubewatch.css": css} {
		if loc := blocked.FindStringIndex(source); loc != nil {
			t.Errorf("%s uses a blocker-prone class prefix at byte %d", name, loc[0])
		}
		for _, class := range classes.FindAllString(source, -1) {
			if strings.Contains(class, "ad") {
				t.Errorf("%s: class %q contains the ad substring", name, class)
			}
		}
	}
}
```

- [ ] **Step 2: Run it to verify that it fails**

```bash
go test ./ui -run '(?i)TubeWatchSourceRules' -count=1
```
Expected: `FAIL` with `read js/desktop/apps/tubewatch.js: ... no such file or directory`.

- [ ] **Step 3: Write `ui/js/desktop/apps/tubewatch.js`**

```js
// TubeWatch Virtual Desktop app (window.TubeWatchApp): followed YouTube channels, new videos and summaries.
// Data: /api/desktop/tubewatch/ (documentation/tubewatch/plans/2026-11-29-contract.md). Server and YouTube text is
// always escaped; links are built from validated IDs, and only https://www.youtube.com is opened.
(function () {
    'use strict';

    const instances = new Map();
    const base = '/api/desktop/tubewatch/';
    const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
    const CHANNEL_ID = /^UC[A-Za-z0-9_-]{22}$/;
    const LANGS = ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh'];
    const MODES = ['list', 'notify', 'summarize'];
    const LENGTHS = ['short', 'medium', 'detailed'];
    const STATES = ['queued', 'transcript', 'summarizing', 'done', 'no_transcript', 'failed', 'skipped'];
    const BUSY = ['queued', 'transcript', 'summarizing'];
    const REASONS = ['daily_limit', 'too_long', 'not_published', 'no_captions', 'llm_failed', 'invalid_summary', 'transcript_failed', 'disabled'];
    const CODES = ['invalid_input', 'not_found', 'duplicate', 'resolve_failed', 'consent_required', 'read_only', 'disabled', 'rate_limited', 'too_large', 'not_listed', 'unavailable', 'internal'];
    const BRANDS = { telegram: 'Telegram', discord: 'Discord', whatsapp: 'WhatsApp', ntfy: 'ntfy', pushover: 'Pushover' };
    const REFRESH_MS = 60000;
    const CSV_MAX = 1024 * 1024;
    let serial = 0;

    const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const channelURL = id => (CHANNEL_ID.test(id || '') ? 'https://www.youtube.com/channel/' + id : '');
    const videoURL = (id, seconds) => {
        if (!VIDEO_ID.test(id || '')) return '';
        return 'https://www.youtube.com/watch?v=' + id + (Number.isInteger(seconds) && seconds >= 0 ? '&t=' + seconds + 's' : '');
    };

    function stamp(total) {
        const h = Math.floor(total / 3600), m = Math.floor(total / 60) % 60, s = String(total % 60).padStart(2, '0');
        return h ? h + ':' + String(m).padStart(2, '0') + ':' + s : m + ':' + s;
    }

    function safeYouTubeURL(raw) {
        try {
            const u = new URL(String(raw || ''));
            return u.protocol === 'https:' && u.hostname === 'www.youtube.com' && !u.port && !u.username && !u.password ? u.href : '';
        } catch (_) {
            return '';
        }
    }

    function openExternal(raw) {
        const url = safeYouTubeURL(raw);
        if (url) window.open(url, '_blank', 'noopener,noreferrer');
        return !!url;
    }

    function render(host, windowId, context) {
        dispose(windowId);
        const ctx = context || {};
        const controller = new AbortController();
        const uid = 'tw' + (++serial);
        const st = {
            controller, disposed: false, timer: 0, cleanup: [], state: null, videos: [], next: '', filter: 'new', channel: '',
            expanded: new Set(), busy: new Set(), readonly: !!ctx.readonly, sideOpen: false, dialog: null, loaded: false,
            error: '', refreshing: false, again: false, last: 0
        };
        instances.set(windowId, st);
        const lang = document.documentElement.lang || 'en';
        const tr = (key, vars) => {
            const id = 'tubewatch.' + key;
            const value = typeof ctx.t === 'function' ? ctx.t(id) : '';
            const text = value && value !== id ? String(value) : key;
            return vars ? text.replace(/\{\{(\w+)\}\}/g, (all, name) => (name in vars ? String(vars[name]) : all)) : text;
        };
        const dt = key => (typeof ctx.t === 'function' ? ctx.t(key) : key);
        const ro = () => st.readonly || !!(st.state && st.state.read_only);
        const aborted = err => st.disposed || !!(err && err.name === 'AbortError');
        const num = n => { try { return new Intl.NumberFormat(lang).format(Number(n) || 0); } catch (_) { return String(Number(n) || 0); } };
        const codeText = code => (CODES.includes(code) ? tr('error.' + code) : '');
        const errorText = err => {
            const body = err && err.body;
            // Shared Desktop guards answer before TubeWatch runs: {"error":"desktop_readonly","code":"desktop_readonly"}.
            if (body && (body.code === 'desktop_readonly' || body.error === 'desktop_readonly')) return codeText('read_only');
            const code = body && body.error && body.error.code;
            return codeText(CODES.includes(code) ? code : (err && err.status ? 'internal' : 'unavailable'));
        };
        const viewKey = () => st.filter + '|' + st.channel;
        const clock = iso => { try { return new Intl.DateTimeFormat(lang, { hour: '2-digit', minute: '2-digit' }).format(new Date(iso)); } catch (_) { return ''; } };
        const langName = code => { try { return new Intl.DisplayNames([lang], { type: 'language' }).of(code) || code; } catch (_) { return code; } };
        const usable = node => !node.matches(':disabled') && node.getClientRects().length > 0;

        function ago(iso) {
            const time = Date.parse(iso);
            if (!Number.isFinite(time)) return '';
            const sec = Math.round((time - Date.now()) / 1000), abs = Math.abs(sec);
            const [n, unit] = abs < 3600 ? [Math.round(sec / 60), 'minute'] : abs < 86400 ? [Math.round(sec / 3600), 'hour']
                : abs < 2592000 ? [Math.round(sec / 86400), 'day'] : abs < 31536000 ? [Math.round(sec / 2592000), 'month'] : [Math.round(sec / 31536000), 'year'];
            try { return new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }).format(n, unit); } catch (_) { return ''; }
        }

        host.innerHTML = '<div class="tw-app" data-side="closed"><div class="tw-bar"></div><div class="tw-banners"></div>'
            + '<p class="tw-status" role="status" aria-live="polite"></p><div class="tw-body">'
            + `<nav class="tw-side" id="${uid}-side" aria-label="${esc(tr('channels'))}"></nav><section class="tw-list" aria-label="TubeWatch"></section></div>`
            + '<div class="tw-layer" hidden></div><input type="file" class="tw-file" accept=".csv,text/csv" hidden></div>';
        const app = host.firstElementChild;
        const pick = selector => app.querySelector(selector);
        const bar = pick('.tw-bar'), banners = pick('.tw-banners'), status = pick('.tw-status'), side = pick('.tw-side');
        const list = pick('.tw-list'), layer = pick('.tw-layer'), file = pick('.tw-file');
        const announce = text => { status.textContent = text || ''; };

        function request(path, options) {
            const opts = Object.assign({ signal: controller.signal }, options || {});
            if ('json' in opts) {
                opts.headers = { 'Content-Type': 'application/json' };
                opts.body = JSON.stringify(opts.json);
                delete opts.json;
            }
            return ctx.api(base + path, opts);
        }

        function listPath(before, limit) {
            const query = new URLSearchParams({ filter: st.channel ? 'all' : st.filter, limit: String(limit) });
            if (st.channel) query.set('channel', st.channel);
            if (before) query.set('before', before);
            return 'videos?' + query;
        }

        async function refresh() {
            if (st.refreshing) { st.again = true; return; }
            st.refreshing = true;
            const view = viewKey();
            try {
                const [state, page] = await Promise.all([request('state'), request(listPath('', Math.min(200, Math.max(50, st.videos.length))))]);
                if (st.disposed) return;
                st.state = state || {};
                if (view === viewKey()) {
                    st.videos = Array.isArray(page && page.videos) ? page.videos : [];
                    st.next = (page && page.next) || '';
                    st.loaded = true;
                } else {
                    st.again = true;
                }
                st.error = '';
                st.last = Date.now();
            } catch (err) {
                if (!aborted(err)) { st.error = errorText(err); st.loaded = true; }
            } finally {
                st.refreshing = false;
                if (!st.disposed) {
                    paint();
                    if (st.again) { st.again = false; refresh(); }
                }
            }
        }

        async function more() {
            if (!st.next || st.busy.has('more')) return;
            const view = viewKey();
            st.busy.add('more');
            paint();
            try {
                const page = await request(listPath(st.next, 50));
                if (!st.disposed && view === viewKey()) {
                    st.videos = st.videos.concat(Array.isArray(page && page.videos) ? page.videos : []);
                    st.next = (page && page.next) || '';
                }
            } catch (err) {
                if (!aborted(err)) announce(errorText(err));
            } finally {
                st.busy.delete('more');
                paint();
            }
        }

        async function mutate(key, path, options, message) {
            if (st.busy.has(key)) return;
            st.busy.add(key);
            paint();
            try {
                const result = await request(path, options);
                if (!st.disposed) announce(message(result || {}));
            } catch (err) {
                if (!aborted(err)) announce(errorText(err));
            } finally {
                st.busy.delete(key);
                if (!st.disposed) refresh();
            }
        }

        function markSeen(id) {
            const video = st.videos.find(item => item.id === id);
            if (!video || video.seen || ro()) return;
            video.seen = true;
            const counts = st.state && st.state.counts;
            const channel = st.state && (st.state.channels || []).find(item => item.id === video.channel_id);
            if (counts) counts.new = Math.max(0, (counts.new || 0) - 1);
            if (channel) channel.unseen = Math.max(0, (channel.unseen || 0) - 1);
            request('videos/' + id + '/seen', { method: 'POST' }).catch(err => { if (!aborted(err)) announce(errorText(err)); });
        }

        function paint() {
            if (st.disposed) return;
            const active = document.activeElement;
            const keep = active && app.contains(active) && !layer.contains(active) ? active.closest('[data-fk]') : null;
            const fk = keep ? keep.dataset.fk : '';
            app.dataset.side = st.sideOpen ? 'open' : 'closed';
            bar.innerHTML = barHTML();
            banners.innerHTML = bannersHTML();
            side.innerHTML = sideHTML();
            const top = list.scrollTop;
            list.innerHTML = listHTML();
            list.scrollTop = top;
            if (fk) {
                const next = app.querySelector('[data-fk="' + CSS.escape(fk) + '"]');
                if (next && !next.disabled) next.focus();
            }
        }

        function barHTML() {
            const button = (act, label, cls) => {
                const off = ro() ? ' disabled' : st.busy.has(act) ? ' disabled aria-busy="true"' : '';
                return `<button type="button" class="tw-btn${cls || ''}" data-act="${act}" data-fk="${act}"${off}>${label}</button>`;
            };
            return `<button type="button" class="tw-btn tw-side-toggle" data-act="side" data-fk="side" aria-controls="${uid}-side" aria-expanded="${st.sideOpen}">☰ ${esc(tr('channels'))}</button>`
                + `<div class="tw-actions">${button('add', '+ ' + esc(tr('add')), ' tw-primary')}${button('import', esc(tr('import')))}`
                + `${button('check', '↻ ' + esc(tr('check')))}${button('seen-all', esc(tr('seen_all')))}`
                + `<button type="button" class="tw-btn tw-icon" data-act="settings" data-fk="settings" aria-label="${esc(tr('settings'))}" title="${esc(tr('settings'))}">⚙</button></div>`;
        }

        function bannersHTML() {
            const out = [], pause = st.state && st.state.pause;
            if (ro()) out.push(`<p class="tw-banner">${esc(tr('readonly'))}</p>`);
            if (pause && Date.parse(pause.until) > Date.now()) {
                out.push(`<p class="tw-banner tw-warn">${esc(tr(pause.reason === 'rate_limited' ? 'paused_rate' : 'paused_server', { time: clock(pause.until) }))}</p>`);
            }
            if (st.error) out.push(`<p class="tw-banner tw-warn">${esc(st.error)}</p>`);
            return out.join('');
        }

        function avatar(channel, cls) {
            const initial = esc(Array.from(String(channel.title || channel.id || '?').trim())[0] || '?');
            const img = channel.has_avatar && CHANNEL_ID.test(channel.id || '') ? `<img src="${base}avatar/${channel.id}" alt="" loading="lazy">` : '';
            return `<span class="tw-av ${cls}" aria-hidden="true">${initial}${img}</span>`;
        }

        function sideHTML() {
            const s = st.state || {}, counts = s.counts || {};
            const current = (filter, channel) => (st.channel === channel && (channel || st.filter === filter) ? ' aria-current="true"' : '');
            const filterItem = (filter, dot, label, count) => `<li><button type="button" class="tw-nav-item" data-act="filter" data-filter="${filter}" data-fk="f:${filter}"${current(filter, '')}>`
                + `<span class="tw-dot" aria-hidden="true">${dot}</span><span class="tw-name">${esc(label)}</span><span class="tw-count">${num(count)}</span></button></li>`;
            const channels = (Array.isArray(s.channels) ? s.channels : []).filter(c => CHANNEL_ID.test(c.id || '')).map(c => {
                const name = c.title || c.id, problem = tr('ch_error') + (codeText(c.last_error) ? ': ' + codeText(c.last_error) : '');
                const flags = (c.status === 'error' ? `<span class="tw-flag tw-err" role="img" aria-label="${esc(problem)}" title="${esc(problem)}">⚠</span>` : '')
                    + (c.paused ? `<span class="tw-flag" role="img" aria-label="${esc(tr('paused'))}" title="${esc(tr('paused'))}">⏸</span>` : '');
                return `<li><button type="button" class="tw-nav-item" data-act="channel-filter" data-id="${c.id}" data-fk="c:${c.id}"${current('', c.id)}>`
                    + `${avatar(c, 'tw-av-s')}<span class="tw-name">${esc(name)}</span>${flags}<span class="tw-count">${c.unseen ? num(c.unseen) : ''}</span></button>`
                    + `<button type="button" class="tw-more-btn" data-act="channel-menu" data-id="${c.id}" data-fk="m:${c.id}" aria-haspopup="menu" aria-label="${esc(tr('ch_menu') + ': ' + name)}">⋯</button></li>`;
            }).join('');
            return `<ul class="tw-nav">${filterItem('new', '●', tr('new'), counts.new)}${filterItem('all', '', tr('all'), counts.all)}</ul>`
                + `<h3 class="tw-side-title">${esc(tr('channels'))}</h3><ul class="tw-nav">${channels}</ul>`;
        }

        function chipsHTML(video, job) {
            const chips = [];
            if (video.summary) {
                chips.push(['tw-ok', '✦ ' + tr('st_done')]);
            } else if (job) {
                const why = ['failed', 'skipped', 'no_transcript'].includes(job.state) && REASONS.includes(job.reason) ? ' · ' + tr('r_' + job.reason) : '';
                const busy = BUSY.includes(job.state);
                chips.push([busy ? 'tw-busy' : job.state === 'done' ? 'tw-ok' : 'tw-fail', (busy ? '⏳ ' : '') + tr('st_' + job.state) + why]);
            }
            if (video.job && video.job.delivery === 'failed') chips.push(['tw-fail', tr('delivery_failed'), video.job.delivery_error]);
            return chips.map(([cls, text, title]) => ` · <span class="tw-chip ${cls}"${title ? ` title="${esc(title)}"` : ''}>${esc(text)}</span>`).join('');
        }

        function summaryHTML(video, sid) {
            const s = video.summary || {};
            const points = (Array.isArray(s.points) ? s.points : []).map(point => {
                const sec = point && Number.isInteger(point.seconds) && point.seconds >= 0 ? point.seconds : null;
                const url = sec === null ? '' : safeYouTubeURL(videoURL(video.id, sec));
                return `<li>${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(stamp(sec))}</a> ` : ''}${esc(point && point.text)}</li>`;
            }).join('');
            return `<div class="tw-sum" id="${sid}"><p><strong>${esc(tr('tldr'))}</strong> ${esc(s.tldr)}</p>${points ? `<ul>${points}</ul>` : ''}</div>`;
        }

        function rowHTML(video) {
            const job = video.job && video.job.source !== 'notify' && STATES.includes(video.job.state) ? video.job : null;
            const open = !!video.summary && st.expanded.has(video.id), sid = uid + '-s-' + video.id;
            const canRun = !video.summary && !(job && BUSY.includes(job.state));
            const runOff = ro() || st.busy.has(video.id) ? ' disabled' : '';
            const runLabel = job && job.state === 'failed' ? dt('desktop.retry') : tr('summarize');
            const channel = CHANNEL_ID.test(video.channel_id || '') ? video.channel_id : '';
            return `<li class="tw-row${video.seen ? '' : ' tw-unseen'}" data-video="${video.id}" data-channel="${channel}">`
                + `<button type="button" class="tw-main" data-act="open-channel" data-fk="r:${video.id}" title="${esc(tr('open_channel'))}">`
                + `<span class="tw-thumb"><img src="${base}thumb/${video.id}" alt="" loading="lazy" width="120" height="68"></span>`
                + `<span class="tw-text"><span class="tw-vtitle">${esc(video.title)}</span><span class="tw-meta">${esc(video.channel_title)}${chipsHTML(video, job)}</span></span>`
                + `<span class="tw-age">${esc(ago(video.published_at))}</span></button><span class="tw-row-actions">`
                + (canRun ? `<button type="button" class="tw-btn tw-small" data-act="summarize" data-id="${video.id}" data-fk="s:${video.id}"${runOff}>${esc(runLabel)}</button>` : '')
                + `<button type="button" class="tw-btn tw-icon" data-act="play" data-id="${video.id}" data-fk="p:${video.id}" aria-label="${esc(tr('play'))}" title="${esc(tr('play'))}">▶</button>`
                + (video.summary ? `<button type="button" class="tw-btn tw-icon" data-act="summary" data-id="${video.id}" data-fk="x:${video.id}" aria-expanded="${open}"${open ? ` aria-controls="${sid}"` : ''} aria-label="${esc(tr('summary'))}" title="${esc(tr('summary'))}">✦</button>` : '')
                + `</span>${open ? summaryHTML(video, sid) : ''}</li>`;
        }

        function listHTML() {
            if (!st.loaded) return `<p class="tw-empty">${esc(dt('desktop.loading'))}</p>`;
            const rows = st.videos.filter(video => video && VIDEO_ID.test(video.id || '')).map(rowHTML).join('');
            if (!rows) return `<p class="tw-empty">${esc(tr('empty'))}</p>`;
            const moreButton = st.next ? `<button type="button" class="tw-btn tw-more" data-act="more" data-fk="more"${st.busy.has('more') ? ' disabled aria-busy="true"' : ''}>${esc(tr('more'))}</button>` : '';
            return `<ul class="tw-rows">${rows}</ul>${moreButton}`;
        }

        function act(name, el) {
            const id = el.dataset.id || '';
            if (name === 'side') { st.sideOpen = !st.sideOpen; paint(); return; }
            if (name === 'filter' || name === 'channel-filter') {
                if (name === 'filter') { st.filter = el.dataset.filter === 'all' ? 'all' : 'new'; st.channel = ''; } else { st.channel = CHANNEL_ID.test(id) ? id : ''; }
                Object.assign(st, { videos: [], next: '', loaded: false, sideOpen: false });
                st.expanded.clear();
                paint();
                refresh();
                return;
            }
            if (name === 'open-channel') { const row = el.closest('.tw-row'); openExternal(channelURL(row && row.dataset.channel)); return; }
            if (name === 'play') { if (openExternal(videoURL(id))) { markSeen(id); paint(); } return; }
            if (name === 'summary') {
                if (st.expanded.has(id)) st.expanded.delete(id); else { st.expanded.add(id); markSeen(id); }
                paint();
                return;
            }
            if (name === 'channel-menu') { channelMenu(id, el); return; }
            if (name === 'more') { more(); return; }
            if (name === 'settings') { openSettings(); return; }
            if (ro()) return;
            if (name === 'summarize' && VIDEO_ID.test(id)) mutate(id, 'videos/' + id + '/summarize', { method: 'POST' }, () => tr('requested'));
            else if (name === 'check') mutate('check', 'check-now', { method: 'POST' }, r => tr('checking', { count: num(r.channels) }));
            else if (name === 'seen-all') mutate('seen-all', 'videos/seen-all', { method: 'POST', json: { channel_id: st.channel } }, r => tr('marked', { count: num(r.count) }));
            else if (name === 'add') openAdd();
            else if (name === 'import') file.click();
        }

        function channelMenu(id, el) {
            const c = ((st.state && st.state.channels) || []).find(item => item.id === id);
            if (!c || typeof ctx.showContextMenu !== 'function') return;
            const rect = el.getBoundingClientRect(), off = ro(), key = 'ch:' + c.id;
            const patch = body => mutate(key, 'channels/' + c.id, { method: 'PATCH', json: body }, () => '');
            ctx.showContextMenu(rect.left, rect.bottom, [
                { label: tr('mode'), icon: 'tools', fallback: '≡', disabled: off, items: MODES.map(mode => ({ label: tr('mode_' + mode) + (c.mode === mode ? ' ✓' : ''), icon: 'tools', fallback: c.mode === mode ? '✓' : '·', action: () => patch({ mode }) })) },
                { label: tr('shorts') + (c.include_shorts ? ' ✓' : ''), icon: 'video', fallback: '▶', disabled: off, action: () => patch({ include_shorts: !c.include_shorts }) },
                { label: tr(c.paused ? 'resume' : 'pause'), icon: c.paused ? 'play' : 'pause', fallback: c.paused ? '▶' : '⏸', disabled: off, action: () => patch({ paused: !c.paused }) },
                { separator: true },
                { label: tr('remove'), icon: 'trash', fallback: '×', danger: true, disabled: off, action: () => removeChannel(c) }
            ]);
        }

        async function removeChannel(c) {
            if (ro() || typeof ctx.confirmDialog !== 'function') return;
            const ok = await ctx.confirmDialog(tr('remove'), tr('remove_ask', { name: c.title || c.id }));
            if (!ok || st.disposed) return;
            if (st.channel === c.id) Object.assign(st, { channel: '', videos: [], next: '' });
            mutate('ch:' + c.id, 'channels/' + c.id, { method: 'DELETE' }, () => tr('removed'));
        }

        function openDialog(title, body) {
            closeDialog();
            const active = document.activeElement;
            const origin = active && app.contains(active) ? active.closest('[data-fk]') : null;
            layer.innerHTML = `<form class="tw-dlg" role="dialog" aria-modal="true" aria-labelledby="${uid}-dlg" novalidate><h3 class="tw-dlg-title" id="${uid}-dlg">${esc(title)}</h3>${body}</form>`;
            layer.hidden = false;
            const form = layer.firstElementChild;
            st.dialog = { form, returnKey: origin ? origin.dataset.fk : '' };
            form.addEventListener('click', ev => { if (ev.target.closest('[data-dlg="close"]')) closeDialog(); });
            form.addEventListener('keydown', ev => {
                if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); closeDialog(); return; }
                if (ev.key !== 'Tab') return;
                const items = [...form.querySelectorAll('a[href],button,input,select')].filter(usable);
                if (!items.length) return;
                const first = items[0], last = items[items.length - 1];
                if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
                else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
            });
            const start = [...form.querySelectorAll('input:not([type=checkbox]),select,button')].find(usable);
            if (start) start.focus();
            return form;
        }

        function closeDialog() {
            const dialog = st.dialog;
            if (!dialog) return;
            st.dialog = null;
            layer.hidden = true;
            layer.replaceChildren();
            if (st.disposed || !dialog.returnKey) return;
            const back = app.querySelector('[data-fk="' + CSS.escape(dialog.returnKey) + '"]');
            if (back && !back.disabled) back.focus();
        }

        function previewHTML(found) {
            return `<div class="tw-pv">${avatar(found, 'tw-av-l')}<div><strong>${esc(found.title || found.id)}</strong>${found.handle ? `<small>${esc(found.handle)}</small>` : ''}</div></div>`
                + `<label class="tw-field"><span>${esc(tr('mode'))}</span><select name="mode">${MODES.map(mode => `<option value="${mode}">${esc(tr('mode_' + mode))}</option>`).join('')}</select></label>`
                + `<label class="tw-check"><input type="checkbox" name="shorts"><span>${esc(tr('shorts'))}</span></label>`;
        }

        function openAdd() {
            if (ro()) return;
            let preview = null;
            const form = openDialog(tr('add'), `<label class="tw-field"><span>${esc(tr('add_input'))}</span><input name="input" type="text" required maxlength="300" autocomplete="off" spellcheck="false"></label>`
                + '<div class="tw-preview" hidden></div><p class="tw-dlg-msg" role="status"></p><div class="tw-dlg-actions">'
                + `<button type="button" class="tw-btn" data-dlg="close">${esc(dt('desktop.cancel'))}</button><button type="submit" class="tw-btn tw-primary">${esc(tr('find'))}</button></div>`);
            const input = form.elements.input, box = form.querySelector('.tw-preview'), msg = form.querySelector('.tw-dlg-msg'), submit = form.querySelector('[type=submit]');
            const current = () => !!st.dialog && st.dialog.form === form;
            input.addEventListener('input', () => {
                if (!preview) return;
                preview = null;
                box.hidden = true;
                box.replaceChildren();
                submit.textContent = tr('find');
                submit.disabled = false;
                msg.textContent = '';
            });
            form.addEventListener('submit', async ev => {
                ev.preventDefault();
                const value = input.value.trim();
                if (submit.disabled || !current()) return;
                if (!value) { msg.textContent = tr('error.invalid_input'); input.focus(); return; }
                submit.disabled = true;
                msg.textContent = dt('desktop.loading');
                try {
                    if (!preview) {
                        const found = await request('channels/resolve', { method: 'POST', json: { input: value } });
                        if (!current()) return;
                        if (!found || !CHANNEL_ID.test(found.id || '')) { msg.textContent = tr('error.resolve_failed'); return; }
                        preview = found;
                        box.innerHTML = previewHTML(found);
                        box.hidden = false;
                        submit.textContent = tr('add');
                        msg.textContent = found.exists ? tr('error.duplicate') : '';
                        if (!found.exists) form.elements.mode.focus();
                        return;
                    }
                    const body = { input: preview.id, mode: form.elements.mode.value, include_shorts: form.elements.shorts.checked };
                    const added = await request('channels', { method: 'POST', json: body });
                    if (st.disposed) return;
                    closeDialog();
                    announce(tr('added', { name: (added && added.title) || preview.title || preview.id }));
                    refresh();
                } catch (err) {
                    if (!aborted(err) && current()) msg.textContent = errorText(err);
                } finally {
                    if (current()) submit.disabled = !!(preview && preview.exists);
                }
            });
        }

        function showImport(result) {
            const r = result || {};
            const text = tr('import_done', { added: num(r.added), duplicates: num(r.duplicates), failed: num(r.failed) });
            const errors = (Array.isArray(r.errors) ? r.errors : []).slice(0, 20).map(e => `<li>#${num(e && e.row)} ${esc(e && e.reason)}</li>`).join('');
            announce(text);
            openDialog(tr('import'), `<p>${esc(text)}</p>${errors ? `<ul class="tw-report">${errors}</ul>` : ''}`
                + `<div class="tw-dlg-actions"><button type="button" class="tw-btn tw-primary" data-dlg="close">${esc(dt('desktop.close'))}</button></div>`);
        }

        async function importFile() {
            const picked = file.files && file.files[0];
            file.value = '';
            if (!picked || ro() || st.busy.has('import')) return;
            if (picked.size > CSV_MAX) { announce(tr('error.too_large')); return; }
            st.busy.add('import');
            paint();
            try {
                const text = await picked.text();
                const result = await request('channels/import', { method: 'POST', headers: { 'Content-Type': 'text/csv' }, body: text });
                if (!st.disposed) showImport(result);
            } catch (err) {
                if (!aborted(err)) announce(errorText(err));
            } finally {
                st.busy.delete('import');
                if (!st.disposed) refresh();
            }
        }

        function openSettings() {
            if (!st.state) return;
            const s = Object.assign({}, st.state.settings), caps = st.state.capabilities || {}, off = ro();
            const kinds = (Array.isArray(caps.delivery_channels) ? caps.delivery_channels : []).filter(kind => kind === 'email' || BRANDS[kind]);
            const accounts = (Array.isArray(caps.email_accounts) ? caps.email_accounts : []).filter(account => account && account.id);
            const option = (value, label, chosen) => `<option value="${esc(value)}"${String(chosen ?? '') === String(value) ? ' selected' : ''}>${esc(label)}</option>`;
            const select = (name, label, options, extra) => `<label class="tw-field"><span>${esc(label)}</span><select name="${name}"${extra || ''}>${options}</select></label>`;
            const number = (name, label, min, max) => `<label class="tw-field"><span>${esc(label)}</span><input type="number" name="${name}" min="${min}" max="${max}" step="1" required value="${esc(s[name] ?? '')}"></label>`;
            const hints = [['ytdlp', 'no_ytdlp'], ['yepapi', 'no_yepapi'], ['stt', 'no_stt'], ['helper_llm', 'no_helper']]
                .filter(([cap]) => !caps[cap]).map(([, key]) => `<p class="tw-hint">${esc(tr(key))}</p>`).join('');
            const delivery = kinds.includes(s.delivery_channel) ? s.delivery_channel : '';
            const form = openDialog(tr('settings'), `<fieldset class="tw-fields"${off ? ' disabled' : ''}>`
                + number('poll_minutes', tr('poll'), 10, 1440)
                + select('summary_language', tr('lang'), LANGS.map(code => option(code, langName(code), s.summary_language)).join(''))
                + select('summary_length', tr('length'), LENGTHS.map(len => option(len, tr('len_' + len), s.summary_length)).join(''))
                + select('model', tr('model'), ['main', 'helper'].map(m => option(m, tr('model_' + m), caps.helper_llm ? s.model : 'main')).join(''), caps.helper_llm ? '' : ' disabled')
                + select('delivery_channel', tr('deliver'), option('', tr('deliver_none'), delivery) + kinds.map(kind => option(kind, kind === 'email' ? tr('email') : BRANDS[kind], delivery)).join(''))
                + `<div class="tw-email">${select('email_account_id', tr('email_account'), accounts.map(a => option(a.id, a.label || a.id, s.email_account_id)).join(''))}`
                + `<label class="tw-field"><span>${esc(tr('email_to'))}</span><input type="email" name="email_to" maxlength="254" autocomplete="off" value="${esc(s.email_to || '')}"></label></div>`
                + `<label class="tw-check"><input type="checkbox" name="stt_fallback"${s.stt_fallback ? ' checked' : ''}><span>${esc(tr('stt'))}</span></label>`
                + number('stt_max_minutes', tr('stt_max'), 5, 240) + number('daily_cap', tr('cap'), 0, 200)
                + `</fieldset>${hints}<p class="tw-dlg-msg" role="status"></p><div class="tw-dlg-actions">`
                + `<button type="button" class="tw-btn" data-dlg="close">${esc(dt('desktop.close'))}</button><button type="submit" class="tw-btn tw-primary"${off ? ' disabled' : ''}>${esc(dt('desktop.save'))}</button></div>`);
            const fields = form.elements, emailBox = form.querySelector('.tw-email'), msg = form.querySelector('.tw-dlg-msg'), save = form.querySelector('[type=submit]');
            const sync = () => {
                const hidden = fields.delivery_channel.value !== 'email';
                emailBox.hidden = hidden;
                fields.email_account_id.disabled = hidden;
                fields.email_to.disabled = hidden;
            };
            fields.delivery_channel.addEventListener('change', sync);
            sync();
            form.addEventListener('submit', async ev => {
                ev.preventDefault();
                if (ro() || save.disabled) return;
                if (!form.checkValidity()) { form.reportValidity(); return; }
                const viaEmail = fields.delivery_channel.value === 'email';
                const body = {
                    poll_minutes: Number(fields.poll_minutes.value), summary_language: fields.summary_language.value, summary_length: fields.summary_length.value,
                    model: caps.helper_llm ? fields.model.value : 'main', delivery_channel: fields.delivery_channel.value,
                    email_account_id: viaEmail ? fields.email_account_id.value : '', email_to: viaEmail ? fields.email_to.value.trim() : '',
                    stt_fallback: fields.stt_fallback.checked, stt_max_minutes: Number(fields.stt_max_minutes.value), daily_cap: Number(fields.daily_cap.value)
                };
                save.disabled = true;
                msg.textContent = dt('desktop.loading');
                try {
                    const saved = await request('settings', { method: 'PUT', json: body });
                    if (st.disposed) return;
                    if (st.state && saved) st.state.settings = saved;
                    closeDialog();
                    announce(tr('saved'));
                } catch (err) {
                    if (!aborted(err) && st.dialog && st.dialog.form === form) { msg.textContent = errorText(err); save.disabled = false; }
                }
            });
        }

        app.addEventListener('click', ev => {
            if (layer.contains(ev.target)) return;
            const el = ev.target.closest('[data-act]');
            if (el) { if (!el.disabled) act(el.dataset.act, el); return; }
            if (ev.target.closest('a, .tw-sum')) return;
            const row = ev.target.closest('.tw-row');
            if (row) openExternal(channelURL(row.dataset.channel));
        });
        app.addEventListener('error', ev => { if (ev.target instanceof HTMLImageElement) ev.target.hidden = true; }, true);
        file.addEventListener('change', importFile);
        const onPolicy = ev => {
            const detail = (ev && ev.detail) || {};
            if (!('readonly' in detail) && !('read_only' in detail)) return;
            st.readonly = !!(detail.readonly ?? detail.read_only);
            paint();
        };
        const onVisible = () => { if (!document.hidden && Date.now() - st.last >= REFRESH_MS) refresh(); };
        document.addEventListener('aurago:desktop-policy', onPolicy);
        document.addEventListener('visibilitychange', onVisible);
        st.cleanup.push(
            () => document.removeEventListener('aurago:desktop-policy', onPolicy),
            () => document.removeEventListener('visibilitychange', onVisible),
            closeDialog
        );
        st.timer = setInterval(() => { if (!document.hidden && !st.dialog) refresh(); }, REFRESH_MS);
        paint();
        refresh();
    }

    function dispose(windowId) {
        const st = instances.get(windowId);
        if (!st) return;
        st.disposed = true;
        clearInterval(st.timer);
        st.controller.abort();
        st.cleanup.forEach(fn => { try { fn(); } catch (_) { /* the window is closing */ } });
        instances.delete(windowId);
    }

    window.TubeWatchApp = { render, dispose };
})();
```

- [ ] **Step 4: Write `ui/css/desktop-app-tubewatch.css`**

```css
/* TubeWatch (tw-): every surface paints from the --vd-mat-* materials with --vd-theme-* fallbacks, so Standard and
   Fruity (light and dark) style it; the sidebar collapses into a drawer below 640 px of window width. */
.tw-app{--tw-line:var(--vd-mat-divider,var(--vd-theme-border,#8a8a8a55));--tw-muted:var(--vd-mat-label-color,var(--vd-theme-muted,#5f6368));--tw-ok:var(--ds-color-success-fg,#026b26);--tw-warn:var(--ds-color-warning-fg,#894e04);--tw-fail:var(--ds-color-danger-fg,#bc0307);container:tw/inline-size;position:relative;display:grid;grid-template-rows:auto auto auto minmax(0,1fr);height:100%;min-height:0;background:var(--vd-mat-canvas,var(--vd-theme-app-bg,#f3f3f5));color:var(--vd-text,#1f2328);font:14px/1.45 var(--vd-font-ui,system-ui,sans-serif)}
.tw-app *{box-sizing:border-box}
.tw-app :focus-visible{outline:var(--ds-focus-ring-width,2px) solid var(--ds-color-border-focus,var(--vd-accent,#2563eb));outline-offset:2px}
.tw-app img[hidden]{display:none}
.tw-bar{display:flex;align-items:center;gap:8px;padding:8px 12px;background:var(--vd-mat-bar,var(--vd-theme-chrome-bg,#e8e8ec));box-shadow:var(--vd-mat-bar-edge,none);border-bottom:1px solid var(--tw-line)}
.tw-actions{display:flex;flex:1;flex-wrap:wrap;align-items:center;gap:6px;min-width:0}
.tw-actions [data-act=settings]{margin-inline-start:auto}
.tw-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:34px;padding:0 12px;border:1px solid var(--vd-mat-btn-border,var(--tw-line));border-radius:var(--vd-mat-btn-radius,8px);background:var(--vd-mat-btn,var(--vd-theme-control-bg,#fff));box-shadow:var(--vd-mat-btn-shadow,none);color:var(--vd-mat-btn-text,var(--vd-text,#1f2328));font:inherit;font-weight:600;white-space:nowrap;cursor:pointer}
.tw-btn:hover:not(:disabled){background:var(--vd-mat-btn-hover,var(--vd-theme-control-hover,#ececf0))}
.tw-btn:disabled{opacity:.5;cursor:not-allowed}
.tw-btn.tw-primary{border-color:var(--vd-mat-primary-border,transparent);background:var(--vd-mat-primary,var(--vd-accent,#2563eb));box-shadow:var(--vd-mat-primary-shadow,none);color:var(--vd-mat-primary-text,var(--vd-accent-contrast,#fff))}
.tw-btn.tw-primary:hover:not(:disabled){background:var(--vd-mat-primary-hover,var(--vd-mat-primary,var(--vd-accent,#2563eb)))}
.tw-icon{min-width:34px;padding:0 8px}
.tw-small{min-height:30px;padding:0 10px;font-size:12px}
.tw-side-toggle{display:none}
.tw-banner{margin:0;padding:8px 14px;border-bottom:1px solid var(--tw-line);background:var(--vd-mat-card,var(--vd-theme-panel-bg,#fff))}
.tw-banner.tw-warn{color:var(--tw-warn);font-weight:600}
.tw-status{margin:0;padding:0 14px;color:var(--tw-muted);font-size:12px}
.tw-status:not(:empty){padding-block:6px}
.tw-body{position:relative;display:grid;grid-template-columns:minmax(190px,250px) minmax(0,1fr);min-height:0}
.tw-side{min-height:0;overflow:auto;padding:8px;background:var(--vd-mat-side,var(--vd-theme-chrome-bg,#ececf0));box-shadow:var(--vd-mat-side-edge,none);border-inline-end:1px solid var(--tw-line)}
.tw-side-title{margin:12px 8px 4px;padding-top:10px;border-top:1px solid var(--tw-line);color:var(--vd-mat-label-color,var(--tw-muted));font:600 11px/1.3 var(--vd-mat-label-font,inherit);letter-spacing:var(--vd-mat-label-tracking,.06em);text-transform:var(--vd-mat-label-transform,uppercase)}
.tw-nav{display:grid;gap:2px;margin:0;padding:0;list-style:none}
.tw-nav li{display:flex;align-items:center;gap:2px;min-width:0}
.tw-nav-item{display:flex;flex:1;align-items:center;gap:8px;min-width:0;min-height:34px;padding:4px 8px;border:0;border-radius:var(--vd-mat-btn-radius,8px);background:transparent;color:inherit;font:inherit;text-align:start;cursor:pointer}
.tw-nav-item:hover,.tw-more-btn:hover{background:var(--vd-mat-hover,var(--vd-theme-control-hover,#0000000f))}
.tw-nav-item[aria-current=true]{background:var(--vd-mat-selected,var(--vd-theme-accent-soft,#2563eb26));box-shadow:var(--vd-mat-selected-edge,none);color:var(--vd-mat-selected-text,inherit);font-weight:600}
.tw-dot{width:10px;color:var(--vd-accent,#2563eb);font-size:10px}
.tw-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tw-count{color:var(--tw-muted);font-size:12px;font-variant-numeric:tabular-nums}
.tw-flag{font-size:12px}
.tw-err{color:var(--tw-warn)}
.tw-more-btn{flex:none;width:30px;height:30px;border:0;border-radius:var(--vd-mat-btn-radius,8px);background:transparent;color:var(--tw-muted);font:inherit;cursor:pointer}
.tw-av{position:relative;flex:none;display:inline-grid;place-items:center;width:22px;height:22px;overflow:hidden;border-radius:50%;background:var(--vd-mat-well,var(--tw-line));color:var(--tw-muted);font-size:11px;font-weight:700}
.tw-av-l{width:48px;height:48px;font-size:20px}
.tw-av img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.tw-list{min-height:0;overflow:auto;padding:10px 12px 16px}
.tw-rows{display:grid;gap:6px;margin:0;padding:0;list-style:none}
.tw-row{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:6px 8px;padding:6px;border:1px solid var(--vd-mat-card-border,var(--tw-line));border-radius:var(--vd-mat-card-radius,10px);background:var(--vd-mat-card,var(--vd-theme-panel-bg,#fff));box-shadow:var(--vd-mat-card-shadow,none);cursor:pointer}
.tw-row:hover{border-color:var(--vd-accent,#2563eb)}
.tw-main{display:grid;grid-template-columns:120px minmax(0,1fr) auto;align-items:center;gap:10px;min-width:0;padding:0;border:0;border-radius:6px;background:transparent;color:inherit;font:inherit;text-align:start;cursor:pointer}
.tw-thumb{position:relative;display:block;width:120px;aspect-ratio:16/9;overflow:hidden;border-radius:6px;background:var(--vd-mat-well,#8882)}
.tw-thumb::after{content:"\25B6";position:absolute;inset:0;display:grid;place-items:center;color:var(--tw-muted);font-size:18px}
.tw-thumb img{position:relative;z-index:1;display:block;width:100%;height:100%;object-fit:cover}
.tw-text{display:grid;gap:2px;min-width:0}
.tw-vtitle{display:-webkit-box;overflow:hidden;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow-wrap:anywhere}
.tw-unseen .tw-vtitle{font-weight:700}
.tw-meta,.tw-age{color:var(--tw-muted);font-size:12px}
.tw-meta{overflow-wrap:anywhere}
.tw-age{align-self:start;white-space:nowrap}
.tw-row-actions{display:flex;align-items:center;gap:4px}
.tw-chip{font-weight:600}
.tw-ok{color:var(--tw-ok)}
.tw-fail{color:var(--tw-fail)}
.tw-busy{color:var(--tw-warn)}
.tw-sum{grid-column:1/-1;padding:10px 12px;border-radius:8px;background:var(--vd-mat-well,var(--vd-theme-app-bg,#f3f3f5));box-shadow:var(--vd-mat-well-shadow,none);cursor:auto}
.tw-sum p{margin:0 0 6px;overflow-wrap:anywhere}
.tw-sum ul{display:grid;gap:4px;margin:0;padding-inline-start:18px;overflow-wrap:anywhere}
.tw-sum a{color:var(--vd-accent,#2563eb);font-weight:600;font-variant-numeric:tabular-nums}
.tw-empty{max-width:40ch;margin:32px auto;color:var(--tw-muted);text-align:center}
.tw-more{display:flex;margin:12px auto 0}
.tw-layer{position:absolute;inset:0;z-index:20;display:grid;place-items:center;padding:16px;background:#0006}
.tw-layer[hidden]{display:none}
.tw-dlg{display:grid;gap:10px;width:min(460px,100%);max-height:100%;overflow:auto;padding:16px 18px;border:1px solid var(--vd-mat-card-border,var(--tw-line));border-radius:var(--vd-mat-card-radius,12px);background:var(--vd-mat-card,var(--vd-theme-panel-bg,#fff));box-shadow:var(--vd-mat-card-shadow,0 12px 40px #0004)}
.tw-dlg-title{margin:0;color:var(--vd-mat-heading-color,inherit);font:var(--vd-mat-heading-weight,650) 16px/1.3 var(--vd-mat-heading-font,inherit);letter-spacing:var(--vd-mat-heading-tracking,normal)}
.tw-dlg p{margin:0}
.tw-fields{display:grid;gap:10px;min-width:0;margin:0;padding:0;border:0}
.tw-field{display:grid;gap:4px;color:var(--tw-muted);font-size:12px}
.tw-field input,.tw-field select{min-height:34px;padding:4px 8px;border:1px solid var(--vd-mat-field-border,var(--tw-line));border-radius:var(--vd-mat-field-radius,6px);background:var(--vd-mat-field,var(--vd-theme-control-bg,#fff));box-shadow:var(--vd-mat-field-shadow,none);color:var(--vd-text,#1f2328);font:inherit;font-size:14px}
.tw-field option{background:var(--vd-mat-field-color,var(--vd-theme-panel-bg,#fff));color:var(--vd-text,#1f2328)}
.tw-check{display:flex;align-items:center;gap:8px}
.tw-check input{width:16px;height:16px;accent-color:var(--vd-accent,#2563eb)}
.tw-email,.tw-preview{display:grid;gap:10px}
.tw-email[hidden],.tw-preview[hidden]{display:none}
.tw-pv{display:flex;align-items:center;gap:12px;min-width:0}
.tw-pv small{display:block;color:var(--tw-muted)}
.tw-hint{padding:6px 10px;border-inline-start:3px solid var(--tw-warn);color:var(--tw-muted);font-size:12px}
.tw-dlg-msg{min-height:1.2em;color:var(--vd-text,inherit);font-size:13px;font-weight:600}
.tw-dlg-actions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px}
.tw-report{max-height:160px;margin:0;padding-inline-start:18px;overflow:auto;font-size:12px}
@container tw (max-width: 640px){
.tw-side-toggle{display:inline-flex}
.tw-body{grid-template-columns:minmax(0,1fr)}
.tw-side{position:absolute;inset-block:0;inset-inline-start:0;z-index:10;display:none;width:min(280px,85%);box-shadow:var(--vd-mat-card-shadow,0 8px 24px #0004)}
.tw-app[data-side=open] .tw-side{display:block}
.tw-row{grid-template-columns:minmax(0,1fr)}
.tw-main{grid-template-columns:88px minmax(0,1fr)}
.tw-thumb{width:88px}
.tw-age{grid-column:2}
.tw-row-actions{justify-content:flex-end}
}
@media (pointer:coarse){.tw-btn,.tw-nav-item{min-height:44px}.tw-icon{min-width:44px}.tw-more-btn{width:44px;height:44px}}
@media (forced-colors:active){.tw-nav-item[aria-current=true]{outline:2px solid CanvasText}.tw-row{border-color:CanvasText}}
```

- [ ] **Step 5: Run the tests**

```bash
node --check ui/js/desktop/apps/tubewatch.js
go test ./ui -run '(?i)(TubeWatchSourceRules|FirstPartyJSFilesStayBelowLineBudget|ShippedWebAssetsLoadNothingExternal|AvoidsCookieConsentClassPrefix|JS_NoLiteralTranslationFallbacks|JS_HardcodedUIToasts|DesktopUsedI18nKeysExistInAllLanguages|StaticI18nKeysExistInEnglishBundle|DesktopDynamicI18nPrefixKeysExistInAllLanguages)' -count=1 -v 2>&1 | grep -E '^(--- |ok|FAIL)'
```
Expected: `node --check` prints nothing, 9 `--- PASS` lines, and `ok  	aurago/ui`. `wc -l ui/js/desktop/apps/tubewatch.js` must report less than 1100.

- [ ] **Step 6: Change check and commit**

Run `detect-changes --scope all` as in Task 1. Then commit:
```bash
cd /c/Users/Andi/Documents/repo/AuraGo
paths="ui/js/desktop/apps/tubewatch.js ui/css/desktop-app-tubewatch.css ui/desktop_tubewatch_source_test.go"
old=$(git rev-parse HEAD); export GIT_INDEX_FILE=$(mktemp); git read-tree HEAD
git update-index --add -- $paths; tree=$(git write-tree)
new=$(git commit-tree "$tree" -p "$old" -m "feat(tubewatch): desktop app module and stylesheet" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>")
unset GIT_INDEX_FILE; git update-ref refs/heads/main "$new" "$old"; git reset -q -- $paths
```

### Task 3: Registration (manifest, icon, loader, routing, window size, bundle)

**Files:**
- Modify: `internal/desktop/types.go` (insert after `:827`), `ui/js/desktop/core/module-loader.js` (`:726-729`, `:897`), `ui/js/desktop/core/desktop-foundation.js` (`:668`), `ui/js/desktop/core/menus-and-routing.js` (after `:2034`), `ui/js/desktop/core/window-shell-runtime.js` (after `:1343`)
- Create: `ui/img/desktop-icons/tubewatch.svg`, `internal/desktop/tubewatch_app_test.go`, `ui/desktop_tubewatch_wiring_test.go`
- Regenerate: `ui/js/desktop/bundles/main.bundle.js`

- [ ] **Step 1: Shared-file and bundle precondition**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo
git diff HEAD --name-only -- internal/desktop/types.go ui/js/desktop/core/module-loader.js ui/js/desktop/core/desktop-foundation.js ui/js/desktop/core/menus-and-routing.js ui/js/desktop/core/window-shell-runtime.js ui/js/desktop/bundles/main.bundle.js
node scripts/build-ui-bundles.js --check 2>&1 | grep 'desktop/bundles/main.bundle.js'
```
Expected: the first command prints nothing. The second prints `Checked ui/js/desktop/bundles/main.bundle.js (79 parts)`. If it prints `Outdated` or any path appears, stop and report.

- [ ] **Step 2: Write the failing tests**

`internal/desktop/tubewatch_app_test.go`:
```go
package desktop

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// TubeWatch is a media app without a capability gate. Its icon is app-owned artwork (logo_path), like HomeDash's,
// so it needs no entry in the themed icon sets; the SVG references nothing outside itself.
func TestBuiltinTubeWatchAppIsAMediaApp(t *testing.T) {
	app := testFindApp(t, BuiltinApps(), "tubewatch")
	if app.Entry != "builtin://tubewatch" || app.Name != "TubeWatch" || app.Category != "media" || app.Runtime != BuiltinRuntime {
		t.Fatalf("tubewatch manifest = %+v", app)
	}
	if app.Icon != "tubewatch" || app.Metadata["logo_path"] != "/img/desktop-icons/tubewatch.svg" || len(app.Requires) != 0 {
		t.Fatalf("tubewatch icon = %q, metadata = %v, requires = %v", app.Icon, app.Metadata, app.Requires)
	}
	if !app.Builtin || !app.StartVisible || !app.DockVisible || app.Deletable || app.Internal {
		t.Fatalf("tubewatch must be a visible, permanent builtin: %+v", app)
	}
	svg, err := os.ReadFile(filepath.Join("..", "..", "ui", "img", "desktop-icons", "tubewatch.svg"))
	if err != nil {
		t.Fatalf("icon artwork missing: %v", err)
	}
	if s := string(svg); strings.Contains(s, "href=") || strings.Contains(s, "url(http") || !strings.Contains(s, `aria-label="TubeWatch"`) {
		t.Fatal("tubewatch.svg must be self-contained and labelled")
	}
}
```

`ui/desktop_tubewatch_wiring_test.go`:
```go
package ui

import (
	"regexp"
	"strings"
	"testing"
)

// The loader, the shell routing, the window sizing and the generated main bundle know TubeWatch (Newspaper pattern).
func TestTubeWatchWiring(t *testing.T) {
	t.Parallel()
	loader := readDesktopAssetText(t, "js/desktop/core/module-loader.js")
	if !regexp.MustCompile(`tubewatch: \{\s*styles: appStyles\('/css/desktop-app-tubewatch\.css'\),\s*scripts: \['/js/desktop/apps/tubewatch\.js'\]\s*\}`).MatchString(loader) {
		t.Fatal("module-loader.js must register the tubewatch assets")
	}
	if !strings.Contains(loader, "tubewatch: ['tubewatch']") {
		t.Fatal("module-loader.js must load the tubewatch translation section")
	}
	route := []string{"if (appId === 'tubewatch') {", "window.AuraDesktopModules.loadAppScript('tubewatch')", "window.TubeWatchApp.render(contentEl(id), id,", "readonly: desktopReadonly(), confirmDialog, showContextMenu"}
	for file, markers := range map[string][]string{
		"js/desktop/core/menus-and-routing.js":    route,
		"js/desktop/core/desktop-foundation.js":   {"tubewatch: 'TubeWatchApp'"},
		"js/desktop/core/window-shell-runtime.js": {"tubewatch: { width: 1080, height: 720 }"},
		"js/desktop/bundles/main.bundle.js":       append([]string{"tubewatch: 'TubeWatchApp'", "tubewatch: { width: 1080, height: 720 }"}, route...),
	} {
		source := readDesktopAssetText(t, file)
		for _, marker := range markers {
			if !strings.Contains(source, marker) {
				t.Errorf("%s is missing %q (run npm run build:ui after editing the core files)", file, marker)
			}
		}
	}
}
```

- [ ] **Step 3: Run them to verify that they fail**

```bash
go test ./internal/desktop -run '(?i)TubeWatch' -count=1
go test ./ui -run '(?i)TubeWatchWiring' -count=1
```
Expected: the first fails with `app "tubewatch" not found`. The second fails with `module-loader.js must register the tubewatch assets`.

- [ ] **Step 4: Impact analysis**

```bash
for s in BuiltinApps appGlobalName renderAppContent appWindowSize loadAppAssets loadAppI18nSections; do node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .; done
```
Expected: `BuiltinApps` and `renderAppContent` come out HIGH or CRITICAL. They are the shared catalog and the shell router. Write the warning into the task report with the callers and processes, and keep the edits to the additive lines below. Any `UNKNOWN` for JS symbols must be confirmed by text search, for example `grep -n "appGlobalName(\|appWindowSize(\|renderAppContent(" ui/js/desktop/core/*.js`.

- [ ] **Step 5: Manifest row** in `internal/desktop/types.go`, inserted directly after the `teevee` row (`:827`)

```go
		{ID: "tubewatch", Name: "TubeWatch", Version: "1.0.0", Icon: "tubewatch", Entry: "builtin://tubewatch", Runtime: BuiltinRuntime, Category: "media", Description: "Follow YouTube channels without a Google account: new videos at a glance, optional notifications and summaries.", Permissions: []string{"notifications"}, Metadata: map[string]string{"logo_path": "/img/desktop-icons/tubewatch.svg"}},
```

- [ ] **Step 6: Icon** `ui/img/desktop-icons/tubewatch.svg`

```svg
<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128" role="img" aria-label="TubeWatch">
  <defs>
    <linearGradient id="twbg" x1="14" y1="10" x2="112" y2="118" gradientUnits="userSpaceOnUse">
      <stop stop-color="#ff7a5c"/>
      <stop offset="1" stop-color="#6d1d58"/>
    </linearGradient>
  </defs>
  <rect x="8" y="8" width="112" height="112" rx="27" fill="url(#twbg)"/>
  <rect x="21" y="33" width="86" height="58" rx="12" fill="#1c1230" stroke="#ffd9cf" stroke-width="3"/>
  <path d="M46 98h36" stroke="#ffd9cf" stroke-width="5" stroke-linecap="round"/>
  <circle cx="49" cy="62" r="15" fill="#ff7a5c"/>
  <path d="M44 54.5v15l12.5-7.5z" fill="#ffffff"/>
  <path d="M72 52h24M72 62h19M72 72h24" stroke="#ffd9cf" stroke-width="4" stroke-linecap="round"/>
  <circle cx="99" cy="28" r="10" fill="#ffcb47" stroke="#ffffff" stroke-width="2.5"/>
  <path d="M99 22.5v6l3.5 2.5" fill="none" stroke="#6d1d58" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
```

- [ ] **Step 7: Loader entries** in `ui/js/desktop/core/module-loader.js`

Edit A, old (`:726-729`):
```js
        'newspaper': {
            styles: appStyles('/css/desktop-app-newspaper.css'),
            scripts: ['/js/desktop/apps/newspaper.js']
        },
```
new:
```js
        'newspaper': {
            styles: appStyles('/css/desktop-app-newspaper.css'),
            scripts: ['/js/desktop/apps/newspaper.js']
        },
        tubewatch: {
            styles: appStyles('/css/desktop-app-tubewatch.css'),
            scripts: ['/js/desktop/apps/tubewatch.js']
        },
```
Edit B, old (`:897`): `        'newspaper': ['newspaper'],`, new:
```js
        'newspaper': ['newspaper'],
        tubewatch: ['tubewatch'],
```

- [ ] **Step 8: Global name** in `ui/js/desktop/core/desktop-foundation.js`, old (`:668`) `            'newspaper': 'NewspaperApp',`, new:
```js
            'newspaper': 'NewspaperApp',
            tubewatch: 'TubeWatchApp',
```

- [ ] **Step 9: Render branch** in `ui/js/desktop/core/menus-and-routing.js` (inside `renderAppContent`)

old (`:2033-2034`):
```js
            return window.NewspaperApp.render(contentEl(id), id, Object.assign({}, context || {}, { esc, api, t, iconMarkup, readonly: desktopReadonly(), confirmDialog }));
        }
```
new:
```js
            return window.NewspaperApp.render(contentEl(id), id, Object.assign({}, context || {}, { esc, api, t, iconMarkup, readonly: desktopReadonly(), confirmDialog }));
        }
        if (appId === 'tubewatch') {
            if (!window.TubeWatchApp) {
                window.AuraDesktopModules.loadAppScript('tubewatch').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            return window.TubeWatchApp.render(contentEl(id), id, Object.assign({}, context || {}, { esc, api, t, readonly: desktopReadonly(), confirmDialog, showContextMenu }));
        }
```

- [ ] **Step 10: Window size** in `ui/js/desktop/core/window-shell-runtime.js` (`appWindowSize`), old (`:1343`) `            teevee: { width: 1500, height: 845 },`, new:
```js
            teevee: { width: 1500, height: 845 },
            tubewatch: { width: 1080, height: 720 },
```

- [ ] **Step 11: Regenerate the bundle**

```bash
mkdir -p /c/disposable/tubewatch
git status --short > /c/disposable/tubewatch/status-before-build.txt
npm run build:ui
git status --short | diff /c/disposable/tubewatch/status-before-build.txt -
git diff HEAD -- ui/js/desktop/bundles/main.bundle.js | grep -E '^[-+][^-+]'
```
Expected:
- The `diff` adds only ` M ui/js/desktop/bundles/main.bundle.js`. Any other newly modified file was regenerated from another session's dirty sources: restore it with `git checkout -- <file>`.
- The bundle diff shows only `+` lines: the `tubewatch: 'TubeWatchApp',` entry, the `tubewatch: { width: 1080, height: 720 },` entry and the 7-line render branch.

- [ ] **Step 12: Run the tests**

```bash
gofmt -l internal/desktop/types.go internal/desktop/tubewatch_app_test.go ui/desktop_tubewatch_wiring_test.go
go test ./internal/desktop -run '(?i)(TubeWatch|BuiltinAppsCarryStartMenuCategories|HomeDash)' -count=1 -v 2>&1 | grep -E '^(--- |ok|FAIL)'
go test ./ui -run '(?i)(TubeWatch|StartMenuCategoriesStayInSync|BuiltinAppNamesExistInAllLanguages|DesktopAppsExposeDisposeLifecycle|DesktopAppMaterialsAdoptedByApps|DesktopAppAssetsRegistry|DesktopModuleLoaderUsesBuiltBundlesWithoutEval|HomeDashWiring)' -count=1 -v 2>&1 | grep -E '^(--- |ok|FAIL)'
node scripts/build-ui-bundles.js --check 2>&1 | grep 'desktop/bundles/main.bundle.js'
```
Expected:
- `gofmt` prints nothing.
- `internal/desktop`: 3 PASS lines (TubeWatch, categories, HomeDash).
- `ui`: 11 PASS lines and `ok`. `TestDesktopTubeWatchBrowser` does not exist yet.
- `Checked ui/js/desktop/bundles/main.bundle.js (79 parts)`.

- [ ] **Step 13: Change check and commit**

Run `detect-changes --scope all`. Then commit:
```bash
cd /c/Users/Andi/Documents/repo/AuraGo
paths="internal/desktop/types.go internal/desktop/tubewatch_app_test.go ui/img/desktop-icons/tubewatch.svg ui/js/desktop/core/module-loader.js ui/js/desktop/core/desktop-foundation.js ui/js/desktop/core/menus-and-routing.js ui/js/desktop/core/window-shell-runtime.js ui/js/desktop/bundles/main.bundle.js ui/desktop_tubewatch_wiring_test.go"
old=$(git rev-parse HEAD); export GIT_INDEX_FILE=$(mktemp); git read-tree HEAD
git update-index --add -- $paths; tree=$(git write-tree)
new=$(git commit-tree "$tree" -p "$old" -m "feat(tubewatch): register the desktop app in the media category" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>")
unset GIT_INDEX_FILE; git update-ref refs/heads/main "$new" "$old"; git reset -q -- $paths
```

### Task 4: Browser smoke test with fake API data

**Files:**
- Create: `ui/desktop_tubewatch_browser_test.go` (uses `newSmokeBrowser` from `ui/destructive_flow_browser_test.go:50`)

This is an acceptance smoke over finished code, so there is no failing-first step.

- [ ] **Step 1: Write the test**

```go
package ui

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"
)

const tubeWatchFixtureHTML = `<!doctype html><html lang="en"><meta charset="utf-8"><link rel="stylesheet" href="/css/desktop-app-tubewatch.css"><style>html,body{margin:0;height:100%}#host{height:100%}</style><body class="desktop-body" data-theme="standard"><div id="host"></div><script>window.errors=[];window.opened=[];addEventListener('error',e=>{if(e.error)errors.push(String(e.error.stack||e.message))});addEventListener('unhandledrejection',e=>errors.push(String(e.reason&&e.reason.stack||e.reason)));window.open=(url,target,features)=>{opened.push([url,target,features].join(' '));return null};</script><script src="/js/desktop/apps/tubewatch.js"></script><script>(async()=>{const labels=await(await fetch('/lang/desktop/en.json')).json();const api=async(path,opts)=>{const r=await fetch(path,opts);const body=(r.headers.get('content-type')||'').includes('application/json')?await r.json():{};if(!r.ok){const err=new Error('HTTP '+r.status);err.body=body;err.status=r.status;throw err}return body};TubeWatchApp.render(document.getElementById('host'),'test',{t:k=>labels[k]||k,api,confirmDialog:async()=>true,readonly:false})})();</script></html>`

func writeTubeWatchJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(v)
}

// One journey with fake API data: the list renders escaped titles and the error mark, a row click opens the channel
// page, the summary expands inline with a timestamp link and marks the video seen without opening the channel, and a
// read-only policy event disables the add button.
func TestDesktopTubeWatchBrowser(t *testing.T) {
	browser := newSmokeBrowser(t)
	const chA, chB = "UCaaaaaaaaaaaaaaaaaaaaaa", "UCbbbbbbbbbbbbbbbbbbbbbb"
	var mu sync.Mutex
	seen := map[string]int{}
	state := map[string]any{
		"channels": []map[string]any{
			{"id": chA, "title": "Channel A", "mode": "list", "status": "ok", "has_avatar": false, "unseen": 0},
			{"id": chB, "title": "Channel B", "mode": "summarize", "status": "error", "last_error": "not_found", "failures": 3, "has_avatar": false, "unseen": 1},
		},
		"settings":     map[string]any{"poll_minutes": 30, "summary_language": "en", "summary_length": "medium", "model": "main", "delivery_channel": "", "stt_fallback": false, "stt_max_minutes": 60, "daily_cap": 20},
		"capabilities": map[string]any{"ytdlp": false, "yepapi": false, "stt": false, "helper_llm": false, "delivery_channels": []string{}, "email_accounts": []any{}},
		"counts":       map[string]any{"new": 1, "all": 2},
		"read_only":    false,
	}
	page := map[string]any{"videos": []map[string]any{
		{"id": "aaaaaaaaaaa", "channel_id": chA, "channel_title": "Channel A", "title": `<img src=x onerror="window.pwned=1">Launch day`, "published_at": time.Now().Add(-2 * time.Hour).UTC().Format(time.RFC3339), "seen": true},
		{"id": "bbbbbbbbbbb", "channel_id": chB, "channel_title": "Channel B", "title": "Deep dive", "published_at": time.Now().Add(-5 * time.Hour).UTC().Format(time.RFC3339), "seen": false,
			"summary": map[string]any{"tldr": "A short recap.", "points": []map[string]any{{"text": "Intro", "seconds": 75}, {"text": "No time"}}, "language": "en", "source": "captions", "model": "main"},
			"job":     map[string]any{"video_id": "bbbbbbbbbbb", "state": "done", "attempts": 1}},
	}}
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.Dir(".")))
	mux.HandleFunc("/api/desktop/tubewatch/", func(w http.ResponseWriter, r *http.Request) {
		path := strings.TrimPrefix(r.URL.Path, "/api/desktop/tubewatch/")
		w.Header().Set("Cache-Control", "no-store")
		switch {
		case r.Method == http.MethodGet && path == "state":
			writeTubeWatchJSON(w, state)
		case r.Method == http.MethodGet && path == "videos":
			writeTubeWatchJSON(w, page)
		case r.Method == http.MethodPost && strings.HasPrefix(path, "videos/") && strings.HasSuffix(path, "/seen"):
			mu.Lock()
			seen[strings.TrimSuffix(strings.TrimPrefix(path, "videos/"), "/seen")]++
			mu.Unlock()
			w.WriteHeader(http.StatusNoContent)
		default:
			http.NotFound(w, r) // thumbnails and avatars fall back to their placeholders
		}
	})
	mux.HandleFunc("/tubewatch-fixture", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprint(w, tubeWatchFixtureHTML)
	})
	srv := httptest.NewServer(mux)
	defer srv.Close()
	p := browser.MustPage(srv.URL + "/tubewatch-fixture").Timeout(60 * time.Second)
	defer p.Close()
	p.MustSetViewport(1280, 800, 1, false)
	p.MustWait(`()=>document.querySelectorAll('.tw-row').length===2`)
	if got := p.MustEval(`()=>document.querySelector('[data-filter=new] .tw-count').textContent.trim()`).String(); got != "1" {
		t.Fatalf("new count = %q, want 1", got)
	}
	if !p.MustEval(`()=>document.querySelector('.tw-row[data-video=aaaaaaaaaaa] .tw-vtitle').textContent.includes('<img') && window.pwned===undefined`).Bool() {
		t.Fatal("video titles must render as escaped text")
	}
	if !p.MustEval(`id=>!!document.querySelector('.tw-nav-item[data-id="'+id+'"] .tw-err')`, chB).Bool() {
		t.Fatal("a channel in the error state must show the warning mark")
	}
	p.MustElement(`.tw-row[data-video="aaaaaaaaaaa"] .tw-vtitle`).MustClick()
	p.MustWait(`()=>opened.length===1`)
	if got := p.MustEval(`()=>opened[0]`).String(); got != "https://www.youtube.com/channel/"+chA+" _blank noopener,noreferrer" {
		t.Fatalf("row click opened %q", got)
	}
	p.MustElement(`[data-act=summary][data-id="bbbbbbbbbbb"]`).MustClick()
	p.MustElement(`.tw-sum a[href="https://www.youtube.com/watch?v=bbbbbbbbbbb&t=75s"]`)
	if text := p.MustElement(".tw-sum").MustText(); !strings.Contains(text, "A short recap.") || !strings.Contains(text, "No time") {
		t.Fatalf("summary text = %q", text)
	}
	if n := p.MustEval(`()=>opened.length`).Int(); n != 1 {
		t.Fatalf("expanding a summary must not open a page (opened %d)", n)
	}
	p.MustWait(`()=>document.querySelector('[data-filter=new] .tw-count').textContent.trim()==='0'`)
	marked := 0
	for i := 0; i < 50 && marked == 0; i++ {
		mu.Lock()
		marked = seen["bbbbbbbbbbb"]
		mu.Unlock()
		if marked == 0 {
			time.Sleep(100 * time.Millisecond)
		}
	}
	if marked != 1 {
		t.Fatalf("expanding the summary sent %d seen requests, want 1", marked)
	}
	p.MustEval(`()=>document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly:true}}))`)
	p.MustWait(`()=>document.querySelector('[data-act=add]').disabled && document.querySelector('[data-act=check]').disabled`)
	if errs := p.MustEval(`()=>errors`).Arr(); len(errs) != 0 {
		t.Fatalf("page errors: %v", errs)
	}
}
```

- [ ] **Step 2: Run it once**

```bash
AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run 'TestDesktopTubeWatchBrowser' -count=1 -timeout 5m -v 2>&1 | grep -E '^(--- |ok|FAIL)'
```
Expected: `--- PASS: TestDesktopTubeWatchBrowser` and `ok  	aurago/ui`. Run it once only, with no screenshot rounds. Without the opt-in variable the test skips.

- [ ] **Step 3: Change check and commit**

Run `detect-changes --scope all`. Then commit:
```bash
cd /c/Users/Andi/Documents/repo/AuraGo
paths="ui/desktop_tubewatch_browser_test.go"
old=$(git rev-parse HEAD); export GIT_INDEX_FILE=$(mktemp); git read-tree HEAD
git update-index --add -- $paths; tree=$(git write-tree)
new=$(git commit-tree "$tree" -p "$old" -m "test(tubewatch): desktop browser smoke with fake API data" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>")
unset GIT_INDEX_FILE; git update-ref refs/heads/main "$new" "$old"; git reset -q -- $paths
```

### Task 5: Final verification

**Files:** none. If this task produces a fix, commit only the fixed paths with the same recipe.

- [ ] **Step 1: One combined run**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo
go test ./internal/desktop -count=1
go test ./ui -run '(?i)(TubeWatch|Translations_|DesktopDynamicI18n|DesktopUsedI18n|StaticI18nKeys|BuiltinAppNames|StartMenuCategoriesStayInSync|DesktopAppsExposeDisposeLifecycle|DesktopAppMaterials|ShippedWebAssetsLoadNothingExternal|FirstPartyJSFilesStayBelowLineBudget|AvoidsCookieConsentClassPrefix|JS_NoLiteralTranslationFallbacks|JS_HardcodedUIToasts|DesktopAppAssetsRegistry|DesktopModuleLoaderUsesBuiltBundles|HomeDashWiring)' -count=1 -v 2>&1 | grep -cE '^--- PASS'
go test ./ui -run '(?i)(TubeWatch|Translations_|DesktopDynamicI18n|DesktopUsedI18n|StaticI18nKeys|BuiltinAppNames|StartMenuCategoriesStayInSync|DesktopAppsExposeDisposeLifecycle|DesktopAppMaterials|ShippedWebAssetsLoadNothingExternal|FirstPartyJSFilesStayBelowLineBudget|AvoidsCookieConsentClassPrefix|JS_NoLiteralTranslationFallbacks|JS_HardcodedUIToasts|DesktopAppAssetsRegistry|DesktopModuleLoaderUsesBuiltBundles|HomeDashWiring)' -count=1 2>&1 | tail -1
node scripts/build-ui-bundles.js --check 2>&1 | grep 'desktop/bundles/main.bundle.js'
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope compare --base-ref "main~4" --repo .
```
Expected:
- `internal/desktop` ends with `ok`.
- The PASS count is at least 25; the browser test skips without opt-in.
- The last `ui` line starts with `ok  	aurago/ui`.
- The bundle line reads `Checked ...main.bundle.js (79 parts)`.
- The compare covers only this plan's 4 commits: registration and UI files, with no backend symbols.

- [ ] **Step 2: Report**

The report lists the 4 commit hashes, the impact warnings recorded in Task 3 (`BuiltinApps` and `renderAppContent` risk), the PASS counts, and a note that live acceptance with real channels belongs to Plan D. The `ui/js/desktop/apps/AGENTS.md` TubeWatch section is a docs-agent follow-up once another session's uncommitted edits to that file have landed.
