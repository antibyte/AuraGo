# Storymaker graphics library

Three articulated 3D Desktop pets (Hoodie, Professor and Punk), twelve day/night environments, the drawn board, 180 illustrated props and 111 sounds. Separate Storymaker derivatives add facial morphs and missing explainer poses. Existing stories and the twelve retired character IDs remain supported through aliases; human bitmap sprites are no longer delivered.

[AGENTS.md](AGENTS.md) owns production; [ASSET-CONTRACT.md](ASSET-CONTRACT.md) specifies schemas, bounds, rights and review. Original Desktop pets remain unchanged. models/ holds derived GLBs, motion packs and provenance; masters/ retains ImageGen environments/props and real player previews.

Build models with node scripts/build-storymaker-models.mjs, then the catalog with node scripts/build-storymaker-catalog.mjs and the runtime with npm run build:ui. Both asset builders support --check. Render library previews with node scripts/test-storymaker-raster-browser.mjs --previews --canvas and rebuild the catalog. Builds are offline and deterministic.

Local PixiJS composes the scene, Three.js draws skinned characters, and paused GSAP timelines sample compiler time. The root package.json pins the versions. Characters require WebGL2; software rendering supports headless export. See the asset contract for the test matrix. Source-pet notices are copied with each derived model; geometry and motion rights remain separate.

## Layered illustrations and additional sounds

`motion/` contains original SVG compositions for weather and nature, animals, travel, everyday objects and concepts. Run `node assets/storymaker/motion/paint.mjs --sheet` after drawing changes to repaint the 100 retained atlases with `@napi-rs/canvas` and review the contact sheet in `ui/reports/storymaker-raster/motion.png`. Each atlas contains a still for the library and transparent layers for the player.

`motion/sound.py` prepares 80 effects and 20 ambience loops from the local Game Maker, Kenney RPG and System World recordings. Per-source CC0 credits, source links, levels and output hashes are in [the sound inventory](masters/motion/sounds/index.json). To remaster, run `python assets/storymaker/motion/sound.py` with NumPy, SciPy and SoundFile. The normal offline catalog build reads retained masters and needs neither Python nor the drawing tools.

Run `node scripts/build-storymaker-catalog.mjs` after either change, then run it with `--check`. The catalog includes all earlier entries and delivers one atlas per requested motif.

## Original synthesized sound effects

`sfx/*.wav` holds 41 takes of eleven sounds. They are not downloads. Each take was rendered once at development time with
earshot 0.4.0 (git 591fa3e, bank forge_v2r6+forge04r1+fit1+pluck1). `scripts/build-storymaker-catalog.mjs` copies them
to `ui/img/storymaker/sfx/` and never renders, so the build needs no Python. The committed WAV is the source of truth,
because earshot promises byte-identical renders only on the machine that made them.

All takes are 48 kHz, mono, PCM16. Each take is normalised on its own: the loudest 50 ms (K-weighted, earshot's
`kit.loud_lufs`) go to -18 LUFS, with a sample-peak ceiling of -1.5 dBFS. Takes that hit the ceiling stay below -18 LUFS
(`click_2`, `click_4`, `typing_2`, `typing_5`, `typing_6`). The measured values of every take are in `SFX` in
`lib/catalog.mjs`.

| Sound | Takes | Length | Align | Recipe | Origin |
| --- | --- | --- | --- | --- | --- |
| whoosh | 4 | 477 ms | peak | `fit/whoosh.short/bamboo_swish` | fit of "Short Whoosh, 13x" by Kinoton, [fs-427979](https://freesound.org/people/Kinoton/sounds/427979/), CC0 1.0 |
| pop | 4 | 200 ms | peak | `pop/0` | forge, code-made, no recording |
| click | 4 | 132 ms | peak | `fit/click/floss_lid` | fit of "Plastic Clicks.flac" by qubodup, [fs-167829](https://freesound.org/people/qubodup/sounds/167829/), CC0 1.0 |
| ding | 3 | 900 ms | peak | `fit/bell/small_bell`, `dur` 0.9 | fit of "Small Bell #2" by steffcaffrey, [fs-452379](https://freesound.org/people/steffcaffrey/sounds/452379/), CC0 1.0 |
| success | 2 | 1120 ms | onset | three `fit/bell/small_bell` layers: G7 at 0 ms (`dur` 0.8), B7 at 110 ms (`dur` 0.8), D8 at 220 ms (`dur` 0.9) | same recording as ding |
| error | 2 | 500 ms | onset | `pro_zip/down`, `dur` 0.5 | forge, code-made, no recording |
| typing | 6 | 277 to 337 ms | peak | `typing_key/thock`, one key per take | forge, code-made, no recording |
| step-wood, step-concrete, step-carpet, step-grass | 4 each | 103 to 775 ms | peak | recording, converted (see Footsteps below) | Kenney "Impact Sounds" `footstep_<surface>_000` to `_003`, CC0 1.0, via skills/stickman/sfx of github.com/michxlai/stickman-skill |

Take k, counted from 0, renders every layer on the bank seed of its sound plus k. A take that fails `sfx.check` renders
again on seed + 1000; this happened once each for `error_2` and `typing_3`. The bank fixes `vary` at 0.3 for all fits.
The builder and its input are `build_set.py` and `set/recipe.json` in
`docs/superpowers/plans/2026-11-04-storymaker-phase2/spikes/sfx/`.

Rights: earshot's MIT licence covers its code and says nothing about rendered output, so the rights reading of the
renders stays open. A fit stores the structure of a recording, not its samples, and keeps the recording's licence.

Nobody has listened to this set. `error` reads synthetic (p_real 0.01) and `success` is uncertain (p_real 0.6).

### Footsteps

The 16 `step-*` takes are not rendered by earshot. They are Kenney "Impact Sounds" recordings (CC0, `sfx/CREDITS.txt` of the stickman-skill
repository), fetched once into a scratch folder, converted once with ffmpeg and a small throw-away script, and committed as WAV; nothing is
fetched at build or run time. Take n (1 to 4) is `footstep-<surface>-00<n-1>.ogg`. Recipe: decode to 48 kHz mono; trim leading silence to
10 ms before the first sample above 1 % of the peak and the tail after the last sample above 0.1 % of the peak plus 10 ms; 10 ms fade-out; gain
so that the loudest 50 ms (K-weighted, BS.1770) are -18 LUFS, then lower the gain if the sample peak would pass -1.5 dBFS (it does for 10 of
the 16: a footstep is a sharp transient, so they stay below -18 LUFS like the clicks); write PCM16. Onset is the first sample at 10 % (-20 dB)
of the peak, peak and impact are the largest sample (align peak).

`step-carpet_2.wav` and `step-carpet_3.wav` are byte-identical, because the upstream files `footstep-carpet-001.ogg` and `-002.ogg` are.
The step sounds have no `hit`: like the repeated `typing` sounds they sit at the plain sfx reference, narration -12 LU.

`test/sfx.test.mjs` compares the files with this table.

| File | Bytes | SHA-256 |
| --- | --- | --- |
| `sfx/whoosh_1.wav` | 45838 | 27838ddd5ab530b5b9fa6302f54cd84e406cf47f637ccdaa7f6b006ae8855d9c |
| `sfx/whoosh_2.wav` | 45838 | c51fb7c3d426e83119c633690b8ea863950b213c9933ef70da0abd11d20b7da4 |
| `sfx/whoosh_3.wav` | 45838 | f986c2a7922977bb5eb967fcd3114d81dc537427eb26d802fc3c51b8fde166c2 |
| `sfx/whoosh_4.wav` | 45838 | bb807db30dcdf242dd2d4aab53fa06f170c4c7d7e916f5ae1f3b4e2c01c6f992 |
| `sfx/pop_1.wav` | 19244 | 8a2cfe4907ecfab19daaa322d690a714badb41baf5e1d94aa27e64bd63a7dc03 |
| `sfx/pop_2.wav` | 19244 | 8a076996ed39ccaf00313f42fa8073c70d08bb7a94201dedf15d8d876e68fa90 |
| `sfx/pop_3.wav` | 19244 | fba9b910c34ea1b9d7f545905d1c08ce1852d7ec0813eba1cc5d3d46782d1d25 |
| `sfx/pop_4.wav` | 19244 | 9e45e2014c9e886d8c83b32ae49ae7d3c0f0cd4ed28cd3a659cf8853b0c51e89 |
| `sfx/click_1.wav` | 12718 | cae0cc035fb73067600fb189a921e811a0d164de4ee242d863a0da0b5e4369e9 |
| `sfx/click_2.wav` | 12718 | 10f7ab91f3f30788903a389edff802dd4df5f1a40f7f0e117440f74d77cf08aa |
| `sfx/click_3.wav` | 12718 | 9d2fd15d88e96168529138d7607d49c7a37b52047725fe1653cbb03b6366f59b |
| `sfx/click_4.wav` | 12718 | 80b08cba555608cd01187f8832eeba3af5355a3fcf8e83d9e1338590d1e58e6f |
| `sfx/ding_1.wav` | 86444 | 5774818d2c128a5b70fb09af9c4ec13f03b128185d5d0be3d6adb3783f1ba614 |
| `sfx/ding_2.wav` | 86444 | caee5f9b0668f0d3ba66b828ce48e4e2f1d716149b6ccac0c0856f4d44ea8b0a |
| `sfx/ding_3.wav` | 86444 | 5ca184501d5ddf822ec0a02c8065bec4006b56277d1b80901e5ed281b9f5a43f |
| `sfx/success_1.wav` | 107564 | a74b35b96b1361fe27809508fc5df08d5269af73832fb5c48785ca03c19956fc |
| `sfx/success_2.wav` | 107564 | b619063209fc250dfd4f50f6894f921398a0b47e7bce2a5d21f702fb842b636c |
| `sfx/error_1.wav` | 48044 | b12574f568b88f54312ff86d490de82823b980d5c6c7ba732104721bbaeb3a45 |
| `sfx/error_2.wav` | 48044 | c07dcc6f77eba83c98e91f3038db00454e4a3eb554485e3e07626296f833c449 |
| `sfx/typing_1.wav` | 32350 | e5a4ed4a4eec9f6f547d57def6ec6714c7abb34817f37c57861c14bf3d0a26d9 |
| `sfx/typing_2.wav` | 29950 | ede7b0c80172fe7ee778982d890e5cc59527b3806d76f62f1482df375e37b87f |
| `sfx/typing_3.wav` | 29614 | 483a4ff4fc7176c381566473b770a2370f13179629171012d448f5eb0060cdff |
| `sfx/typing_4.wav` | 28696 | e54bcc3c5a8013f4a6381a37767e587afad0cf6ee98e97eb3d38e97af3be7ac3 |
| `sfx/typing_5.wav` | 26584 | e0a8bb52be6c30f4899241f615d35e1cb3dbd8eaecc581880d110097cb0f2280 |
| `sfx/typing_6.wav` | 29578 | 5545db8665c0e3d2328b0564ae40c0f11615292997ab3d2338d18eef66fb2ea5 |
| `sfx/step-wood_1.wav` | 25394 | 8debee120cfe8e9ce40150d3e9422572e99d61ec55ae9d99328e08a228deb6c7 |
| `sfx/step-wood_2.wav` | 23916 | 9ce9a30671ca15330340056ee41ddd639ab3efd7cbb75bff6a00d569daa7b237 |
| `sfx/step-wood_3.wav` | 23900 | f4c17642238199fe9f9de44b51932e2da3b55ed31ae361e89f71b5880cd0f338 |
| `sfx/step-wood_4.wav` | 23912 | d80adb46f9f26bda56e4582b03507e8e765cab416f83a482fdd4b668707ddb57 |
| `sfx/step-concrete_1.wav` | 9934 | 46db23fe6ede8b8373c51e04cde4d226f6d7a82d356dbeff937d8eeae139273a |
| `sfx/step-concrete_2.wav` | 10100 | cb41d4344ac991246ec2caeea4ae8b640b16c770705bf6bfea9786719917a197 |
| `sfx/step-concrete_3.wav` | 10594 | bc1ec9808bd9a36f8bf4d5eadf6ce773078b722216dd8ac7e182f7e6b45b5cc1 |
| `sfx/step-concrete_4.wav` | 10374 | 87fc5ac56b5507df33ecec3eda8132e7e824001fe2841237d4584af63685e508 |
| `sfx/step-carpet_1.wav` | 15184 | 6512f5019f1f5795ea0bd8dc0f8729d70678f050103798813157ed870c870cbe |
| `sfx/step-carpet_2.wav` | 13666 | 7cd3765871eadb3c51b120a7d4384c2a5ef3f782a47a66c5f0746c478b4b22f7 |
| `sfx/step-carpet_3.wav` | 13666 | 7cd3765871eadb3c51b120a7d4384c2a5ef3f782a47a66c5f0746c478b4b22f7 |
| `sfx/step-carpet_4.wav` | 13666 | 060d291789f71de37528f629cb413f4697a729ff20c72c54be330b89dda05b46 |
| `sfx/step-grass_1.wav` | 74414 | d7865e8618495a5138d703e7ffd483579c828a6f315e2d0a560a48e5a7984768 |
| `sfx/step-grass_2.wav` | 64432 | 25c5503f2687ada55e5521135b65159878ec82293a330ef23405fd0c51664121 |
| `sfx/step-grass_3.wav` | 66242 | ac4fa2894374ef816db313a9656d349c89fad14d3ba8a9a5c564eb5300dbeead |
| `sfx/step-grass_4.wav` | 64022 | 73f44e1ff7dbe3f69c4e1a80ac50de2758eca0228a9691b5238b763c36651909 |

## Verification

- `npm run test:storymaker`: compiler, timing, sandbox, text, speech and v1 compatibility; real GSAP seek/disposal, image/model trust, rigid skulls and deterministic pose checks.
- `npm run test:storymaker-assets` (`node --test "assets/storymaker/test/*.test.mjs"`; runs in CI): retained skeleton/motion and v1-generator checks.
- `go test ./ui -run TestStorymakerCatalog -count=1`: delivered v2 inventory, regions, names, bounds and hashes.
- `node scripts/test-storymaker-raster-browser.mjs --canvas` and `--webgl --loss`: native three-format/code-scene, seek/reload and context-recovery acceptance.
- `--matrix --canvas`: every character, perspective, facing, pose, gesture and expression. `--environments --canvas`: all day/night backgrounds in all formats. Review output belongs under ignored `ui/reports`.
- `AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/storymaker/render -run TestRasterReferenceExportBrowser`: real 30-second MP4, subtitles and library copy. Fixture audio is a calibration tone.
