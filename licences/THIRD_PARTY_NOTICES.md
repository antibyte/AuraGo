# Third-party notices

## ESPSDR

The receiver and USB transport adapt [ESP-WebSDR](https://github.com/ESPARGOS/esp-web-sdr/tree/6995ed78915a034be54be68abf986d608d7624c4) by ESPARGOS contributors Florian Euchner and Zoltan Doczi. The [ESP-SDR firmware](https://github.com/ESPARGOS/esp-sdr/tree/b1e65189a900542ff18358095e01506b3e513afc) includes contributions from 14sea. Both projects are GPL-3.0-or-later. AuraGo ships the license and corresponding firmware sources under `ui/js/vendor/espsdr/`, including directions for fetching the pinned Apache-2.0 ESP-DSP and ESP-IDF dependencies. See [ESPSDR](../documentation/espsdr.md) for modifications, attribution and rebuild instructions.

## NASSCAD and OpenSCAD

NASSCAD 4.7.0, copyright (C) 2026 NassLab — Nasser, France.
NassLab's code is AGPL-3.0-only. [Pinned source](https://github.com/Nx-Nass/NassCAD/tree/c1f3c69f14c17269d3dc387400f13dd57a84fc13).
The AuraGo browser adaptation and its license are in
`internal/desktop/bundled_apps/nasscad/`. Regenerate it with
`node scripts/vendor-nasscad.mjs --source=<NASSCAD Git checkout>`.

The [OpenSCAD developers' source](https://github.com/openscad/openscad/tree/04834adb1ba3c9a6e4160747c91cbadbce9c37b3)
is GPL-2.0-or-later. The bundled OpenSCAD 2026.07.26 WebAssembly build is
[GPL-3.0-or-later](texts/GPL-3.0-only.txt). The NASSCAD directory includes
`openscad-wasm-build.zip` with the build recipe, patch, source references,
dependency hashes and license texts. See `THIRD-PARTY.md` and `SOURCE.md`
for full notices, including MCAD (LGPL-2.1), BOSL and BOSL2 (BSD-2-Clause),
NopSCADlib (GPL-3.0), Liberation and Noto fonts (SIL OFL 1.1) and the official
OpenSCAD examples (CC0 1.0).

## Forma

The embedded Sculta v0.5.1 WASM for Forma Studio by wrong-nebula and contributors is distributed
under GPL-3.0-or-later. AuraGo wraps the unmodified npm module in XZ. Its full
corresponding source includes the Rust crates, `Cargo.lock` and npm release
workflow at commit `6b63c235f32a2a57ebeb0b914f04cd6b4e669208`.
[Source archive](https://codeload.github.com/wrong-nebula/sculta/tar.gz/6b63c235f32a2a57ebeb0b914f04cd6b4e669208),
[GPL version 3](texts/GPL-3.0-only.txt).

The release source archive has SHA-256
`30f40bfffdcf1eff36208df63949e39ad0e0e50f94cc200db71ff23af47e32be`.
To build the WASM from source, install Rust with the `wasm32-unknown-unknown`
target and run `npm run build:wasm` from the pinned checkout. The upstream
release workflow installs Binaryen to run `wasm-opt -Oz` on the build.
[Release workflow](https://github.com/wrong-nebula/sculta/blob/6b63c235f32a2a57ebeb0b914f04cd6b4e669208/.github/workflows/npm-publish.yml).

For the exact shipped bytes, run `python scripts/build-forma.py --npm-archive`
with the downloaded npm archive. The helper verifies the archive and the
uncompressed WASM SHA-256 before replacing the compressed embed.
[Pinned npm archive](https://registry.npmjs.org/sculta-3d/-/sculta-3d-0.5.1.tgz).
Archive SHA-256 `07fe23af72bcc8f5af3820520cb3b142917b3b7a678d0deaf8663b57b9b193f1`.
The optimized release module is 2,990,378 bytes with SHA-256
`1392ba0f5ca80f8e6409fd5624d656767a8a93ff405be5dfcacc371529299416`.

`github.com/tetratelabs/wazero` v1.12.0 runs the guest under Apache-2.0.
Copyright 2020–2023 wazero authors.
[Apache License 2.0](texts/Apache-2.0.txt).

## Modern Web Guidance

Modern Web Guidance by GoogleChrome and contributors is licensed under
Apache-2.0. Source: https://github.com/GoogleChrome/modern-web-guidance-src.
AuraGo bundles all 217 guides from the generated distribution
https://github.com/GoogleChrome/modern-web-guidance at revision
`f86bda736bdb4cf7391e097b74adb0c2c8b700d0` (v1.0.5), unchanged.
AuraGo modifies the skill entrypoint for native offline file reading and adds
an index and provenance note; no upstream CLI or npm package is executed.
The original license ships inside the skill ZIP as `references/LICENSE.txt`;
the shared license text is [Apache-2.0](texts/Apache-2.0.txt).
Hashes and maintained adapter: `internal/tools/bundled_agent_skills/`.

## Synth Studio — Strudel

The local Strudel 1.4.0 browser engine (`@strudel/web`, core/mini/tonal/transpiler/
webaudio, superdough, supradough and Kabelsalat) is AGPL-3.0-or-later, Copyright
Strudel contributors, including Alex McLean and Felix Roos. AuraGo's Strudel
integration was added 2026-11-07 under AGPL-3.0-or-later. Independent MIT sources
retain their license. The browser combination containing Strudel is distributed
under the applicable AGPL terms; this adds no AGPL module to the Go binaries.

The workbench exposes its source download. Full notices, readable package and
integration sources, build inputs and version/hash records ship in
`ui/js/vendor/strudel/LICENSES.md`, `sources.zip` and `manifest.json`.
Upstream: https://codeberg.org/uzu/strudel. No external sample banks are bundled.

## Synth Studio — OpenRB-338 (RB-338 mode)

The RB-338 engine is the OpenRB-338 crates orb-engine, rbs and rbm
(GPL-3.0-only, Copyright (C) 2026 the OpenRB-338 authors; upstream
https://github.com/pingw33n/OpenRB-338 at commit
40b0006df69fa5781adbf5bfe12fb424223a01d4), compiled unchanged to WebAssembly.
AuraGo's RB-338 module (wrapper crate `tools/rb338-wasm`, its JavaScript host,
worklet, worker, model and panel, and the build script) was added 2026-11-20
under GPL-3.0-only. The browser combination containing it is distributed under
the GPL-3.0-only terms; independent MIT sources retain their license, and
nothing of it is linked into the Go binaries. The complete corresponding source
(wrapper crate, every vendored dependency, build script and rebuild steps), the
licence text and the hash records ship in `ui/js/vendor/rb338/sources.zip`,
`LICENSE.txt`, `LICENSES.md` and `manifest.json`.

`ui/js/vendor/rb338/Standard.rbm` is Propellerhead material: the standard mod of
ReBirth 2.01 (46 drum samples plus 58 panel JPEGs and the splash screen,
recrypted standard mod, SHA-256 6355b5f14fc2ebfe7ed9e6e42208f97817f96c5e30ed42fdca4205d3cdab5fbe).
It is shipped by the project owner's decision of 2026-11-20, with provenance as
documented in OpenRB-338 `assets/README.md`. The panel images are not displayed.

## WasBas GGUF inference

WasBas ships [wllama 4.1.0](https://www.npmjs.com/package/@wllama/wllama/v/4.1.0) with the llama.cpp WebAssembly engine and @noble/hashes 2.5.1 under MIT. Their copyright and license texts ship in `ui/js/vendor/wasbas/LICENSES.txt` and in GGUF players. The worker bootstrap supports local files and releases its object URL.

[LiquidAI LFM3 1.7B Q4_K_M](https://huggingface.co/LiquidAI/LFM3-1.7B-GGUF) is an optional player download subject to LiquidAI's LFM 1.0 terms. No model weights are distributed with AuraGo.

## WasBas speech engine

`ui/js/vendor/wasbas/wasbas-speech.wasm` and `wasbas-speech-relaxed.wasm` are AuraGo's crate `tools/wasbas-speech`,
derived from the ptts-wasm binding of [gradium-ai/xn-ptts](https://github.com/gradium-ai/xn-ptts) and licensed MIT OR
Apache-2.0. They are compiled with Gradium's `ptts` 0.10.2 (tag v0.10.2, commit
`17250de1522f56e047f6ea9517011ab74c2481f8`, MIT OR Apache-2.0) and its Rust dependencies, under MIT, Apache-2.0,
BSD-2-Clause, BSD-3-Clause, ISC, Zlib and Unicode-3.0. `scripts/build-wasbas-speech.mjs` writes every crate's licence
text, the Phonon model credit and the CC BY-NC 4.0 and Apache-2.0 texts into
`ui/js/vendor/wasbas/wasbas-speech-LICENSES.txt`. The modules contain no model weights. The Phonon weights stay CC
BY-NC 4.0, noncommercial only (see [Gradium Phonon speech resources](#gradium-phonon-speech-resources)). Binaryen
134.0.0 (Apache-2.0) runs `wasm-opt` at build time and is not distributed.

## WasBas native exports

The Windows app templates embed the static loader from [Microsoft.Web.WebView2 1.0.4370.26](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.4370.26) and the decompression subset of zlib 1.4 from [libz-sys 1.1.33](https://crates.io/crates/libz-sys/1.1.33). The EXE includes the upstream [WebView2 license](texts/WebView2-LICENSE.txt), [SDK notices](texts/WebView2-NOTICE.txt) and [zlib license](texts/wasbas-zlib-LICENSE.txt) in its WasBas system menu item. The other targets use system libraries. Browser engines are supplied by the device.

## WasBas music and sound

WasBas packages the same libopenmpt engine listed below for MOD playback.
Its Bfxr synthesizer uses Stephen Lavelle's MIT-licensed [Bfxr DSP](https://github.com/increpare/bfxr2)
(Git blob `7cd1fd914186244305e13507028c3feaac3e66a1`, version 1.0.4),
including Apache-2.0 portions of SfxrSynth by Thomas Vian. The scoped wrapper
and upstream notices travel in `ui/js/vendor/wasbas/bfxr.iife.js`.
`ui/js/vendor/wasbas/LICENSES.txt` carries the terms into offline players.

## Synth Studio — Tracker engines (libopenmpt, HivelyTracker)

The Tracker mode plays and edits modules with two WebAssembly engines that
`scripts/build-tracker-vendor.mjs` builds from pinned sources:

- `ui/js/vendor/tracker/openmpt.wasm`: libopenmpt 0.8.10 (BSD-3-Clause, Copyright
  (c) 2004-2026 OpenMPT Project Developers and Contributors, Copyright (c)
  1997-2003 Olivier Lapicque; https://lib.openmpt.org/, source archive SHA-256
  95073a10d33d0ed4352f41b68edccb9636002d2626f9fd2e00b191fcaabdd876) with its
  bundled miniz (MIT), minimp3 (CC0-1.0) and stb_vorbis (MIT or Unlicense).
  AuraGo patches one export macro (`tools/tracker-wasm/patches/`) and adds an MIT
  edit glue.
- `ui/js/vendor/tracker/hvl.wasm`: the HivelyTracker replayer `hvl2wav/replay.c`
  (BSD-3-Clause, Copyright (c) 2006-2018 Pete Gordon;
  https://github.com/pete-gordon/hivelytracker at commit
  f393ca7c6416f00bcb574b334a7e8b57dcb19eb2), unchanged, with an MIT glue.

AuraGo's tracker glue (`tools/tracker-wasm/glue/`), the JavaScript ABI module and
the build script are MIT. The licence texts, the component table and the
version and hash records ship in `ui/js/vendor/tracker/LICENSES.md`, `licenses/`
and `manifest.json`. Nothing of it is linked into the Go binaries.

## Synth Studio Tracker — ST sample disks

`ui/js/vendor/tracker/st/` holds the samples of the ST-01 to ST-10 sample disks from Aminet
(`mods/inst/st-01.lha` to `st-10.lha`, readme https://aminet.net/mods/inst/st-01.readme). The readme
states no licence. It says that the first five disks of the ST-xx series were originally taken from
the Soundtracker by Unknown of DOC. The disks are shipped by the project owner's decision of
2026-12-04, the same as RB-338's `Standard.rbm`. `scripts/build-tracker-samples.mjs` decodes the LHA
archives, reads the IFF 8SVX sample data, loop points and rates, keeps RAW files as signed 8-bit, and
writes the PCM to `st-NN.bin` with the original file names in `index.json`; the sample data itself is
not altered. The archive URLs, sizes and SHA-256 hashes are pinned in `tools/tracker-samples/sources.json`.

## Synth Studio — Tracker engine UADE (GPL-2.0-or-later)

The Tracker Player opens exotic Amiga formats (TFMX, Future Composer, Hippel and
200+ more) with `ui/js/vendor/tracker/uade.wasm`, which
`scripts/build-tracker-vendor.mjs` builds from pinned sources:

- UADE 3.05 (https://gitlab.com/uade-music-player/uade at commit
659d2fb2dda66bb16ae43b46147135759f993d8e): the UAE-derived emulator core
`uadecore` and the frontend library `libuade`, GNU GPL version 2 or later.
AuraGo patches it to run in-process and step-wise
(`tools/tracker-wasm/patches/uade-3.05.json`) and adds a glue
(`tools/tracker-wasm/glue/uade_*.c`, `glue/uade-include/`) under the same
licence.
- bencodetools (https://gitlab.com/heikkiorsila/bencodetools at commit
5fa73d33780cc5a70b8958b955a01d8d12aa7660), BSD-2-Clause, Copyright (C)
2009-2020 Heikki Orsila.
- `ui/js/vendor/tracker/uade-players.bin` bundles UADE's score (GNU LGPL 2.1)
and its eagleplayers. UADE states that the players are under various
licences, stated inside each player binary. They ship exactly as the UADE
source tree ships them.

`uade.wasm`, its glue and `uade-players.bin` are GPL-2.0-or-later; the browser
combination containing them follows GPL terms. AuraGo's JavaScript talks to
`uade.wasm` only over the `tk_*` C ABI. The corresponding source ships as
`ui/js/vendor/tracker/sources.zip` (UADE and bencodetools sources, patches,
glue, export lists and the build script);
`node scripts/build-tracker-vendor.mjs --verify-sources` rebuilds `uade.wasm`
from it byte for byte. The licence texts are in
`ui/js/vendor/tracker/licenses/`. Nothing of it is linked into the Go binaries.

## Synth Studio — SID engines (libsidplayfp, libresidfp, GoatTracker 2)

Synth Studio's SID mode plays and edits C64 SID music with three WebAssembly
engines that `scripts/build-sid-vendor.mjs` builds from pinned sources
(`tools/sid-wasm/sources.json`, SHA-256 checked):

- `ui/js/vendor/sid/sidplay.wasm`: libsidplayfp 3.1.2
  (https://github.com/libsidplayfp/libsidplayfp) with libresidfp 1.3.0
  (https://github.com/libsidplayfp/libresidfp), both GNU GPL version 2 or
  later, Copyright Leandro Nini, Antti Lankila, Dag Lem and contributors. It
  includes libsidplayfp's bundled hashlib md5 (MIT).
- `ui/js/vendor/sid/goat.wasm`: the song model and playroutine of GoatTracker
  2.77 (https://sourceforge.net/projects/goattracker2/, Copyright Lasse Oorni
  and contributors, GNU GPL) with libresidfp 1.3.0. It contains no relocator
  and no assembler.
- `ui/js/vendor/sid/goatexport.wasm`: GoatTracker 2.77 code (song model,
  relocator `greloc.c`, the Exomizer 2 assembler `src/asm/`) with AuraGo glue
  (`goatexport_glue.c`, `goat_check.c`, `goat_stubs.c`, `sd_vfs.*`, MIT
  `sd_common.c`), no SID emulation. It does the `.sid`/`.prg` export.

`sidplay.wasm` and `goat.wasm` are distributed under the GPL. `goatexport.wasm`
combines GoatTracker's GPL code with the Exomizer code in `src/asm/` under
Magnus Lind's licence ("for any non-commercial, non-profit purpose"), as
upstream GoatTracker 2.77 distributes it; that restriction applies to
`goatexport.wasm` and to `sources.zip`'s `goattracker/src/asm/`.

GoatTracker's licence version: its `readme.txt` says only "Distributed under
GNU General Public License", and the archive ships the GPL v2 text (`copying`).
No version is stated, GPL v2 section 9 lets any version apply, so this notice
records GoatTracker as GPL-2.0-or-later.

AuraGo's glue (`tools/sid-wasm/glue/`) carries the SPDX header of each file:
GPL-2.0-or-later for `sidplay_glue.cpp`, `sd_vfs.*`, `sd_residfp.*`,
`shim/thread` (compiled into `sidplay.wasm` and `goat.wasm`) and `gen/`;
GPL-2.0-only for `goat_glue.c`, `goatexport_glue.c`, `goat_check.*` and
`goat_stubs.c`. `sd_abi.h`, `sd_common.*`, the JavaScript ABI module and the
build script are MIT. The corresponding source ships as `ui/js/vendor/sid/sources.zip`
(upstream sources, patch, glue, export lists, build script);
`node scripts/build-sid-vendor.mjs --verify-sources` rebuilds the three engines
from it byte for byte. The licence texts are in `ui/js/vendor/sid/LICENSES.md`
and `ui/js/vendor/sid/licenses/`. Nothing of it is linked into the Go binaries.

Licence decision L1 (2026-12-05): GoatTracker's `src/asm/` carries Magnus Lind's
licence below. It allows redistribution only for non-commercial, non-profit
purposes. It applies to `goatexport.wasm` and to `sources.zip`'s
`goattracker/src/asm/` only; `goat.wasm` and `sidplay.wasm` contain no
`src/asm/` and no `greloc.c`. `src/asm/asmtab.c` is Bison output (GPL with the
Bison exception) and `src/asm/lexyy.c` is flex output.

```text
Copyright (c) 2002 2005 Magnus Lind.

This software is provided 'as-is', without any express or implied warranty.
In no event will the authors be held liable for any damages arising from
the use of this software.

Permission is granted to anyone to use this software, alter it and re-
distribute it freely for any non-commercial, non-profit purpose subject to
the following restrictions:

  1. The origin of this software must not be misrepresented; you must not
  claim that you wrote the original software. If you use this software in a
  product, an acknowledgment in the product documentation would be
  appreciated but is not required.

  2. Altered source versions must be plainly marked as such, and must not
  be misrepresented as being the original software.

  3. This notice may not be removed or altered from any distribution.

  4. The names of this software and/or it's copyright holders may not be
  used to endorse or promote products derived from this software without
  specific prior written permission.
```

Exported `.sid`/`.prg` files embed GoatTracker's playroutine (`player.s`,
`altplayer.s`). Its header says: "This playroutine source code does not fall
under the GPL license! Use it, or song binaries created from it freely for any
purpose, commercial or noncommercial."

## Synth Studio SID — C64 ROMs and HVSC selection

**C64 ROMs.** `ui/js/vendor/sid/roms/` holds the C64 KERNAL (`kernal-901227-03.bin`, part
901227-03) and BASIC V2 (`basic-901226-01.bin`, part 901226-01) ROM images, 8 KiB each, unchanged
from the VICE source tree (https://github.com/VICE-Team/svn-mirror at commit
ef0debabd190f1f29892fad624dfd16f55755950, files `vice/data/C64/kernal-901227-03.bin` and
`vice/data/C64/basic`). They are copyright Commodore Business Machines. According to Cloanto, the
current rights holder, they are distributed only under licence
(https://www.c64forever.com/kb/13-122). They are shipped by the project owner's decision of
2026-12-05, the same as RB-338's `Standard.rbm` and the Tracker's ST sample disks. The SID Player
uses them only to play RSID and BASIC tunes. The character ROM is not shipped. URLs, sizes and
SHA-256 hashes are pinned in `tools/sid-content/sources.json`; `roms/NOTICE.txt` repeats this
notice.

**HVSC selection.** `ui/js/vendor/sid/hvsc/` holds 50 unchanged `.sid` files from the High Voltage
SID Collection (HVSC) #85 (https://www.hvsc.c64.org/), downloaded one by one from
`https://www.hvsc.c64.org/download/C64Music/<path>`, and `index.json` with their entries from the
HVSC documents `Songlengths.md5` and `STIL.txt`. All tunes are copyrighted by their authors; HVSC
grants no licence for them. They are shipped by the project owner's decision of 2026-12-05.
`hvsc/NOTICE.txt` names HVSC and lists every tune with its HVSC path and every composer, and
`index.json` carries the same names. `scripts/build-sid-content.mjs` pins every URL, size and
SHA-256 in `tools/sid-content/sources.json` and runs only at build time; the app never fetches
HVSC at runtime.

**Demo songs.** `ui/js/desktop/apps/sid-demos/` holds five original songs written for AuraGo
(`scripts/sid-demos/*.mjs`, MIT). Their `.sid` exports embed the GoatTracker 2 playroutine
(`player.s`, whose header says "Use it, or song binaries created from it freely for any purpose,
commercial or noncommercial"), relocated by `goatexport.wasm` (see the SID engines section above).

## Synth Studio Retro Speech — speech chip engines (MAME cores)

`ui/js/vendor/speech/speech.wasm` contains speech chip emulation adapted from MAME
(https://github.com/mamedev/mame, commit ff00703ad65a44f4f4a5762bf5495f78423fdf56), licensed
BSD-3-Clause: `tms5220.cpp` and `tms5220.h` (copyright Frank Palazzolo, Aaron Giles, Jonathan
Gevaryahu, Raphael Nabet, Couriersud, Michael Zapf), `tms5110r.hxx` (Frank Palazzolo, Couriersud,
Jonathan Gevaryahu), `votrax.cpp` and `votrax.h` (Olivier Galibert), and `sp0256.cpp` and `sp0256.h`
(Joseph Zbiciak, Tim Lindner). AuraGo replaced the MAME framework with a small shim and added pitch
override paths, utterance resets and the AL2 cut. The adapted sources and their provenance are in
`tools/speech-wasm/`; `scripts/build-speech-vendor.mjs` builds the engine. The full BSD-3-Clause text
is in `ui/js/vendor/speech/NOTICE.txt`. AuraGo's own glue in `tools/speech-wasm/src/aurago/` is MIT.

## Synth Studio Retro Speech — ROMs

`ui/js/vendor/speech/roms/` holds two ROM images. `sp0256a-al2.bin` (2048 bytes) holds the ROM
contents of the General Instrument SP0256-AL2 speech chip. Microchip Technology Inc. holds the
copyright and owns the algorithms and data in it. In an email of 9 August 2007 Microchip's legal
department told Joe Zbiciak: "Yes, you may distribute the ROM data specified below so long as you
acknowledge Microchip's ownership of the algorithms." The email is addressed to him; it does not say
that the permission covers other distributors. It is included by decision of the AuraGo project
owner. It is quoted at
https://k1.spdns.de/Vintage/Sinclair/82/Peripherals/Currah%20uSpeech/Technical%20Information/SP0256-AL2%20ROM%20Image%20COPY.html
Its bytes were taken from the data array in https://github.com/GmEsoft/SP0256_CTS256A-AL2 at commit
7d10f77af79be549429b3371b9945b91bc1d5b49; no code from that repository is shipped or compiled.
`sc01a.bin` (512 bytes) holds the ROM contents of the Votrax SC-01-A speech chip (Votrax was a
division of Federal Screw Works), from https://github.com/badvision/jace at commit
935697d0ee9d6972be5356be38fbc904bc4a0c6a. Neither the source repository nor the file states a
copyright holder or a licence for the ROM contents; the licence status is unknown. It is included by
decision of the AuraGo project owner. URLs, sizes and hashes are pinned in
`tools/speech-content/sources.json`, and `roms/NOTICE.txt` repeats this notice.

## Synth Studio Retro Speech — text data (CMUdict, Epitran, NRL rules)

**CMU Pronouncing Dictionary.** `ui/js/vendor/speech/cmudict.bin` is the CMU Pronouncing Dictionary
(https://github.com/cmusphinx/cmudict at commit 74790861f652b15e4ac49015a90074ad62a27690, file
`cmudict.dict`), repacked by `scripts/build-speech-content.mjs` into AuraGo's CMUD v1 format with the
first pronunciation of each headword only. Its licence (BSD-2-Clause style), verbatim:

```
Copyright (C) 1993-2015 Carnegie Mellon University. All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions
are met:

1. Redistributions of source code must retain the above copyright
   notice, this list of conditions and the following disclaimer.
   The contents of this file are deemed to be source code.

2. Redistributions in binary form must reproduce the above copyright
   notice, this list of conditions and the following disclaimer in
   the documentation and/or other materials provided with the
   distribution.

This work was supported in part by funding from the Defense Advanced
Research Projects Agency, the Office of Naval Research and the National
Science Foundation of the United States of America, and by member
companies of the Carnegie Mellon Sphinx Speech Consortium. We acknowledge
the contributions of many volunteers to the expansion and improvement of
this dictionary.

THIS SOFTWARE IS PROVIDED BY CARNEGIE MELLON UNIVERSITY ``AS IS'' AND
ANY EXPRESSED OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO,
THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR
PURPOSE ARE DISCLAIMED.  IN NO EVENT SHALL CARNEGIE MELLON UNIVERSITY
NOR ITS EMPLOYEES BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

**Epitran German rules.** `ui/js/vendor/speech/de-rules.json` is compiled from Epitran's `deu-Latn`
map and rule files (https://github.com/dmort27/epitran at commit
d917be7eebbc40a113a55c927103650a8e3f2e2d), with AuraGo's patches P1-P22, the unstressed-prefix
split, the suffix split with stressed endings and a list of common words with fixed pronunciations,
all listed in `tools/speech-content/de-patches.json`. The rule engine in
`ui/js/desktop/apps/synth-studio-speech-lexicon.js` follows Epitran's `rules.py` and `simple.py` at
that commit. Its licence (MIT), verbatim:

```
The MIT License (MIT)

Copyright (c) 2016 David Mortensen

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

**NRL letter-to-sound rules.** The English fallback in `synth-studio-speech-lexicon.js` uses the rules
of NRL Report 7948 (Elovitz, Johnson, McHugh and Shore, Naval Research Laboratory, 1976), ported to
JavaScript from John A. Wasser's 1985 C program (comp.sources.unix, March 1985,
https://www.tuhs.org/Usenet/comp.sources.unix/1985-March/004962.html);
left-context first-character check fixed. Wasser wrote: "The translation rules are from a government
study and are probably in the public domain. The rest of the code was written by me and is now in the
public domain."

URLs, sizes and SHA-256 hashes are pinned in `tools/speech-content/sources.json`;
`ui/js/vendor/speech/NOTICE.txt` sections 3-5 repeat these notices.

## Browser Linux (unkernel)

The Linux (unkernel) desktop app ships unkernel `v0.3.0-261130-3ef745b` (commit
`3ef745b6d1bbe3c0af1f96cb0ed5591bf7ea2d56`, https://github.com/pithings/unkernel,
Copyright (c) 2026 Pooya Parsa) in `ui/unkernel/`. The page and
SDK are MIT; AuraGo builds the page with the patches in `scripts/unkernel/patches/`
(added 2026-12-01, MIT). The release files ship unchanged: the kernel bundles
(Linux 7.3.4 and BusyBox 1.37.0, GPL-2.0-only), the GL renderer and the Vulkan
translator (GPL-2.0-or-later as a whole) and the Alpine Linux 3.24 and Debian 13
images (each package under its own licence). They run in the user's browser;
nothing of them is linked into the Go binaries. Upstream's notices travel in
`ui/unkernel/THIRD-PARTY.md`, the page bundle's in `ui/unkernel/licenses.md`, the
licence texts in `ui/unkernel/LICENSE` and `LICENSE-MIT`. The source of the pinned
commit is `ui/unkernel/unkernel-3ef745b6d1bb-source.tar.gz`, and
`ui/unkernel/SOURCES.md` names the Linux, BusyBox, virglrenderer, Alpine and
Debian sources. The GPL-2.0 text is [GPL-2.0-only](texts/GPL-2.0-only.txt).

## Storymaker renderer

Storymaker locally bundles PixiJS 8.24.0 (MIT, Copyright PixiJS contributors)
and GSAP 3.15.1 (Copyright 2008–2026 GreenSock, all rights reserved).
The upstream notices accompany `ui/js/vendor/storymaker/runtime.js` in
`ui/js/vendor/storymaker/LICENSES.txt`; the pinned versions and bundle hash are
recorded in its `manifest.json`.

GSAP uses its Standard No Charge License, not MIT. Its terms and FAQ are at
https://gsap.com/community/standard-license/ and restrict directly competing
visual animation builders. Storymaker is a niche explainer-film tool, rather
than a website animation builder. Preserve these terms when reusing the runtime
for a different product.

## Bounded PDF parser

`internal/pdftext/parser` derives from ledongthuc/pdf revision `6c8c28e0e8a0`,
Copyright (c) 2009 The Go Authors. All rights reserved. Local modifications add
resource bounds, cancellation and terminal error propagation. The original
BSD-3-Clause license is reproduced in
`licences/texts/ledongthuc-pdf-BSD-3-Clause.txt` and retained with the sources.

## WhatsApp channel (whatsmeow and libsignal)

The WhatsApp channel compiles `go.mau.fi/whatsmeow` (MPL-2.0, Copyright Tulir
Asokan and contributors), `go.mau.fi/util` (MPL-2.0) and `go.mau.fi/libsignal`
(GPL-3.0, Go port of the Signal protocol library, libsignal-protocol-go
Copyright (C) 2017 RadicalApp LLC, maintained fork by Tulir Asokan at
https://github.com/tulir/libsignal-protocol-go) into the AuraGo binary.
AuraGo's own source code stays under the MIT license in `LICENSE`. Because the
binary links GPL-3.0 code, distributed AuraGo binaries are combined works under
the GNU General Public License version 3. Their corresponding source is the tagged
AuraGo commit of the release plus the module versions pinned in `go.mod` and
`go.sum`. The modules are used unmodified. License texts:
`licences/texts/GPL-3.0-only.txt` and `licences/texts/MPL-2.0.txt`.

Release archives (`resources.dat`) and the Docker image (`/app`) carry `LICENSE`, this file and `licences/texts/`; each release's notes link the tagged source. `licences/linked-go-modules.tsv` records every module linked into `cmd/aurago` with the licence AuraGo relies on; `TestLinkedGoModulesHaveGPL3CompatibleLicenses` blocks a release on any other licence.

## Kaggle wire contracts and optional Jupyter runtime

The generated Go request types and JSON contracts are adapted from Kaggle SDK
0.1.38 (Copyright 2018 Kaggle Inc, Apache-2.0). The generator verifies the wheel's
SHA-256; AuraGo does not install or execute the Python SDK. See
[upstream license](https://github.com/Kaggle/kaggle-sdk-python/blob/main/LICENSE)
and `licences/texts/Apache-2.0.txt`.

The optional notebook image extends Jupyter Docker Stacks' `scipy-notebook`
2026-10-26 OCI index, pinned in `deploy/docker/kaggle-notebook/Dockerfile`.
Docker Stacks is BSD-3-Clause, Copyright 2001–2015 IPython Development Team and
2015– Jupyter Development Team. Upstream component notices remain in the image;
the scientific Python packages keep their individual licenses. See
[upstream license](https://github.com/jupyter/docker-stacks/blob/main/LICENSE.md)
and `licences/texts/BSD-3-Clause.txt`.

## Optional Horizon Labs prompt-injection guard

The unchanged `Horizon-Labs/prompt-injection-guard-small` quantized ONNX export and
tokenizer are downloaded only on administrator request. Revision
`0e3774536debbcd71dbb8534ef71451b583853b8`, Apache-2.0; provenance:
[official model repository](https://huggingface.co/Horizon-Labs/prompt-injection-guard-small/tree/0e3774536debbcd71dbb8534ef71451b583853b8).
The full license is retained in `licences/texts/Apache-2.0.txt`. Exact artifact sizes
and hashes are in `internal/injectionguard/model.go`. Inference uses the separately
verified MIT-licensed ONNX Runtime 1.26.0 CPU bundles described below. See
`documentation/prompt-injection-protection.md` for operation and limitations.

## Optional RustFS storage server

RustFS 1.0.7 is an unmodified optional Docker dependency, pinned by manifest digest in `internal/rustfs/types.go`. Copyright 2024–2026 RustFS, Inc.; [Apache License 2.0](https://github.com/rustfs/rustfs/blob/1.0.7/LICENSE). The license text is retained in `licences/texts/Apache-2.0.txt`. See `documentation/rustfs.md` for operation and image qualification. This separate server does not change AuraGo's own license.

## Optional ACE Music V1 Flash

[ACE Music](https://acemusic.ai) V1 Flash by TimeDomain is available as an
optional [Q4_0 GGUF conversion](https://huggingface.co/audio-cpp/ACE-Music-V1-Flash-GGUF).
The worker downloads the weights on demand under the
[ACE Music v1 Flash Community License Agreement and Acceptable Use Policy](https://huggingface.co/ACE-Music/ACE-Music-V1-Flash/blob/main/LICENSE).
The packaged py3langid language classifier retains its BSD-3-Clause license.

The Vulkan image contains [audio.cpp](https://github.com/0xShug0/audio.cpp/blob/231079aeb4b763d88f2754e28ba58ec4d2532bde/LICENSE),
copyright 2026 ShugoAI LLC, under Apache-2.0. The image includes license
texts and dependency notices in `/opt/acestep/licenses/audio.cpp/`.

## Optional Cohere Transcribe 2 Nano

[Cohere Transcribe 2 Nano Q5_K](https://huggingface.co/cstr/cohere-transcribe-2.0-nano-GGUF)
is a third-party GGUF quantization by cstr, downloaded unchanged under Apache-2.0.
See `licences/texts/Apache-2.0.txt`. The optional [CrispASR runtime](https://github.com/CrispStrobe/CrispASR/releases/tag/v0.8.59)
is subject to its MIT license (`licences/texts/CrispASR-MIT.txt`) and the applicable
licenses for its platform dependencies. AuraGo retains the native archive and
extracts its license and supplied third-party notices with the libraries.

## Gradium Phonon speech resources

The separate local speech package contains Gradium's Phonon `ptts` 0.4.0 runtime
(MIT/Apache-2.0), the Apache-2.0 `gradium/phonon-voices` catalog and the unchanged
q8 weights of `gradium/phonon-40m-multilingual` (CC BY-NC 4.0, noncommercial only).
Attribution, source URLs, exact revisions and checksums are in
[`documentation/phonon.md`](../documentation/phonon.md). Packages carry that notice,
the original runtime MIT text and the Apache-2.0 and CC BY-NC 4.0 license texts.
These component licenses do not change AuraGo's own MIT license.

## Native code graph

`github.com/odvcencio/gotreesitter v0.56.0` is MIT licensed,
Copyright (c) 2026 Oscar Villavicencio. AuraGo links only its Go, JavaScript,
TypeScript/TSX and Python grammar packages. The upstream grammar license audit
in that exact module records these MIT works:

- tree-sitter-go, `2346a3ab1bb3857b48b29d779a1ef9799a248cd7`:
  Copyright (c) 2014 Max Brunsfeld.
- tree-sitter-javascript, `58404d8cf191d69f2674a8fd507bd5776f46cb11`:
  Copyright (c) 2014 Max Brunsfeld.
- tree-sitter-typescript (including TSX), `75b3874edb2dc714fb1fd77a32013d0f8699989f`:
  Copyright (c) 2017 Max Brunsfeld.
- tree-sitter-python, `26855eabccb19c6abf499fbc5b8dc7cc9ab8bc64`:
  Copyright (c) 2016 Max Brunsfeld.

The complete MIT terms are retained in `licences/texts/MIT.txt`.
Those grammar packages import the `grammars/runtime` package of
`github.com/odvcencio/gotreesitter`. By default it also compiles hand-written Go
ports of tree-sitter external scanners whose upstream ships them under copyleft
licenses: `caddy_scanner.go` (GPL-3.0, Copyright Vladimir Levin),
`disassembly_scanner.go` (GPL-3.0, Copyright (C) 2023 Colin Kennedy), and
`nim_scanner.go` with `support_nim.go` (MPL-2.0, Copyright (c) 2022-2023 Leorize).
The module's `gotreesitter_no_copyleft` build tag removes all
of them; the release builders do not set it. The Go linker drops the scanner
functions that no code path reaches and keeps their generated data tables, but the
files are compiled from the unmodified module. AuraGo therefore treats its binaries
as GPL-3.0 combined works for this reason as well as through the WhatsApp stack.
`licences/linked-go-modules.tsv` records the module as
`MIT AND GPL-3.0-only AND MPL-2.0`. The texts are retained in
`licences/texts/GPL-3.0-only.txt` and `licences/texts/MPL-2.0.txt`.
Source and pinned grammar provenance:
[gotreesitter v0.56.0](https://github.com/odvcencio/gotreesitter/tree/v0.56.0),
[`licenses/grammars.json`](https://github.com/odvcencio/gotreesitter/blob/v0.56.0/licenses/grammars.json).

## Eclipse Paho MQTT client

`github.com/eclipse/paho.mqtt.golang` v1.5.1 (Eclipse Paho MQTT Go client) is
dual-licensed under the Eclipse Public License 2.0 and the Eclipse Distribution
License 1.0. EPL-2.0 alone cannot be combined with GPL-3.0, so AuraGo's GPL-3.0
binaries use the module under the Eclipse Distribution License 1.0 (EDL-1.0, the
BSD-3-Clause terms): Copyright (c) 2007, Eclipse Foundation, Inc. and its
licensors. All rights reserved. The unmodified EDL-1.0 text is retained in
`licences/texts/EDL-1.0.txt`. Eclipse, Eclipse Paho and the Eclipse logo are
trademarks of the Eclipse Foundation. Source:
[paho.mqtt.golang v1.5.1](https://github.com/eclipse/paho.mqtt.golang/tree/v1.5.1).


AuraGo links the listed Go modules or retrieves the listed optional model/runtime artifacts. When `embeddings.provider` is `local-granite`, native runtimes and model weights are downloaded on demand and verified by exact size and SHA-256 rather than embedded in the primary binary. The person-detection mode of the Network Cameras app downloads its detector model and ONNX Runtime the same way (see "Person detection models and runtime" below).

| Component | Use | License |
|---|---|---|
| IBM Granite Embedding 97M Multilingual R2 | Base embedding model, ONNX conversion, and GGUF quantization | Apache License 2.0 |
| ONNX Runtime 1.26.0 | Native ONNX inference runtime | MIT License |
| ONNX Runtime WebGPU 1.27.0 (`onnxruntime-webgpu` wheel from PyPI) | GPU/iGPU inference runtime of the person detector (linux/amd64, windows/amd64, darwin/arm64); only its runtime libraries are extracted | MIT License (the wheel also lists Dawn: BSD 3-Clause License, and LLVM-derived code: University of Illinois/NCSA Open Source License) |
| DirectX Shader Compiler `dxcompiler.dll` 1.9.0.1 and `dxil.dll` 1.8.2502.11 (inside the Windows WebGPU wheel) | Shader compilation of the WebGPU provider on Windows (Direct3D 12) | University of Illinois/NCSA Open Source License (upstream project); Microsoft-signed binaries, see "Person detection models and runtime" |
| D-FINE-N, ONNX export `AnnotateIt/dfine-nano-coco-onnx` of `ustc-community/dfine-nano-coco` (revision 571d3971bfb4) | Person detector, "standard" model | Apache License 2.0 |
| D-FINE-S, ONNX conversion `onnx-community/dfine_s_coco-ONNX` (revision a3cf03147a9b) of `ustc-community/dfine-small-coco` | Person detector, "accurate" model | Apache License 2.0 (the original weights; the conversion repository itself declares no license) |
| ISNet general-use (DIS), ONNX file `isnet-general-use.onnx` from the rembg release `v0.0.0` (178,648,008 bytes) | Pixel background removal, "AI standard" engine; downloaded only when a user clicks "Download model" | Apache License 2.0 (upstream project: DIS, https://github.com/xuebinqin/DIS) |
| BiRefNet general lite (Swin-tiny backbone), ONNX file `BiRefNet-general-bb_swin_v1_tiny-epoch_232.onnx` from the rembg release `v0.0.0` (224,005,088 bytes) | Pixel background removal, "AI precise" engine; downloaded only when a user clicks "Download model" | MIT License (upstream project: BiRefNet, https://github.com/ZhengPeng7/BiRefNet) |
| "Pedestrians using crosswalk (Unsplash)" by Peter Miranda | Embedded self-test photo of the person detector (`internal/persondetect/selftest_reference.jpg`) | CC0 1.0 Universal |
| llama.cpp b9994 | GGUF embedding server and published Docker sidecars; Chibi Sensei test chat (native runtime) | MIT License |
| llama.cpp d7fe2c6 and Baidu Unlimited-SVG (Nairod785 Q4 GGUF conversion) | Managed SVG Generator runtime and on-demand model pair | MIT License |
| Khronos Vulkan-Headers 1.4.350.0 | Header definitions used by the Linux SVG Generator Vulkan build | Apache-2.0 or MIT per upstream file |
| Ebitengine PureGo | CGO-free dynamic calls from Go into ONNX Runtime | Apache License 2.0 |
| dlclark/regexp2 | Go tokenizer regular-expression compatibility | MIT License |
| emiago/diago v0.31.0 | Native SIP endpoint and RTP media handling | Mozilla Public License 2.0 |
| emiago/sipgo v1.4.3 | SIP transport and message processing | BSD 2-Clause License |
| hajimehoshi/go-mp3 v0.3.4 | Pure-Go MP3 decoding for telephone TTS audio | Apache License 2.0 |
| klauspost/compress v1.20.1 (`zstd`) | Zstandard decompression of Local Wikipedia ZIM clusters | BSD 3-Clause License (`zstd/internal/xxhash`: MIT License) |
| ulikunitz/xz v0.5.18 | XZ (LZMA2) decompression of the Sculta WASM for Forma Studio and older Local Wikipedia ZIM clusters | BSD 3-Clause License |
| blevesearch/snowballstem v0.9.0 | Snowball word stemming that matches the Xapian full-text index inside Local Wikipedia ZIM files | BSD 3-Clause License |

The upstream projects and their complete license texts remain authoritative:

- https://huggingface.co/ibm-granite/granite-embedding-97m-multilingual-r2
- https://github.com/microsoft/onnxruntime
- https://pypi.org/project/onnxruntime-webgpu/
- https://github.com/microsoft/DirectXShaderCompiler
- https://dawn.googlesource.com/dawn
- https://huggingface.co/AnnotateIt/dfine-nano-coco-onnx
- https://huggingface.co/ustc-community/dfine-nano-coco
- https://huggingface.co/onnx-community/dfine_s_coco-ONNX
- https://huggingface.co/ustc-community/dfine-small-coco
- https://arxiv.org/abs/2410.13842
- https://github.com/danielgatis/rembg/releases/tag/v0.0.0
- https://github.com/xuebinqin/DIS
- https://github.com/ZhengPeng7/BiRefNet
- https://commons.wikimedia.org/wiki/File:Pedestrians_using_crosswalk_(Unsplash).jpg
- https://github.com/ggml-org/llama.cpp
- https://github.com/NairoDorian/llama.cpp/releases/tag/limn-engine-d7fe2c6
- https://github.com/KhronosGroup/Vulkan-Headers/tree/vulkan-sdk-1.4.350.0
- https://huggingface.co/baidu/Unlimited-SVG
- https://huggingface.co/Nairod785/Unlimited-SVG-GGUF
- https://github.com/NairoDorian/llama.cpp/releases/tag/limn-engine-d7fe2c6
- https://github.com/emiago/diago
- https://github.com/emiago/sipgo
- https://github.com/hajimehoshi/go-mp3
- https://github.com/ebitengine/purego
- https://github.com/dlclark/regexp2
- https://github.com/klauspost/compress
- https://github.com/ulikunitz/xz
- https://github.com/blevesearch/snowballstem

AuraGo's own license remains the MIT License in [LICENSE](https://github.com/antibyte/AuraGo/blob/main/LICENSE).

## Humanizer writing guidance

The Writer specialist's compact additional prompt in `internal/config/config.go`
and `config_template.yaml` adapts concepts from
[Humanizer 3.0.0](https://github.com/blader/humanizer/blob/main/SKILL.md),
with AuraGo-specific multilingual, factual-integrity, and output-format guidance.
The upstream license is reproduced below.

MIT License

Copyright (c) 2025 Siqi Chen

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## Detective PDF fonts

Detective embeds Go Regular and Go Bold from `golang.org/x/image v0.45.0`
(`font/gofont`), created by Bigelow & Holmes. The font license follows.
The existing `github.com/phpdave11/gofpdf v1.4.3` dependency (MIT) renders PDFs.

```text
Copyright (c) 2016 Bigelow & Holmes Inc.. All rights reserved.

Distribution of this font is governed by the following license. If you do not
agree to this license, including the disclaimer, do not distribute or modify
this font.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

	* Redistributions of source code must retain the above copyright notice,
	  this list of conditions and the following disclaimer.

	* Redistributions in binary form must reproduce the above copyright notice,
	  this list of conditions and the following disclaimer in the documentation
	  and/or other materials provided with the distribution.

	* Neither the name of Google Inc. nor the names of its contributors may be
	  used to endorse or promote products derived from this software without
	  specific prior written permission.

DISCLAIMER: THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
"AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO,
THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

```

## Local Wikipedia content and formats

The Local Wikipedia integration downloads one Wikipedia edition packaged by
[Kiwix/openZIM](https://kiwix.org) as a ZIM file when an administrator clicks
**Install**. AuraGo does not ship a Wikipedia edition in its source tree, binary
or web resources.

- Wikipedia text is licensed under the
  [Creative Commons Attribution-ShareAlike 4.0 License](https://creativecommons.org/licenses/by-sa/4.0/)
  (CC BY-SA 4.0; older revisions also under the GFDL). Images and other media in
  "with media" editions carry their own licenses, listed on their Wikimedia
  Commons pages. Reusing text from a local edition requires attribution and the
  same license.
- Wikipedia is a trademark of the Wikimedia Foundation. AuraGo is not affiliated
  with or endorsed by the Wikimedia Foundation or Kiwix.
- AuraGo's ZIM and Xapian index readers are original MIT-licensed code. The
  GPL-licensed libzim and Xapian sources served only as format references; no
  code was copied.
- The test archives under `internal/zim/testdata/` and the golden files under
  `internal/zim/xapian/testdata/` are generated by `scripts/localwiki/fixtures/`
  from self-authored text and contain no Wikipedia articles (only the
  `real_fixture_libzim.json` golden records article paths and hit counts of the
  real archive below). The optional real-archive test downloads
  `wikipedia_en_climate_change_mini_2024-06.zim` (CC BY-SA 4.0) into the user
  cache only when `AURAGO_ZIM_REAL_FIXTURE=1`; it is never committed.
- The only Wikipedia text committed to the source tree are the two trimmed
  article pages `render_en_okjokull.html` (English Wikipedia, "Okjökull") and
  `render_de_bielefeld.html` (German Wikipedia, "Bielefeld") in
  `internal/localwiki/testdata/`, with their Markdown results. They are inputs
  of the article renderer tests (text CC BY-SA 4.0, Wikipedia contributors; the
  revisions and the author lists are named in the file headers and on the
  Wikipedia history pages). They are test data only and are never compiled into
  the binary or shipped with a release.

## CYD Creator builder image

CYD Creator compiles firmware in the separately published image
`ghcr.io/antibyte/aurago-cyd-builder`, which AuraGo pulls on demand; it is not
part of the AuraGo binary. Besides MIT and other permissive components, the
image ships GPL and LGPL software (Espressif's Xtensa GCC toolchains, esptool,
the Arduino-ESP32 core, Adafruit NeoPixel, Debian 12 packages) and MPL-2.0
certifi.

- The image carries `/usr/share/doc/aurago-cyd-builder/NOTICE`, generated from
  [`deploy/docker/cyd-builder/NOTICE`](../deploy/docker/cyd-builder/NOTICE). It
  lists each GPL, LGPL and MPL component with its exact version, where its
  licence text is in the image, and its upstream source. It also lists every
  installed Debian package with its source package version, and says how to
  request the corresponding source.
- All components of the image and their licences:
  [THIRD_PARTY_LIBRARIES.md, section 8](THIRD_PARTY_LIBRARIES.md#8-on-demand--optional-runtimes).

## Person detection models and runtime

The person-detection mode of the Network Cameras app (`internal/persondetect`,
`internal/onnxrt`) runs a D-FINE object detector in an isolated worker process.
AuraGo does not ship the models or the ONNX Runtime libraries in its source tree,
binary or web resources. They are downloaded on demand from the HTTPS URLs pinned
in `internal/persondetect/model.go` and `internal/onnxrt/runtimes.go` and are
verified by exact size and SHA-256 before use.

- **Models.** D-FINE (arXiv 2410.13842) is Apache License 2.0 software. The
  "standard" model is the ONNX export `AnnotateIt/dfine-nano-coco-onnx` (pinned
  revision `571d3971bfb47dc5ddd3746134dd464954bc9df0`) of
  `ustc-community/dfine-nano-coco`; the export repository
  (`AnnotateIt/dfine-nano-coco-onnx`) declares Apache-2.0 and ships a `LICENSE` file,
  and the base repository `ustc-community/dfine-nano-coco` declares Apache-2.0. The
  "accurate" model is the ONNX conversion
  `onnx-community/dfine_s_coco-ONNX` (pinned revision
  `a3cf03147a9b86c78475139115c8ac142577352d`) of the Apache-2.0 weights
  `ustc-community/dfine-small-coco`; the conversion repository has no license
  field of its own, so AuraGo relies on the license of the converted weights.
  Both were trained on COCO (the Hugging Face model tags name the dataset). On
  disk AuraGo only derives a local WebGPU copy (`model.webgpu-1.27.0.onnx`: constant
  folding and one reshaped weight, see `internal/persondetect/gpuprep.go`); it is
  never redistributed.
- **ONNX Runtime WebGPU 1.27.0.** The `onnxruntime-webgpu` wheel for the platform is
  downloaded from PyPI, kept unmodified in the downloads cache, and only the
  runtime libraries are extracted from it (linux/amd64: `libonnxruntime.so.1.27.0`,
  `libonnxruntime_providers_shared.so`; windows/amd64: `onnxruntime.dll`,
  `onnxruntime_providers_shared.dll`, `dxcompiler.dll`, `dxil.dll`; darwin/arm64:
  `libonnxruntime.1.27.0.dylib`). The Windows wheel's `onnxruntime/LICENSE` is the MIT
  License, "Copyright (c) Microsoft Corporation". Its `onnxruntime/ThirdPartyNotices.txt`
  lists, among many others, Dawn (BSD 3-Clause License, "Copyright 2017-2023 The Dawn
  & Tint Authors") and The LLVM Compiler Infrastructure (University of Illinois/NCSA
  Open Source License, "Copyright (c) 2003-2017 University of Illinois at
  Urbana-Champaign"). The CPU path uses the ONNX Runtime 1.26.0 bundles listed above.
- **DirectX Shader Compiler (Windows only).** `dxcompiler.dll` (file version
  1.9.0.1) and `dxil.dll` (file version 1.8.2502.11) are Microsoft-signed binaries
  whose version information reads "DirectX Compiler - Out Of Band", "(c) Microsoft
  Corporation. All rights reserved." AuraGo does not redistribute them: they are
  extracted on the user's machine from the PyPI wheel, unmodified, and loaded by the
  WebGPU provider. The upstream project (https://github.com/microsoft/DirectXShaderCompiler)
  states that it is distributed under the University of Illinois/NCSA Open Source
  License (its `LICENSE.TXT` and `README.md`), and the wheel's `ThirdPartyNotices.txt`
  carries that license text under the LLVM entry; the wheel has no separate
  DirectX Shader Compiler entry, and neither the wheel nor the upstream README or
  `LICENSE.TXT` states redistribution terms specific to the signed `dxil.dll` binary.
  The upstream repository root lists only `LICENSE.TXT` and `ThirdPartyNotices.txt` (no
  separate Microsoft license file) and the notes of its latest release (v1.9.2609)
  carry no license terms; the release archives themselves were not inspected. The
  upstream licenses remain authoritative.
- **Self-test photo.** `internal/persondetect/selftest_reference.jpg` is
  "Pedestrians using crosswalk (Unsplash).jpg" by Peter Miranda, released under
  CC0 1.0 Universal (public domain dedication) on Wikimedia Commons
  (https://commons.wikimedia.org/wiki/File:Pedestrians_using_crosswalk_(Unsplash).jpg).
  AuraGo embeds a 1280 px thumbnail resized to 800 px wide (LANCZOS, JPEG quality
  85) to check every detector start. Attribution is not required by CC0 and is given
  here for provenance.

## System World ambience recordings

Six ambience loops and two one-shot recordings ship in `ui/3d/system-world/audio/` (the loops `water`, `leaves`, `birds`, `gulls`, `city`, `rain`; the recordings `tram` and `steps`).
Each is released under CC0 1.0 Universal (public domain dedication). Attribution is not required by CC0; the
title, author and source page are given here for provenance. Each recording is cut from its source and encoded
by `assets/system-world/build_audio.py`; the source hashes and cuts are in `assets/system-world/audio-sources.json`.

- **water.ogg**: "Pontoon, marina" by Joseph SARDIN, https://bigsoundbank.com/pontoon-marina-s1444.html
- **leaves.ogg**: "Wind in the Trees" by Joseph SARDIN, https://bigsoundbank.com/forest-wind-in-the-trees-s0904.html
- **birds.ogg**: "Birds in the City #1" by Joseph SARDIN, https://bigsoundbank.com/birds-in-the-city-1-s3575.html
- **gulls.ogg**: "Gulls on the Harbor" by Joseph SARDIN, https://bigsoundbank.com/gulls-on-the-harbor-s2573.html
- **city.ogg**: "XY_City hum_Night_River_ambience.wav" by softwalls, https://freesound.org/people/softwalls/sounds/385104/ (the site's MP3 preview; the WAV needs an account)
- **rain.ogg**: "Rain_light_3.mp3" by SoundAppProject, https://freesound.org/people/SoundAppProject/sounds/537558/ (the site's MP3 preview; the original MP3 needs an account)
- **tram.ogg**: "Tram Passing #2" by Joseph SARDIN, https://bigsoundbank.com/sound-3541-tramway-qui-passe-2.html
- **steps.ogg**: "light footsteps on concrete walking.wav" by rsellick, https://freesound.org/people/rsellick/sounds/545543/ (the site's MP3 preview; the original WAV needs an account)

The BigSoundBank pages state "CC0 (public domain): Free and royalty-free"; the Freesound pages state "Creative Commons 0".

## Pixel AI background removal models

The Pixel image editor (`internal/pixelmatte`, Cutout panel) can remove backgrounds with two ONNX
matting models. AuraGo does not ship them. They are downloaded only after a user clicks
**Download model**, from the HTTPS URLs pinned in `internal/pixelmatte/model.go`. Those URLs point
to the `v0.0.0` release of the rembg project on GitHub
(https://github.com/danielgatis/rembg/releases/tag/v0.0.0). Each download is checked by its exact
size and SHA-256 before it is used. AuraGo loads the files unmodified and does not redistribute them.

- **ISNet general-use.** File `isnet-general-use.onnx`, 178,648,008 bytes, SHA-256
  `60920e99c45464f2ba57bee2ad08c919a52bbf852739e96947fbb4358c0d964a`. The upstream project is
  DIS (dichotomous image segmentation), https://github.com/xuebinqin/DIS, licensed under the
  Apache License 2.0. It is the "AI standard" engine.
- **BiRefNet general lite.** File `BiRefNet-general-bb_swin_v1_tiny-epoch_232.onnx`, 224,005,088
  bytes, SHA-256 `5600024376f572a557870a5eb0afb1e5961636bef4e1e22132025467d0f03333`. The upstream
  project is BiRefNet, https://github.com/ZhengPeng7/BiRefNet, licensed under the MIT License. It
  is the "AI precise" engine.
- Both models run in an isolated worker process on the CPU ONNX Runtime listed above. Images go
  to the AuraGo server only; no external service receives them.

## Shared QR codes

- `github.com/makiuchi-d/gozxing` v0.1.1: Copyright (c) 2018 Daisuke MAKIUCHI (MakKi; makki_d), MIT. Its original ZXing portions are Copyright 2007-2018 ZXing authors, Apache License 2.0. [Source](https://github.com/makiuchi-d/gozxing/tree/v0.1.1).
- `github.com/go-text/typesetting` v0.3.5: Copyright 2021 The go-text authors, Unlicense OR BSD-3-Clause. [Source](https://github.com/go-text/typesetting/tree/v0.3.5). The HarfBuzz translation retains the following MIT copyright lines:

```text
Copyright (c) 2021 B. KUGLER
Copyright © 2010,2011,2012,2013,2014,2015,2016,2017,2018,2019,2020  Google, Inc.
Copyright © 2018,2019,2020  Ebrahim Byagowi
Copyright © 2019,2020  Facebook, Inc.
Copyright © 2012  Mozilla Foundation
Copyright © 2011  Codethink Limited
Copyright © 2008,2010  Nokia Corporation and/or its subsidiary(-ies)
Copyright © 2009  Keith Stribley
Copyright © 2009  Martin Hosken and SIL International
Copyright © 2007  Chris Wilson
Copyright © 2006  Behdad Esfahbod
Copyright © 2005  David Turner
Copyright © 2004,2007,2008,2009,2010  Red Hat, Inc.
Copyright © 1998-2004  David Turner and Werner Lemberg
```

The complete MIT, BSD-3-Clause, Unlicense and Apache-2.0 texts are retained under `licences/texts/`.

The verified external QR font set contains Noto Sans Arabic and Devanagari (Copyright 2022 The Noto Project Authors), Noto Sans CJK SC, Noto Emoji (Copyright 2013 Google LLC), and Liberation Serif (digitised data Copyright 2010 Google Corporation, reserved names Arimo/Tinos/Cousine; Copyright 2012 Red Hat, Inc., reserved name Liberation). All retain their original OFL-1.1 texts alongside the font bytes. Exact font sources, immutable revisions, hashes and lengths are in [`ui/fonts/qr/manifest.json`](../ui/fonts/qr/manifest.json). Go Sans/Mono are supplied by the already pinned `golang.org/x/image/font/gofont` dependency.

Go Sans/Mono: Copyright (c) 2016 Bigelow & Holmes Inc., all rights reserved. The original BSD-style font terms (including the Google/contributor endorsement clause) are preserved in `ui/fonts/qr/Go-fonts-LICENSE.txt` and accompany the resource set.

The independent browser test uses `jsqr` 1.4.0, Apache-2.0 ([source](https://github.com/cozmo/jsQR)); it is a development dependency and is not a production QR runtime. [Mini QR](https://github.com/lyqht/mini-qr) is the functional reference; AuraGo's implementation/presets contain no copied Mini QR source or assets.

## Ziro Designer (Software Store)

ZiroEDA and contributors; portions derived from KiCad, copyright The KiCad Developers.
GPL-3.0-or-later; KiCad libraries CC-BY-SA-4.0 with the KiCad library exception.
The separate Store image includes `/LICENSE`, `/NOTICE.md` and `/source.tar.gz`
with the pinned upstream source and AuraGo adapter, served by the image web server.
Upstream: https://github.com/ZiroEDA/ziro-designer/tree/7b4597005e4801d4fb19661fcac6fc3380547cf2.

## Additional Desktop icon themes

Tela (Vince Liuice), Candy (Eliver Lara) and Fluent (Vince Liuice) artwork is
distributed under GPL-3.0. Tela/Fluent preserve Numix, Papirus and Paper source
credits in their AUTHORS.txt. Buuf For Many Desktops (eudaimon/Nestort), based on
Paul Davey/Mattahan with OxayotlTheGreat and robson-66 remixes, is CC BY-NC-SA 2.5
and is included for noncommercial use. The imported Buuf assets are not MIT.

Pinned revisions, per-motif source paths, hashes and changes are documented in
`documentation/desktop-icon-themes.md` and `ui/img/<theme>/provenance.json`.
Each generated theme directory ships LICENSE.txt and NOTICE.txt; Buuf also ships
its original README/index declarations. Original AuraGo supplements are separately
marked MIT with their own license copy. All notices accompany the offline web
resource package.

## agent-desktop (optional Agent Workspace guest)

The unmodified agent-desktop v1.3.1 CLI and Linux clipboard helper from
[vercel-labs/agent-desktop](https://github.com/vercel-labs/agent-desktop/tree/v1.3.1)
are installed only in the optional Linux desktop guest, under Apache-2.0.
The verbatim upstream license is embedded at
`internal/virtualcomputers/guest_workspace_agent/agent-desktop-LICENSE.txt`
and installed as `/usr/share/doc/agent-desktop/LICENSE`.

## Patched SMB2/3 client

`github.com/hirochachacha/go-smb2/v2` (BSD-2-Clause, Copyright (c) 2016 Hiroshi
Ioka) is linked from a local patched copy in `third_party/go-smb2/` through a
`replace` directive in `go.mod`. The only change is that the 8.3 short name
characters of directory entries are no longer validated, because Samba fills the
short name of the "." entry with bytes the upstream check rejects. The unmodified
upstream licence is retained in `third_party/go-smb2/LICENSE`; the exact change
is recorded in `third_party/go-smb2/AURAGO_PATCHES.md`.
