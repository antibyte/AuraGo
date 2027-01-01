# Externe Projekte und Lizenzbedingungen

## Modern Web Guidance

GoogleChrome Modern Web Guidance (Apache-2.0) wird als offline nutzbarer,
standardmäßig aktiver Agent Skill mitgeliefert. Enthalten sind alle 217
unveränderten Anleitungen der Distribution `GoogleChrome/modern-web-guidance`,
Revision `f86bda736bdb4cf7391e097b74adb0c2c8b700d0` (v1.0.5).
AuraGo passt den Skill-Einstieg an die eigenen Dateilesewerkzeuge an und ergänzt
Index und Herkunftsnachweis. Die Original-Lizenz liegt im Skill-Paket;
siehe auch `THIRD_PARTY_NOTICES.md` und `texts/Apache-2.0.txt`.

## Kaggle und optionale Notebook-Laufzeit

Die generierten API-Verträge stammen aus Kaggle SDK 0.1.38 (Copyright 2018 Kaggle Inc,
Apache-2.0); das Python-SDK wird nicht installiert. Das optionale Jupyter-Image
basiert auf dem per OCI-Digest gepinnten `scipy-notebook` vom 26.10.2026.
Jupyter Docker Stacks: BSD-3-Clause, Copyright 2001–2015 IPython Development Team
und 2015– Jupyter Development Team. Die enthaltenen Python-Pakete behalten ihre
eigenen Lizenzen und Hinweise im Image. Quellen und Lizenztexte:
`THIRD_PARTY_NOTICES.md`, `texts/Apache-2.0.txt`, `texts/BSD-3-Clause.txt`.

## Optionaler Horizon-Schutz

`Horizon-Labs/prompt-injection-guard-small`, Revision
`0e3774536debbcd71dbb8534ef71451b583853b8`: Apache-2.0. Unveränderter offizieller
quantisierter ONNX-Export und Tokenizer, nur nach Download durch den Administrator.
Größen und SHA-256 stehen in `internal/injectionguard/model.go`; Lizenztext:
`texts/Apache-2.0.txt`. Die CPU-Laufzeit ONNX Runtime 1.26.0 steht unter MIT und wird
mit anderen ONNX-Funktionen geteilt. Herkunft und Betrieb: `THIRD_PARTY_NOTICES.md`
und `documentation/prompt-injection-protection.md`.

## Lokale Spracherkennung

Cohere Transcribe 2 Nano Q5_K (GGUF von cstr, Apache-2.0) und CrispASR 0.8.59
(MIT) sind optionale Downloads. Die jeweiligen Laufzeitpakete enthalten
zusätzliche Bibliotheken. Siehe `THIRD_PARTY_NOTICES.md`.

## Phonon-Sprachausgabe

Gradium Phonon wird als getrenntes lokales Sprachpaket mitgeliefert. Die Laufzeit
`ptts` 0.4.0 steht unter MIT/Apache-2.0, der Katalog `gradium/phonon-voices` unter
Apache-2.0. Die unveränderten Gewichte von `gradium/phonon-40m-multilingual`
stehen unter **CC BY-NC 4.0 und sind nur für nichtkommerzielle Nutzung freigegeben**.
Eine kommerzielle Nutzung benötigt eine entsprechende Erlaubnis von Gradium.
Quellen, feste Revisionen und Attribution stehen in `documentation/phonon.md`;
das Paket enthält diese Hinweise sowie `texts/CC-BY-NC-4.0.txt`,
`texts/Apache-2.0.txt` und den originalen Laufzeittext `texts/Phonon-MIT.txt`.
AuraGos eigene MIT-Lizenz bleibt bestehen.

Der native Codegraph verwendet zusätzlich `github.com/odvcencio/gotreesitter`
`v0.56.0` (MIT, Copyright (c) 2026 Oscar Villavicencio). Eingebunden sind nur die
Go-, JavaScript-, TypeScript-/TSX- und Python-Grammatiken (MIT; Max Brunsfeld,
2014 für Go/JavaScript, 2017 für TypeScript/TSX, 2016 für Python). Die genauen
Revisionen und Urheberzeilen stehen in `THIRD_PARTY_NOTICES.md`, der Lizenztext
in `licences/texts/MIT.txt`. Das Paket `grammars/runtime` kompiliert zusätzlich
Scanner-Portierungen unter GPL-3.0 (`caddy_scanner.go`, `disassembly_scanner.go`)
und MPL-2.0 (`nim_scanner.go`), solange der Build-Tag `gotreesitter_no_copyleft`
fehlt. Die Release-Builder setzen ihn nicht (siehe Sonderfälle).

Stand: 14. Oktober 2026. AuraGo selbst steht unter der MIT-Lizenz in `LICENSE`.
Diese Datei listet fremde Projekte, die der Quellbaum direkt einbindet, auf dem
virtuellen Desktop mitliefert oder als Docker-Image startet.

Die zugehörigen Lizenztexte, die bei einer Weitergabe mitmüssen, liegen in
`licences/texts/`. Urheberzeilen der JavaScript-Bundles stehen vollständig neben
dem Code in `ui/js/vendor/**/LICENSES.md`. Die englische Bestandsliste
`THIRD_PARTY_NOTICES.md` und `THIRD_PARTY_LIBRARIES.md` bleibt für einzelne
Laufzeiten und Go-Module die ausführlichere Herkunftsangabe.

Floating Tags wie `:latest` beschreiben das Upstream-Projekt, nicht einen
eingefrorenen Digest. Vor einer Veröffentlichung den konkreten Image-Digest
gegen diese Liste prüfen.

## Was die üblichen Lizenzen verlangen

Das gemeinsame QR-Modul verwendet `github.com/makiuchi-d/gozxing` v0.1.1 (MIT, Copyright 2018 Daisuke MAKIUCHI; ursprüngliche ZXing-Anteile Apache-2.0, Copyright 2007–2018 ZXing authors) und `github.com/go-text/typesetting` v0.3.5 (Unlicense ODER BSD-3-Clause, Copyright 2021 The go-text authors; HarfBuzz-Übersetzung MIT). Die vollständigen Urheberzeilen stehen in `THIRD_PARTY_NOTICES.md`, die Lizenztexte in `texts/MIT.txt`, `texts/Apache-2.0.txt`, `texts/BSD-3-Clause.txt` und `texts/Unlicense.txt`.

Die QR-Schriften Noto Sans Arabic/Devanagari, Noto Sans CJK SC, Noto Emoji und Liberation Serif stehen unter OFL-1.1. Originaltexte und exakte Herkunft mit Hashes liegen in `ui/fonts/qr/`. Go Sans/Mono stammen aus der vorhandenen `golang.org/x/image/font/gofont`-Abhängigkeit. `jsqr` 1.4.0 (Apache-2.0) dient ausschließlich als unabhängiger Decoder in Entwicklungstests. Mini QR dient als Funktionsvorlage; dessen Quellcode und Assets werden nicht mitgeliefert.

| Lizenz | Bedingung für die Weitergabe |
| --- | --- |
| MIT, BSD-2-Clause, BSD-3-Clause, ISC | Nutzen und Ändern ist erlaubt. Urheberzeile und Lizenztext bleiben am Werk. BSD-3 verbietet zusätzlich Werbung mit dem Namen der Urheber. |
| Apache-2.0 | Wie eine freizügige Lizenz, plus Beibehaltung von NOTICE-Dateien und Kennzeichnung eigener Änderungen. |
| MPL-2.0 | Geänderte Dateien unter dieser Lizenz bleiben unter der MPL. Der übrige eigene Code kann anders lizenziert sein. |
| EPL-1.0, EPL-2.0 | Entsprechend für EPL-Dateien. Paho erlaubt daneben die Eclipse Distribution License, das ist BSD-3-Clause. |
| GPL-2.0, GPL-3.0 | Das Programm und abgeleitete Werke nur unter derselben GPL, mit Lizenztext und Quellcode dieser Version. |
| AGPL-3.0 | Wie die GPL, und wer das Programm über ein Netz anbietet, stellt den Quellcode dieser Programmversion bereit. |
| OFL-1.1 | Schriften dürfen eingebettet werden. Der Schriftname bleibt reserviert, geänderte Schnitte brauchen einen anderen Namen. |
| CC BY-SA 4.0 | Namensnennung und Weitergabe bearbeiteter Fassungen unter derselben Lizenz. |
| Unlicense | Public Domain, soweit das örtliche Recht das trägt. |
| PostgreSQL | BSD-ähnliche Lizenz der PostgreSQL-Entwickler, Text in `texts/PostgreSQL.txt`. |

Das ist eine Lesehilfe für die mitgelieferten Texte, keine Rechtsberatung.

## Sonderfälle

Diese Einträge binden enger als MIT.

| Projekt | Lizenz | Was gilt |
| --- | --- | --- |
| Stockfish 19.0.2 | GPL-3.0 | Schach-Engine im Desktop, `ui/js/vendor/stockfish/`. Text: `texts/GPL-3.0-only.txt`. |
| Papirus, WhiteSur | GPL-3.0 | Icon-Themes des virtuellen Desktops. Texte liegen auch in `ui/img/papirus/` und `ui/img/whitesur/`. |
| Layerling 1.214.0 | AGPL-3.0-only | Optionale CAD-App. Die App liefert `source.zip` aus zwei Teilen aus. Lizenz, Quellteile und liblouis 3.40.0 (LGPL-2.1-or-later) liegen in `ui/js/vendor/layerling/`. Bei den Schriften Zen Maru Gothic und Resource Han Rounded liegen beide Lizenztexte (SIL OFL-1.1). |
| NASSCAD 4.7.0 (`c1f3c69f`) | AGPL-3.0-only | NassLab-Code für private und kommerzielle Nutzung. Deine Modelle bleiben bei dir. Lizenz und Hinweise zu den Komponenten liegen in `LICENSE`, `license.html` und `THIRD-PARTY.md`. |
| OpenSCAD 2026.07.26 in NASSCAD | GPL-3.0-or-later | WebAssembly-Version mit lokalen Bibliotheken, Schriften und Beispielen. Quellen, Lizenzen und Bauanleitung stehen in `SOURCE.md`, `THIRD-PARTY.md` und `openscad-wasm-build.zip`. |
| ByteStash, IT-Tools, AdGuard Home | GPL-3.0 | Store-Images, unverändert aus der Registry. |
| OliveTin, RomM, MinIO, Garage, Velxio | AGPL-3.0 | Store- oder Sidecar-Images. Änderungen an diesen Programmen bleiben AGPL, und Nutzer des laufenden Dienstes bekommen dessen Quellcode. |
| SDRangel 7.27.2 | GPL-3.0 | Im RTL-SDR-Image zusammengesetzt. Hinweise bleiben im Image. |
| welle.io 2.7, rtl-sdr-blog 1.4.0 | GPL-2.0 | Ebenfalls im RTL-SDR-Image. Text: `texts/GPL-2.0-only.txt`. |
| [FFTW 3](https://github.com/FFTW/fftw3/blob/master/kernel/alloc.c), [libusb 1.0](https://github.com/libusb/libusb/blob/master/libusb/core.c) | GPL-2.0-or-later, LGPL-2.1-or-later | Das RTL-SDR-Image installiert die Ubuntu-Pakete `libfftw3-dev` und `libusb-1.0-0-dev`. Die Lizenzhinweise der Pakete stehen unter `/usr/share/doc/`. |
| [Qt 5](https://doc.qt.io/archives/qt-5.15/licensing.html), [Boost](https://www.boost.org/LICENSE_1_0.txt) | Qt je nach Modul LGPL oder GPL, Boost BSL-1.0 | Build- und Laufzeitabhängigkeiten im RTL-SDR-Image. Maßgeblich sind die Hinweise der jeweiligen Ubuntu-Pakete. |
| OpenSCAD | GPL-2.0 plus CGAL-Ausnahme | Store- und Desktop-Laufzeit, Digest in `internal/desktopstore/catalog.go`. Die Ausnahme steht in `texts/OpenSCAD-CGAL-exception.txt`. |
| QuakeJS / ioquake3 | GPL-2.0 für die Engine | Spieldaten sind Werke von id Software und keine Open-Source-Lizenz. |
| noVNC, Diago, go-sql-driver/mysql, chromem-go | MPL-2.0 | Dateiweise Copyleft. Text: `texts/MPL-2.0.txt`. |
| whatsmeow, go.mau.fi/util, go.mau.fi/libsignal | MPL-2.0, MPL-2.0, GPL-3.0 | WhatsApp-Kanal, in die AuraGo-Binärdatei kompiliert. Der Quellcode von AuraGo bleibt MIT. Weitergegebene Binärdateien sind dadurch GPL-3.0-Gesamtwerke und kommen mit Lizenztext und dem Quellcode des getaggten Commits. Texte: `texts/GPL-3.0-only.txt`, `texts/MPL-2.0.txt`. |
| Sculta v0.5.1 (Forma Studio) | GPL-3.0-or-later | Eingebettetes WASM für Forma Studio und Game Maker. Quellarchiv, Prüfsummen und Bauanleitung stehen in den [Lizenzhinweisen](THIRD_PARTY_NOTICES.md#forma). |
| gotreesitter (`grammars/runtime`) | MIT; GPL-3.0 für `caddy_scanner.go` und `disassembly_scanner.go`; MPL-2.0 für `nim_scanner.go` | Native Codegraph. Die Scanner werden standardmäßig mitkompiliert; der Linker verwirft ihre Funktionen, behält aber die Daten. Weitergegebene Binärdateien sind deshalb auch dadurch GPL-3.0-Gesamtwerke. Texte: `texts/GPL-3.0-only.txt`, `texts/MPL-2.0.txt`. |
| Eclipse Paho MQTT | EPL-2.0 OR BSD-3-Clause | MQTT-Client. Die GPL-3.0-Binärdateien nutzen die EDL-1.0 (BSD-3-Clause). Text: `texts/EDL-1.0.txt`, Alternative `texts/EPL-2.0.txt`. |
| elkjs | EPL-2.0 | Transitiv über Mermaid im Browser-Bundle. |
| PyDev.Debugger | EPL-1.0 | Teil von debugpy im Code-Studio-Image, läuft als eigenes Programm. Die Python-Dateien sind unverändert. Text: `texts/EPL-1.0.txt`. |
| espeak-ng | GPL-3.0 | Wird für sanoTTS getrennt installiert, nicht im Wheel. |
| Px437 IBM VGA | CC BY-SA 4.0 | Schrift im Terminal und in den Chat-Themes Retro CRT und 8bit, unverändert. Text: `texts/CC-BY-SA-4.0.txt`. |
| C64 Pro Mono | Style-Lizenz, kein Open Source | Nur in Software, die Endnutzer kostenlos bekommen. Datei nicht umbenennen, nicht ändern, nicht als eigenen Download anbieten. Text: `texts/C64-Pro-Mono.txt`. |
| CanvasUI | MIT plus Commons Clause | Darf in einer Anwendung stecken. Der Verkauf der Komponenten allein, im Bundle oder als Port ist ausgeschlossen. Text: `texts/CanvasUI-Commons-Clause.txt`. |
| n8n | Sustainable Use License | Eigene interne oder private Nutzung. Weitergabe nur kostenlos und nicht kommerziell. Enterprise-Dateien (`.ee.`) sind ausgenommen. Text: `texts/n8n-Sustainable-Use.md`. |
| Open WebUI | eigene Lizenz | BSD-Gerüst plus Markenbindung: „Open WebUI“-Branding darf nur weg, wenn höchstens 50 Personen in 30 Tagen Zugriff haben, oder mit schriftlicher Erlaubnis. Text: `texts/Open-WebUI.txt`. |
| Redis 7 | RSALv2 OR SSPL-1.0 | Keine OSI-Open-Source-Lizenz. Dograh zieht `redis:7`. Texte: `texts/Redis-7.4.txt` und `texts/SSPL-1.0.txt`. |
| command-code 1.93.0 | UNLICENSED | npm-Metadaten räumen keine Lizenz ein. Das CommandCode-Image installiert dieses Paket als aktualisierbaren Bereich (`^1.93.0`), nicht als feste Version. |
| @opentelemetry/semantic-conventions 1.45.0 | Apache-2.0 | Laufzeitabhängigkeit des CommandCode-Images; npm löst sie selbst auf (Floor des CLI: `^1.30.0`). Ab 1.44.0 ist der Import-Eintrag reines ESM mit benannten Exporten, was CLI-Versionen bis 1.88.0 beim Start abbricht. Text: `texts/Apache-2.0.txt`. |
| Datatype | nicht belegt | Schrift in `ui/fonts/`, ohne Lizenzdatei im Baum. |
| Manifest | nicht belegt | Image `manifestdotbuild/manifest:5`. Öffentliches Lizenzfile war nicht abrufbar. |
| Wikipedia-Text | CC BY-SA 4.0 | Erst nach Admin-Installation eines ZIM, nicht im Quellbaum. Medien haben eigene Lizenzen. |
| Emularity | GPL-3.0 | Retro Games lädt den Loader zur Laufzeit von archive.org. AuraGo liefert ihn nicht mit. Spielstände und ROMs bleiben bei den Rechteinhabern. |
| unkernel v0.3.0-261130-3ef745b | GPL-2.0-only (Linux-Kernel, BusyBox), GPL-2.0-or-later (GL- und Vulkan-Module), Distro-Pakete unter eigenen Lizenzen; Seite und SDK MIT | Browser-Linux im Desktop. Ausgeliefert in `ui/unkernel/` mit `LICENSE`, `LICENSE-MIT`, `THIRD-PARTY.md`, `licenses.md`, `SOURCES.md` und dem Quellarchiv des gepinnten Commits (`unkernel-3ef745b6d1bb-source.tar.gz`). Text: `texts/GPL-2.0-only.txt`. Ob dieses Quellangebot für die GPL-2.0-Binärdateien reicht, entscheidet noch der Projektinhaber. |

## Virtueller Desktop

Eingebaute Apps, die ein fremdes Programm oder eine fremde Bibliothek ausführen.
AuraGo-eigene Oberflächen ohne Fremdcode stehen hier nicht.

| Fläche | Fremdprojekt | Lizenz |
| --- | --- | --- |
| WasBas-Physik | @dimforge/rapier2d-compat und @dimforge/rapier3d-compat 0.21.0 | Apache-2.0. WASM je Dimension, Lizenztexte in `ui/js/vendor/wasbas/LICENSES.txt` und im Offline-Export. |
| WasBas GGUF | wllama 4.1.0, llama.cpp, @noble/hashes 2.5.1 | MIT. Optionales Modell LFM3 1.7B Q4_K_M von LiquidAI unter LFM 1.0. Siehe `THIRD_PARTY_NOTICES.md`. |
| WasBas-Sprachausgabe | Gradium Phonon `ptts` 0.10.2 mit seinen Rust-Abhängigkeiten (Rust→WebAssembly, `tools/wasbas-speech`) | MIT OR Apache-2.0; Abhängigkeiten MIT, Apache-2.0, BSD, ISC, Zlib, Unicode-3.0, Texte in `ui/js/vendor/wasbas/wasbas-speech-LICENSES.txt`. Die Gewichte stehen unter CC BY-NC 4.0 (nur nichtkommerziell) und liegen nicht in den Modulen; siehe Abschnitt Phonon-Sprachausgabe. |
| WasBas-Export für Windows | Microsoft.Web.WebView2 1.0.4370.26 (statischer Loader), zlib 1.4 | BSD-3-Clause, Zlib. Hinweise im Systemmenü der EXE und in `THIRD_PARTY_NOTICES.md`. |
| Schach | chess.js 1.4.0, cm-chessboard 8.15.8, Stockfish 19.0.2 | BSD-2-Clause, MIT, GPL-3.0 |
| Terminal, Code Studio, Retro-Net, Quick Connect | xterm.js 6, Fit-, Such- und WebGL-Addon | MIT |
| Webamp | webamp 2.3.1 | MIT |
| PDF-Anzeige | PDF.js 6.5.438, zuzüglich OpenJPEG, qcms, JBIG2 und der Standardschriften laut `ui/js/vendor/pdf/` | Apache-2.0 und die dort liegenden Schriftlizenzen |
| VNC in Quick Connect und virtuellen Rechnern | noVNC 1.7.0 | MPL-2.0 |
| Autor | `@docx-editor.dev` 2.46.0 | Apache-2.0; Schriften zusätzlich OFL-1.1 und GUST. Volltexte in `ui/js/vendor/writer/LICENSES.md` |
| Tabellen | Univer OSS 1.7.0 | Apache-2.0 |
| Notizen | Milkdown Crepe/Kit 7.27.0, ProseMirror | MIT |
| Code Studio, OpenSCAD, Cheater | CodeMirror 6 | MIT |
| Cheater, Viewer, Notizen, Autor, Code Studio | marked 18, markdown-it 15, DOMPurify 3.5.2, highlight.js 11.13 | MIT, MIT, Apache-2.0 OR MPL-2.0, BSD-3-Clause |
| System World, Tiefsee, Galaxy, Wissensgraph | three.js 0.188.0; RuView zusätzlich three 0.160.0 | MIT |
| Wissensgraph | 3d-force-graph 1.81.9, force-graph 1.52.1 | MIT |
| Game Maker | Phaser 4.3.0 | MIT |
| Storymaker | PixiJS 8.24.0, GSAP 3.15.1 | PixiJS: MIT. GSAP: Standard No Charge License mit Einschränkungen für direkt mit Webflow konkurrierende visuelle Animationswerkzeuge; siehe `THIRD_PARTY_NOTICES.md` und `ui/js/vendor/storymaker/LICENSES.txt`. |
| Game Maker 3D | Google Draco | Apache-2.0 |
| Diagramme | Chart.js 4.6.4, Mermaid 13 | MIT |
| Formeln in Diagrammen | Mermaid-Mathe-Plugin 13.0.0, MathJax 4.1.3, MathJax-TeX-Schrift 4.1.3 | Plugin: MIT. MathJax und Schrift: Apache-2.0. Wird nur für Diagramme mit `$$…$$` geladen. |
| Personas | Rive Canvas 2.61.0 | MIT. Die `.riv`-Dateien sind eigene AuraGo-Assets. |
| Tresor | argon2id 1.0.1 | MIT |
| Live Speech | ONNX Runtime Web 1.31.1, Silero VAD 6.2.1 | MIT |
| TeeVee | hls.js 1.7.5, Bootstrap Icons | Apache-2.0, MIT (`ui/img/teevee/ICONS-LICENSE.txt`) |
| CYD-Flasher | esp-web-tools 10.5.2, esptool-js 0.8.0 | Apache-2.0 |
| ESPSDR | ESP-WebSDR, ESP-SDR, ESP-DSP, ESP-IDF, esptool-js 0.8.0 via TurboFlash | GPL-3.0-or-later, Apache-2.0 · [Quellen und Bauanleitung](../documentation/espsdr.md) |
| Synth Studio | `@tonejs/midi` 2.0.28, Tabellen aus webaudio-tinysynth 1.1.4; Strudel `@strudel/web` 1.4.0 | MIT, Apache-2.0; Strudel-Browserkombination AGPL-3.0-or-later, vollständige Paket-/Integrationsquellen und Lizenztexte unter `ui/js/vendor/strudel/` und Download im Arbeitsbereich |
| Synth Studio RB-338 | OpenRB-338 (Rust→WebAssembly: orb-engine, rbs, rbm), `Standard.rbm` (ReBirth-2.01-Samples, Propellerhead) | GPL-3.0-only; Samples: Propellerhead-Material, auf Nutzerentscheid mitgeliefert; Quellen, Lizenztext und Hashes unter `ui/js/vendor/rb338/` |
| RuView | ruview, Copyright 2024 rUv | MIT |
| Login und City-Rain | CanvasUI | MIT plus Commons Clause |
| Galaxy-, Cyberwar- und Retro-CRT-Bedienelemente | Lucide | ISC |
| Cyberwar-Weltkarte | Natural Earth 1:110m Land, IANA-Zeitzonendatenbank (`zone.tab`) | Gemeinfrei (Public Domain) · `ui/img/cyberwar/CREDITS.md` |
| Desktop-Themes | Papirus, WhiteSur | GPL-3.0 |
| OpenSCAD | openscad, gepinnter Digest | GPL-2.0 plus CGAL-Linking-Ausnahme |
| Ziro Designer | `ghcr.io/antibyte/aurago-ziro-designer:ziro-7b45970-1` | GPL-3.0-or-later; KiCad-Bibliotheken CC-BY-SA-4.0 mit KiCad-Ausnahme; Quellen und Hinweise im Image |
| God's Eye View | Upstream von Bilawal Sidhu, Image `gev-7596522-1` | MIT, `ui/img/desktop/store/gods-eye-view.LICENSE` |
| Retro Games | Emularity von archive.org | GPL-3.0, nicht mitgeliefert |
| Linux (unkernel) | unkernel v0.3.0-261130-3ef745b: Seite (React 19.3.1, wterm 0.5.10, wland, Geist-Schriften, Tailwind CSS), Kernel-Bundles, GL- und Vulkan-Module, Alpine- und Debian-Abbilder | MIT (Seite), Apache-2.0 (wterm), MPL-2.0 AND MIT (wland), OFL-1.1 (Geist); GPL-2.0-only (Kernel, BusyBox), GPL-2.0-or-later (GL, Vulkan); Distro-Pakete eigene Lizenzen |
| Quake | QuakeJS-Rootless-Image | GPL-2.0-Engine, proprietäre Spieldaten |
| Writer-Hinweis | Humanizer 3.0, Copyright 2025 Siqi Chen | MIT, Text in `THIRD_PARTY_NOTICES.md` |

Weitere mitgebaute npm-Pakete der Oberfläche: `esbuild` 0.28.2 (MIT),
`headroom-ai` 0.39.1 (Apache-2.0), `stats.js` 0.17.0 (MIT), `rollup` (MIT, nur Build),
`binaryen` 134.0.0 (Apache-2.0, nur Build der WasBas-Sprachausgabe).
Transitive Pakete dieser Bundles, darunter `elkjs` (EPL-2.0), `pako` (MIT AND Zlib)
und `robust-predicates` (Unlicense), stehen mit Urheberzeile in
`ui/js/vendor/LICENSES.md`, `notes/LICENSES.md`, `writer/LICENSES.md` und
`sheets/LICENSES.md`.

## Docker: Store, Sidecars, Basis-Images

### Store-Katalog

Quelle: `internal/desktopstore/catalog.go`.

| App | Image | Lizenz |
| --- | --- | --- |
| God's Eye View | `ghcr.io/antibyte/aurago-gods-eye-view:gev-7596522-1` | MIT |
| Homarr | `ghcr.io/homarr-labs/homarr:latest` | Apache-2.0 |
| n8n | `ghcr.io/n8n-io/n8n:latest` | Sustainable Use License |
| Node-RED | `ghcr.io/node-red/node-red:latest` | Apache-2.0 |
| Open WebUI | `ghcr.io/open-webui/open-webui:main` | Open WebUI License |
| DeepTutor | `ghcr.io/hkuds/deeptutor@sha256:9b8b21ea8861434868ba20adf70966ad9dce193c507c2dcceffbe57264306da8` (1.7.2) | Apache-2.0 |
| ByteStash | `ghcr.io/jordan-dalby/bytestash:latest` | GPL-3.0 |
| IT-Tools | `ghcr.io/corentinth/it-tools:latest` | GPL-3.0 |
| FileBrowser Quantum | `ghcr.io/gtsteffaniak/filebrowser:stable` | Apache-2.0 |
| OliveTin | `ghcr.io/olivetin/olivetin:latest` | AGPL-3.0 |
| AdGuard Home | `adguard/adguardhome` | GPL-3.0 |
| Excalidraw | `excalidraw/excalidraw:latest` | MIT |
| Uptime Kuma | `ghcr.io/louislam/uptime-kuma:2` | MIT |
| Node64 | `ghcr.io/ipv64net/node64@sha256:d741185370b837a5af3d0e006293176821e254ec71f16fa1e389d10ec0abc196` (1.4.0) | Apache-2.0 |
| Stirling PDF | `ghcr.io/stirling-tools/stirling-pdf:latest` | MIT für den Community-Code. `app/proprietary/` und `app/saas/` haben eigene Lizenzen. |
| QuakeJS | `docker.io/awakenedpower/quakejs-rootless:latest` | GPL-2.0-Engine, Spieldaten gesondert |
| RomM | `ghcr.io/rommapp/romm:latest` | AGPL-3.0 |
| RomM MariaDB | `ghcr.io/linuxserver/mariadb:latest` | GPL-2.0 |
| Beszel und Agent | `ghcr.io/henrygd/beszel/beszel:latest`, `beszel-agent` | MIT |
| Dozzle | `ghcr.io/amir20/dozzle:latest` | MIT |
| Arcane | `ghcr.io/getarcaneapp/manager:latest` | BSD-3-Clause |
| Socket-Proxy von Beszel, Dozzle, Arcane | `tecnativa/docker-socket-proxy:latest` | Image führt HAProxy (GPL-2.0). Die Proxy-Skripte sind Apache-2.0. |
| code-server | `ghcr.io/linuxserver/code-server:latest` | Die App ist MIT. Das linuxserver-Image packt sie mit Distributionspaketen. |
| Termix | `ghcr.io/lukegus/termix:latest` | Apache-2.0 |
| Termix guacd | `guacamole/guacd:1.6.0` | Apache-2.0 |
| CommandCode | `ghcr.io/antibyte/aurago-commandcode:latest` | Eigenes Image. Enthält `command-code` in der aktuellen 1.x-Version (Floor `^1.93.0`), npm-Lizenz `UNLICENSED`, und `@opentelemetry/semantic-conventions` (Apache-2.0, von npm aufgelöst). |
| Velxio | `ghcr.io/davidmonterocrespo24/velxio@sha256:6aa5200e4d5f51235ce6ce024a17bba93d72ca1162653315e0b44f6197000429` (Tag master, Build vom 18.11.2026) | AGPL-3.0; der Autor bietet zusätzlich eine kommerzielle Lizenz an. Unverändertes Image; Quellcode zum Upstream-Commit `5ed52d7332b8bd87f4dcd71f1ed49d8ffad964aa`. Der AuraGo-Starter für den eingebauten MCP-Server (`internal/desktopstore/velxio_assets/`) steht unter AGPL-3.0-or-later. |
| OpenSCAD | `openscad/openscad@sha256:147e48525bec392bcf628d7a6d5ea4ccac71b16251952328f86e1061cbf47c37` | GPL-2.0 plus CGAL-Linking-Ausnahme |

### Von AuraGo gesteuerte Produkte

| Produkt | Referenz | Lizenz |
| --- | --- | --- |
| RustFS 1.0.7 | `docker.io/rustfs/rustfs:1.0.7`, Digest in `internal/rustfs/types.go` | [Apache-2.0](https://github.com/rustfs/rustfs/blob/1.0.7/LICENSE), Copyright 2024–2026 RustFS, Inc.; unverändertes optionales Image |
| Gotenberg 8.40.0 | `gotenberg/gotenberg:8.40.0` | MIT |
| Docker Socket Proxy | `tecnativa/docker-socket-proxy:v0.5.0` mit Digest in `docker-compose.yml` | HAProxy GPL-2.0 im Image |
| go2rtc 1.11.0 | `alexxit/go2rtc`, Digest in der Config | MIT |
| yt-dlp | `ghcr.io/jauderho/yt-dlp`, Digest in der Config | Unlicense |
| Wyoming Piper | `rhasspy/wyoming-piper:latest` | MIT, Copyright 2023 Michael Hansen |
| Supertonic 1.3.1 | PyPI-Paket im Image `aurago-supertonic` | MIT im Upstream-Repository `supertone-inc/supertonic`. Das PyPI-Feld `license` ist leer. |
| Code Studio | `ghcr.io/antibyte/aurago-code-studio:latest` | Eigenes Image auf Node 22. Darin die Debugger Delve 1.28.0 (MIT, Copyright 2014 Derek Parker), debugpy 1.8.23 (MIT, Copyright Microsoft Corporation, enthält PyDev.Debugger unter EPL-1.0) und js-debug 1.151.0 (MIT, Copyright Microsoft Corporation) sowie pytest (MIT, Debian-Paket). Die Lizenzdateien liegen im Image unter `/opt/aurago-debug`. |
| PostgreSQL 16 | `postgres:16-alpine` für SQL-Verbindungen | PostgreSQL License |
| pgvector | `pgvector/pgvector:pg17` für Dograh | PostgreSQL License |
| MySQL 8.0 | `mysql:8.0` | GPL-2.0 |
| MariaDB 11 | `mariadb:11` | GPL-2.0 |
| Redis 7 | `redis:7` für Dograh | RSALv2 OR SSPL-1.0 |
| MinIO | `minio/minio:latest` für Dograh | AGPL-3.0 |
| coturn 4.8.0 | `coturn/coturn:4.8.0` | BSD-3-Clause, Copyright 2011–2013 Citrix Systems |
| Garage 2.3.0 | `dxflrs/garage:v2.3.0` mit Digest | AGPL-3.0 |
| OmniRoute 3.8.39 | `diegosouzapw/omniroute:3.8.39` | MIT |
| Dograh API und UI | `ghcr.io/dograh-hq/dograh-api`, `dograh-ui` | BSD-2-Clause |
| Manifest 5 | `manifestdotbuild/manifest:5` | Lizenz hier nicht belegt |
| Ansible 15.1.0 | Sidecar `Dockerfile.ansible` | GPL-3.0-or-later |
| ACE-Step | Laufzeit-Image | Quellcode Apache-2.0. Modellgewichte folgen ihrer Model Card und liegen nicht im Quellbaum. |
| [ACE Music](https://acemusic.ai) V1 Flash Q4_0 | Optionales Modell für das Vulkan-Image | [Community-Lizenz und Nutzungsbedingungen](https://huggingface.co/ACE-Music/ACE-Music-V1-Flash/blob/main/LICENSE) für die separat geladenen Gewichte. py3langid unter BSD-3-Clause, audio.cpp unter Apache-2.0. |
| sanoTTS 0.6.0 | Wheel in `internal/sanotts/runtime/` | MIT, Copyright Ampixa. espeak-ng ist GPL-3.0 und wird getrennt installiert. |
| RTL-SDR-Image | SDRangel, welle.io, rtl-sdr-blog, FFTW, libusb, Qt und Boost | Siehe Sonderfälle. ODR-DabMod, ODR-DabMux und ODR-AudioEnc gehören ausschließlich zum unveröffentlichten Test-Image für die IQ-Prüfung. |
| Caddy | Security-Proxy | Apache-2.0 |
| cloudflared 2026.12.2 | Optionaler Tunnel | Apache-2.0 |
| llama.cpp | Embedding- und lokale Modell-Sidecars; Chibi-Sensei-Testchat (nativer Laufzeitprozess) | MIT |
| llama.cpp d7fe2c6 und Baidu Unlimited-SVG (Nairod785 Q4 GGUF) | SVG Generator und SVG Magic | MIT |
| ONNX Runtime 1.26.0 | Native Embeddings | MIT |
| Granite Embedding 97M R2 | Modell, bei Bedarf geladen | Apache-2.0 |
| Playwright 1.65.2 | Browser-Sidecar, Image `mcr.microsoft.com/playwright:v1.65.2-noble` | Apache-2.0. Das enthaltene Chromium steht unter der BSD-Lizenz des Chromium-Projekts. |
| CloakBrowser 0.8.1 | Browser-Sidecar | MIT |
| gog-Buildhilfe | `internal/gog/build/LICENSE.gog` | MIT, Copyright 2026 Peter Steinberger |

Basis-Images (`golang`, `python`, `node`, `debian`, `ubuntu`, `alpine`) sind
Distributionen. Ihre Pakete behalten jeweils die eigene Lizenz. Node ist MIT,
CPython steht unter der PSF-Lizenz, Alpine bringt musl (MIT) und BusyBox (GPL-2.0) mit.

## Schriften und Icons

| Familie | Lizenz |
| --- | --- |
| Geist, Geist Mono | OFL-1.1 |
| Inter, Darker Grotesque, Exo 2, Oxanium, Special Elite, Schoolbell, Shadows Into Light Two, Press Start 2P | OFL-1.1 |
| Roboto Condensed, Barlow Condensed, Share Tech Mono | OFL-1.1, Texte in `ui/fonts/` |
| Px437 IBM VGA 8x16 | CC BY-SA 4.0 |
| C64 Pro Mono | Style-Lizenz |
| Datatype | nicht belegt |
| Papirus, WhiteSur | GPL-3.0 |
| Lucide | ISC |
| Bootstrap Icons in TeeVee | MIT |

OFL-Text: `texts/OFL-1.1.txt`.

## Go-Direktabhängigkeiten

Aus dem ersten `require`-Block in `go.mod`. Transitive Module, vor allem über
Tailscale, stehen in `go.sum` und sind hier nicht Zeile für Zeile wiederholt.
`modernc.org/sqlite` ist BSD-3-Clause und enthält SQLite als Public Domain.

Neu über den WhatsApp-Kanal (transitiv): `go.mau.fi/libsignal` (GPL-3.0), `go.mau.fi/util` (MPL-2.0), `github.com/beeper/argo-go` (MIT), `github.com/elliotchance/orderedmap/v3` (MIT), `github.com/mattn/go-colorable` (MIT), `github.com/petermattis/goid` (Apache-2.0), `github.com/rs/zerolog` (MIT) und `github.com/vektah/gqlparser/v2` (MIT).

### Apache-2.0

`github.com/aws/aws-sdk-go-v2` v1.51.2,
`github.com/a2aproject/a2a-go/v2` v2.9.0,
`github.com/danielthedm/promptsec` v0.1.0,
`github.com/ebitengine/purego` v0.11.3,
`github.com/gocolly/colly/v2` v2.3.0,
`github.com/hajimehoshi/go-mp3` v0.3.4,
`github.com/minio/minio-go/v7` v7.4.1,
`github.com/pdfcpu/pdfcpu` v0.16.4,
`github.com/sashabaranov/go-openai` v1.44.0,
`github.com/tetratelabs/wazero` v1.12.0,
`github.com/vishen/go-chromecast` v0.3.4,
`github.com/xeipuuv/gojsonschema` v1.2.0,
`google.golang.org/grpc` v1.86.0

### MIT

`github.com/pion/sdp/v3` v3.0.20,
`github.com/go-asn1-ber/asn1-ber` v1.5.8,
`github.com/fxamacker/cbor/v2` v2.10.0,
`github.com/emersion/go-sasl` v0.0.0-20241020182733-b788ff22d5a6,
`github.com/emersion/go-message` v0.18.2,
`github.com/emersion/go-imap` v1.2.1,
`codeberg.org/readeck/go-readability/v2` v2.1.3,
`github.com/BurntSushi/toml` v1.6.0,
`github.com/JohannesKaufmann/html-to-markdown/v2` v2.5.3,
`github.com/SherClockHolmes/webpush-go` v1.4.0,
`github.com/chromedp/cdproto` v0.162.7,
`github.com/chromedp/chromedp` v0.25.0,
`github.com/creack/pty` v1.1.25-0.20260601142114-9246436fffe8,
`github.com/dlclark/regexp2` v1.12.0,
`github.com/evanw/esbuild` v0.28.2,
`github.com/go-ldap/ldap/v3` v3.4.15,
`github.com/go-rod/rod` v0.116.2,
`github.com/go-telegram-bot-api/telegram-bot-api/v5` v5.5.1,
`github.com/itlightning/dateparse` v0.2.1,
`github.com/johnfercher/maroto/v2` v2.4.4,
`github.com/lib/pq` v1.12.3,
`github.com/mdlayher/vsock` v1.4.0,
`github.com/phpdave11/gofpdf` v1.4.3,
`github.com/pion/ice/v4` v4.4.1,
`github.com/pion/interceptor` v0.1.53,
`github.com/pion/logging` v0.2.4,
`github.com/pion/webrtc/v4` v4.2.19,
`github.com/pkoukk/tiktoken-go` v0.1.8,
`github.com/prometheus-community/pro-bing` v0.9.1,
`github.com/robfig/cron/v3` v3.0.1,
`github.com/tailscale/go-winio` v0.0.0-20231025203758-c4f33415bf55,
`github.com/tidwall/gjson` v1.22.1,
`github.com/tidwall/sjson` v1.2.12,
`github.com/tiendc/go-deepcopy` v1.7.2,
`github.com/ysmood/gson` v0.7.3

### MIT AND Apache-2.0

`gopkg.in/yaml.v3` v3.0.1 Die aus libyaml portierten Dateien bleiben MIT,
Copyright Kirill Simonov. Der übrige Code ist Apache-2.0.

### BSD-2-Clause

`github.com/hirochachacha/go-smb2/v2` v2.0.0-20261011164520-7f69f6587832,
`github.com/beevik/etree` v1.8.1,
`github.com/emiago/sipgo` v1.7.6,
`github.com/godbus/dbus/v5` v5.2.4,
`github.com/gorilla/websocket` v1.5.4-0.20250319132907-e064f32e3674,
`github.com/huin/goupnp` v1.3.1,
`github.com/pkg/sftp` v1.13.13

### BSD-3-Clause

`google.golang.org/protobuf` v1.36.12,
`golang.org/x/term` v0.49.0,
`github.com/go-webauthn/webauthn` v0.18.2,
`github.com/PuerkitoBio/goquery` v1.14.0,
`github.com/blevesearch/snowballstem` v0.9.0,
`github.com/bwmarrin/discordgo` v0.29.0,
`github.com/gofrs/flock` v0.13.2,
`github.com/google/uuid` v1.6.0,
`github.com/klauspost/compress` v1.21.0 (Copyright 2012 The Go Authors und 2019 Klaus Post; `zstd/internal/xxhash` ist MIT),
Lokale Quellkopie von `github.com/ledongthuc/pdf` (`6c8c28e0e8a0`) mit Parsergrenzen,
Copyright 2009 The Go Authors; Lizenz: `texts/ledongthuc-pdf-BSD-3-Clause.txt`,
`github.com/miekg/dns` v1.1.74,
`github.com/shirou/gopsutil/v4` v4.26.11,
`github.com/ulikunitz/xz` v0.5.18,
`github.com/xuri/excelize/v2` v2.11.1,
`go.bug.st/serial` v1.8.0,
`golang.org/x/crypto` v0.62.0,
`golang.org/x/image` v0.49.0,
`golang.org/x/net` v0.65.0,
`golang.org/x/sync` v0.25.0,
`golang.org/x/sys` v0.51.0,
`golang.org/x/text` v0.45.0,
`modernc.org/sqlite` v1.64.0,
`tailscale.com` v1.106.8

Go-Fonten aus `golang.org/x/image/font/gofont` (Bigelow & Holmes) haben ihren
BSD-Text in `THIRD_PARTY_NOTICES.md`.

### MPL-2.0

`go.mau.fi/whatsmeow` v0.0.0-20261222190848-64f7de68a738,
`github.com/emiago/diago` v0.42.2,
`github.com/go-sql-driver/mysql` v1.11.0,
`github.com/philippgille/chromem-go` v0.7.0

### EPL-2.0 OR BSD-3-Clause

`github.com/eclipse/paho.mqtt.golang` v1.5.2

## Rust-TUI

Direktabhängigkeiten von `tools/aurago-tui`, Lizenzfeld von crates.io:

| Crate | Lizenz |
| --- | --- |
| tokio, ratatui, crossterm, urlencoding | MIT |
| reqwest, eventsource-stream, futures, serde, serde_json, toml, directories, clap, unicode-width, chrono, anyhow, base64 | MIT OR Apache-2.0 |

## Texte in `licences/texts`

Ein Text pro Lizenz. Die Urheberzeile des jeweiligen Projekts steht in der
Tabelle oben oder in den genannten Vendor-Dateien. Der MIT-Text der SPDX-Fassung
enthält Platzhalter für Jahr und Namen. Die konkreten Zeilen ersetzen diese Platzhalter.

| Datei | Gilt für |
| --- | --- |
| `MIT.txt` | MIT-Projekte |
| `Apache-2.0.txt` | Apache-2.0-Projekte |
| `BSD-2-Clause.txt` | BSD-2-Clause |
| `BSD-3-Clause.txt` | BSD-3-Clause |
| `EDL-1.0.txt` | Eclipse Distribution License 1.0 (Paho), Originaltext mit der Urheberzeile der Eclipse Foundation |
| `ISC.txt` | ISC, darunter Lucide |
| `MPL-2.0.txt` | MPL-2.0 |
| `EPL-1.0.txt` | EPL-1.0, PyDev.Debugger in debugpy, Wortlaut aus dessen `ThirdPartyNotices.txt` |
| `EPL-2.0.txt` | EPL-2.0, Paho und elkjs |
| `GPL-2.0-only.txt` | GPL-2.0 |
| `OpenSCAD-CGAL-exception.txt` | OpenSCAD-Ausnahme zum Linken gegen CGAL |
| `GPL-3.0-only.txt` | GPL-3.0 |
| `AGPL-3.0-only.txt` | AGPL-3.0 |
| `OFL-1.1.txt` | Schriftarten unter der OFL |
| `CC-BY-SA-4.0.txt` | Px437 und Wikipedia-Text |
| `Unlicense.txt` | yt-dlp und robust-predicates |
| `PostgreSQL.txt` | PostgreSQL und pgvector |
| `Zlib.txt` | Zlib-Anteil von pako |
| `WebView2-LICENSE.txt`, `WebView2-NOTICE.txt`, `wasbas-zlib-LICENSE.txt` | Statischer WebView2-Loader und zlib im Windows-Starter für WasBas |
| `SSPL-1.0.txt` | eine der beiden Redis-Lizenzen |
| `Redis-7.4.txt` | RSALv2 und SSPL, wie sie Redis 7.4 beilegt |
| `n8n-Sustainable-Use.md` | n8n |
| `Open-WebUI.txt` | Open WebUI |
| `CanvasUI-Commons-Clause.txt` | CanvasUI |
| `C64-Pro-Mono.txt` | C64 Pro Mono |

## Zusätzliche Desktop-Icons

Der Katalog der Apps „Icons“ und „Schriften“ enthält je fünf unveränderte
Vorschausymbole von Numix Circle (GPL-3.0), La Capitaine (GPL-3.0 oder neuer),
Paper und Moka (jeweils CC BY-SA 4.0). Die App-Symbole stammen ebenfalls von
Paper und Moka. Die gerenderten Schriftproben enthalten
keine Schriftdateien. Vollständige Pakete und Schriften aus Google Fonts
(SIL OFL 1.1) lädt AuraGo erst bei der Installation herunter. Autoren, feste
Quellrevisionen, Originalpfade und Lizenzverweise stehen in
[`ui/img/desktop-appearance/NOTICE.txt`](../ui/img/desktop-appearance/NOTICE.txt).

Tela und Fluent von Vince Liuice sowie Candy von Eliver Lara stehen unter GPL-3.0.
Die Quellenhinweise von Tela/Fluent auf Numix, Papirus und Paper bleiben in
`AUTHORS.txt` erhalten. Buuf For Many Desktops (eudaimon/Nestort; Artwork von Paul
Davey/Mattahan, Remixe von OxayotlTheGreat und robson-66) wird unter CC BY-NC-SA 2.5
für nichtkommerzielle Nutzung mitgeliefert. Diese Buuf-Assets sind nicht MIT.

Die vier Pakete enthalten ihre Lizenztexte, feste Revisionen und Nachweise je
Motiv. Der vollständige CC-Text liegt zusätzlich in `texts/CC-BY-NC-SA-2.5.txt`.
Eigene AuraGo-Ergänzungen sind gesondert als MIT gekennzeichnet. Einzelheiten und
Quellen: `documentation/desktop-icon-themes.md`.

Das Symbolset Voxel Harbour (`ui/img/voxel-harbour/`) und die Bilder des Designs
Voxelwelt (`ui/img/themes/voxel-world/`) sind eigene AuraGo-Grafiken unter MIT. Die
Symbolbögen hat ein Bildmodell nach eigenen Vorgaben erzeugt, die Stadt ist mit
eigenen Skripten in Blender gebaut. Quellen: `assets/voxel-harbour/`.

Das Symbolset Nachtskizzenbuch (`ui/img/night-sketchbook/`) und die Zeichnungen des
Designs Elektronische Träume (`ui/img/themes/night-sketchbook/`) sind ebenfalls eigene
AuraGo-Grafiken unter MIT. Die Zeichnungen stammen aus einem Bildmodell, Papier und
Lineal werden berechnet. Quellen: `assets/night-sketchbook/`.

Das Symbolset Papiertheater (`ui/img/paper-theatre/`) und die Figuren des Designs
Crazy (`ui/img/themes/paper-theatre/`) sind eigene AuraGo-Grafiken unter MIT. Die
Stiche stammen aus einem Bildmodell nach eigenen Vorgaben, Rahmen und Papier werden
berechnet. Quellen: `assets/paper-theatre/`.

Das Symbolset Perlmutt (`ui/img/giger-dock/`) und die Bilder und das Modell des Designs
Giger (`ui/img/themes/giger-dock/`) sind eigene AuraGo-Grafiken unter MIT. Halle, Gleiter
und Fensterteile sind mit eigenen Skripten modelliert und in Blender gerendert, die
Symbolbögen und die Höhenkarten der Wände stammen aus einem Bildmodell nach eigenen
Vorgaben. Quellen: `assets/giger-dock/`.

## Native Anwendungen in Agent Workspaces

`vercel-labs/agent-desktop` v1.3.1: Apache-2.0. Die unveränderte CLI und der
Linux-Zwischenablagehelfer werden ausschließlich im optionalen Desktop-Gast
installiert. Die Archive für amd64/arm64 sind per Größe und SHA-256 fixiert.
Der ursprüngliche Lizenztext liegt im Gast unter
`/usr/share/doc/agent-desktop/LICENSE`. AT-SPI stammt aus Debian-Paketen.
