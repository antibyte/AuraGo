# Synth Studio SID Studio — Plan 6: Arrange, Docs, Acceptance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Send SID music to Arrange as a `sid` clip from the editor and the Player, add the Demos menu and the Tracker Player hand-off, document SID Studio, audit its strings in 16 languages and run the final acceptance.

**Architecture:** The project model learns the clip kind `sid` (`{kind, song, subtune, start, end, frames}`, times in ms). `SynthStudioSidHost` gets the same clip cache as the Tracker host (`clipKey`, `arrangeRequest`, `clips` with `KEEP_UNUSED = 4` and the window id as owner). `synth-studio.js` dispatches sid clips through `CLIP_KINDS`. A new view module, `synth-studio-sid-arrange.js`, adds the toolbar actions `demos`, `send-arrange` and `pl-send-arrange` to the SID panel. The Tracker Player hands PSID/RSID files to the SID Player through a DOM event.

**Tech Stack:** Vanilla-JS UMD modules, the plan 2a render Worker (`sidplay`, `goat`, `goatexport`), Node test scripts, Go/rod browser test, Markdown docs.

**Binding inputs:** plan 0 (`plans/2026-12-05-synth-studio-sid-plan-0-overview.md`) and the spec. Plan 0 wins where more specific.

---

## File map

Created by this plan:
- `ui/js/desktop/apps/synth-studio-sid-arrange.js` (new in plan 6): the Demos menu and Send to Arrange for the editor and the Player (`SynthStudioSidArrange`). It also holds the DOM-free payload builders that the Node tests call.
- `C:\disposable\sid-studio\p6\i18n.json`, `C:\disposable\sid-studio\p6\merge-i18n.mjs`: scratch translation input and merge script. They are never committed.

Modified by this plan:
- `ui/lang/desktop/{cs,da,de,el,en,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json`: 15 `synthStudio.sd_arr_*`, `sd_demo_*` and `sd_handoff_*` keys.
- `ui/js/desktop/apps/synth-studio-model.js:303-329`: the clip kind `sid` in `AUDIO_CLIP_KINDS` and `normalizedAudio`.
- `scripts/test-synth-studio-audio-clips.mjs:75-78`: the unknown-kind case moves from `'sid'` to `'uade'`, plus a new sid block.
- `ui/js/desktop/apps/synth-studio-sid-host.js` (plan 2a file): `clipKey`, `arrangeRequest`, `clipSongBytes` and `createClips`, plus three members of the exported object.
- `ui/js/desktop/apps/synth-studio.js:371-455, 1425` (plan 2b moves these lines): `sdHost`, `CLIP_KINDS.sid`, `sdRelease`, kind-aware `sendToArrange` and `renderAudioClip`, `sdTime`, and the hand-off listener.
- `ui/js/desktop/apps/synth-studio-sid.js` (plan 2b file): one line that creates the Arrange module after the Player module.
- `scripts/build-ui-bundles.js`: not edited. Plan 2b already lists the arrange placeholder between `-player.js` and the panel (controller decision).
- `ui/css/desktop-app-synth-studio-sid.css` (plan 2b file): the `/* ---- plan 6: menus ---- */` section.
- `ui/js/desktop/bundles/synth-studio-sid.bundle.js` and `ui/js/desktop/bundles/synth-studio-tracker.bundle.js`: regenerated.
- `ui/js/desktop/apps/synth-studio-tracker-player.js:247`: the PSID/RSID hand-off in `open()`.
- `scripts/test-synth-studio-sid.mjs` (plan 1 file): section `p6Arrange`.
- `ui/desktop_synth_studio_browser_test.go` (SID section from plan 2b): the plan 6 block before `// ---- SID end ----`.
- `documentation/synth-studio.md`, `documentation/manuals/en/36-synth-studio.md`, `documentation/manuals/de/36-synth-studio.md`: SID Studio sections, eight modes, `Alt+1`–`Alt+8`.
- `ui/js/desktop/apps/AGENTS.md:821, after 830` and `scripts/AGENTS.md:after 121`: SID entries.

Preconditions (check before Task 1; if one fails, stop and report):
- Plans 1, 2a, 2b, 3, 4 and 5 have landed on `main`. These files exist:
  - `scripts/test-synth-studio-sid.mjs`;
  - `ui/js/desktop/apps/synth-studio-sid.js`;
  - `ui/js/desktop/apps/synth-studio-sid-host.js`;
  - `ui/js/desktop/apps/synth-studio-sid-player.js`;
  - `ui/js/desktop/apps/sid-demos/demos.json`;
  - `ui/js/vendor/sid/hvsc/index.json`;
  - `ui/js/vendor/sid/sidplay.wasm`.
  - Check them with `Set-Location C:\Users\Andi\Documents\repo\AuraGo; 'scripts/test-synth-studio-sid.mjs','ui/js/desktop/apps/synth-studio-sid.js','ui/js/desktop/apps/synth-studio-sid-host.js','ui/js/desktop/apps/synth-studio-sid-player.js','ui/js/desktop/apps/sid-demos/demos.json','ui/js/vendor/sid/hvsc/index.json','ui/js/vendor/sid/sidplay.wasm' | ForEach-Object { "$_ $(Test-Path $_)" }`. Every line must end in `True`.
- `npm run test:synth-studio` passes before you start. It ends with `synth-studio-sid: all checks passed`.

---

### Task 1: Plan 6 strings in all 16 languages and the `p6Arrange` section

**Files:**
- Create (scratch, not committed): `C:\disposable\sid-studio\p6\i18n.json`, `C:\disposable\sid-studio\p6\merge-i18n.mjs`
- Modify: `ui/lang/desktop/{cs,da,de,el,en,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json`. Each key goes after the last existing `"synthStudio.` line.
- Modify: `scripts/test-synth-studio-sid.mjs`. Insert the p6 block directly above `async function main()`, and add one call in `main()`.
- Test: `scripts/test-synth-studio-sid.mjs`

All keys go under `synthStudio.` (new in plan 6; plan 0 names only the prefixes `sd_arr_*`, `sd_demo_*`, `sd_handoff_*`):

| Key | English | German |
|---|---|---|
| `sd_demo_menu` | Demos | Demos |
| `sd_demo_failed` | The demo songs could not be loaded. | Die Demo-Songs konnten nicht geladen werden. |
| `sd_demo_loaded` | Demo loaded: {title} | Demo geladen: {title} |
| `sd_arr_send` | Send to Arrange | An Arrange senden |
| `sd_arr_rendering` | Rendering the SID clip… | SID-Clip wird berechnet… |
| `sd_arr_failed` | The SID clip could not be rendered. | Der SID-Clip konnte nicht berechnet werden. |
| `sd_arr_empty` | The rendered audio is silent; nothing was sent. | Das berechnete Audio ist stumm; es wurde nichts gesendet. |
| `sd_arr_too_large` | The SID file is larger than 128 KiB and cannot be sent to Arrange. | Die SID-Datei ist größer als 128 KiB und kann nicht an Arrange gesendet werden. |
| `sd_arr_not_sid` | Only PSID and RSID files can be sent to Arrange. | Nur PSID- und RSID-Dateien können an Arrange gesendet werden. |
| `sd_arr_no_song` | There is no song to send. | Es gibt keinen Song zum Senden. |
| `sd_arr_sent` | Sent to Arrange. | An Arrange gesendet. |
| `sd_arr_edit` | Open in SID Studio | In SID Studio öffnen |
| `sd_arr_subtune` | Subtune {n} | Subtune {n} |
| `sd_handoff_title` | Open in SID Studio | In SID Studio öffnen |
| `sd_handoff_text` | This is a C64 SID file. Open it in the SID Studio Player? | Das ist eine C64-SID-Datei. Im Player von SID Studio öffnen? |

- [ ] **Step 1: Write the failing test**

In `scripts/test-synth-studio-sid.mjs`, insert this block directly above the line `async function main() {`. The `import` declarations are legal anywhere at module top level, and the `p6` names cannot clash with earlier sections.

```js
// ---- p6Arrange: plan 6 (Arrange clips, Demos, Tracker hand-off, i18n audit) ----
import p6assert from 'node:assert/strict';
import p6fs from 'node:fs';
import p6path from 'node:path';
import { fileURLToPath as p6FileURLToPath } from 'node:url';

const P6_ROOT = p6path.resolve(p6path.dirname(p6FileURLToPath(import.meta.url)), '..');
const P6_LANGS = ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh'];
const P6_KEYS = ['sd_demo_menu', 'sd_demo_failed', 'sd_demo_loaded', 'sd_arr_send', 'sd_arr_rendering', 'sd_arr_failed',
  'sd_arr_empty', 'sd_arr_too_large', 'sd_arr_not_sid', 'sd_arr_no_song', 'sd_arr_sent', 'sd_arr_edit', 'sd_arr_subtune',
  'sd_handoff_title', 'sd_handoff_text'];

function p6Text(rel) { return p6fs.readFileSync(p6path.join(P6_ROOT, rel), 'utf8').replace(/\r\n/g, '\n'); }
function p6Bytes(rel) { return new Uint8Array(p6fs.readFileSync(p6path.join(P6_ROOT, rel))); }
// UMD loader: the file sees `module`, so it exports instead of touching globals.
function p6Load(rel) {
  const module = { exports: {} };
  new Function('module', 'exports', p6Text(rel))(module, module.exports);
  return module.exports;
}
// Temporarily replaces globals (Worker, AudioBuffer, fetch); returns the restore function.
function p6Swap(values) {
  const saved = Object.keys(values).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  for (const [k, v] of Object.entries(values)) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  return () => { for (const [k, d] of saved) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } };
}

// The 15 plan 6 strings exist in all 16 languages and keep their placeholders.
function p6Keys() {
  const en = JSON.parse(p6Text('ui/lang/desktop/en.json'));
  for (const lang of P6_LANGS) {
    const t = JSON.parse(p6Text('ui/lang/desktop/' + lang + '.json'));
    for (const k of P6_KEYS) {
      const v = t['synthStudio.' + k];
      p6assert.ok(typeof v === 'string' && v.trim() !== '', lang + ' has synthStudio.' + k);
      for (const ph of (en['synthStudio.' + k] || '').match(/\{[a-z]+\}/g) || []) p6assert.ok(v.includes(ph), lang + ' synthStudio.' + k + ' keeps ' + ph);
    }
  }
  p6assert.equal(en['synthStudio.sd_arr_subtune'], 'Subtune {n}');
  p6assert.equal(en['synthStudio.sd_demo_loaded'], 'Demo loaded: {title}');
}

async function p6Arrange() {
  p6Keys();
}
```

In `main()`, add `await p6Arrange();` as the last section call, directly above the line `console.log('synth-studio-sid: all checks passed')`.

- [ ] **Step 2: Run it and see it fail**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs`
Expected: exit code 1. The earlier sections pass, then you see `AssertionError [ERR_ASSERTION]: cs has synthStudio.sd_demo_menu`.

- [ ] **Step 3: Implement**

First check that the 16 language files are clean. Plan 0 notes that another session had uncommitted changes in them.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- ui/lang/desktop; if ($LASTEXITCODE -ne 0) { 'DIRTY: stop and report' } else { 'clean' }`
Expected: `clean`. If you see `DIRTY: stop and report`, do not edit. Report to the controller and wait.

Create `C:\disposable\sid-studio\p6\i18n.json`:

```json
{
"cs": {
  "sd_demo_menu": "Ukázky",
  "sd_demo_failed": "Ukázkové skladby se nepodařilo načíst.",
  "sd_demo_loaded": "Načtena ukázka: {title}",
  "sd_arr_send": "Odeslat do Arrange",
  "sd_arr_rendering": "Renderuji klip SID…",
  "sd_arr_failed": "Klip SID se nepodařilo vyrenderovat.",
  "sd_arr_empty": "Vyrenderovaný zvuk je tichý; nic nebylo odesláno.",
  "sd_arr_too_large": "Soubor SID je větší než 128 KiB a nelze jej odeslat do Arrange.",
  "sd_arr_not_sid": "Do Arrange lze odeslat pouze soubory PSID a RSID.",
  "sd_arr_no_song": "Není k dispozici žádná skladba k odeslání.",
  "sd_arr_sent": "Odesláno do Arrange.",
  "sd_arr_edit": "Otevřít v SID Studiu",
  "sd_arr_subtune": "Podskladba {n}",
  "sd_handoff_title": "Otevřít v SID Studiu",
  "sd_handoff_text": "Toto je soubor SID pro C64. Otevřít jej v přehrávači SID Studia?"
},
"da": {
  "sd_demo_menu": "Demoer",
  "sd_demo_failed": "Demosangene kunne ikke indlæses.",
  "sd_demo_loaded": "Demo indlæst: {title}",
  "sd_arr_send": "Send til Arrange",
  "sd_arr_rendering": "Renderer SID-klippet…",
  "sd_arr_failed": "SID-klippet kunne ikke renderes.",
  "sd_arr_empty": "Den renderede lyd er stum; intet blev sendt.",
  "sd_arr_too_large": "SID-filen er større end 128 KiB og kan ikke sendes til Arrange.",
  "sd_arr_not_sid": "Kun PSID- og RSID-filer kan sendes til Arrange.",
  "sd_arr_no_song": "Der er ingen sang at sende.",
  "sd_arr_sent": "Sendt til Arrange.",
  "sd_arr_edit": "Åbn i SID Studio",
  "sd_arr_subtune": "Undersang {n}",
  "sd_handoff_title": "Åbn i SID Studio",
  "sd_handoff_text": "Dette er en C64-SID-fil. Vil du åbne den i SID Studio-afspilleren?"
},
"de": {
  "sd_demo_menu": "Demos",
  "sd_demo_failed": "Die Demo-Songs konnten nicht geladen werden.",
  "sd_demo_loaded": "Demo geladen: {title}",
  "sd_arr_send": "An Arrange senden",
  "sd_arr_rendering": "SID-Clip wird berechnet…",
  "sd_arr_failed": "Der SID-Clip konnte nicht berechnet werden.",
  "sd_arr_empty": "Das berechnete Audio ist stumm; es wurde nichts gesendet.",
  "sd_arr_too_large": "Die SID-Datei ist größer als 128 KiB und kann nicht an Arrange gesendet werden.",
  "sd_arr_not_sid": "Nur PSID- und RSID-Dateien können an Arrange gesendet werden.",
  "sd_arr_no_song": "Es gibt keinen Song zum Senden.",
  "sd_arr_sent": "An Arrange gesendet.",
  "sd_arr_edit": "In SID Studio öffnen",
  "sd_arr_subtune": "Subtune {n}",
  "sd_handoff_title": "In SID Studio öffnen",
  "sd_handoff_text": "Das ist eine C64-SID-Datei. Im Player von SID Studio öffnen?"
},
"el": {
  "sd_demo_menu": "Demo",
  "sd_demo_failed": "Δεν ήταν δυνατή η φόρτωση των demo τραγουδιών.",
  "sd_demo_loaded": "Φορτώθηκε το demo: {title}",
  "sd_arr_send": "Αποστολή στο Arrange",
  "sd_arr_rendering": "Απόδοση του clip SID…",
  "sd_arr_failed": "Δεν ήταν δυνατή η απόδοση του clip SID.",
  "sd_arr_empty": "Ο ήχος που προέκυψε είναι σιωπηλός· δεν στάλθηκε τίποτα.",
  "sd_arr_too_large": "Το αρχείο SID είναι μεγαλύτερο από 128 KiB και δεν μπορεί να σταλεί στο Arrange.",
  "sd_arr_not_sid": "Μόνο αρχεία PSID και RSID μπορούν να σταλούν στο Arrange.",
  "sd_arr_no_song": "Δεν υπάρχει τραγούδι για αποστολή.",
  "sd_arr_sent": "Στάλθηκε στο Arrange.",
  "sd_arr_edit": "Άνοιγμα στο SID Studio",
  "sd_arr_subtune": "Υποκομμάτι {n}",
  "sd_handoff_title": "Άνοιγμα στο SID Studio",
  "sd_handoff_text": "Αυτό είναι αρχείο SID του C64. Να ανοίξει στο Player του SID Studio;"
},
"en": {
  "sd_demo_menu": "Demos",
  "sd_demo_failed": "The demo songs could not be loaded.",
  "sd_demo_loaded": "Demo loaded: {title}",
  "sd_arr_send": "Send to Arrange",
  "sd_arr_rendering": "Rendering the SID clip…",
  "sd_arr_failed": "The SID clip could not be rendered.",
  "sd_arr_empty": "The rendered audio is silent; nothing was sent.",
  "sd_arr_too_large": "The SID file is larger than 128 KiB and cannot be sent to Arrange.",
  "sd_arr_not_sid": "Only PSID and RSID files can be sent to Arrange.",
  "sd_arr_no_song": "There is no song to send.",
  "sd_arr_sent": "Sent to Arrange.",
  "sd_arr_edit": "Open in SID Studio",
  "sd_arr_subtune": "Subtune {n}",
  "sd_handoff_title": "Open in SID Studio",
  "sd_handoff_text": "This is a C64 SID file. Open it in the SID Studio Player?"
},
"es": {
  "sd_demo_menu": "Demos",
  "sd_demo_failed": "No se pudieron cargar las canciones de demostración.",
  "sd_demo_loaded": "Demo cargada: {title}",
  "sd_arr_send": "Enviar a Arrange",
  "sd_arr_rendering": "Renderizando el clip SID…",
  "sd_arr_failed": "No se pudo renderizar el clip SID.",
  "sd_arr_empty": "El audio renderizado está en silencio; no se envió nada.",
  "sd_arr_too_large": "El archivo SID supera 128 KiB y no se puede enviar a Arrange.",
  "sd_arr_not_sid": "Solo se pueden enviar a Arrange archivos PSID y RSID.",
  "sd_arr_no_song": "No hay ninguna canción que enviar.",
  "sd_arr_sent": "Enviado a Arrange.",
  "sd_arr_edit": "Abrir en SID Studio",
  "sd_arr_subtune": "Subcanción {n}",
  "sd_handoff_title": "Abrir en SID Studio",
  "sd_handoff_text": "Es un archivo SID de C64. ¿Abrirlo en el reproductor de SID Studio?"
},
"fr": {
  "sd_demo_menu": "Démos",
  "sd_demo_failed": "Impossible de charger les morceaux de démo.",
  "sd_demo_loaded": "Démo chargée : {title}",
  "sd_arr_send": "Envoyer vers Arrange",
  "sd_arr_rendering": "Rendu du clip SID…",
  "sd_arr_failed": "Impossible de faire le rendu du clip SID.",
  "sd_arr_empty": "L'audio rendu est silencieux ; rien n'a été envoyé.",
  "sd_arr_too_large": "Le fichier SID dépasse 128 KiB et ne peut pas être envoyé vers Arrange.",
  "sd_arr_not_sid": "Seuls les fichiers PSID et RSID peuvent être envoyés vers Arrange.",
  "sd_arr_no_song": "Aucun morceau à envoyer.",
  "sd_arr_sent": "Envoyé vers Arrange.",
  "sd_arr_edit": "Ouvrir dans SID Studio",
  "sd_arr_subtune": "Sous-morceau {n}",
  "sd_handoff_title": "Ouvrir dans SID Studio",
  "sd_handoff_text": "Il s'agit d'un fichier SID pour C64. L'ouvrir dans le lecteur de SID Studio ?"
},
"hi": {
  "sd_demo_menu": "डेमो",
  "sd_demo_failed": "डेमो गाने लोड नहीं हो सके।",
  "sd_demo_loaded": "डेमो लोड हुआ: {title}",
  "sd_arr_send": "Arrange को भेजें",
  "sd_arr_rendering": "SID क्लिप रेंडर हो रही है…",
  "sd_arr_failed": "SID क्लिप रेंडर नहीं हो सकी।",
  "sd_arr_empty": "रेंडर किया गया ऑडियो मौन है; कुछ नहीं भेजा गया।",
  "sd_arr_too_large": "SID फ़ाइल 128 KiB से बड़ी है और Arrange को नहीं भेजी जा सकती।",
  "sd_arr_not_sid": "केवल PSID और RSID फ़ाइलें Arrange को भेजी जा सकती हैं।",
  "sd_arr_no_song": "भेजने के लिए कोई गाना नहीं है।",
  "sd_arr_sent": "Arrange को भेज दिया गया।",
  "sd_arr_edit": "SID Studio में खोलें",
  "sd_arr_subtune": "सबट्यून {n}",
  "sd_handoff_title": "SID Studio में खोलें",
  "sd_handoff_text": "यह एक C64 SID फ़ाइल है। क्या इसे SID Studio प्लेयर में खोलें?"
},
"it": {
  "sd_demo_menu": "Demo",
  "sd_demo_failed": "Impossibile caricare i brani demo.",
  "sd_demo_loaded": "Demo caricata: {title}",
  "sd_arr_send": "Invia ad Arrange",
  "sd_arr_rendering": "Rendering della clip SID…",
  "sd_arr_failed": "Impossibile eseguire il rendering della clip SID.",
  "sd_arr_empty": "L'audio renderizzato è silenzioso; non è stato inviato nulla.",
  "sd_arr_too_large": "Il file SID supera 128 KiB e non può essere inviato ad Arrange.",
  "sd_arr_not_sid": "Solo i file PSID e RSID possono essere inviati ad Arrange.",
  "sd_arr_no_song": "Non c'è nessun brano da inviare.",
  "sd_arr_sent": "Inviato ad Arrange.",
  "sd_arr_edit": "Apri in SID Studio",
  "sd_arr_subtune": "Sottobrano {n}",
  "sd_handoff_title": "Apri in SID Studio",
  "sd_handoff_text": "Questo è un file SID per C64. Aprirlo nel player di SID Studio?"
},
"ja": {
  "sd_demo_menu": "デモ",
  "sd_demo_failed": "デモ曲を読み込めませんでした。",
  "sd_demo_loaded": "デモを読み込みました：{title}",
  "sd_arr_send": "Arrangeに送信",
  "sd_arr_rendering": "SIDクリップをレンダリング中…",
  "sd_arr_failed": "SIDクリップをレンダリングできませんでした。",
  "sd_arr_empty": "レンダリングした音声が無音のため、何も送信されませんでした。",
  "sd_arr_too_large": "SIDファイルが128 KiBを超えているため、Arrangeに送信できません。",
  "sd_arr_not_sid": "Arrangeに送信できるのはPSIDとRSIDファイルだけです。",
  "sd_arr_no_song": "送信する曲がありません。",
  "sd_arr_sent": "Arrangeに送信しました。",
  "sd_arr_edit": "SID Studioで開く",
  "sd_arr_subtune": "サブチューン {n}",
  "sd_handoff_title": "SID Studioで開く",
  "sd_handoff_text": "これはC64のSIDファイルです。SID Studioのプレーヤーで開きますか？"
},
"nl": {
  "sd_demo_menu": "Demo's",
  "sd_demo_failed": "De demonummers konden niet worden geladen.",
  "sd_demo_loaded": "Demo geladen: {title}",
  "sd_arr_send": "Naar Arrange sturen",
  "sd_arr_rendering": "SID-clip wordt gerenderd…",
  "sd_arr_failed": "De SID-clip kon niet worden gerenderd.",
  "sd_arr_empty": "De gerenderde audio is stil; er is niets verzonden.",
  "sd_arr_too_large": "Het SID-bestand is groter dan 128 KiB en kan niet naar Arrange worden gestuurd.",
  "sd_arr_not_sid": "Alleen PSID- en RSID-bestanden kunnen naar Arrange worden gestuurd.",
  "sd_arr_no_song": "Er is geen nummer om te sturen.",
  "sd_arr_sent": "Naar Arrange gestuurd.",
  "sd_arr_edit": "Openen in SID Studio",
  "sd_arr_subtune": "Subnummer {n}",
  "sd_handoff_title": "Openen in SID Studio",
  "sd_handoff_text": "Dit is een C64-SID-bestand. Openen in de speler van SID Studio?"
},
"no": {
  "sd_demo_menu": "Demoer",
  "sd_demo_failed": "Demosangene kunne ikke lastes.",
  "sd_demo_loaded": "Demo lastet: {title}",
  "sd_arr_send": "Send til Arrange",
  "sd_arr_rendering": "Renderer SID-klippet…",
  "sd_arr_failed": "SID-klippet kunne ikke renderes.",
  "sd_arr_empty": "Den renderte lyden er stum; ingenting ble sendt.",
  "sd_arr_too_large": "SID-filen er større enn 128 KiB og kan ikke sendes til Arrange.",
  "sd_arr_not_sid": "Bare PSID- og RSID-filer kan sendes til Arrange.",
  "sd_arr_no_song": "Det finnes ingen sang å sende.",
  "sd_arr_sent": "Sendt til Arrange.",
  "sd_arr_edit": "Åpne i SID Studio",
  "sd_arr_subtune": "Undersang {n}",
  "sd_handoff_title": "Åpne i SID Studio",
  "sd_handoff_text": "Dette er en C64-SID-fil. Vil du åpne den i SID Studio-spilleren?"
},
"pl": {
  "sd_demo_menu": "Dema",
  "sd_demo_failed": "Nie udało się załadować utworów demo.",
  "sd_demo_loaded": "Załadowano demo: {title}",
  "sd_arr_send": "Wyślij do Arrange",
  "sd_arr_rendering": "Renderowanie klipu SID…",
  "sd_arr_failed": "Nie udało się wyrenderować klipu SID.",
  "sd_arr_empty": "Wyrenderowany dźwięk jest cichy; nic nie wysłano.",
  "sd_arr_too_large": "Plik SID jest większy niż 128 KiB i nie można go wysłać do Arrange.",
  "sd_arr_not_sid": "Do Arrange można wysyłać tylko pliki PSID i RSID.",
  "sd_arr_no_song": "Brak utworu do wysłania.",
  "sd_arr_sent": "Wysłano do Arrange.",
  "sd_arr_edit": "Otwórz w SID Studio",
  "sd_arr_subtune": "Podutwór {n}",
  "sd_handoff_title": "Otwórz w SID Studio",
  "sd_handoff_text": "To jest plik SID dla C64. Otworzyć go w odtwarzaczu SID Studio?"
},
"pt": {
  "sd_demo_menu": "Demos",
  "sd_demo_failed": "Não foi possível carregar as músicas de demonstração.",
  "sd_demo_loaded": "Demo carregada: {title}",
  "sd_arr_send": "Enviar para o Arrange",
  "sd_arr_rendering": "Renderizando o clipe SID…",
  "sd_arr_failed": "Não foi possível renderizar o clipe SID.",
  "sd_arr_empty": "O áudio renderizado está silencioso; nada foi enviado.",
  "sd_arr_too_large": "O arquivo SID é maior que 128 KiB e não pode ser enviado ao Arrange.",
  "sd_arr_not_sid": "Somente arquivos PSID e RSID podem ser enviados ao Arrange.",
  "sd_arr_no_song": "Não há nenhuma música para enviar.",
  "sd_arr_sent": "Enviado ao Arrange.",
  "sd_arr_edit": "Abrir no SID Studio",
  "sd_arr_subtune": "Subfaixa {n}",
  "sd_handoff_title": "Abrir no SID Studio",
  "sd_handoff_text": "Este é um arquivo SID do C64. Abrir no player do SID Studio?"
},
"sv": {
  "sd_demo_menu": "Demor",
  "sd_demo_failed": "Demolåtarna kunde inte laddas.",
  "sd_demo_loaded": "Demo laddad: {title}",
  "sd_arr_send": "Skicka till Arrange",
  "sd_arr_rendering": "Renderar SID-klippet…",
  "sd_arr_failed": "SID-klippet kunde inte renderas.",
  "sd_arr_empty": "Det renderade ljudet är tyst; inget skickades.",
  "sd_arr_too_large": "SID-filen är större än 128 KiB och kan inte skickas till Arrange.",
  "sd_arr_not_sid": "Endast PSID- och RSID-filer kan skickas till Arrange.",
  "sd_arr_no_song": "Det finns ingen låt att skicka.",
  "sd_arr_sent": "Skickat till Arrange.",
  "sd_arr_edit": "Öppna i SID Studio",
  "sd_arr_subtune": "Dellåt {n}",
  "sd_handoff_title": "Öppna i SID Studio",
  "sd_handoff_text": "Det här är en C64-SID-fil. Öppna den i SID Studios spelare?"
},
"zh": {
  "sd_demo_menu": "演示",
  "sd_demo_failed": "无法加载演示歌曲。",
  "sd_demo_loaded": "已加载演示：{title}",
  "sd_arr_send": "发送到 Arrange",
  "sd_arr_rendering": "正在渲染 SID 片段…",
  "sd_arr_failed": "无法渲染 SID 片段。",
  "sd_arr_empty": "渲染的音频为静音；未发送任何内容。",
  "sd_arr_too_large": "该 SID 文件大于 128 KiB，无法发送到 Arrange。",
  "sd_arr_not_sid": "只有 PSID 和 RSID 文件可以发送到 Arrange。",
  "sd_arr_no_song": "没有可发送的歌曲。",
  "sd_arr_sent": "已发送到 Arrange。",
  "sd_arr_edit": "在 SID Studio 中打开",
  "sd_arr_subtune": "子曲 {n}",
  "sd_handoff_title": "在 SID Studio 中打开",
  "sd_handoff_text": "这是一个 C64 SID 文件。要在 SID Studio 播放器中打开吗？"
}
}
```

Create `C:\disposable\sid-studio\p6\merge-i18n.mjs`. It is adapted from the Tracker plan 6 merge script.

```js
// SPDX-License-Identifier: MIT
// Merges {lang: {key: text}} into ui/lang/desktop/<lang>.json as synthStudio.<key>, keeping the file's
// two-space flat layout and line endings. New keys go after the last existing synthStudio. key;
// existing keys are updated in place. Usage: node merge-i18n.mjs <repoRoot> <i18n.json>
import fs from 'node:fs';
import path from 'node:path';

const [root, src] = process.argv.slice(2);
const all = JSON.parse(fs.readFileSync(src, 'utf8'));
const LANGS = ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh'];
// The only keys whose text may equal the English text (the usual word in that language).
const SAME_OK = new Set(['sd_demo_menu', 'sd_arr_subtune']);
const keys = Object.keys(all.en);
for (const lang of LANGS) {
  const add = all[lang];
  if (!add) throw new Error('missing language ' + lang);
  for (const k of keys) {
    if (typeof add[k] !== 'string' || !add[k].trim()) throw new Error(lang + ' misses ' + k);
    if (lang !== 'en' && add[k] === all.en[k] && !SAME_OK.has(k)) throw new Error(lang + ' copies the English text of ' + k);
    for (const ph of (all.en[k].match(/\{[a-z]+\}/g) || [])) if (!add[k].includes(ph)) throw new Error(lang + ' ' + k + ' lost ' + ph);
  }
  if (Object.keys(add).length !== keys.length) throw new Error(lang + ' has extra keys');
}
for (const lang of LANGS) {
  const add = all[lang];
  const file = path.join(root, 'ui/lang/desktop', lang + '.json');
  const text = fs.readFileSync(file, 'utf8');
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  for (const k of keys) {
    const name = JSON.stringify('synthStudio.' + k);
    const value = JSON.stringify(add[k]);
    const at = lines.findIndex((l) => l.startsWith('  ' + name + ':'));
    if (at >= 0) {
      const comma = lines[at].trimEnd().endsWith(',') ? ',' : '';
      lines[at] = '  ' + name + ': ' + value + comma;
      continue;
    }
    let last = -1;
    lines.forEach((l, i) => { if (l.startsWith('  "synthStudio.')) last = i; });
    if (last < 0) throw new Error(lang + ': no synthStudio keys found');
    const hadComma = lines[last].trimEnd().endsWith(',');
    if (!hadComma) lines[last] = lines[last].trimEnd() + ',';
    lines.splice(last + 1, 0, '  ' + name + ': ' + value + (hadComma ? ',' : ''));
  }
  const out = lines.join(eol);
  JSON.parse(out);
  fs.writeFileSync(file, out);
  console.log(lang + ': ' + keys.length + ' keys');
}
```

The script checks all 16 languages first and writes only when every language passes.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\disposable\sid-studio\p6\merge-i18n.mjs C:\Users\Andi\Documents\repo\AuraGo C:\disposable\sid-studio\p6\i18n.json`
Expected: 16 lines, from `cs: 15 keys` to `zh: 15 keys`.

- [ ] **Step 4: Run it and see it pass**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs; node scripts/test-synth-studio-registration.mjs; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./ui -run '(?i)^(TestDesktopUsedI18nKeysExistInAllLanguages|TestDesktopAuditedI18nKeysAndPlaceholders)$' -count=1 -v | Select-String -Pattern '^(--- |ok|FAIL)'`

Expected:
- the last line of the SID test is `synth-studio-sid: all checks passed`;
- the registration line ends in `pass`;
- then two `--- PASS` lines and `ok`.

The Go key scan skips the `synthStudio` prefix (`ui/desktop_i18n_cleanup_test.go:142`). For these keys it only proves that the files still parse. Key parity comes from the registration test and `p6Keys`.

- [ ] **Step 5: GitNexus + commit**

No existing function changes here; the files are data and a test section.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add ui/lang/desktop/cs.json ui/lang/desktop/da.json ui/lang/desktop/de.json ui/lang/desktop/el.json ui/lang/desktop/en.json ui/lang/desktop/es.json ui/lang/desktop/fr.json ui/lang/desktop/hi.json ui/lang/desktop/it.json ui/lang/desktop/ja.json ui/lang/desktop/nl.json ui/lang/desktop/no.json ui/lang/desktop/pl.json ui/lang/desktop/pt.json ui/lang/desktop/sv.json ui/lang/desktop/zh.json scripts/test-synth-studio-sid.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only these 17 files, with `partial` and `truncated` false. Re-run if either one is true.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --stat -- ui/lang/desktop scripts/test-synth-studio-sid.mjs && git commit -m "feat(sid): Arrange, Demos and hand-off strings in all 16 languages" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- ui/lang/desktop/cs.json ui/lang/desktop/da.json ui/lang/desktop/de.json ui/lang/desktop/el.json ui/lang/desktop/en.json ui/lang/desktop/es.json ui/lang/desktop/fr.json ui/lang/desktop/hi.json ui/lang/desktop/it.json ui/lang/desktop/ja.json ui/lang/desktop/nl.json ui/lang/desktop/no.json ui/lang/desktop/pl.json ui/lang/desktop/pt.json ui/lang/desktop/sv.json ui/lang/desktop/zh.json scripts/test-synth-studio-sid.mjs`
Expected: one commit with 17 files changed.

---

### Task 2: Clip kind `sid` in the project model

**Files:**
- Modify: `ui/js/desktop/apps/synth-studio-model.js:303-329` (`AUDIO_CLIP_KINDS` and `normalizedAudio`, verified at `eb65ec846`)
- Modify: `scripts/test-synth-studio-audio-clips.mjs:75-78` (the unknown-kind case), plus a new block after line 78
- Test: `scripts/test-synth-studio-audio-clips.mjs`

- [ ] **Step 1: Write the failing test**

In `scripts/test-synth-studio-audio-clips.mjs`, replace lines 75-77:

```js
const unknown = structuredClone(project);
unknown.tracks[0].clips[0].audio.kind = 'sid';
assert.throws(() => Model.validate(unknown), /kind/, 'an unknown clip kind is still rejected');
```

with:

```js
const unknown = structuredClone(project);
unknown.tracks[0].clips[0].audio.kind = 'uade';
assert.throws(() => Model.validate(unknown), /kind/, 'an unknown clip kind is still rejected');
```

Then insert this block directly after line 78, the `}` that closes the Tracker block and comes before the `{` with `const v3 = Model.create('V3');`:

```js
{
// SID clips (plan 6): a subtune instead of a mode, a 128 KiB file limit, milliseconds up to 15 minutes.
const { project } = audioProject();
const sd = { kind: 'sid', song: Buffer.from('PSID clip bytes').toString('base64'), subtune: 2, start: 0, end: 61000, frames: 2690100 };
project.tracks[0].clips.push(clip({ audio: { ...sd } }));
assert.deepEqual({ ...Model.validate(project).tracks[0].clips[0].audio }, sd, 'a sid clip validates and keeps its fields');
assert.deepEqual({ ...Model.clone(project).tracks[0].clips[0].audio }, sd, 'clone keeps a sid clip');

const big = structuredClone(project);
big.tracks[0].clips[0].audio.song = Buffer.alloc(128 * 1024 + 1).toString('base64');
assert.throws(() => Model.validate(big), /128 KiB/, 'a SID file is limited to 128 KiB');

const long = structuredClone(project);
long.tracks[0].clips[0].audio.end = 900001;
assert.throws(() => Model.validate(long), /900000/, 'a sid clip ends at 15 minutes at most');

const noSub = structuredClone(project);
delete noSub.tracks[0].clips[0].audio.subtune;
assert.throws(() => Model.validate(noSub), /subtune is required/, 'a sid clip needs its subtune');

const badSub = structuredClone(project);
badSub.tracks[0].clips[0].audio.subtune = 256;
assert.throws(() => Model.validate(badSub), /subtune/, 'the subtune is 0..255');

const withMode = structuredClone(project);
withMode.tracks[0].clips[0].audio.mode = 'song';
assert.throws(() => Model.validate(withMode), /unsupported field mode/, 'a sid clip has no mode');

const tk = audioProject().project;
tk.tracks[0].clips.push(clip({ audio: { kind: 'tracker', song: sd.song, mode: 'song', subtune: 0, start: 0, end: 4, frames: 10 } }));
assert.throws(() => Model.validate(tk), /unsupported field subtune/, 'only sid clips carry a subtune');
}
```

- [ ] **Step 2: Run it and see it fail**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-audio-clips.mjs`
Expected: exit code 1. The model throws `clip.audio.kind must be rb338 or tracker.` from the first sid `validate` call.

- [ ] **Step 3: Implement**

Run the impact check first:
`Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "normalizedAudio" --direction upstream --repo .`
Expected callers: `normalizedClip`, then `validate` / `clone` and every project load and save path. Report the risk. If it is HIGH or CRITICAL, warn the controller before you edit; the change is additive for the existing kinds. If it is `UNKNOWN`, confirm with `Select-String -Path ui\js\desktop\apps\synth-studio-model.js -Pattern 'normalizedAudio'`. The expected matches are the definition and the call in `normalizedClip`.

Check that the file is clean: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- ui/js/desktop/apps/synth-studio-model.js scripts/test-synth-studio-audio-clips.mjs; $LASTEXITCODE`. Expected: `0`. Any other value means stop and report.

Replace lines 303-329, from the comment `// Per-kind limits of the module …` through the closing `}` of `normalizedAudio`, with:

```js
    // Per-kind limits of the file a v4 audio clip carries (base64-decoded bytes) and of its span.
    // rb338 spans ticks, tracker spans order positions, sid spans milliseconds of one subtune.
    const AUDIO_CLIP_KINDS = Object.freeze({
        rb338: Object.freeze({ bytes: 512 * 1024, label: '512 KiB', maxEnd: MAX_TICK }),
        tracker: Object.freeze({ bytes: 1024 * 1024, label: '1 MiB', maxEnd: 128 }),
        sid: Object.freeze({ bytes: 128 * 1024, label: '128 KiB', maxEnd: 900000 })
    });

    // A v4 audio clip carries the RB-338 song, the Tracker module or the PSID/RSID file that renders its
    // PCM at runtime. SID clips carry a subtune (0..255) and no mode; the other kinds carry a mode and no subtune.
    function normalizedAudio(source) {
        const audio = plainObject(source, 'clip.audio', ['kind', 'song', 'mode', 'subtune', 'start', 'end', 'frames']);
        const kind = required(audio, 'kind', 'clip.audio');
        const limits = typeof kind === 'string' && Object.prototype.hasOwnProperty.call(AUDIO_CLIP_KINDS, kind) ? AUDIO_CLIP_KINDS[kind] : null;
        if (!limits) throw error('E_PROJECT_TYPE', 'clip.audio.kind must be rb338, tracker or sid.');
        const song = required(audio, 'song', 'clip.audio');
        if (typeof song !== 'string' || song.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(song)) {
            throw error('E_PROJECT_TYPE', 'clip.audio.song must be base64.');
        }
        const padding = song.endsWith('==') ? 2 : song.endsWith('=') ? 1 : 0;
        if (song.length / 4 * 3 - padding > limits.bytes) throw error('E_PROJECT_SIZE', `clip.audio.song exceeds ${limits.label}.`);
        let mode = null;
        let subtune = null;
        if (kind === 'sid') {
            if (Object.prototype.hasOwnProperty.call(audio, 'mode')) throw error('E_PROJECT_FIELD_UNKNOWN', 'clip.audio contains unsupported field mode.');
            subtune = number(required(audio, 'subtune', 'clip.audio'), 'clip.audio.subtune', 0, 255, true);
        } else {
            if (Object.prototype.hasOwnProperty.call(audio, 'subtune')) throw error('E_PROJECT_FIELD_UNKNOWN', 'clip.audio contains unsupported field subtune.');
            mode = required(audio, 'mode', 'clip.audio');
            if (mode !== 'song' && mode !== 'pattern') throw error('E_PROJECT_TYPE', 'clip.audio.mode must be song or pattern.');
        }
        const start = number(required(audio, 'start', 'clip.audio'), 'clip.audio.start', 0, MAX_TICK, true);
        const end = number(required(audio, 'end', 'clip.audio'), 'clip.audio.end', 0, MAX_TICK, true);
        if (end <= start) throw error('E_PROJECT_TICK', 'clip.audio.end must be after clip.audio.start.');
        if (end > limits.maxEnd) throw error('E_PROJECT_TICK', `clip.audio.end of a ${kind} clip must be at most ${limits.maxEnd}.`);
        const frames = number(required(audio, 'frames', 'clip.audio'), 'clip.audio.frames', 1, 2147483647, true);
        return kind === 'sid' ? { kind, song, subtune, start, end, frames } : { kind, song, mode, start, end, frames };
    }
```

- [ ] **Step 4: Run it and see it pass**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-audio-clips.mjs; node scripts/test-synth-studio-rb338.mjs`
Expected: `synth studio audio clips ok`, then the RB-338 script's success line. The RB-338 suite loads the same model through its clip paths.

- [ ] **Step 5: GitNexus + commit**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add ui/js/desktop/apps/synth-studio-model.js scripts/test-synth-studio-audio-clips.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: `normalizedAudio` changed in `synth-studio-model.js`, the test file changed, with `partial` and `truncated` false.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --stat -- ui/js/desktop/apps/synth-studio-model.js scripts/test-synth-studio-audio-clips.mjs && git commit -m "feat(sid): sid audio clips in the Synth Studio project model" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- ui/js/desktop/apps/synth-studio-model.js scripts/test-synth-studio-audio-clips.mjs`

---

### Task 3: Host clip cache (`clipKey`, `arrangeRequest`, `clips`)

**Files:**
- Modify: `ui/js/desktop/apps/synth-studio-sid-host.js` (plan 2a file). Insert above the factory's final `return {`, and extend that object.
- Test: `scripts/test-synth-studio-sid.mjs` (section `p6Arrange`)

The code is adapted from `ui/js/desktop/apps/synth-studio-tracker-host.js:473-477` (`clipKey`) and `:535-650` (`clipSongBytes`, `createClips`). Plan 0, section f fixes the contract.

- [ ] **Step 1: Write the failing test**

In `scripts/test-synth-studio-sid.mjs`, insert these two functions directly above `async function p6Arrange()`:

```js
// Clip cache pruning (adapted from scripts/test-synth-studio-tracker.mjs p6PruneChecks); `mk(i)` makes a
// distinct clip, and any object stands in for an AudioBuffer.
async function p6PruneChecks(clips, mk) {
  p6assert.equal(clips.KEEP_UNUSED, 4);
  const has = (x) => !!clips.buffer(x);
  const c = Array.from({ length: 7 }, (_, i) => mk(i));
  const e = [mk(20), mk(21)];
  const releaseA = clips.retain('a');
  const releaseB = clips.retain('b');
  c.forEach((x, i) => clips.put(x, { n: i }, 'a'));
  await clips.prepare({ tracks: [{ clips: [c[6]] }] }, null, 'a');
  p6assert.deepEqual(c.map(has), [false, false, true, true, true, true, true], 'deleted clips beyond the four most recently used are dropped');
  clips.put(c[2], { n: 2 }, 'b');
  await clips.prepare({ tracks: [] }, null, 'a');
  e.forEach((x, i) => clips.put(x, { n: 20 + i }, 'a'));
  await clips.prepare({ tracks: [] }, null, 'a');
  p6assert.deepEqual([...c, ...e].map(has), [false, false, true, false, false, true, true, true, true], 'a clip another window uses stays; the oldest unused ones go');
  releaseB();
  p6assert.deepEqual([...c, ...e].map(has), [false, false, true, false, false, false, true, true, true], 'closing a window forgets its clips');
  releaseA();
  p6assert.ok(![...c, ...e].some(has), 'the last release clears the cache');
}

// Plan 6 host contract: clipKey, arrangeRequest, the shared clip cache, and a Worker-equivalent clip render.
async function p6Host() {
  const Abi = p6Load('ui/js/desktop/apps/synth-studio-sid-abi.js');
  globalThis.SynthStudioSidAbi = Abi;
  globalThis.SynthStudioSidModel = globalThis.SynthStudioSidModel || p6Load('ui/js/desktop/apps/synth-studio-sid-model.js');
  const Host = p6Load('ui/js/desktop/apps/synth-studio-sid-host.js');
  const b64 = Buffer.from('PSID clip bytes').toString('base64');
  const clip = (audio) => ({ id: 'c1', audio });
  const sd = clip({ kind: 'sid', song: b64, subtune: 2, start: 0, end: 61000, frames: 2690100 });
  p6assert.equal(typeof Host.clipKey, 'function', 'the host exports clipKey');
  p6assert.equal(Host.clipKey(sd), 'sid|2|0|61000|' + b64, 'clipKey of a sid clip');
  p6assert.equal(Host.clipKey(clip({ kind: 'tracker', song: b64, mode: 'song', start: 0, end: 1, frames: 10 })), '', 'clipKey ignores other kinds');
  const bytes = Uint8Array.from([80, 83, 73, 68]);
  p6assert.deepEqual(Host.arrangeRequest(bytes, 2, 1000, 3000),
    { engine: 'sidplay', bytes, name: 'clip.sid', subtune: 2, lengthMs: 3000, skipMs: 1000, ctl: [] },
    'clips render on sidplay with engine defaults: skipMs = start, lengthMs = end');
  p6assert.equal(Host.clips.buffer(sd), null, 'an empty cache has no buffer');
  p6assert.equal(Host.clips.failed(sd), false);

  // A second prepare() of a clip that is still rendering waits for that render.
  let release;
  const gate = new Promise((res) => { release = res; });
  class SlowWorker {
    postMessage(m) {
      const reply = (d) => setImmediate(() => this.onmessage && this.onmessage({ data: d }));
      if (m.type === 'init') reply({ type: 'ready' });
      else if (m.type === 'engine') reply({ type: 'engineReady', engine: m.engine });
      else if (m.type === 'render') gate.then(() => reply({ type: 'rendered', id: m.id, wav: new ArrayBuffer(44 + 16), frames: 4, rate: 44100, info: {} }));
    }
    addEventListener(type, fn) { if (type === 'message') this.onmessage = fn; }
    terminate() {}
  }
  const restore = p6Swap({
    Worker: SlowWorker,
    AudioBuffer: globalThis.AudioBuffer || class { constructor(o) { this.numberOfChannels = 2; this.length = o.length; this.ch = [new Float32Array(o.length), new Float32Array(o.length)]; } getChannelData(i) { return this.ch[i]; } },
    fetch: async () => ({ ok: true, status: 200, arrayBuffer: async () => new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]).buffer, json: async () => ({}), text: async () => '' })
  });
  try {
    const proj = { tracks: [{ clips: [sd] }] };
    const first = Host.clips.prepare(proj, null, 'w1');
    let secondDone = false;
    const second = Host.clips.prepare(proj, null, 'w1').then(() => { secondDone = true; });
    await new Promise((res) => setTimeout(res, 30));
    p6assert.equal(secondDone, false, 'the second prepare waits while the render is in flight');
    release();
    await second;
    p6assert.ok(Host.clips.buffer(sd), 'the buffer is cached when the second prepare resolves');
    await first;
  } finally {
    Host.clips.close();
    Host.renderer().close();
    restore();
  }
  // Deleted clips are pruned per owner (window id), KEEP_UNUSED = 4.
  await p6PruneChecks(Host.clips, (i) => clip({ kind: 'sid', song: b64, subtune: 0, start: i, end: i + 1, frames: 10 }));

  // Worker-equivalent render of a shipped demo .sid: frames = floor(3000*44.1) - floor(1000*44.1).
  const demos = JSON.parse(p6Text('ui/js/desktop/apps/sid-demos/demos.json'));
  const d = demos.slice().sort((a, b) => a.lengthMs - b.lengthMs)[0];
  const sid = p6Bytes('ui/js/desktop/apps/sid-demos/' + d.sid);
  const shim = { postMessage() {}, close() {}, importScripts() {}, addEventListener() {}, SynthStudioSidAbi: Abi };
  new Function('self', 'importScripts', p6Text('ui/js/desktop/apps/synth-studio-sid-worker.js'))(shim, () => {});
  const W = shim.SynthStudioSidWorker;
  p6assert.ok(W && typeof W.renderRequest === 'function', 'the worker exposes renderRequest for Node');
  // The worker's module-level Abi is set only by handlers.init (plan 2a); the shim's importScripts is a no-op.
  W.handlers.init({ type: 'init', abiUrl: '' });
  const rom = (n) => { const f = p6path.join(P6_ROOT, 'ui/js/vendor/sid/roms', n); return p6fs.existsSync(f) ? new Uint8Array(p6fs.readFileSync(f)) : null; };
  const kernal = rom('kernal-901227-03.bin');
  const basic = rom('basic-901226-01.bin');
  const eng = await Abi.instantiate(p6Bytes('ui/js/vendor/sid/sidplay.wasm'));
  const out = await W.renderRequest(eng, Host.arrangeRequest(sid, d.subtune, 1000, 3000), kernal && basic ? { kernal, basic } : null);
  const wav = out.wav instanceof ArrayBuffer ? new Uint8Array(out.wav) : new Uint8Array(out.wav.buffer, out.wav.byteOffset, out.wav.byteLength);
  p6assert.equal(out.frames, 88200, 'a 1000..3000 ms clip renders 88200 frames');
  p6assert.equal(wav.byteLength, 44 + 88200 * 4, 'the clip WAV is a 44-byte header plus PCM16 stereo');
  const dv = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  let loud = false;
  for (let o = 44; o + 1 < wav.byteLength && !loud; o += 2) loud = dv.getInt16(o, true) !== 0;
  p6assert.ok(loud, 'the demo clip is not silent');
}
```

Add `await p6Host();` as the last line of `p6Arrange()`.

- [ ] **Step 2: Run it and see it fail**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs`
Expected: exit code 1 with `AssertionError [ERR_ASSERTION]: the host exports clipKey`.

- [ ] **Step 3: Implement**

Pre-checks:
- Run `Set-Location C:\Users\Andi\Documents\repo\AuraGo; Select-String -Path ui\js\desktop\apps\synth-studio-sid-host.js -Pattern 'function renderer\(','function audioBufferOfWav\(','function clipKey\(','function arrangeRequest\(','function createClips\(','function clipSongBytes\('`
- Expected: exactly one match each for `function renderer(` and `function audioBufferOfWav(` (plan 2a), and none for the other four.
- If `renderer` or `audioBufferOfWav` has another name, or one of the four plan 6 names already exists, stop and report.
- Run `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- ui/js/desktop/apps/synth-studio-sid-host.js scripts/test-synth-studio-sid.mjs; $LASTEXITCODE`
- Expected: `0`, apart from your own uncommitted Step 1 edits to the test file. If another session has edits in either file, stop and report.

Impact (the new code calls these; the factory's export object changes):
- `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "audioBufferOfWav" --direction upstream --repo .`
- `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "renderer" --direction upstream --repo .`
- Report the callers and the risk; nothing existing changes behaviour. If a symbol is ambiguous, take the one in `synth-studio-sid-host.js`. Treat `UNKNOWN` as unresolved and confirm with `Select-String -Path ui\js\desktop\apps\synth-studio-sid*.js -Pattern 'audioBufferOfWav|renderer\(\)'`.

In `ui/js/desktop/apps/synth-studio-sid-host.js`, insert this block directly above the factory's final `return {` statement (the one that ends with `};` before the closing `});` of the UMD wrapper):

```js
  // ---- plan 6: Arrange audio clips -----------------------------------------------------------
  // Adapted from synth-studio-tracker-host.js (clipKey, clipSongBytes, createClips). A clip renders
  // exactly like Send to Arrange: sidplay with engine defaults (ctl []), skipMs = start, lengthMs = end,
  // through the shared render Worker. Same input, same PCM.
  function clipKey(clip) {
      const a = clip && clip.audio;
      if (!a || a.kind !== 'sid') return '';
      return 'sid|' + a.subtune + '|' + a.start + '|' + a.end + '|' + a.song;
  }

  function arrangeRequest(bytes, subtune, start, end) {
      return { engine: 'sidplay', bytes, name: 'clip.sid', subtune, lengthMs: end, skipMs: start, ctl: [] };
  }

  function clipSongBytes(b64) {
      const s = globalThis.atob(String(b64 || ''));
      const out = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
      return out;
  }

  // Same shape as the Tracker and RB-338 createClips(); ignores clips whose kind is not 'sid'.
  function createClips() {
      const KEEP_UNUSED = 4; // settled buffers no owner references, kept for undo; older ones are dropped
      const cache = new Map(); // key -> AudioBuffer | 'pending' | 'failed'; Map order = least recently used first
      const owners = new Map(); // owner (window id) -> Set of keys its last prepare() or put() referenced
      let queue = Promise.resolve();
      let epoch = 0;
      let holders = 0;

      const touch = (k) => { const v = cache.get(k); cache.delete(k); cache.set(k, v); };
      // Drops settled entries no owner references, except the KEEP_UNUSED most recently used.
      const prune = () => {
          const used = new Set();
          for (const keys of owners.values()) for (const k of keys) used.add(k);
          const unused = [];
          for (const [k, v] of cache) if (v !== 'pending' && !used.has(k)) unused.push(k);
          for (let i = 0; i < unused.length - KEEP_UNUSED; i++) cache.delete(unused[i]);
      };

      const renderClip = async (clip) => {
          const a = clip.audio;
          const out = await renderer().render(arrangeRequest(clipSongBytes(a.song), a.subtune, a.start, a.end));
          return audioBufferOfWav(out.wav);
      };

      const api = {
          buffer(clip) {
              const v = cache.get(clipKey(clip));
              return v && typeof v === 'object' ? v : null;
          },
          // Seeds the cache with a buffer already rendered by Send to Arrange; `owner` now references it.
          put(clip, audioBuffer, owner) {
              const k = clipKey(clip);
              if (!k || !audioBuffer) return;
              cache.delete(k);
              cache.set(k, audioBuffer);
              const id = owner || '';
              if (!owners.has(id)) owners.set(id, new Set());
              owners.get(id).add(k);
          },
          // Renders the project's sid clips that are not cached yet. The project's clips become everything
          // `owner` references; entries nobody references any more are pruned.
          prepare(project, onReady, owner) {
              const todo = [];
              const seen = new Set();
              let inFlight = false;
              for (const track of (project && project.tracks) || []) {
                  for (const clip of track.clips || []) {
                      const k = clipKey(clip);
                      if (!k || seen.has(k)) continue;
                      seen.add(k);
                      if (cache.has(k)) {
                          touch(k);
                          if (cache.get(k) === 'pending') inFlight = true;
                          continue;
                      }
                      todo.push([k, clip]);
                  }
              }
              owners.set(owner || '', seen);
              for (const [k] of todo) cache.set(k, 'pending');
              prune();
              // Nothing new: wait for renders an earlier call still has in flight (queue chains all runs).
              if (!todo.length) return inFlight ? queue : Promise.resolve();
              const mine = epoch;
              const run = queue.then(async () => {
                  for (const [k, clip] of todo) {
                      if (epoch !== mine) return;
                      try {
                          const buf = await renderClip(clip);
                          if (epoch !== mine) return;
                          cache.set(k, buf);
                          if (onReady) onReady(clip);
                      } catch (_err) {
                          if (epoch !== mine) return;
                          cache.set(k, 'failed');
                      }
                  }
              });
              queue = run.catch(() => {});
              return run;
          },
          failed(clip) {
              return cache.get(clipKey(clip)) === 'failed';
          },
          // Counts users of the clip cache; the last release() clears it. The shared renderer stops on
          // its own after 30 s idle, so it is not closed here. Releasing an owner forgets its clips.
          retain(owner) {
              holders++;
              let released = false;
              return () => {
                  if (released) return;
                  released = true;
                  holders--;
                  if (owner) owners.delete(owner);
                  if (holders <= 0) { holders = 0; api.close(); } else prune();
              };
          },
          close() {
              epoch++;
              queue = Promise.resolve();
              cache.clear();
              owners.clear();
          },
          KEEP_UNUSED
      };
      return api;
  }
```

Then add three members at the start of the object literal in that final `return {`: `clips: createClips(), arrangeRequest, clipKey, `. For example, `return { ASSETS, …` becomes `return { clips: createClips(), arrangeRequest, clipKey, ASSETS, …`. Leave every existing member in place.

- [ ] **Step 4: Run it and see it pass**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs`
Expected: the last line is `synth-studio-sid: all checks passed`. If the SlowWorker check times out because the host sends another message before `render`, add a reply for that message to `SlowWorker` (plan 0, section d) and re-run. Never change the host to suit the stub.

- [ ] **Step 5: GitNexus + commit**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add ui/js/desktop/apps/synth-studio-sid-host.js scripts/test-synth-studio-sid.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: new symbols `clipKey`, `arrangeRequest`, `clipSongBytes` and `createClips` in the host, plus the test file, with `partial` and `truncated` false.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --stat -- ui/js/desktop/apps/synth-studio-sid-host.js scripts/test-synth-studio-sid.mjs && git commit -m "feat(sid): Arrange clip cache and arrangeRequest in the SID host" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- ui/js/desktop/apps/synth-studio-sid-host.js scripts/test-synth-studio-sid.mjs`

---

### Task 4: Kind-aware sid clips in `synth-studio.js`

**Files:**
- Modify: `ui/js/desktop/apps/synth-studio.js`. The line numbers below were verified at `eb65ec846`. Plan 2b inserts about 15 lines above line 371, so find each block by its quoted text:
  - 371-386: the clip comment, `rbHost`/`tkHost`, `CLIP_KINDS`, the `let rbRelease` declaration and `retainClips`;
  - 403-404: `bytesOfBase64`/`base64OfBytes` (insert `sdTime` after them);
  - 406-437: `sendToArrange`;
  - 439-455: `renderAudioClip`;
  - 1425: `dispose` (plan 2b already adds the `sid` part).
- Test: `scripts/test-synth-studio-sid.mjs` (section `p6Arrange`)

`prepareClips`, `clipBuffer`, `updatedHistory` (re-prepare after undo/redo, line 489) and the exports (`await prepareClips(snapshot)`, lines 1060/1064) are kind-agnostic. They pick up sid clips through `CLIP_KINDS` with no change. `guard` (lines 1399-1404) already asks `sid.guardClose` after plan 2b.

- [ ] **Step 1: Write the failing test**

Insert directly above `async function p6Arrange()`:

```js
// Plan 6: synth-studio.js dispatches sid clips through CLIP_KINDS (static; the browser test covers the flow).
function p6AppClips() {
  const app = p6Text('ui/js/desktop/apps/synth-studio.js');
  p6assert.ok(app.includes('const sdHost = () => window.SynthStudioSidHost?.clips ? window.SynthStudioSidHost : null;'), 'sdHost is declared');
  p6assert.ok(app.includes("sid: { host: sdHost, track: 'SID', failed: 'sd_arr_failed', sent: 'sd_arr_sent', tooLarge: 'sd_arr_too_large', limit: 128 * 1024 }"), 'CLIP_KINDS.sid per plan 0');
  p6assert.ok(app.includes("tooLarge: 'tk_arr_too_large'"), 'the tracker kind names its size message');
  p6assert.equal((app.match(/\blet\b[^;\n]*\bsdRelease\b/g) || []).length, 1, 'sdRelease is declared once');
  p6assert.ok(app.includes('let rbRelease = null, tkRelease = null, sdRelease = null;'), 'the release handles share one declaration');
  p6assert.ok(app.includes("else if (kind === 'sid') sdRelease = release;"), 'retainClips keeps the SID release');
  p6assert.ok(app.includes('sdRelease?.(); sdRelease = null;'), 'dispose releases the SID clips');
  const send = app.slice(app.indexOf('async function sendToArrange(payload)'), app.indexOf('function renderAudioClip(info)'));
  p6assert.ok(send.includes("payload?.kind === 'tracker' || payload?.kind === 'sid' ? payload.kind : 'rb338'"), 'sendToArrange knows the sid kind');
  p6assert.ok(send.includes('if (k.tooLarge && payload.song.length > k.limit)'), 'the size check is per kind');
  p6assert.ok(send.includes('if (k.tempo && Number.isFinite(want)'), 'SID clips skip the tempo question');
  p6assert.ok(send.includes('subtune: payload.subtune'), 'sid audio carries the subtune');
  const render = app.slice(app.indexOf('function renderAudioClip(info)'), app.indexOf('function loadProject(p)'));
  p6assert.ok(render.includes("'SID · ' + tr('sd_arr_subtune', { n: a.subtune + 1 }) + ' · ' + sdTime(a.end - a.start)"), 'the sid clip label');
  p6assert.ok(render.includes("'sd_arr_rendering'") && render.includes("'sd_arr_edit'"), 'sid pending and edit strings');
  p6assert.ok(render.includes('[data-work-tab="sid"]'), 'Edit opens the SID tab');
  p6assert.ok(render.includes("ensureSid()?.openBytes(bytes, info.clip.name, { view: 'player', subtune: a.subtune })"), 'Edit opens the file in the Player');
}
```

Add `p6AppClips();` as the last line of `p6Arrange()`.

- [ ] **Step 2: Run it and see it fail**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs`
Expected: exit code 1 with `AssertionError [ERR_ASSERTION]: sdHost is declared`.

- [ ] **Step 3: Implement**

Impact checks (report callers and risk; warn on HIGH/CRITICAL; confirm `UNKNOWN` with `Select-String -Path ui\js\desktop\apps\synth-studio.js -Pattern '<symbol>'`):
- `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "sendToArrange" --direction upstream --repo .`. Expected callers: the RB-338, Tracker and (after plan 2b) SID panels, through their `sendToArrange` option.
- `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "renderAudioClip" --direction upstream --repo .`. Expected caller: the editor clip renderer callback (`audioClip:` option of the Arrange editor).
- `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "retainClips" --direction upstream --repo .`. Expected callers: `prepareClips` and `sendToArrange`.

Check that the file is clean (shared file): `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- ui/js/desktop/apps/synth-studio.js; $LASTEXITCODE`. Expected: `0`. Otherwise stop and report.

Handle `sdRelease`. Plan 2b's dispose line uses it, so plan 2b declared it:
- Run `Set-Location C:\Users\Andi\Documents\repo\AuraGo; Select-String -Path ui\js\desktop\apps\synth-studio.js -Pattern 'sdRelease'`.
- Keep the dispose occurrence `sid?.dispose?.(); sdRelease?.(); sdRelease = null;` as it is.
- If plan 2b wrote a separate declaration line such as `let sdRelease = null;`, delete that line. The combined declaration below replaces it.

a) Replace the block from `// Audio clips (RB-338 and Tracker): cached & rendered asynchronously via each kind's host module.` through the closing `}` of `retainClips` (lines 371-386 at `eb65ec846`) with:

```js
        // Audio clips (RB-338, Tracker and SID): cached & rendered asynchronously via each kind's host module.
        const rbHost = () => window.SynthStudioRB338Host?.clips ? window.SynthStudioRB338Host : null;
        const tkHost = () => window.SynthStudioTrackerHost?.clips ? window.SynthStudioTrackerHost : null;
        const sdHost = () => window.SynthStudioSidHost?.clips ? window.SynthStudioSidHost : null;
        const CLIP_KINDS = {
            rb338: { host: rbHost, track: 'RB-338', failed: 'rb_clip_failed', confirm: 'rb_send_arrange', tempo: 'rb_tempo_match', sent: 'rb_sent', limit: 512 * 1024 },
            tracker: { host: tkHost, track: 'Tracker', failed: 'tk_arr_failed', confirm: 'tk_arr_send', tempo: 'tk_arr_tempo_match', sent: 'tk_arr_sent', tooLarge: 'tk_arr_too_large', limit: 1024 * 1024 },
            sid: { host: sdHost, track: 'SID', failed: 'sd_arr_failed', sent: 'sd_arr_sent', tooLarge: 'sd_arr_too_large', limit: 128 * 1024 }
        };
        const clipKind = kind => CLIP_KINDS[kind] || null;
        let rbRelease = null, tkRelease = null, sdRelease = null;
        const clipMissing = new Set(), clipRetained = new Set();
        function retainClips(kind) {
            if (clipRetained.has(kind)) return;
            const release = clipKind(kind)?.host()?.clips?.retain?.(id) || null;
            clipRetained.add(kind);
            if (kind === 'tracker') tkRelease = release; else if (kind === 'sid') sdRelease = release; else rbRelease = release;
        }
```

b) Directly after the line `function base64OfBytes(bytes) { … }` (line 404 at `eb65ec846`), insert:

```js
        // m:ss of a sid clip span (ms); the SID model's formatMs when it is loaded.
        function sdTime(ms) {
            const f = window.SynthStudioSidModel?.formatMs;
            if (typeof f === 'function') return f(ms);
            const s = Math.max(0, Math.round(Number(ms) / 1000) || 0);
            return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
        }
```

c) Replace the whole `async function sendToArrange(payload) { … }` (lines 406-437 at `eb65ec846`) with:

```js
        async function sendToArrange(payload) {
            if (readonly()) { notice(tr('readonly')); return false; }
            if (blocked()) return false;
            const kind = payload?.kind === 'tracker' || payload?.kind === 'sid' ? payload.kind : 'rb338', k = CLIP_KINDS[kind], H = k.host();
            if (!H || !payload?.buffer || !payload.song) { notice(tr(k.failed)); return false; }
            if (k.tooLarge && payload.song.length > k.limit) { notice(tr(k.tooLarge)); return false; }
            retainClips(kind);
            const existing = project().tracks.find(t => t.instrument === 'audio' && t.name === k.track);
            if (!existing && project().tracks.length >= 16) { fail('E_PROJECT_LIMIT'); return false; }
            let tempo = project().tempo; const want = Math.round(Number(payload.tempo));
            if (k.tempo && Number.isFinite(want) && want >= 40 && want <= 240 && want !== tempo && ctx.confirmDialog) {
                const yes = await ctx.confirmDialog(tr(k.confirm), tr(k.tempo, { tempo: want }));
                if (disposed || blocked()) return false;
                if (yes) tempo = want;
            }
            const start = Math.floor(cursor / BAR) * BAR, length = Math.max(1, Math.round(payload.frames / 44100 * tempo / 60 * PPQ));
            const song = base64OfBytes(payload.song);
            // SID clips carry a subtune and no mode (plan 0, g); RB-338 and Tracker clips carry a mode.
            const audio = kind === 'sid'
                ? { kind, song, subtune: payload.subtune, start: payload.start, end: payload.end, frames: payload.frames }
                : { kind, song, mode: payload.mode, start: payload.start, end: payload.end, frames: payload.frames };
            let trackId = '', clipId = '';
            const ok = mutate(p => {
                if (tempo !== p.tempo) p.tempo = tempo;
                let t = p.tracks.find(x => x.instrument === 'audio' && x.name === k.track);
                if (!t) { t = M.addTrack(p, 'audio'); t.name = k.track; }
                const c = { id: M.newID('clip'), name: payload.name || k.track, start, length, notes: [], controllers: [], audio: { ...audio } };
                t.clips.push(c); trackId = t.id; clipId = c.id;
            });
            if (!ok) return false;
            const committed = project().tracks.find(t => t.id === trackId)?.clips.find(c => c.id === clipId);
            if (committed) H.clips.put(committed, payload.buffer, id);
            notice(tr(k.sent));
            root.querySelector('[data-work-tab="notes"]')?.click();
            editor.select(trackId, clipId);
            return true;
        }
```

d) Replace the whole `function renderAudioClip(info) { … }` (lines 439-455 at `eb65ec846`) with:

```js
        function renderAudioClip(info) {
            const h = info.host, a = info.clip.audio; if (!h || !a) return;
            const kind = a.kind === 'tracker' || a.kind === 'sid' ? a.kind : 'rb338', k = CLIP_KINDS[kind], H = k.host();
            const state = !H ? 'failed' : H.clips.failed(info.clip) ? 'failed' : H.clips.buffer(info.clip) ? 'ready' : 'rendering';
            const label = kind === 'sid'
                ? 'SID · ' + tr('sd_arr_subtune', { n: a.subtune + 1 }) + ' · ' + sdTime(a.end - a.start)
                : kind === 'tracker'
                    ? 'Tracker · ' + tr(a.mode === 'song' ? 'tk_arr_mode_song' : 'tk_arr_mode_pattern') + ' · ' + (a.mode === 'song' ? a.end : String(a.start).padStart(2, '0'))
                    : 'RB-338 · ' + tr(a.mode === 'song' ? 'rb_song_mode' : 'rb_pattern_mode') + ' · ' + Math.max(1, Math.round((a.end - a.start) / 768));
            const pending = tr(state === 'failed' ? k.failed : kind === 'sid' ? 'sd_arr_rendering' : kind === 'tracker' ? 'tk_arr_rendering' : 'rb_clip_rendering');
            const panel = kind === 'sid' ? window.SynthStudioSid : kind === 'tracker' ? window.SynthStudioTracker : window.SynthStudioRB338;
            const edit = kind === 'sid' ? 'sd_arr_edit' : kind === 'tracker' ? 'tk_arr_edit' : 'rb_clip_edit';
            h.innerHTML = '<strong>' + esc(info.clip.name) + '</strong><span>' + esc(label) + '</span>' + (state === 'ready' ? '' : '<em class="ss-audio-state" data-state="' + state + '" role="status">' + esc(pending) + '</em>') + '<button type="button" data-audio-edit' + (!panel ? ' disabled' : '') + '>' + esc(tr(edit)) + '</button>';
            h.querySelector('[data-audio-edit]')?.addEventListener('click', () => {
                let bytes; try { bytes = bytesOfBase64(a.song); } catch (_) { notice(tr(k.failed)); return; }
                if (kind === 'sid') { root.querySelector('[data-work-tab="sid"]')?.click(); ensureSid()?.openBytes(bytes, info.clip.name, { view: 'player', subtune: a.subtune }); return; }
                if (kind === 'tracker') { root.querySelector('[data-work-tab="tracker"]')?.click(); ensureTracker()?.openBytes(bytes, info.clip.name, { view: 'editor' }); return; }
                root.querySelector('[data-work-tab="rb338"]')?.click();
                ensureRb338()?.openSong(bytes, info.clip.name);
            }, { signal });
        }
```

The old function used a local `const tracker` that shadowed the panel variable. The new one uses `kind`.

e) Check the dispose line (line 1425 at `eb65ec846`). It must contain `sid?.dispose?.(); sdRelease?.(); sdRelease = null;` exactly once, as plan 2b wrote it. If it is missing, append ` sid?.dispose?.(); sdRelease?.(); sdRelease = null;` after `tkRelease = null;` on that line.

- [ ] **Step 4: Run it and see it pass**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs; node scripts/test-synth-studio-tracker.mjs; node scripts/test-synth-studio-rb338.mjs`
Expected: `synth-studio-sid: all checks passed`, `synth-studio-tracker: all checks passed`, then the RB-338 success line.

- [ ] **Step 5: GitNexus + commit**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add ui/js/desktop/apps/synth-studio.js scripts/test-synth-studio-sid.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: `retainClips`, `sendToArrange` and `renderAudioClip` changed, `sdTime` added, with `partial` and `truncated` false.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --stat -- ui/js/desktop/apps/synth-studio.js scripts/test-synth-studio-sid.mjs && git commit -m "feat(sid): sid clips in Arrange (send, label, edit, cache release)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- ui/js/desktop/apps/synth-studio.js scripts/test-synth-studio-sid.mjs`

---

### Task 5: Demos menu and Send to Arrange in the SID panel

**Files:**
- Replace: `ui/js/desktop/apps/synth-studio-sid-arrange.js` (new in plan 6; plan 2b ships a 3-line placeholder, write the whole file)
- Modify: `ui/js/desktop/apps/synth-studio-sid.js` (plan 2b file). Add one line after the statement that creates the Player module (`SynthStudioSidPlayer.create(`).
- Read only: `scripts/build-ui-bundles.js`. Plan 2b already lists `synth-studio-sid-arrange.js` directly above `synth-studio-sid.js`.
- Modify: `ui/css/desktop-app-synth-studio-sid.css` (the section `/* ---- plan 6: menus ---- */` created by plan 2b)
- Modify (generated): `ui/js/desktop/bundles/synth-studio-sid.bundle.js`
- Test: `scripts/test-synth-studio-sid.mjs` (section `p6Arrange`)

- [ ] **Step 1: Write the failing test**

Insert directly above `async function p6Arrange()`:

```js
// Plan 6: the Send to Arrange payloads, built without DOM by synth-studio-sid-arrange.js.
async function p6Payloads() {
  globalThis.SynthStudioSidAbi = globalThis.SynthStudioSidAbi || p6Load('ui/js/desktop/apps/synth-studio-sid-abi.js');
  const Abi = globalThis.SynthStudioSidAbi;
  const Arr = p6Load('ui/js/desktop/apps/synth-studio-sid-arrange.js');
  p6assert.equal(Arr.LIMIT, 128 * 1024, 'the clip file limit is 128 KiB');
  p6assert.equal(Arr.MAX_MS, 900000, 'clips end at 15 minutes at most');
  p6assert.equal(Arr.clipLength(900000, 180000, true), 180000, 'a capped editor length falls back to the default');
  p6assert.equal(Arr.clipLength(900000, 180000, false), 900000, 'the Player keeps a full 15 minutes');
  p6assert.equal(Arr.clipLength(0, 180000, false), 180000, 'an unknown length uses the default');
  p6assert.equal(Arr.clipLength(61234.4, 180000, true), 61234, 'a measured length is rounded to ms');
  p6assert.equal(Arr.clipName('Tune', 2, 5), 'Tune #3', 'several subtunes name the subtune');
  p6assert.equal(Arr.clipName('Tune', 0, 1), 'Tune', 'a single subtune keeps the plain name');
  p6assert.equal(Arr.clipName('  ', 0, 1), 'SID', 'an empty name becomes SID');

  const calls = [];
  const state = { sid: Uint8Array.from([80, 83, 73, 68, 0, 2]), lengthMs: 900000, peak: 0.5, exportError: null };
  const host = {
    renderer: () => ({
      exportSong: async (r) => { calls.push('export:' + r.format + ':' + r.settings.model); if (state.exportError) throw state.exportError; return state.sid; },
      songLength: async (r) => { calls.push('length:' + r.subtune); return state.lengthMs; },
      render: async (req) => { calls.push('render:' + req.subtune + ':' + req.skipMs + ':' + req.lengthMs + ':' + req.bytes.length); return { wav: new ArrayBuffer(52), frames: 4410 }; }
    }),
    arrangeRequest: (bytes, subtune, start, end) => ({ engine: 'sidplay', bytes, subtune, skipMs: start, lengthMs: end }),
    audioBufferOfWav: () => ({ numberOfChannels: 2, getChannelData: () => Float32Array.from([0, -state.peak, 0]) })
  };
  const model = { serialize: () => Uint8Array.from([71, 84, 83, 53]), subtuneCount: () => 2 };
  const editor = (extra) => Arr.editorPayload({ host, model, song: { name: 'My Song' }, subtune: 1, settings: { model: 2 }, name: 'My Song', defaultMs: 180000, ...extra });

  let r = await editor();
  p6assert.deepEqual(calls, ['export:sid:2', 'length:1', 'render:1:0:180000:6'], 'export with the editor settings, measure, then render the exported .sid');
  p6assert.equal(r.payload.kind, 'sid');
  p6assert.equal(r.payload.song, state.sid, 'the clip carries the exported .sid');
  p6assert.deepEqual([r.payload.subtune, r.payload.start, r.payload.end, r.payload.frames, r.payload.name], [1, 0, 180000, 4410, 'My Song #2'], 'subtune, span, frames and name');
  p6assert.ok(r.payload.buffer, 'the rendered buffer travels with the payload');

  state.lengthMs = 61234;
  r = await editor({ subtune: 7 });
  p6assert.deepEqual([r.payload.subtune, r.payload.end], [1, 61234], 'the subtune is clamped and a measured length is kept');

  calls.length = 0;
  state.sid = new Uint8Array(128 * 1024 + 1);
  r = await editor();
  p6assert.deepEqual(r, { error: 'sd_arr_too_large' }, 'a .sid above 128 KiB is refused');
  p6assert.ok(!calls.some((c) => c.startsWith('render')), 'nothing renders for a refused file');
  state.sid = Uint8Array.from([80, 83, 73, 68, 0, 2]);

  state.exportError = Object.assign(new Error('relocation failed'), { code: 31, engineCode: -7 });
  r = await editor();
  p6assert.deepEqual(r, { error: 'sd_arr_failed', detail: 'relocation failed' }, 'an export failure keeps the relocator message');
  state.exportError = null;

  state.peak = 0;
  r = await editor();
  p6assert.deepEqual(r, { error: 'sd_arr_empty' }, 'silence is not sent');
  state.peak = 0.5;

  r = await editor({ song: null });
  p6assert.deepEqual(r, { error: 'sd_arr_no_song' }, 'no song, nothing to send');

  // Player: PSID/RSID only, the known length, the title and subtune in the name.
  const psid = new Uint8Array(0x7c + 64);
  psid.set([80, 83, 73, 68, 0, 2]);
  p6assert.equal(Abi.isSidBytes(psid), true, 'the fixture is a PSID file');
  const player = (current) => Arr.playerPayload({ host, abi: Abi, current, defaultMs: 180000 });
  calls.length = 0;
  r = await player({ bytes: psid, name: 'Folder/Cool Tune.sid', subtune: 2, info: { title: 'Cool Tune', subtunes: 5 }, lengthMs: 61000 });
  p6assert.deepEqual(calls, ['render:2:0:61000:' + psid.length], 'the Player renders the open file with its length');
  p6assert.deepEqual([r.payload.kind, r.payload.subtune, r.payload.start, r.payload.end, r.payload.name], ['sid', 2, 0, 61000, 'Cool Tune #3']);
  p6assert.deepEqual([...r.payload.song], [...psid], 'the clip carries the file bytes');
  r = await player({ bytes: psid, name: 'x/Untitled Tune.sid', subtune: 0, info: { title: '', subtunes: 1 }, lengthMs: 900000 });
  p6assert.deepEqual([r.payload.end, r.payload.name], [900000, 'Untitled Tune'], 'a 15-minute length stays; the file stem names a tune without title');
  r = await player({ bytes: psid, name: 't.sid', subtune: 0, info: { subtunes: 1 }, lengthMs: 0 });
  p6assert.equal(r.payload.end, 180000, 'an unknown length uses the default');
  r = await player({ bytes: Uint8Array.from([77, 46, 75, 46]), name: 'a.mod', subtune: 0, info: {}, lengthMs: 1000 });
  p6assert.deepEqual(r, { error: 'sd_arr_not_sid' }, 'only PSID and RSID files go to Arrange');
  const big = new Uint8Array(128 * 1024 + 1);
  big.set([82, 83, 73, 68, 0, 2]);
  r = await player({ bytes: big, name: 'big.sid', subtune: 0, info: {}, lengthMs: 1000 });
  p6assert.deepEqual(r, { error: 'sd_arr_too_large' }, 'a file above 128 KiB is refused');
  r = await player(null);
  p6assert.deepEqual(r, { error: 'sd_arr_no_song' }, 'no open file, nothing to send');
}

// Plan 6: the Arrange module is wired into the panel, the bundle and the CSS.
function p6Wiring() {
  const panel = p6Text('ui/js/desktop/apps/synth-studio-sid.js');
  p6assert.ok(panel.includes('SynthStudioSidArrange.create('), 'the panel creates the Arrange module');
  const bundles = p6Text('scripts/build-ui-bundles.js');
  const pl = bundles.indexOf("'ui/js/desktop/apps/synth-studio-sid-player.js'");
  const ar = bundles.indexOf("'ui/js/desktop/apps/synth-studio-sid-arrange.js'");
  const pn = bundles.indexOf("'ui/js/desktop/apps/synth-studio-sid.js'");
  p6assert.ok(pl > 0 && ar > pl && pn > ar, 'the Arrange module sits between the Player and the panel in the SID bundle');
  p6assert.ok(p6Text('ui/js/desktop/bundles/synth-studio-sid.bundle.js').includes('root.SynthStudioSidArrange = api'), 'the SID bundle carries the Arrange module');
  const css = p6Text('ui/css/desktop-app-synth-studio-sid.css');
  const at = css.indexOf('/* ---- plan 6: menus ---- */');
  p6assert.ok(at >= 0 && css.indexOf('.ss-sd .ss-sd-menu {', at) > at, 'the menu CSS lives in the plan 6 section');
  const src = p6Text('ui/js/desktop/apps/synth-studio-sid-arrange.js');
  for (const id of ['demos', 'send-arrange', 'pl-send-arrange']) p6assert.ok(src.includes("id: '" + id + "'"), 'toolbar action ' + id);
  p6assert.ok(src.split('\n').length < 800, 'the Arrange module stays under 800 lines');
}
```

Add `await p6Payloads();` and `p6Wiring();` as the last two lines of `p6Arrange()`.

- [ ] **Step 2: Run it and see it fail**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs`
Expected: exit code 1 with `AssertionError [ERR_ASSERTION]: the clip file limit is 128 KiB` (the plan 2b placeholder defines nothing).

- [ ] **Step 3: Implement**

Pre-checks:
- Shared files must be clean: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- ui/js/desktop/apps/synth-studio-sid.js ui/css/desktop-app-synth-studio-sid.css ui/js/desktop/bundles/synth-studio-sid.bundle.js; $LASTEXITCODE`. Expected: `0`. If anything is dirty, stop and report.
- No other agent may have uncommitted SID files: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git status --porcelain -- ui/js/desktop/apps/synth-studio-sid* ui/css/desktop-app-synth-studio-sid.css`. Expected: only your own `scripts/test-synth-studio-sid.mjs` edit, which this pathspec does not list. If anything else shows up, stop and report.
- Panel contract:
  - Run `Set-Location C:\Users\Andi\Documents\repo\AuraGo; Select-String -Path ui\js\desktop\apps\synth-studio-sid.js -Pattern 'SynthStudioSidPlayer\.create\(','toolbar:','abort\(\)','openBytes'`.
  - Note the identifiers you find: VIEW (the ViewContext object passed to `SynthStudioSidPlayer.create`; the Tracker panel calls it `viewCtx`), OPTS (the panel options; `o` in the Tracker), PLAYER (the Player module; `modules.player` in the Tracker).
  - Confirm that the panel's `dispose` aborts the controller behind `VIEW.signal` (`ac.abort()` in the Tracker), so the Arrange module disposes itself.
  - Read the panel's `openBytes` and confirm that an editor load asks before it replaces a modified song and resolves `false` on No (the Tracker's `confirmReplace`).
  - If the abort or the confirm is missing, stop and report.

Impact: the edit lands in the panel factory `create`:
- `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "create" --direction upstream --repo .`
- `create` is ambiguous across the repo. Take the candidate in `ui/js/desktop/apps/synth-studio-sid.js`, then confirm its only caller with `Select-String -Path ui\js\desktop\apps\synth-studio.js -Pattern 'SynthStudioSid\.create'` (expected: one match in `ensureSid`). Report the risk.

Create `ui/js/desktop/apps/synth-studio-sid-arrange.js`:

```js
// SPDX-License-Identifier: MIT
// SID Studio (plan 6): the Demos menu and Send to Arrange from the editor and the Player.
// Adapted from synth-studio-tracker-content.js. A view module created by the panel:
// SynthStudioSidArrange.create(viewCtx, {sendToArrange, player: () => playerModule}) ->
// {dispose(), toggleDemos(button?), sendFromEditor(button?), sendFromPlayer(button?)}.
// editorPayload() and playerPayload() build the Send to Arrange payload without any DOM.
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.SynthStudioSidArrange = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
  'use strict';

  const LIMIT = 128 * 1024;   // plan 0: a sid clip carries at most 128 KiB
  const MAX_MS = 900000;      // plan 0: 0 <= start < end <= 900000 ms
  const DEFAULT_MS = 180000;  // SynthStudioSidPlayer.DEFAULT_SECONDS * 1000
  const DOT = ' ' + String.fromCodePoint(0xb7) + ' ';

  function u8(bytes) {
      if (bytes instanceof Uint8Array) return bytes;
      if (bytes instanceof ArrayBuffer) return new Uint8Array(bytes);
      if (bytes && bytes.buffer instanceof ArrayBuffer) return new Uint8Array(bytes.buffer, bytes.byteOffset || 0, bytes.byteLength);
      return new Uint8Array(0);
  }

  // File name without folders and extension.
  function stem(name) {
      return String(name || '').replace(/^.*[\\/]/, '').replace(/\.[^.]*$/, '');
  }

  // Clip names are plain text of at most 96 characters (synth-studio-model.js text()). Control
  // characters are dropped; with several subtunes the name ends in "#<subtune+1>".
  function clipName(base, subtune, subtunes) {
      let s = Array.from(String(base || '')).filter((c) => { const n = c.codePointAt(0); return n >= 32 && n !== 127; }).join('').trim();
      if (!s) s = 'SID';
      s = Array.from(s).slice(0, 80).join('').trim();
      return (Number(subtunes) | 0) > 1 ? s + ' #' + ((Number(subtune) | 0) + 1) : s;
  }

  // The clip length in ms. The editor's songLength returns MAX_MS when it hit the cap (a song that
  // never ends): then, and for unusable values, the Player default applies. The Player keeps 15 minutes.
  function clipLength(ms, defaultMs, capped) {
      const d = Math.round(Number(defaultMs));
      const fallback = Number.isFinite(d) && d >= 1 ? Math.min(MAX_MS, d) : DEFAULT_MS;
      const n = Math.round(Number(ms));
      if (!Number.isFinite(n) || n < 1) return fallback;
      if (n >= MAX_MS) return capped ? fallback : MAX_MS;
      return n;
  }

  function peakOf(buffer) {
      let peak = 0;
      for (let c = 0; c < buffer.numberOfChannels; c++) {
          const d = buffer.getChannelData(c);
          for (let i = 0; i < d.length; i++) { const v = d[i] < 0 ? -d[i] : d[i]; if (v > peak) peak = v; }
      }
      return peak;
  }

  async function renderClip(host, bytes, subtune, end) {
      const out = await host.renderer().render(host.arrangeRequest(bytes, subtune, 0, end));
      return { buffer: host.audioBufferOfWav(out.wav), frames: out.frames };
  }

  // Editor (plan 0, g): export the song to .sid on goatexport, measure it on goat, render the .sid on
  // sidplay. o = {host, model, song, subtune, settings, name, defaultMs} -> {payload} | {error, detail?}
  async function editorPayload(o) {
      const host = o.host;
      const Model = o.model;
      const song = o.song;
      if (!song) return { error: 'sd_arr_no_song' };
      const rend = host.renderer();
      let sng;
      let sid;
      try {
          sng = Model.serialize(song);
          sid = u8(await rend.exportSong({ bytes: sng, format: 'sid', settings: o.settings }));
      } catch (err) {
          return { error: 'sd_arr_failed', detail: err && err.code === 31 && err.message ? String(err.message) : '' };
      }
      if (!sid.length) return { error: 'sd_arr_failed', detail: '' };
      if (sid.length > LIMIT) return { error: 'sd_arr_too_large' };
      const subtunes = Math.max(1, Number(Model.subtuneCount(song)) | 0);
      const subtune = Math.max(0, Math.min(subtunes - 1, Number(o.subtune) | 0));
      let ms = 0;
      try { ms = await rend.songLength({ bytes: sng, subtune, settings: o.settings }); } catch (_err) { ms = 0; }
      const end = clipLength(ms, o.defaultMs, true);
      let r;
      try { r = await renderClip(host, sid, subtune, end); } catch (_err) { return { error: 'sd_arr_failed', detail: '' }; }
      if (!peakOf(r.buffer)) return { error: 'sd_arr_empty' };
      return { payload: { kind: 'sid', song: sid, buffer: r.buffer, frames: r.frames, subtune, start: 0, end, name: clipName(o.name, subtune, subtunes) } };
  }

  // Player: render the open PSID/RSID file with its known length.
  // o = {host, abi, current: {bytes, name, subtune, info, lengthMs}|null, defaultMs} -> {payload} | {error}
  async function playerPayload(o) {
      const cur = o.current;
      if (!cur || !cur.bytes) return { error: 'sd_arr_no_song' };
      const bytes = u8(cur.bytes);
      if (!o.abi || typeof o.abi.isSidBytes !== 'function' || !o.abi.isSidBytes(bytes)) return { error: 'sd_arr_not_sid' };
      if (bytes.length > LIMIT) return { error: 'sd_arr_too_large' };
      const info = cur.info || {};
      const subtunes = Math.max(1, Number(info.subtunes) | 0);
      const subtune = Math.max(0, Math.min(255, Number(cur.subtune) | 0));
      const end = clipLength(cur.lengthMs, o.defaultMs, false);
      let r;
      try { r = await renderClip(o.host, bytes, subtune, end); } catch (_err) { return { error: 'sd_arr_failed', detail: '' }; }
      if (!peakOf(r.buffer)) return { error: 'sd_arr_empty' };
      const base = String(info.title || '').trim() || stem(cur.name);
      return { payload: { kind: 'sid', song: bytes.slice(), buffer: r.buffer, frames: r.frames, subtune, start: 0, end, name: clipName(base, subtune, subtunes) } };
  }

  function clockOf(ms) {
      const s = Math.max(0, Math.round(Number(ms) / 1000) || 0);
      return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  function create(view, opts) {
      const o = opts || {};
      const tr = view.tr;
      const host = view.host;
      const Model = view.model || root.SynthStudioSidModel;
      const base = (host.ASSETS && host.ASSETS.demos) || '/js/desktop/apps/sid-demos/';
      let disposed = false;
      let demoList = null;
      let demoBusy = false;
      let sending = false;
      let open = null; // {menu, button} of the open menu

      const listen = (el, type, fn, capture) => el.addEventListener(type, fn, { signal: view.signal, capture: !!capture });
      const button = (id) => view.root.querySelector('[data-sd-action="' + id + '"]');
      const pick = (b, id) => (b && b.nodeType === 1 ? b : button(id));
      const items = (m) => Array.prototype.slice.call(m.querySelectorAll('[role=menuitem]'));
      const formatMs = (ms) => (Model && typeof Model.formatMs === 'function' ? Model.formatMs(ms) : clockOf(ms));
      const defaultMs = () => ((root.SynthStudioSidPlayer && root.SynthStudioSidPlayer.DEFAULT_SECONDS) || DEFAULT_MS / 1000) * 1000;
      const say = (key, detail) => view.notice(tr(key) + (detail ? ' ' + detail : ''));

      function makeMenu(b) {
          if (!b) return null;
          let m = view.root.querySelector('[data-sd-demomenu]');
          if (!m) {
              m = root.document.createElement('div');
              m.className = 'ss-sd-menu';
              m.setAttribute('data-sd-demomenu', '');
              m.setAttribute('role', 'menu');
              m.hidden = true;
              b.insertAdjacentElement('afterend', m);
              if (b.parentElement) b.parentElement.classList.add('ss-sd-menu-anchor');
          }
          b.setAttribute('aria-haspopup', 'menu');
          return { menu: m, button: b };
      }

      function closeMenu(refocus) {
          if (!open) return;
          const ref = open;
          open = null;
          ref.menu.hidden = true;
          ref.button.setAttribute('aria-expanded', 'false');
          if (refocus && !ref.button.disabled) ref.button.focus();
      }

      function showMenu(ref, entries) {
          closeMenu(false);
          ref.menu.textContent = '';
          for (const e of entries) {
              const it = root.document.createElement('button');
              it.type = 'button';
              it.setAttribute('role', 'menuitem');
              it.tabIndex = -1;
              for (const [k, v] of Object.entries(e.data)) it.setAttribute(k, v);
              const t = root.document.createElement('b');
              t.textContent = e.title;
              it.appendChild(t);
              if (e.sub) {
                  const s = root.document.createElement('small');
                  s.textContent = e.sub;
                  it.appendChild(s);
              }
              ref.menu.appendChild(it);
          }
          ref.menu.style.left = ref.button.offsetLeft + 'px';
          ref.menu.hidden = false;
          ref.button.setAttribute('aria-expanded', 'true');
          open = ref;
          const first = items(ref.menu)[0];
          if (first) first.focus();
      }

      // ---- demos ------------------------------------------------------------------------------
      async function toggleDemos(b) {
          if (open) { closeMenu(true); return; }
          if (demoBusy || disposed) return;
          const ref = makeMenu(pick(b, 'demos'));
          if (!ref) return;
          let list = demoList;
          if (!list) {
              try { list = await host.demos(); } catch (_err) { list = []; }
          }
          if (disposed) return;
          if (!Array.isArray(list) || !list.length) { say('sd_demo_failed'); return; }
          demoList = list;
          showMenu(ref, list.map((d) => ({
              title: String(d.title || d.id),
              sub: [d.style, d.lengthMs ? formatMs(d.lengthMs) : ''].filter(Boolean).join(DOT),
              data: { 'data-sd-demo': String(d.id) }
          })));
      }

      async function loadDemo(id) {
          const d = (demoList || []).find((x) => String(x.id) === String(id));
          if (!d || !d.sng || demoBusy || disposed) return;
          closeMenu(true);
          demoBusy = true;
          try {
              let bytes;
              try { bytes = u8(await host.fetchBytes(base + String(d.sng).replace(/^\/+/, ''))); } catch (_err) { bytes = null; }
              if (disposed) return;
              if (!bytes || !bytes.length) { say('sd_demo_failed'); return; }
              // The panel's openBytes asks before it replaces a modified song and resolves false on No.
              const ok = await view.openBytes(bytes, String(d.sng), { view: 'editor' });
              if (!ok || disposed) return;
              if (d.settings && typeof d.settings === 'object') view.settings.set(d.settings);
              view.notice(tr('sd_demo_loaded', { title: String(d.title || d.id) }));
          } catch (_err) {
              if (!disposed) say('sd_demo_failed');
          } finally {
              demoBusy = false;
          }
      }

      // ---- Send to Arrange --------------------------------------------------------------------
      async function send(b, build) {
          if (sending || disposed || view.blocked()) return;
          if (view.readonly()) { view.notice(tr('readonly')); return; }
          sending = true;
          if (b) { b.disabled = true; b.setAttribute('aria-busy', 'true'); }
          say('sd_arr_rendering');
          try {
              const r = await build();
              if (disposed) return;
              if (r.error) { say(r.error, r.detail); return; }
              await o.sendToArrange(r.payload);
          } catch (_err) {
              if (!disposed) say('sd_arr_failed');
          } finally {
              sending = false;
              if (b) { b.disabled = false; b.removeAttribute('aria-busy'); }
          }
      }

      function sendFromEditor(b) {
          closeMenu(false);
          const ed = view.editor();
          const song = ed ? ed.song : null;
          const sel = view.selection.get() || {};
          const name = (song && String(song.name || '').trim()) || String(view.docName() || '').trim() || tr('mode_sid');
          return send(pick(b, 'send-arrange'), () => editorPayload({
              host, model: Model, song, subtune: sel.subtune, settings: view.settings.get(), name, defaultMs: defaultMs()
          }));
      }

      function sendFromPlayer(b) {
          closeMenu(false);
          const p = typeof o.player === 'function' ? o.player() : null;
          const current = p && typeof p.current === 'function' ? p.current() : null;
          return send(pick(b, 'pl-send-arrange'), () => playerPayload({ host, abi: root.SynthStudioSidAbi, current, defaultMs: defaultMs() }));
      }

      // ---- wiring ------------------------------------------------------------------------------
      view.toolbar.addAction({ id: 'demos', label: tr('sd_demo_menu'), view: 'editor', run: (b) => toggleDemos(b) });
      if (typeof o.sendToArrange === 'function') {
          view.toolbar.addAction({ id: 'send-arrange', label: tr('sd_arr_send'), view: 'editor', run: (b) => sendFromEditor(b) });
          view.toolbar.addAction({ id: 'pl-send-arrange', label: tr('sd_arr_send'), view: 'player', run: (b) => sendFromPlayer(b) });
      }

      listen(view.root, 'click', (e) => {
          const it = e.target && e.target.closest ? e.target.closest('.ss-sd-menu [role=menuitem]') : null;
          if (it && it.hasAttribute('data-sd-demo')) loadDemo(it.getAttribute('data-sd-demo'));
      });
      // Capture phase: menu navigation wins over the editor's keyboard handling.
      listen(view.root, 'keydown', (e) => {
          if (!open) return;
          const list = items(open.menu);
          const i = list.indexOf(root.document.activeElement);
          let n = -1;
          if (e.key === 'ArrowDown') n = (i + 1) % list.length;
          else if (e.key === 'ArrowUp') n = (i <= 0 ? list.length : i) - 1;
          else if (e.key === 'Home') n = 0;
          else if (e.key === 'End') n = list.length - 1;
          else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(true); return; }
          else if (e.key === 'Tab') { closeMenu(false); return; }
          else return;
          e.preventDefault();
          e.stopPropagation();
          if (list[n]) list[n].focus();
      }, true);
      listen(root.document, 'pointerdown', (e) => {
          if (!open || !e.target || !e.target.closest) return;
          if (e.target.closest('.ss-sd-menu') || e.target.closest('[data-sd-action="demos"]')) return;
          closeMenu(false);
      });

      function dispose() {
          if (disposed) return;
          disposed = true;
          closeMenu(false);
          for (const m of view.root.querySelectorAll('.ss-sd-menu')) m.remove();
      }
      // The panel aborts view.signal in its dispose(); the listeners above go with it.
      if (view.signal) view.signal.addEventListener('abort', dispose, { once: true });

      return { dispose, toggleDemos, sendFromEditor, sendFromPlayer };
  }

  return { create, editorPayload, playerPayload, clipName, clipLength, LIMIT, MAX_MS };
});
```

In `ui/js/desktop/apps/synth-studio-sid.js`, insert directly after the statement that creates the Player module (the line with `SynthStudioSidPlayer.create(`). Replace VIEW, OPTS and PLAYER with the identifiers from the pre-check; the Tracker names would give `viewCtx`, `o.sendToArrange` and `modules.player`:

```js
      // Plan 6: Demos menu and Send to Arrange (editor and Player); it disposes itself when VIEW.signal aborts.
      if (globalThis.SynthStudioSidArrange) globalThis.SynthStudioSidArrange.create(VIEW, { sendToArrange: OPTS.sendToArrange, player: () => PLAYER || null });
```

In `ui/css/desktop-app-synth-studio-sid.css`, put this under the existing header `/* ---- plan 6: menus ---- */`, replacing any placeholder comment plan 2b left in that section:

```css
/* ---- plan 6: menus ---- */
.ss-sd .ss-sd-menu-anchor { position: relative; }
.ss-sd .ss-sd-menu {
  position: absolute; z-index: 30; top: calc(100% + 4px); min-width: 232px; max-height: min(60vh, 420px); overflow: auto;
  display: flex; flex-direction: column; gap: 2px; padding: 4px;
  background: var(--ss-panel); border: 1px solid var(--ss-border); border-radius: 6px;
  box-shadow: 0 10px 26px color-mix(in srgb, var(--ss-bg) 70%, transparent);
}
.ss-sd .ss-sd-menu[hidden] { display: none; }
.ss-sd .ss-sd-menu > button {
  display: flex; flex-direction: column; align-items: flex-start; gap: 2px; padding: 7px 10px; text-align: left; cursor: pointer;
  color: var(--ss-text); background: transparent; border: 0; border-radius: 4px; font: inherit;
}
.ss-sd .ss-sd-menu > button b { font-weight: 600; font-size: 12px; letter-spacing: .04em; }
.ss-sd .ss-sd-menu > button small { font-size: 11px; color: var(--ss-muted); }
.ss-sd .ss-sd-menu > button:hover,
.ss-sd .ss-sd-menu > button:focus-visible { background: var(--ss-hover); outline: 1px solid var(--ss-accent); outline-offset: -1px; }
.ss-sd [data-sd-action="send-arrange"][aria-busy="true"],
.ss-sd [data-sd-action="pl-send-arrange"][aria-busy="true"] { opacity: .6; cursor: progress; }
```

Regenerate the bundles:

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; npm run build:ui; git status --porcelain -- ui/js/desktop/bundles`
Expected: `build:ui` exits 0 and `synth-studio-sid.bundle.js` shows as modified. Leave every other bundle the build touched unstaged and unrestored.

`p2bWiring` already lists the arrange part and skips its placeholder check once the placeholder marker line is gone, so it needs no change.

- [ ] **Step 4: Run it and see it pass**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs; npm run check:ui`
Expected: `synth-studio-sid: all checks passed`. `check:ui` exits 0. If it fails only on a bundle that is not a Synth Studio bundle, note that bundle and continue (plan 0, section 4).

- [ ] **Step 5: GitNexus + commit**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add ui/js/desktop/apps/synth-studio-sid-arrange.js ui/js/desktop/apps/synth-studio-sid.js ui/css/desktop-app-synth-studio-sid.css ui/js/desktop/bundles/synth-studio-sid.bundle.js scripts/test-synth-studio-sid.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: the new module's symbols, the panel's `create`, the bundle list and the regenerated bundle, with `partial` and `truncated` false.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --stat -- ui/js/desktop/apps/synth-studio-sid-arrange.js ui/js/desktop/apps/synth-studio-sid.js ui/css/desktop-app-synth-studio-sid.css ui/js/desktop/bundles/synth-studio-sid.bundle.js scripts/test-synth-studio-sid.mjs && git commit -m "feat(sid): Demos menu and Send to Arrange from the editor and the Player" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- ui/js/desktop/apps/synth-studio-sid-arrange.js ui/js/desktop/apps/synth-studio-sid.js ui/css/desktop-app-synth-studio-sid.css ui/js/desktop/bundles/synth-studio-sid.bundle.js scripts/test-synth-studio-sid.mjs`

---

### Task 6: Tracker Player hand-off

**Files:**
- Modify: `ui/js/desktop/apps/synth-studio-tracker-player.js:247` (insert after the size check in `open()`, verified at `eb65ec846`)
- Modify: `ui/js/desktop/apps/synth-studio.js`. Insert directly after the plan 2b line `if (workspace.isSid?.()) ensureSid()?.activate?.(true, { restored: true });`, which comes after `if (workspace.isTracker?.()) …` (line 226 at `eb65ec846`).
- Modify (generated): `ui/js/desktop/bundles/synth-studio-tracker.bundle.js`
- Test: `scripts/test-synth-studio-sid.mjs` (section `p6Arrange`)

- [ ] **Step 1: Write the failing test**

Insert directly above `async function p6Arrange()`:

```js
// Plan 6: PSID/RSID files dropped or opened in the Tracker Player go to the SID Player (static checks of
// both ends of the aurago:synth-studio-open-sid event; the browser test runs the real flow).
function p6Handoff() {
  const tp = p6Text('ui/js/desktop/apps/synth-studio-tracker-player.js');
  const size = tp.indexOf('if (data.length > MAX_FILE_BYTES)');
  const hand = tp.indexOf('root.SynthStudioSidAbi?.isSidBytes?.(data)');
  const comp = tp.indexOf('let companions = ');
  p6assert.ok(size > 0 && hand > size && comp > hand, 'the SID hand-off sits between the size check and the companion files');
  const block = tp.slice(hand, comp);
  p6assert.ok(block.includes("await v.confirm(tr('sd_handoff_title'), tr('sd_handoff_text'))"), 'the hand-off asks first');
  p6assert.ok(block.includes("new CustomEvent('aurago:synth-studio-open-sid', { bubbles: true, detail: { bytes: data, name: label, path: String(o.path || '') } })"), 'the hand-off event carries bytes, name and path');
  p6assert.ok(block.includes('return false;'), 'the Tracker Player does not load the file');
  const app = p6Text('ui/js/desktop/apps/synth-studio.js');
  const after = app.indexOf('if (workspace.isSid?.()) ensureSid()?.activate?.(true, { restored: true });');
  const at = app.indexOf("root.addEventListener('aurago:synth-studio-open-sid'");
  p6assert.ok(after > 0 && at > after, 'synth-studio.js listens after ensureSid is set up');
  const listener = app.slice(at, app.indexOf('}, { signal });', at));
  p6assert.ok(listener.includes('[data-work-tab="sid"]'), 'the listener opens the SID tab');
  p6assert.ok(listener.includes("ensureSid()?.openBytes(d.bytes, d.name || 'tune.sid', { view: 'player', path: d.path || '' })"), 'the listener opens the file in the SID Player');
  p6assert.ok(p6Text('ui/js/desktop/bundles/synth-studio-tracker.bundle.js').includes('aurago:synth-studio-open-sid'), 'the tracker bundle carries the hand-off');
}
```

Add `p6Handoff();` as the last line of `p6Arrange()`.

- [ ] **Step 2: Run it and see it fail**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs`
Expected: exit code 1 with `AssertionError [ERR_ASSERTION]: the SID hand-off sits between the size check and the companion files`.

- [ ] **Step 3: Implement**

Pre-checks:
- `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- ui/js/desktop/apps/synth-studio-tracker-player.js ui/js/desktop/apps/synth-studio.js ui/js/desktop/bundles/synth-studio-tracker.bundle.js; $LASTEXITCODE`. Expected: `0`. Otherwise stop and report.
- Run `Set-Location C:\Users\Andi\Documents\repo\AuraGo; Select-String -Path ui\js\desktop\apps\synth-studio-tracker-player.js -Pattern 'MAX_FILE_BYTES\) \{ say'`. Expected: one match, at line 247.

Impact:
- `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "open" --direction upstream --repo .`
- `open` is ambiguous. Take the candidate in `synth-studio-tracker-player.js`. Its callers are the Tracker panel's `openBytes`/`toPlayer`, the Player's own open, upload, folder and recent paths, and drag-and-drop. Confirm with `Select-String -Path ui\js\desktop\apps\synth-studio-tracker*.js -Pattern 'player\.open\(|\bopen\('`. Report the risk.
- `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "render" --direction upstream --repo .`. The listener goes into the `render(host, id, context)` app factory of `synth-studio.js`; take that candidate and report.

In `ui/js/desktop/apps/synth-studio-tracker-player.js`, directly after line 247:

```js
          if (data.length > MAX_FILE_BYTES) { say(tr('tk_pl_err_too_large', { name: label }), 'error'); return false; }
```

insert:

```js
          // Plan 6 (SID Studio): PSID/RSID files belong to the SID Player; offer the hand-off instead of failing.
          if (root.SynthStudioSidAbi?.isSidBytes?.(data)) {
              if (await v.confirm(tr('sd_handoff_title'), tr('sd_handoff_text'))) v.root.dispatchEvent(new CustomEvent('aurago:synth-studio-open-sid', { bubbles: true, detail: { bytes: data, name: label, path: String(o.path || '') } }));
              return false;
          }
```

`v.confirm` (`ask`) and `v.root` (`tk`, inside the app root) come from the Tracker ViewContext at `synth-studio-tracker.js:532`. The check runs before `busy = true` (line 251), so nothing needs resetting.

In `ui/js/desktop/apps/synth-studio.js`, directly after the plan 2b line `if (workspace.isSid?.()) ensureSid()?.activate?.(true, { restored: true });`, insert:

```js
        // Plan 6: the Tracker Player hands PSID/RSID files to the SID Player.
        root.addEventListener('aurago:synth-studio-open-sid', e => {
            const d = e.detail || {};
            if (disposed || !d.bytes) return;
            root.querySelector('[data-work-tab="sid"]')?.click();
            ensureSid()?.openBytes(d.bytes, d.name || 'tune.sid', { view: 'player', path: d.path || '' });
        }, { signal });
```

Regenerate the bundles:

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; npm run build:ui; git status --porcelain -- ui/js/desktop/bundles`
Expected: `synth-studio-tracker.bundle.js` is modified. Leave other bundles unstaged.

- [ ] **Step 4: Run it and see it pass**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs; node scripts/test-synth-studio-tracker.mjs`
Expected: `synth-studio-sid: all checks passed`, then `synth-studio-tracker: all checks passed`.

- [ ] **Step 5: GitNexus + commit**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add ui/js/desktop/apps/synth-studio-tracker-player.js ui/js/desktop/apps/synth-studio.js ui/js/desktop/bundles/synth-studio-tracker.bundle.js scripts/test-synth-studio-sid.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: the Tracker Player `open`, the app factory in `synth-studio.js`, the tracker bundle and the test file, with `partial` and `truncated` false.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --stat -- ui/js/desktop/apps/synth-studio-tracker-player.js ui/js/desktop/apps/synth-studio.js ui/js/desktop/bundles/synth-studio-tracker.bundle.js scripts/test-synth-studio-sid.mjs && git commit -m "feat(sid): Tracker Player hands SID files to the SID Player" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- ui/js/desktop/apps/synth-studio-tracker-player.js ui/js/desktop/apps/synth-studio.js ui/js/desktop/bundles/synth-studio-tracker.bundle.js scripts/test-synth-studio-sid.mjs`

---

### Task 7: Browser test (plan 6 block)

**Files:**
- Modify: `ui/desktop_synth_studio_browser_test.go`. Insert directly above the line `// ---- SID end ----` (the SID section that plan 2b put after `// ---- Tracker end ----`, line 723 at `eb65ec846`).
- Test: the same file (`TestDesktopSynthStudioBrowser`)

The block does three things:
- loads the shortest demo from the Demos menu, plays it and sends it to Arrange;
- opens the shortest single-SID PSID tune from `hvsc/index.json` in the Player, plays it and sends it to Arrange;
- hands another tune to SID Studio through the Tracker Player.

It needs no new imports: `fmt` is already imported.

- [ ] **Step 1: Write the browser-test block**

Check that the file is clean: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- ui/desktop_synth_studio_browser_test.go; $LASTEXITCODE`. Expected: `0`. Otherwise stop and report.

Insert directly above `// ---- SID end ----` (Go, tab-indented one level as in the surrounding test body):

```go
	// Plan 6: a demo from the Demos menu plays and goes to Arrange as a sid clip, a shipped HVSC tune
	// plays in the Player and goes to Arrange, and the Tracker Player hands a .sid file to SID Studio.
	{
		p6Wait := func(name, cond string, seconds int) {
			t.Helper()
			check(name, `async()=>{const ok=()=>{try{return !!(`+cond+`)}catch(e){return false}};const end=Date.now()+`+fmt.Sprint(seconds*1000)+`;while(Date.now()<end){if(ok())return true;await new Promise(r=>setTimeout(r,100))}return ok()}`)
		}
		sdDemo := page.MustEval(`async()=>{
			const l=await (await fetch('/js/desktop/apps/sid-demos/demos.json')).json();
			if(!Array.isArray(l)||l.length!==5)return '';
			const d=l.slice().sort((a,b)=>a.lengthMs-b.lengthMs)[0];
			const sng=new Uint8Array(await (await fetch('/js/desktop/apps/sid-demos/'+d.sng)).arrayBuffer());
			const idx=await (await fetch('/js/vendor/sid/hvsc/index.json')).json();
			const len=x=>Number((x.lengths||[])[x.startSubtune||0])||1e9;
			const pool=idx.tunes.filter(x=>x.format==='PSID'&&x.sids===1&&!x.basic).sort((a,b)=>len(a)-len(b));
			const tune=pool[0],other=pool.find(x=>x.title!==(tune&&tune.title));
			if(!tune||!other)return '';
			const get=async x=>new Uint8Array(await (await fetch('/js/vendor/sid/hvsc/'+x.file)).arrayBuffer());
			const b64=b=>{let s='';for(let i=0;i<b.length;i+=4096)s+=String.fromCharCode.apply(null,b.subarray(i,i+4096));return btoa(s)};
			const tuneBytes=await get(tune),otherBytes=await get(other);
			window.__p6={sng,tuneBytes,otherBytes,tuneB64:b64(tuneBytes),tuneTitle:SynthStudioSidModel.parseSidHeader(tuneBytes).title,otherTitle:SynthStudioSidModel.parseSidHeader(otherBytes).title};
			return d.id;
		}`).Str()
		if sdDemo == "" {
			t.Fatal("SID: sid-demos/demos.json must list five demos and hvsc/index.json two single-SID PSID tunes")
		}
		page.MustElement("[data-work-tab=sid]").MustClick()
		p6Wait("SID: the panel is ready", `!!document.querySelector('.ss-sd[data-sd-ready]')`, 30)
		page.MustEval(`()=>{const r=document.querySelector('.ss-sd');if(r.dataset.sdView!=='editor')r.querySelector('[data-sd-action="view-editor"]').click()}`)
		p6Wait("SID: the editor view is shown", `document.querySelector('.ss-sd').dataset.sdView==='editor'`, 10)
		page.MustElement(`.ss-sd [data-sd-action="demos"]`).MustClick()
		page.MustElement(`.ss-sd [data-sd-demomenu] [data-sd-demo="` + sdDemo + `"]`).MustClick()
		p6Wait("SID: the demo from the Demos menu is loaded", `(()=>{const s=synthInstance().sid().song(),r=window.__p6.sng;if(!s)return false;const b=SynthStudioSidModel.serialize(s);return b.length===r.length&&b.every((v,i)=>v===r[i])})()`, 30)
		page.MustElement(`.ss-sd [data-sd-action="play-song"]`).MustClick()
		p6Wait("SID: the demo is audible", `document.querySelector('.ss-sd').dataset.sdPeak==='1'`, 30)
		check("SID: the demo plays without browser errors", `()=>fixtureErrors.length===0&&synthInstance().sid().isPlaying()`)
		page.MustElement(`.ss-sd [data-sd-action="stop"]`).MustClick()
		page.MustElement(`.ss-sd [data-sd-action="send-arrange"]`).MustClick()
		p6Wait("SID: the editor clip is rendered", `(()=>{const p=synthInstance().project(),t=p.tracks.find(x=>x.instrument==='audio'&&x.name==='SID'),c=t&&t.clips.find(x=>x.audio&&x.audio.kind==='sid');const b=c&&SynthStudioSidHost.clips.buffer(c);if(!b)return fixtureErrors.length>0;let m=0;for(let k=0;k<b.numberOfChannels;k++){const d=b.getChannelData(k);for(let i=0;i<d.length;i+=7)m=Math.max(m,Math.abs(d[i]))}window.__p6.editorPeak=m;return true})()`, 60)
		check("SID: Send to Arrange adds a rendered sid clip from the editor", `()=>{const t=synthInstance().project().tracks.find(x=>x.instrument==='audio'&&x.name==='SID'),c=t&&t.clips[t.clips.length-1],a=c&&c.audio;return fixtureErrors.length===0&&!!a&&a.kind==='sid'&&a.subtune===0&&a.start===0&&a.end>0&&a.end<=900000&&a.frames>0&&!('mode' in a)&&window.__p6.editorPeak>0}`)
		page.MustElement("[data-work-tab=sid]").MustClick()
		p6Wait("SID: the panel is shown again", `!document.querySelector('[data-sid-panel]').hidden`, 10)
		page.MustEval(`async()=>{await synthInstance().sid().openBytes(window.__p6.tuneBytes,'p6-tune.sid',{view:'player'})}`)
		p6Wait("SID: the Player shows the HVSC tune", `document.querySelector('.ss-sd').dataset.sdView==='player'&&document.querySelector('.ss-sd-player [data-sd-pl-info=title]').textContent.trim()===window.__p6.tuneTitle&&!['loading','error'].includes(document.querySelector('.ss-sd-player').dataset.sdPlState)`, 30)
		page.MustElement(`.ss-sd [data-sd-action="pl-play"]`).MustClick()
		p6Wait("SID: the HVSC tune is audible in the Player", `document.querySelector('.ss-sd-player').dataset.sdPeak==='1'&&document.querySelector('.ss-sd-player').dataset.sdPlState==='playing'`, 30)
		page.MustElement(`.ss-sd [data-sd-action="pl-stop"]`).MustClick()
		page.MustElement(`.ss-sd [data-sd-action="pl-send-arrange"]`).MustClick()
		p6Wait("SID: the Player clip is rendered", `(()=>{const p=synthInstance().project(),t=p.tracks.find(x=>x.instrument==='audio'&&x.name==='SID'),c=t&&t.clips.find(x=>x.audio&&x.audio.kind==='sid'&&x.audio.song===window.__p6.tuneB64);const b=c&&SynthStudioSidHost.clips.buffer(c);if(!b)return fixtureErrors.length>0;let m=0;for(let k=0;k<b.numberOfChannels;k++){const d=b.getChannelData(k);for(let i=0;i<d.length;i+=7)m=Math.max(m,Math.abs(d[i]))}window.__p6.playerPeak=m;return true})()`, 90)
		check("SID: Send to Arrange adds a rendered sid clip from the Player", `()=>{const t=synthInstance().project().tracks.find(x=>x.instrument==='audio'&&x.name==='SID');return fixtureErrors.length===0&&!!t&&t.clips.filter(x=>x.audio&&x.audio.kind==='sid').length===2&&window.__p6.playerPeak>0}`)
		page.MustElement("[data-work-tab=tracker]").MustClick()
		p6Wait("SID: the Tracker panel is shown for the hand-off", `!document.querySelector('[data-tracker-panel]').hidden`, 10)
		page.MustEval(`async()=>{await synthInstance().tracker().openBytes(window.__p6.otherBytes,'p6-handoff.sid',{view:'player'})}`)
		p6Wait("SID: the Tracker Player hands the .sid file to the SID Player", `!document.querySelector('[data-sid-panel]').hidden&&document.querySelector('.ss-sd').dataset.sdView==='player'&&document.querySelector('.ss-sd-player [data-sd-pl-info=title]').textContent.trim()===window.__p6.otherTitle`, 30)
		check("SID: the hand-off leaves no Tracker error and no browser errors", `()=>document.querySelector('.ss-tk-player').dataset.tkPlState!=='error'&&fixtureErrors.length===0`)
	}
```

- [ ] **Step 2: Compile it**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go vet ./ui`
Expected: no output (exit code 0). `go vet` type-checks the test file, so a compile error shows up here.

- [ ] **Step 3: Static check that nothing else changed**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --stat -- ui/desktop_synth_studio_browser_test.go`
Expected: one file, insertions only (about 45 lines), no deletions.

- [ ] **Step 4: GitNexus + commit**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add ui/desktop_synth_studio_browser_test.go; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: `TestDesktopSynthStudioBrowser` changed, with `partial` and `truncated` false.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --stat -- ui/desktop_synth_studio_browser_test.go && git commit -m "test(sid): browser test for Demos, Send to Arrange and the Tracker hand-off" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- ui/desktop_synth_studio_browser_test.go`

- [ ] **Step 5: Run the browser test**

Controller runs: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; $env:AURAGO_RUN_BROWSER_SMOKE='1'; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./ui -run '^TestDesktopSynthStudioBrowser$' -count=1 -timeout 30m`
Expected: `ok`. Subagents never run this step.

---

### Task 8: Documentation and AGENTS.md

**Files:**
- Modify: `documentation/synth-studio.md:14-20, 43-45 (insert after 45), 198 (insert before), 476-479`
- Modify: `documentation/manuals/en/36-synth-studio.md:13, 19-22, 31, 34, 38, 43, 45, 55 (insert after), 226 (insert before), 317 (insert after)`
- Modify: `documentation/manuals/de/36-synth-studio.md:12, 18-21, 30, 34, 39, 44, 46, 56 (insert after), 229 (insert before), 319 (insert after)`
- Modify: `ui/js/desktop/apps/AGENTS.md:821, 830 (insert after)`, `scripts/AGENTS.md:121 (insert after)`
- Test: `internal/audit/desktop_features_docs_test.go` (the eight tests by exact name)

All line numbers were verified at `eb65ec846`. Use the quoted old text to find each spot.

- [ ] **Step 1: Write the failing test**

No new test code. The guards are the existing docs tests, and the plan adds no chapter (the hub count stays 36). First record that the old wording is still there:

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; Select-String -Path documentation\synth-studio.md,documentation\manuals\en\36-synth-studio.md,documentation\manuals\de\36-synth-studio.md -Pattern 'Alt\+7`\)|Alt\+1`.`Alt\+7|bis `Alt\+7`|Seven Workspace|sieben Arbeitsmodi|SID Studio' | Select-Object Path, LineNumber`

- [ ] **Step 2: Run it and see it fail**

Expected from Step 1:
- matches for `Alt+1`–`Alt+7` (`synth-studio.md` line 19, en line 31), `bis `Alt+7`` (de line 30), `Seven Workspace` (en lines 13, 43) and `sieben Arbeitsmodi` (de lines 12, 44);
- no `SID Studio` match.

The `Alt+7`` match at `synth-studio.md` line 83 is the Tracker shortcut; it stays.

Also check the anchors: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; Select-String -Path documentation -Pattern 'seven-workspace-modes|die-sieben-arbeitsmodi' -Recurse | Select-Object Path, LineNumber`
Expected: only en line 13 and de line 12, the tables of contents. If other files link to these anchors, update them in Step 3 as well and add them to the commit.

- [ ] **Step 3: Implement**

Pre-checks:
- `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- documentation/synth-studio.md documentation/manuals/en/36-synth-studio.md documentation/manuals/de/36-synth-studio.md ui/js/desktop/apps/AGENTS.md scripts/AGENTS.md; $LASTEXITCODE`. Expected: `0`.
- `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git ls-files -v -- ui/js/desktop/apps/AGENTS.md scripts/AGENTS.md`. Expected: both lines start with `H`. A lowercase `h` means the file is marked assume-unchanged, and a clean `git diff` proves nothing. In that case do not clear the flag yourself: stop and report to the controller.

**`documentation/synth-studio.md`**

a) Replace lines 14-20:

```markdown
- **Compact 2-bar header and transport.** Mode tabs (**Arrange**, **Sound design**,
  **Perform**, **Mixer**, **Strudel**, **RB-338**, **Tracker**) live directly in the header
  alongside the dirty indicator, the **Library** drawer toggle, the **MIDI** popover toggle
  (with activity LED) and file/export actions. The transport bar adds a global **Active track**
  selector with direct M/S buttons, while **Strudel**, **RB-338** and **Tracker** hide the global
  arrangement transport so their own editors fill the workspace (`Alt+1`–`Alt+7` switches
  modes, `Alt+L` toggles the library, `Esc` closes popovers/drawers).
```

with:

```markdown
- **Compact 2-bar header and transport.** Mode tabs (**Arrange**, **Sound design**,
  **Perform**, **Mixer**, **Strudel**, **RB-338**, **Tracker**, **SID Studio**) live directly in the
  header alongside the dirty indicator, the **Library** drawer toggle, the **MIDI** popover toggle
  (with activity LED) and file/export actions. The transport bar adds a global **Active track**
  selector with direct M/S buttons, while **Strudel**, **RB-338**, **Tracker** and **SID Studio** hide
  the global arrangement transport so their own editors fill the workspace (`Alt+1`–`Alt+8` switches
  modes, `Alt+L` toggles the library, `Esc` closes popovers/drawers).
```

b) After line 45 (`  player behind an **Editor | Player** switch; see "Tracker (Amiga modules)".`), insert:

```markdown
- **SID Studio.** A GoatTracker 2 editor for the Commodore 64 SID chip (three voices, order lists,
  instruments, wave/pulse/filter/speed tables, SID registers) and a SID player with 50 HVSC classics
  behind an **Editor | Player** switch; see "SID Studio (Commodore 64)".
```

c) Directly before line 198 (`## Compose`), insert:

```markdown
## SID Studio (Commodore 64)

The **SID Studio** mode (`Alt+8`) holds a GoatTracker 2 editor and a player for Commodore 64 SID
music. The original code runs as WebAssembly in the browser:
- `goat.wasm`: the GoatTracker 2.77 song model and playroutine with libresidfp 1.3.0, for editing,
  playback and length measurement (GPL-2.0-only);
- `sidplay.wasm`: libsidplayfp 3.1.2 with reSIDfp, for the Player and for Arrange clips
  (GPL-2.0-or-later);
- `goatexport.wasm`: GoatTracker's relocator and the Exomizer 2 assembler, for `.sid` and `.prg`
  export only (GPL-2.0-only; the `src/asm/` part carries Magnus Lind's non-commercial licence and is
  linked into this engine alone).

Corresponding sources are in `ui/js/vendor/sid/sources.zip`; notices are in `ui/js/vendor/sid/` and
`licences/THIRD_PARTY_NOTICES.md`. A segmented switch selects **Editor** or **Player**. Like the
Tracker, the tab hides the global arrangement transport. SID Studio, Tracker, Arrange, Strudel and
RB-338 playback are mutually exclusive: starting one stops the others. An engine loads only when the
tab needs it; if it cannot load, the tab shows a notice and the rest of Synth Studio keeps working.
If autoplay is blocked, click the sound notice in the tab.

**Editor.** The editor works on GoatTracker 2 songs (`.sng`). It reads GTS2 to GTS5 and `GTS!` and
saves GTS5; a GTS5 file round-trips byte-identical. Limits:
- three voices with one order list each (up to 254 entries) and up to 32 subtunes;
- 208 patterns of 1 to 128 rows (note, instrument, command, data);
- 63 instruments and four tables (wave, pulse, filter, speed) of 255 rows each;
- commands `0`–`F` as in GoatTracker.

The transport strip offers play song, play pattern, play from the cursor, stop, record, octave,
step, follow and MIDI input. The drawer holds the tables, the SID registers and the command
reference. The editor settings (multiplier, ADSR parameter, SID model, PAL/NTSC, fine vibrato, pulse
and realtime optimisation, filter curves, player address, zero page and player options) are kept
with the draft and the editor preferences, not in the `.sng` file. Instruments load as GTI2 to GTI5
and save as GTI5 (`.ins`).

**Export.** **Export SID** and **Export PRG** pack the song with GoatTracker's relocator in
`goatexport.wasm`; **Export WAV** renders the current subtune.

**Player.** The Player opens `.sid` (PSID and RSID), `.psid`, `.rsid`, `.mus`, `.str`, `.prg` and
`.p00` through libsidplayfp. It shows title, author, release, format, addresses, chip model, clock,
SID count, subtunes, duration and STIL notes. It offers subtune select, model and clock override,
filter curves, digi boost, loop, the playing time, voice mutes, a register view and WAV export of the
current subtune (at most 15 minutes). Lists: 50 classics from HVSC #85, the demos, a Desktop folder
and recent files (paths only, 20 entries). The C64 KERNAL (901227-03) and BASIC (901226-01) ROMs ship
for RSID and BASIC tunes. **Open in Editor** appears for the shipped demo `.sid` files.

**Files.** Open and save use the Desktop file dialogs (default folder `Documents/Synth Studio`).
Upload, download and drag-and-drop work too. The editor song is kept as a draft in this browser (at
most 1 MiB) and offered for restore when the window reopens.

**Demos.** **Demos** loads one of five original songs made for AuraGo into the editor: a title theme,
a demo intro, a chip ballad, a filter groove and a jingle. Each is mastered to -16 LUFS integrated
with a true peak at or below -1 dBTP.

**Send to Arrange.** Renders a clip at the arrangement cursor, on an audio track named "SID".
- From the editor, the song is first exported to a `.sid` file in `goatexport.wasm`, then its length
  is measured. A song that does not end within 15 minutes gets the Player's default length of three
  minutes.
- From the Player, the open file is rendered with its known length.
- The clip stores the file itself: `clip.audio.kind` `sid`, the base64 `.sid`, the subtune, the
  rendered span in milliseconds (0 ≤ start < end ≤ 900000) and the frame count, in project format v4.
  There is no tempo question and no `mode`.
- Only PSID and RSID files can be sent, at most 128 KiB. The clip re-renders deterministically with
  sidplay's engine defaults when the project opens again, and WAV and stem export include it.
- **Open in SID Studio** on the clip opens the file in the Player.

**Tracker hand-off.** A PSID or RSID file opened in the Tracker Player is offered to the SID Studio
Player instead of failing.

Maintenance:
- `node scripts/build-sid-vendor.mjs --check` verifies the engines; `--verify-sources` checks the
  corresponding sources in `sources.zip`.
- `node scripts/build-sid-content.mjs --check` verifies the ROMs and the HVSC selection.
- `node scripts/build-sid-demos.mjs --check` verifies the demos, including the loudness gate and the
  render hashes.
- `npm run test:synth-studio` runs the Node tests, and `TestDesktopSynthStudioBrowser` covers the tab
  in a real browser.

```

d) Replace lines 476-479:

```markdown
RB-338 songs and Tracker modules are kept as drafts in this browser for each window
and come back after a page reload. Closing a window with unsaved RB-338 or Tracker
edits asks first; confirming discards those edits and their draft. WAV and stems
exports wait until every RB-338 and Tracker clip of the arrangement has rendered.
```

with:

```markdown
RB-338 songs, Tracker modules and SID Studio songs are kept as drafts in this browser
for each window and come back after a page reload. Closing a window with unsaved
RB-338, Tracker or SID Studio edits asks first; confirming discards those edits and
their draft. WAV and stems exports wait until every RB-338, Tracker and SID clip of
the arrangement has rendered.
```

**`documentation/manuals/en/36-synth-studio.md`**

e) Line 13: replace `2. [The Seven Workspace Modes](#the-seven-workspace-modes)` with `2. [The Eight Workspace Modes](#the-eight-workspace-modes)`.

f) Replace lines 19-22:

```markdown
8. [Musical Tools](#musical-tools)
9. [MIDI Keyboard and Files](#midi-keyboard-and-files)
10. [Saving and Exporting](#saving-and-exporting)
11. [When No Sound Comes Out](#when-no-sound-comes-out)
```

with:

```markdown
8. [SID Studio](#sid-studio)
9. [Musical Tools](#musical-tools)
10. [MIDI Keyboard and Files](#midi-keyboard-and-files)
11. [Saving and Exporting](#saving-and-exporting)
12. [When No Sound Comes Out](#when-no-sound-comes-out)
```

g) Line 31: replace `(**Arrange**, **Sound design**, **Perform**, **Mixer**, **Strudel**, **RB-338**, **Tracker**, switchable via `Alt+1`–`Alt+7`), the` with `(**Arrange**, **Sound design**, **Perform**, **Mixer**, **Strudel**, **RB-338**, **Tracker**, **SID Studio**, switchable via `Alt+1`–`Alt+8`), the`.

h) Line 34: replace `toggles, undo/redo, analyser and **Master**. **Strudel**, **RB-338** and **Tracker** hide the global arrangement transport so their` with `toggles, undo/redo, analyser and **Master**. **Strudel**, **RB-338**, **Tracker** and **SID Studio** hide the global arrangement transport so their`.

i) Line 38: replace `(including percussion or rendered RB-338 or Tracker clips).` with `(including percussion or rendered RB-338, Tracker or SID clips).`.

j) Line 43: replace `## The Seven Workspace Modes` with `## The Eight Workspace Modes`. Line 45: replace `Switch between seven focused` with `Switch between eight focused`.

k) After line 55 (the `| **Tracker** |` row), insert:

```markdown
| **SID Studio** | GoatTracker 2 editor for the sound chip of the Commodore 64 and a SID player with 50 classic tunes, with Demos and Send to Arrange; see [SID Studio](#sid-studio). |
```

l) Directly before line 226 (`## Musical Tools`), insert:

```markdown
## SID Studio

The **SID Studio** mode (`Alt+8`) writes and plays music for the sound chip of the Commodore 64, the SID. A switch
selects **Editor** or **Player**. Like the Tracker, the tab hides the global arrangement transport, and starting it
stops playback in the other modes. The engines are the original GoatTracker 2 and libsidplayfp code compiled to
WebAssembly; they run in your browser. If an engine cannot load, the tab shows a notice and the rest of Synth Studio
keeps working. If autoplay is blocked, click the sound notice in the tab.

**Editor.** The editor works on GoatTracker 2 songs (`.sng`):
- three voices, each with its own order list, and up to 32 subtunes;
- up to 208 patterns of 1 to 128 rows; each row holds a note, an instrument and a command with its value;
- 63 instruments and four tables (wave, pulse, filter and speed);
- the drawer shows the tables, the SID registers and a command reference.

You enter notes with the computer keyboard, laid out like a piano over two rows as in GoatTracker, or with a MIDI
keyboard. The transport strip plays the song, the pattern or from the cursor, and offers stop, record, octave, step
and follow. The chip model (6581 or 8580), PAL or NTSC and the other player settings belong to the editor and the
draft; the `.sng` file does not store them. Instruments load and save as `.ins` files.

**Export.** **Export SID** and **Export PRG** create a file that runs on a real C64 or in an emulator. **Export WAV**
renders the current subtune.

**Player.** The Player plays `.sid` files (PSID and RSID) and the other formats libsidplayfp reads. It shows title,
author, release, chip model, clock, subtunes, duration and STIL notes. It has subtune select, model and clock
override, filter curves, digi boost, loop, the playing time, voice mutes, a register view and WAV export (at most
15 minutes). Its lists hold 50 classic tunes from the High Voltage SID Collection, the demos, a Desktop folder and
your recent files. The C64 ROMs that RSID and BASIC tunes need ship with AuraGo.

**Demos.** **Demos** loads one of five original songs into the editor: a title theme, a demo intro, a chip ballad, a
filter groove and a jingle. They are all mastered to the same loudness.

**Send to Arrange.** Renders a clip on an audio track named "SID".
- From the editor, the song is exported to a `.sid` file first. If its length cannot be measured, for example
  because it loops forever, the clip is three minutes long.
- From the Player, the open file is sent with its known length.
- Only PSID and RSID files of at most 128 KiB can be sent. The clip keeps the file and renders again when the
  project opens; WAV and stem export include it.
- **Open in SID Studio** on the clip opens the file in the Player.

**Files.**
- Open and save use the Desktop file dialogs (folder `Documents/Synth Studio`); upload, download and drag-and-drop
  work as well.
- A `.sid` file opened in the Tracker Player is offered to the SID Studio Player.
- An unsaved song stays as a draft in this browser and is offered when the window opens again.

```

m) After line 317 (`| Send to Arrange refuses the module | … |`), insert:

```markdown
| SID Studio shows an engine notice | The WebAssembly engine could not be loaded. Reload the page; the rest of Synth Studio keeps working. |
| An RSID or BASIC tune stays silent | These tunes need the C64 ROMs that ship with AuraGo. If the Player reports them missing, reload the page. |
| Send to Arrange refuses a SID file | A SID clip stores the file, which must be a PSID or RSID file of at most 128 KiB. |
```

**`documentation/manuals/de/36-synth-studio.md`**

n) Line 12: replace `2. [Die sieben Arbeitsmodi](#die-sieben-arbeitsmodi)` with `2. [Die acht Arbeitsmodi](#die-acht-arbeitsmodi)`.

o) Replace lines 18-21:

```markdown
8. [Musikalische Werkzeuge](#musikalische-werkzeuge)
9. [MIDI-Tastatur und Dateien](#midi-tastatur-und-dateien)
10. [Speichern und Exportieren](#speichern-und-exportieren)
11. [Wenn kein Ton kommt](#wenn-kein-ton-kommt)
```

with:

```markdown
8. [SID Studio](#sid-studio)
9. [Musikalische Werkzeuge](#musikalische-werkzeuge)
10. [MIDI-Tastatur und Dateien](#midi-tastatur-und-dateien)
11. [Speichern und Exportieren](#speichern-und-exportieren)
12. [Wenn kein Ton kommt](#wenn-kein-ton-kommt)
```

p) Line 30: replace `(**Arrangieren**, **Sound-Design**, **Spielen**, **Mixer**, **Strudel**, **RB-338**, **Tracker**; per `Alt+1` bis `Alt+7` erreichbar),` with `(**Arrangieren**, **Sound-Design**, **Spielen**, **Mixer**, **Strudel**, **RB-338**, **Tracker**, **SID Studio**; per `Alt+1` bis `Alt+8` erreichbar),`.

q) Line 34: replace `**Strudel**, **RB-338** und **Tracker** blendet die globale Transportleiste sich automatisch aus, damit die Editoren den vollen Platz` with `**Strudel**, **RB-338**, **Tracker** und **SID Studio** blendet die globale Transportleiste sich automatisch aus, damit die Editoren den vollen Platz`.

r) Line 39: replace `Spuren plus Drum- oder gerenderten RB-338- oder Tracker-Audio-Clips).` with `Spuren plus Drum- oder gerenderten RB-338-, Tracker- oder SID-Audio-Clips).`.

s) Line 44: replace `## Die sieben Arbeitsmodi` with `## Die acht Arbeitsmodi`. Line 46: replace `zwischen den sieben fokussierten Arbeitsbereichen:` with `zwischen den acht fokussierten Arbeitsbereichen:`.

t) After line 56 (the `| **Tracker** |` row), insert:

```markdown
| **SID Studio** | GoatTracker-2-Editor für den Soundchip des Commodore 64 und ein SID-Player mit 50 klassischen Stücken, mit Demos und „An Arrange senden“; siehe [SID Studio](#sid-studio). |
```

u) Directly before line 229 (`## Musikalische Werkzeuge`), insert:

```markdown
## SID Studio

Der Modus **SID Studio** (`Alt+8`) schreibt und spielt Musik für den Soundchip des Commodore 64, den SID. Ein
Umschalter wählt **Editor** oder **Player**. Wie der Tracker blendet der Tab die globale Transportleiste aus, und
sein Start stoppt die Wiedergabe in den anderen Modi. Die Engines sind der Originalcode von GoatTracker 2 und
libsidplayfp, nach WebAssembly übersetzt; sie laufen in deinem Browser. Lässt sich eine Engine nicht laden, zeigt der
Tab einen Hinweis, und der Rest von Synth Studio arbeitet weiter. Blockiert der Browser Autoplay, klicke auf den
Ton-Hinweis im Tab.

**Editor.** Der Editor arbeitet mit GoatTracker-2-Songs (`.sng`):
- drei Stimmen mit je einer eigenen Order-Liste und bis zu 32 Subtunes;
- bis zu 208 Patterns mit 1 bis 128 Zeilen; jede Zeile enthält Note, Instrument und Befehl mit Wert;
- 63 Instrumente und vier Tabellen (Wave, Pulse, Filter und Speed);
- die Schublade zeigt die Tabellen, die SID-Register und eine Befehlsreferenz.

Noten gibst du über die Computertastatur ein, wie bei GoatTracker als Klaviatur über zwei Reihen, oder über eine
MIDI-Tastatur. Die Transportleiste spielt den Song, das Pattern oder ab dem Cursor und bietet Stopp, Aufnahme, Oktave,
Schrittweite und Mitlaufen. Chipmodell (6581 oder 8580), PAL oder NTSC und die übrigen Player-Einstellungen gehören zum
Editor und zum Entwurf; die `.sng`-Datei speichert sie nicht. Instrumente lädst und speicherst du als `.ins`-Dateien.

**Export.** **SID exportieren** und **PRG exportieren** erzeugen eine Datei, die auf einem echten C64 oder in einem
Emulator läuft. **WAV exportieren** berechnet den aktuellen Subtune.

**Player.** Der Player spielt `.sid`-Dateien (PSID und RSID) und die übrigen Formate, die libsidplayfp liest. Er zeigt
Titel, Autor, Erscheinungsjahr, Chipmodell, Takt, Subtunes, Dauer und STIL-Hinweise. Er bietet Subtune-Auswahl,
Modell- und Takt-Vorgabe, Filterkurven, Digi-Boost, Schleife, die Spieldauer, Stimmen-Stummschaltung, eine
Registeransicht und WAV-Export (höchstens 15 Minuten). Seine Listen enthalten 50 klassische Stücke aus der High
Voltage SID Collection, die Demos, einen Desktop-Ordner und deine zuletzt geöffneten Dateien. Die C64-ROMs, die RSID-
und BASIC-Stücke brauchen, liefert AuraGo mit.

**Demos.** **Demos** lädt einen von fünf eigenen Songs in den Editor: ein Titelthema, ein Demo-Intro, eine
Chip-Ballade, einen Filter-Groove und einen Jingle. Alle sind auf dieselbe Lautheit gemastert.

**An Arrange senden.** Berechnet einen Clip auf einer Audiospur namens „SID“.
- Aus dem Editor wird der Song zuerst als `.sid`-Datei exportiert. Lässt sich seine Länge nicht messen, etwa weil er
  endlos läuft, ist der Clip drei Minuten lang.
- Aus dem Player wird die geöffnete Datei mit ihrer bekannten Länge gesendet.
- Nur PSID- und RSID-Dateien bis 128 KiB lassen sich senden. Der Clip behält die Datei und wird beim Öffnen des
  Projekts neu berechnet; WAV- und Spur-Export enthalten ihn.
- **In SID Studio öffnen** am Clip öffnet die Datei im Player.

**Dateien.**
- Öffnen und Speichern laufen über die Desktop-Dateidialoge (Ordner `Documents/Synth Studio`); Hochladen,
  Herunterladen und Ziehen und Ablegen funktionieren ebenso.
- Eine `.sid`-Datei, die du im Tracker-Player öffnest, wird dem Player von SID Studio angeboten.
- Ein ungespeicherter Song bleibt als Entwurf in diesem Browser und wird beim nächsten Öffnen des Fensters angeboten.

```

v) After line 319 (`| „An Arrange senden“ lehnt das Modul ab | … |`), insert:

```markdown
| SID Studio zeigt einen Engine-Hinweis | Die WebAssembly-Engine konnte nicht geladen werden. Lade die Seite neu; der Rest von Synth Studio arbeitet weiter. |
| Ein RSID- oder BASIC-Stück bleibt stumm | Diese Stücke brauchen die C64-ROMs, die AuraGo mitliefert. Meldet der Player sie als fehlend, lade die Seite neu. |
| „An Arrange senden“ lehnt eine SID-Datei ab | Ein SID-Clip speichert die Datei; sie muss eine PSID- oder RSID-Datei von höchstens 128 KiB sein. |
```

**`ui/js/desktop/apps/AGENTS.md`**

w) Replace line 821 (the bullet that starts with `- RB-338 and Tracker Arrange clips share one cache shape`) with:

```markdown
- RB-338, Tracker and SID Arrange clips share one cache shape (`clips` in the three `-host.js` files), used by every window. Pass the window id as owner to `retain`, `prepare` and `put`. `prepare` records the project's clips as everything that owner uses and returns the running queue while one of them is still `'pending'`, so exports wait for it. Settled entries no owner uses are pruned beyond the four most recently used (`KEEP_UNUSED`), never pending ones; `synth-studio.js` prepares again after undo/redo. All three panels get the window's session key as `windowId` and expose `guardClose()`, which the window close guard asks before `storage.guard()` (`rb_close_confirm`, `tk_close_confirm`, `sd_close_confirm`). Verify `node scripts/test-synth-studio-rb338.mjs`, `node scripts/test-synth-studio-tracker.mjs` and `node scripts/test-synth-studio-sid.mjs`.
```

x) After line 830 (`- Verify `npm run test:synth-studio`, `node scripts/build-tracker-demos.mjs --check` and `TestDesktopSynthStudioBrowser`.`), insert an empty line and then:

```markdown
- SID Studio (`sid`, Alt+8). Contracts live in `plans/2026-12-05-synth-studio-sid-plan-0-overview.md`.
- Files: `synth-studio-sid-abi.js` (sd_* ABI for every realm); `-model.js` (UMD GoatTracker 2 song model and GTS5 writer, the source of truth in the editor); `-host.js` (assets, live AudioWorklet engines, render Worker, `clips` cache, `arrangeRequest`); `-worklet.js` and `-worker.js` (fetched by URL, never bundled).
- Three engines: `goat.wasm` plays and measures the editor song, `sidplay.wasm` plays files and renders Arrange clips, and `goatexport.wasm` does `.sid`/`.prg` export. Only `goatexport.wasm` may contain GoatTracker's `greloc.c` and the Exomizer `src/asm/` code (licence decision L1).
- The bundle `synth-studio-sid.bundle.js` concatenates `-files.js`, `-regs.js`, `-keys.js`, `-editor.js`, `-instruments.js`, `-library.js`, `-player.js`, `-arrange.js` (Demos menu, Send to Arrange) and the panel `synth-studio-sid.js` last.
- Arrange clips use `clip.audio.kind:'sid'` with `{song (base64 PSID/RSID), subtune, start, end (ms, at most 900000), frames}` and no `mode`; `synth-studio-model.js` limits the file to 128 KiB. Clip renders and Send to Arrange both go through `arrangeRequest` (sidplay, engine defaults); the editor exports with goatexport first.
- The Tracker Player hands PSID/RSID files to the SID Player with the `aurago:synth-studio-open-sid` event; `synth-studio.js` listens on the app root.
- `sid-demos/` and `ui/js/vendor/sid/` are generated (`build-sid-demos.mjs`, `build-sid-content.mjs`, `build-sid-vendor.mjs`); never edit them by hand.
- Classes are `ss-sd-*`, with one CSS section per plan in `desktop-app-synth-studio-sid.css`; strings are `synthStudio.sd_*`.
- Verify `npm run test:synth-studio`, `node scripts/build-sid-vendor.mjs --check`, `node scripts/build-sid-demos.mjs --check` and `TestDesktopSynthStudioBrowser`.
```

**`scripts/AGENTS.md`**

y) After line 121 (`- Tests live in `test-synth-studio-tracker.mjs`, one `p<plan>` section per area, and run with `npm run test:synth-studio`.`), insert:

```markdown
- Synth Studio SID Studio:
- `build-sid-vendor.mjs` owns `ui/js/vendor/sid/` (three engines, manifest, licences, `sources.zip`): `--check` is fast, `--rebuild-check` does a full emsdk rebuild, `--verify-sources` checks the corresponding sources. It is the only script that calls emcc.
- `build-sid-content.mjs [--check]` owns the C64 ROMs and the 50 HVSC tunes with `hvsc/index.json`.
- `build-sid-demos.mjs [--check]` builds the five demo songs from `sid-demos/<id>.mjs` with `sid-demos/lib.mjs` (`.sng`, goatexport `.sid`, length, loudness gate, `sha256Render`).
- Tests live in `test-synth-studio-sid.mjs`, one `p<plan>` section per plan, and run with `npm run test:synth-studio`.
```

- [ ] **Step 4: Run it and see it pass**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; Select-String -Path documentation\synth-studio.md,documentation\manuals\en\36-synth-studio.md,documentation\manuals\de\36-synth-studio.md -Pattern 'Alt\+1`.`Alt\+7|bis `Alt\+7`|Seven Workspace|sieben Arbeitsmodi|seven-workspace-modes|die-sieben-arbeitsmodi'`
Expected: no output.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./internal/audit/ -run '(?i)^(TestManualHubChapterCountMatchesTheFiles|TestNewManualChaptersAreIndexed|TestStorymakerAndDesktopAppsAreDocumented|TestNewDesktopToolsAreInTheToolCatalog|TestNewDesktopAPIsAreInTheAPIReference|TestNewDesktopConfigBlocksAreDocumented|TestReadmeMentionsTheNovemberFeatures|TestDocumentationLinksResolve)$' -count=1 -v | Select-String -Pattern '^(--- |ok|FAIL)'`
Expected: eight `--- PASS` lines and `ok`.

- [ ] **Step 5: GitNexus + commit**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add documentation/synth-studio.md documentation/manuals/en/36-synth-studio.md documentation/manuals/de/36-synth-studio.md ui/js/desktop/apps/AGENTS.md scripts/AGENTS.md; git diff --cached --name-only; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: the five files are listed (if `git add` refuses an AGENTS.md as ignored, repeat it with `git add -f` for that path), and detect-changes reports documentation only, with `partial` and `truncated` false.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --stat -- documentation/synth-studio.md documentation/manuals/en/36-synth-studio.md documentation/manuals/de/36-synth-studio.md ui/js/desktop/apps/AGENTS.md scripts/AGENTS.md && git commit -m "docs(sid): SID Studio guide, manual chapter (en/de) and AGENTS entries" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- documentation/synth-studio.md documentation/manuals/en/36-synth-studio.md documentation/manuals/de/36-synth-studio.md ui/js/desktop/apps/AGENTS.md scripts/AGENTS.md`

---

### Task 9: i18n audit over the 16 languages

**Files:**
- Modify: `scripts/test-synth-studio-sid.mjs` (section `p6Arrange`)
- Modify (only if the audit reports a problem): `ui/lang/desktop/*.json`
- Test: `scripts/test-synth-studio-sid.mjs`

The audit covers every `sd_*` key that the main-thread SID code, `synth-studio.js` and the Tracker Player use. It checks four things:
- the key exists and is not empty in all 16 languages;
- the placeholders survive;
- a non-English value is not a copy of the English sentence;
- no Synth Studio string still names `Alt+1–7`.

Wasm export names such as `sd_render` also start with `sd_`. They are listed in the ABI module and are excluded.

- [ ] **Step 1: Write the test**

Insert directly above `async function p6Arrange()`:

```js
// Keys whose text may equal the English text in some languages (the usual word there).
const P6_SAME_OK = new Set(['sd_demo_menu', 'sd_arr_subtune']);

// Plan 6 i18n audit: every sd_* key the SID UI code uses exists in all 16 languages, keeps its
// placeholders and is translated; no synthStudio string still names Alt+1-7 (plan 2b moved it to 1-8).
function p6I18nAudit() {
  const dir = 'ui/js/desktop/apps/';
  const files = ['synth-studio.js', 'synth-studio-tracker-player.js', 'synth-studio-sid.js',
    ...p6fs.readdirSync(p6path.join(P6_ROOT, dir)).filter((f) => /^synth-studio-sid-(files|regs|keys|editor|instruments|library|player|arrange)\.js$/.test(f))]
    .map((f) => dir + f);
  const notKeys = new Set([...p6Text(dir + 'synth-studio-sid-abi.js').matchAll(/['"](sd_[a-z0-9_]+)['"]/g)].map((m) => m[1]));
  const used = new Set();
  for (const f of files) for (const m of p6Text(f).matchAll(/'(sd_[a-z0-9_]*[a-z0-9])'/g)) if (!notKeys.has(m[1])) used.add(m[1]);
  for (const k of P6_KEYS) p6assert.ok(used.has(k), 'the code uses ' + k);
  const tables = Object.fromEntries(P6_LANGS.map((l) => [l, JSON.parse(p6Text('ui/lang/desktop/' + l + '.json'))]));
  const en = tables.en;
  const words = (s) => (s.match(/[A-Za-z]{3,}/g) || []).length;
  const problems = [];
  for (const k of [...used].sort()) {
    const name = 'synthStudio.' + k;
    if (typeof en[name] !== 'string' || !en[name].trim()) { problems.push('en misses ' + name); continue; }
    const ph = en[name].match(/\{[a-z]+\}/g) || [];
    for (const l of P6_LANGS) {
      const v = tables[l][name];
      if (typeof v !== 'string' || !v.trim()) { problems.push(l + ' misses ' + name); continue; }
      for (const p of ph) if (!v.includes(p)) problems.push(l + ' ' + name + ' lost ' + p);
      if (l !== 'en' && v === en[name] && words(en[name]) >= 2 && !P6_SAME_OK.has(k)) problems.push(l + ' copies the English text of ' + name);
    }
  }
  const alt7 = new RegExp('Alt\\+1[' + String.fromCodePoint(0x2013) + '-]7(?![0-9])');
  for (const l of P6_LANGS) {
    for (const [k, v] of Object.entries(tables[l])) {
      if (k.startsWith('synthStudio.') && typeof v === 'string' && alt7.test(v)) problems.push(l + ' ' + k + ' still names Alt+1-7');
    }
  }
  p6assert.deepEqual(problems, [], 'SID i18n audit (' + used.size + ' keys)');
}
```

Add `p6I18nAudit();` as the last line of `p6Arrange()`.

- [ ] **Step 2: Run it**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs`

Expected: `synth-studio-sid: all checks passed`. The audit should pass if plans 2b to 5 shipped all their strings.

If it fails, `deepEqual` prints every problem. There are three kinds:
- `<lang> misses <key>`;
- `<lang> <key> lost {x}`;
- `<lang> copies the English text of <key>`, or `still names Alt+1-7`.

Go to Step 3 only in that case.

- [ ] **Step 3: Fix only what the audit reports**

Skip this step if Step 2 passed.

- Check the 16 files: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- ui/lang/desktop; $LASTEXITCODE`. Expected: `0`. Otherwise stop and report.
- Write `C:\disposable\sid-studio\p6\i18n-fix.json` in the same shape as `i18n.json`:
  - one object per language;
  - each object holds exactly the reported keys, without the `synthStudio.` prefix;
  - the `en` object holds the current English values from `ui/lang/desktop/en.json`, with `Alt+1–7` changed to `Alt+1–8` where reported;
  - the other 15 objects hold real translations.
- If a reported copy is the normal technical term in that language, for example a chip name, add the key to `P6_SAME_OK` with a one-line comment instead of forcing a translation. In that case also add it to `SAME_OK` in the merge script.
- Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\disposable\sid-studio\p6\merge-i18n.mjs C:\Users\Andi\Documents\repo\AuraGo C:\disposable\sid-studio\p6\i18n-fix.json`
- Expected: 16 lines `<lang>: <n> keys`.

- [ ] **Step 4: Run it and see it pass**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs; node scripts/test-synth-studio-registration.mjs`
Expected: `synth-studio-sid: all checks passed`, then the registration line ending in `pass`.

- [ ] **Step 5: GitNexus + commit**

Run (without fixes): `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add scripts/test-synth-studio-sid.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Run (with fixes): `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add scripts/test-synth-studio-sid.mjs ui/lang/desktop; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only the test file (plus the language files when fixed), with `partial` and `truncated` false.

Run (without fixes): `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --stat -- scripts/test-synth-studio-sid.mjs && git commit -m "test(sid): i18n audit of the SID Studio strings in 16 languages" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- scripts/test-synth-studio-sid.mjs`
Run (with fixes): `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --stat -- scripts/test-synth-studio-sid.mjs ui/lang/desktop && git commit -m "test(sid): i18n audit of the SID Studio strings in 16 languages" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- scripts/test-synth-studio-sid.mjs ui/lang/desktop/cs.json ui/lang/desktop/da.json ui/lang/desktop/de.json ui/lang/desktop/el.json ui/lang/desktop/en.json ui/lang/desktop/es.json ui/lang/desktop/fr.json ui/lang/desktop/hi.json ui/lang/desktop/it.json ui/lang/desktop/ja.json ui/lang/desktop/nl.json ui/lang/desktop/no.json ui/lang/desktop/pl.json ui/lang/desktop/pt.json ui/lang/desktop/sv.json ui/lang/desktop/zh.json`

---

### Task 10: Acceptance

**Files:** none. As in the Tracker plan 6 acceptance task, this task only verifies and has no commit. If a check fails, stop and report the failing command and its output. Do not patch anything in this task.

- [ ] **Step 1: Node suites and content checks**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; npm run test:synth-studio; node scripts/test-synth-studio-registration.mjs; node scripts/build-sid-vendor.mjs --check; node scripts/build-sid-content.mjs --check; node scripts/build-sid-demos.mjs --check`

Expected:
- exit code 0 throughout;
- the output includes `synth studio audio clips ok`, `synth-studio-tracker: all checks passed`, `synth-studio-sid: all checks passed` and the registration `pass` line;
- the three `--check` commands print their plan 1 and plan 5 success lines.

- [ ] **Step 2: Corresponding sources**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/build-sid-vendor.mjs --verify-sources`
Expected: exit code 0 and the `--verify-sources` success line from plan 1. This step needs emsdk 7.0.1 at `C:\dev\emsdk` and the `AURAGO_SID_CACHE` downloads. It takes several minutes.

- [ ] **Step 3: UI bundles**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; npm run build:ui; npm run check:ui; git status --porcelain -- ui/js/desktop/bundles/synth-studio-sid.bundle.js ui/js/desktop/bundles/synth-studio-tracker.bundle.js`
Expected: both npm scripts exit 0, and `git status` prints nothing for the two Synth Studio bundles. Other bundles may be dirty from other sessions. If `check:ui` fails only on a bundle that is not a Synth Studio bundle, note it and continue.

- [ ] **Step 4: Browser test**

Controller runs: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; $env:AURAGO_RUN_BROWSER_SMOKE='1'; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./ui -run '^TestDesktopSynthStudioBrowser$' -count=1 -timeout 30m`
Expected: `ok`. Subagents never run this step.

- [ ] **Step 5: Guards, i18n, docs, vet, asset pack**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./ui -run '(?i)^(TestShippedWebAssetsLoadNothingExternal|TestDesktopAuditedI18nKeysAndPlaceholders|TestDesktopAuditedI18nUsageHasNoEnglishInlineFallbacks|TestDesktopUsedI18nKeysExistInAllLanguages)$' -count=1 -v | Select-String -Pattern '^(--- |ok|FAIL)'; go test ./internal/audit/ -run '(?i)^(TestManualHubChapterCountMatchesTheFiles|TestNewManualChaptersAreIndexed|TestStorymakerAndDesktopAppsAreDocumented|TestNewDesktopToolsAreInTheToolCatalog|TestNewDesktopAPIsAreInTheAPIReference|TestNewDesktopConfigBlocksAreDocumented|TestReadmeMentionsTheNovemberFeatures|TestDocumentationLinksResolve)$' -count=1 -v | Select-String -Pattern '^(--- |ok|FAIL)'; go vet ./ui; go test ./cmd/assetpack/ -run '^TestDeterministicProductionPack$' -count=1`

Expected:
- four `--- PASS` lines and `ok` for `./ui`;
- eight `--- PASS` lines and `ok` for `./internal/audit`;
- no `go vet` output;
- `ok` for `./cmd/assetpack`.

- [ ] **Step 6: Manual acceptance checklist (for the user)**

Start a local instance (see the scratch-instance notes) or use the deployed test server. Open Synth Studio and tick each item. Record each failure with a screenshot path under `C:\disposable\sid-studio\p6\`.

1. Tab and shortcuts:
   - the **SID Studio** tab exists and `Alt+8` opens it;
   - it hides the global transport;
   - the **Editor | Player** switch works;
   - `Alt+1`–`Alt+7` still reach the other modes.
2. Mutual exclusion: starting SID playback stops Arrange, Strudel, RB-338 and the Tracker, and starting any of them stops SID Studio.
3. Demos:
   - the **Demos** menu lists five songs with style and m:ss;
   - arrow keys, Home/End, Esc and a click outside work;
   - each demo loads and plays;
   - all five sound about equally loud;
   - with unsaved edits, loading a demo asks first, and No keeps the song.
4. Send to Arrange from the editor:
   - a notice says the clip is rendering, then "Sent to Arrange.";
   - an audio track named "SID" gets a clip labelled `SID · Subtune 1 · m:ss`;
   - there is no tempo question.
5. Send to Arrange from the Player:
   - an HVSC classic and a multi-subtune tune (pick subtune 3) each make a clip;
   - the clip name ends in `#3` for the second one;
   - the length matches the Player's duration.
6. An endless editor song gives a three-minute clip. A `.mus` or `.prg` file in the Player is refused with "Only PSID and RSID files can be sent to Arrange."
7. **Open in SID Studio** on a clip opens the file in the Player on the clip's subtune.
8. Persistence:
   - save the project, reload the page and reopen it;
   - the sid clips render again and play in Arrange;
   - WAV and stem export include them;
   - undo a clip deletion after more than four other edits: the clip renders again.
9. Hand-off: dropping or opening a `.sid` file in the Tracker Player asks "Open in SID Studio". Yes opens it in the SID Player; No leaves the Tracker unchanged with no error.
10. Two Synth Studio windows: closing one keeps the other window's sid clips audible.
11. Read-only Desktop mode: Send to Arrange shows the read-only notice and changes nothing.
12. German UI: switch the Desktop language to German. The Demos menu, Send to Arrange, the clip label and the hand-off question are translated. Spot-check a third language, for example Japanese.
13. Docs: the guide section "SID Studio (Commodore 64)" and the manual chapter "SID Studio" (en/de) read correctly, and the table of contents links work.

## Self-review

Spec coverage (the slice notes for plan 0 row 6, mapped to tasks):
- Send to Arrange from the editor (goatexport export, `songLength` with the capped fallback, sidplay render): Tasks 3, 5 (payload builder and toolbar action), 4 (`sendToArrange`).
- Send to Arrange from the Player (PSID/RSID only, the known length): Task 5.
- Clip kind `sid` `{kind, song, subtune, start, end, frames}`, ms, max 900000, 128 KiB: Task 2 (model), Task 4 (`CLIP_KINDS`, send, label, Edit), Task 3 (`clipKey` and `arrangeRequest` per plan 0, section f).
- Render, cache, prepare/retain like the Tracker clips (window id as owner, `KEEP_UNUSED`, re-prepare after undo/redo, guardClose): Task 3 (`createClips`, prune tests), Task 4 (`retainClips`/`sdRelease`; `prepareClips`, `updatedHistory` and `guard` are kind-agnostic and verified unchanged).
- Demos menu: Task 5; strings: Task 1.
- Tracker Player hand-off: Task 6 (both ends), Task 7 (real flow).
- Docs (`synth-studio.md`, en/de manuals, eight modes, anchors) and AGENTS entries: Task 8.
- i18n audit over 16 languages: Task 9 (plus key parity in Task 1).
- Final browser-test extension (demo, play, Send to Arrange, HVSC tune, hand-off): Task 7, run by the controller.
- Acceptance (`--verify-sources`, Node suites, `check:ui`, Go guards by exact name, `go vet ./ui`, assetpack, manual checklist): Task 10.

Placeholder scan: done.
- Every code step shows complete code.
- The fix data in Task 9 Step 3 depends on what the audit reports and is conditional by design. The step names the exact file, shape, script and command.
- Plan 2b–5 files are located by quoted anchor text, because their line numbers do not exist yet.

Name consistency: checked against plan 0.
- `clipKey`, `arrangeRequest`, `clips`, `KEEP_UNUSED`;
- `CLIP_KINDS.sid` (exact plan 0 text), `sdRelease`, `ensureSid`;
- `aurago:synth-studio-open-sid`, `sd_handoff_title`, `sd_handoff_text`;
- `[data-sd-demomenu]`, `[data-sd-demo]`, `ss-sd-menu`;
- actions `demos`, `send-arrange`, `pl-send-arrange`;
- the CSS header `/* ---- plan 6: menus ---- */`;
- `SynthStudioSidPlayer.DEFAULT_SECONDS`, `isSidBytes`, `formatMs`, `subtuneCount`;
- the Node section `p6Arrange`.

## Notes for the controller

Deviations from plan 0:
- **New file `ui/js/desktop/apps/synth-studio-sid-arrange.js`.** Global `SynthStudioSidArrange`, new in plan 6. Plan 0 puts the plan 6 toolbar actions "in `synth-studio-sid.js`". They live in their own view module because of the 800-line rule, mirroring the Tracker's `-content.js`.
  - `synth-studio-sid.js` gets one create line.
  - Its bundle part sits between `-player.js` and `synth-studio-sid.js`. Plan 2b ships the placeholder and the bundle entry (controller decision), so this plan does not edit `scripts/build-ui-bundles.js`.
- **`sd_demo_replace` is not added.** The Arrange module relies on the panel's `openBytes`, which asks before it replaces a modified song (as the Tracker's `confirmReplace` does) and resolves false on No. This avoids the Tracker's double question. Task 5 stops if the SID panel lacks that confirm.
- **`tooLarge` on the Tracker `CLIP_KINDS` entry.** It is added so the size check is per kind instead of `kind === 'tracker'`. Behaviour is unchanged.
- **Audio-clips test.** `scripts/test-synth-studio-audio-clips.mjs` used `'sid'` as its "unknown kind" example. It now uses `'uade'`.
- **Task 10 has no commit.** It verifies only, as the Tracker plan 6 acceptance task did.

Contracts added (new in plan 6):
- The full key list: `sd_demo_menu`, `sd_demo_failed`, `sd_demo_loaded`, `sd_arr_send`, `sd_arr_rendering`, `sd_arr_failed`, `sd_arr_empty`, `sd_arr_too_large`, `sd_arr_not_sid`, `sd_arr_no_song`, `sd_arr_sent`, `sd_arr_edit`, `sd_arr_subtune`, `sd_handoff_title`, `sd_handoff_text`. Plan 0 gave only the prefixes. `sd_arr_not_sid` and `sd_arr_no_song` are wholly new.
- `SynthStudioSidArrange`:
  - `create(viewCtx, {sendToArrange, player: () => playerModule}) → {dispose, toggleDemos, sendFromEditor, sendFromPlayer}`;
  - `editorPayload({host, model, song, subtune, settings, name, defaultMs})` and `playerPayload({host, abi, current, defaultMs})`, both resolving `{payload}` or `{error, detail?}`;
  - `clipName(base, subtune, subtunes)` (a `#n` suffix with several subtunes, at most 80 characters plus the suffix);
  - `clipLength(ms, defaultMs, capped)`;
  - `LIMIT`, `MAX_MS`.
- CSS class `ss-sd-menu-anchor`.
- `sdTime(ms)` in `synth-studio.js` (uses `SynthStudioSidModel.formatMs` when it is loaded).
- Host internals `clipSongBytes` and `createClips`.
- Test helpers `p6Text`, `p6Bytes`, `p6Load`, `p6Swap`, `p6PruneChecks` and `P6_SAME_OK`.

`sdRelease`: plan 2b's dispose line uses `sdRelease`, so plan 2b must declare it. Task 4 folds the declaration into `let rbRelease = null, tkRelease = null, sdRelease = null;`, deletes any separate plan 2b declaration, and asserts exactly one declaration.

Assumptions I could not verify (plans 1–5 do not exist yet):
- The SID panel's `toolbar.addAction` renders `[data-sd-action=<id>]` buttons and calls `run(button)`.
- The panel's `dispose` aborts the controller behind `viewCtx.signal`.
- The panel's identifiers may differ from the Tracker's `viewCtx`, `o` and `modules.player`. Task 5 substitutes them.
- The host defines internal `renderer()` and `audioBufferOfWav()`, ends in one `return { … }` object, and loads in Node through the UMD `module` path.
- The SlowWorker stub assumes the host talks to the Worker only with `init`, `engine` and `render` before replying. Task 3 says to extend the stub, never the host.
- The worker file evaluates in Node with a `self` shim (`postMessage`, `close`, `importScripts`, `addEventListener`) and exposes `self.SynthStudioSidWorker.renderRequest(eng, req, roms)`.
- `SynthStudioSidAbi.instantiate` accepts the wasm bytes.
- `SynthStudioSidAbi` is loaded by the module loader whenever Synth Studio runs, even before the SID tab opens. The Tracker hand-off needs it. Without it, the Tracker Player behaves as before.
- Likewise, `SynthStudioSidHost` must be loaded when a project with sid clips opens. Otherwise those clips show `sd_arr_failed`, the same behaviour as a missing Tracker host.
- Applying a demo's `settings` with `view.settings.set(d.settings)` after `openBytes` is my reading of `demos.json` (plan 0, section i).
- Browser test:
  - it picks the shortest demo by `lengthMs`, and the two shortest single-SID non-BASIC PSID tunes from `hvsc/index.json` with different index titles;
  - it compares the Player title with `SynthStudioSidModel.parseSidHeader(bytes).title`;
  - it assumes the plan 4 Player sets `data-sd-pl-state` to a value other than `loading`/`error` after an open without play.
- The exact success lines of `build-sid-vendor.mjs --check` / `--verify-sources`, `build-sid-content.mjs --check` and `build-sid-demos.mjs --check` come from plans 1 and 5.

Other notes:
- **Shared files are dirty.** When this plan was written, other sessions had uncommitted changes in all 16 `ui/lang/desktop/*.json` and in `scripts/build-ui-bundles.js`. Tasks 1, 5 and 9 stop on the clean check until they are committed.
- **AGENTS.md flag.** Task 8 stops if `ui/js/desktop/apps/AGENTS.md` is assume-unchanged (`git ls-files -v` shows `h`). Clearing the flag is your call.
- **Page timeout.** The browser test adds two sidplay clip renders and a demo/tune playback to a page context with one 300 s deadline (line 52). If your run fails on the deadline rather than an assertion, raise `Timeout(300 * time.Second)` to 420 s in a separate one-line commit.
