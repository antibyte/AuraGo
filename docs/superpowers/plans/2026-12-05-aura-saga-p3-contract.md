# AuraSaga P3 — Interface Contract and Build Notes

Part of the plan `2026-12-05-aura-saga-p3-00-overview.md`. Design: `docs/superpowers/specs/2026-12-04-aura-saga-design.md` (sections 7, 8 and 12). Earlier contracts: the plan of phase 1, `docs/superpowers/plans/2026-12-04-aura-saga-p1-core-engine.md` (sections 2, 3 and 5), and `docs/superpowers/plans/2026-12-05-aura-saga-p2-contract.md`.

Sections 0 to 13 are the contract the code of this plan was built against, after two reviews (security and architecture; section 13 lists what they changed). They explain why the parts are cut as they are and what each one promises the others. Section 14 holds the build notes: what the build settled or changed. **Where section 14 or the code in the task files differs from sections 0 to 13, section 14 and the code win.**

Section 10 names the parts the code was built in. The task files follow them: Task 1 = C0, Task 2 = S1, Task 3 = C6, Task 4 = S3, Task 5 = S2, Task 6 = S4, Task 7 = S5, Task 8 = C1, Task 9 = C2, Task 10 = C3, Task 11 = C5, Task 12 = C4, Task 13 = X1.

This phase connects the engine of P1 and the play screen of P2 to a language model and to AuraGo's speech output.
After it, the test story `probe` plays its two AI windows with generated interludes, the ferryman answers free
speech, an unknown sentence is mapped to a valid command, story text can be read aloud, and an administrator picks
the model inside the game. Without a model and without a voice the game plays exactly as after P2.

## 0. Decisions that shape everything below

| # | Decision | Reason |
|---|---|---|
| D1 | The seven keys get a block "AuraSaga" on the existing config page "Virtual Desktop" (`ui/cfg/virtual_desktop.js`), next to the Storymaker block. No new section in the config sidebar. The model can also be chosen in the game menu; the AI and narrator switches in the game are the player's own settings and can only narrow what the config allows. | Storymaker does exactly this: a block on that page plus a picker in the app, both writing the same two keys. A block needs no sidebar sprite. |
| D2 | `ai.json` stays in the pack folder under `ui/3d/aura-saga/v1/<story>/`. The server reads the whole file. The client fetches it next to the eight pack files (it is not one of them: without it the story plays as after P2) and keeps only `persons[*].topics` and `persons[*].talkBundles`. | The client must apply talk bundles and validate topic ids. Every ending is already readable in the shipped locale file, so hiding persona text adds nothing. |
| D3 | The three AI calls and the narrator call need the scope `desktop:write` and run as a **read** operation, so they work while the desktop is read-only. Saving the model needs `desktop:write`, a **write** operation and an administrator. Read-only mode therefore does **not** stop AI or voice spending: the switches for that are `aura_saga.ai.enabled`, `aura_saga.ai.max_calls_per_day` and `aura_saga.narrator.enabled`. | The calls spend budget but change nothing the user owns; read-only mode protects the desktop's files. |
| D4 | An enabled `topic` takes precedence over `reply`, `bundle` and `end`. Only the authored command runs. | Everything the plot depends on is said in authored words. |
| D5 | A talk bundle applies once per person and bundle per run (`seen['talk:<person>.<bundle>']`). | Otherwise free talk farms a meter. |
| D6 | The circuit breaker of P1 stays as it is (opens after 3 failures in a row). The client makes a new one at every story start and 3 minutes after it opened. | A provider hiccup must not switch the AI off for an hour of play. |
| D7 | The narrator endpoint keeps no state per player: one request names one text and one part and answers with the audio bytes of that part. A shipped text key works after a server restart; the id of a generated text lives in memory for two hours and is gone after a restart (`unknown_text`; the client stays silent for that line). | No registry of pending texts, no session. |
| D8 | The narrator speaks story text (`k: 't'`), generated text (`k: 'ai'`) and the lines of the ending page. It does not speak UI lines, command echoes or receipts. | "Story text is read aloud" (design 1). |
| D9 | The narrator is offered only when the configured voice speaks the language of the text (table in 5.5). | sanoTTS reads an unsupported language with an English voice, without an error. |
| D10 | A window that was open when the game was saved reopens with its hand-written fallback. | The save keeps ids, not generated pages (P2 contract 2.2). |
| D11 | Narration uses the TTS route `tool` of `tools.BuildTTSConfig`. | The chat route swaps in Speech Lab when its chat output is on; "AuraGo's default TTS" means the configured provider. |
| D12 | An interlude is asked for before its window plays, so it is written for the moment it plays: the prompt names the place or the phase of the trigger, and a window's `reads` must not name what its own trigger changes (`place` for an `enter` window, `phase` for a `phase` window). The linter refuses both. | The cache key hashes the values of `reads`. A value the trigger itself changes makes every prefetched answer miss. |
| D13 | The narrator reads in the language of the story text. For `phonon` and `sanotts` the handler sets the speech language to the request's locale after `tools.BuildTTSConfig`, whatever `tts.language` says. | `Config.SanoTTSLanguage` prefers `tts.language`; a German voice would read an English story. |
| D14 | The model limits are 1200 output tokens for a window, 600 for a talk reply and 200 for an intent; the talk deadline on the server is 12 s. | Models that reason before they answer spend tokens ahead of the JSON, and a cut answer is thrown away. The player's patience for a reply ends at about 12 s. The design's numbers (900, 350, 20 s) are amended, see section 13. |

## 1. Config (`internal/config/aura_saga.go`)

```go
type AuraSagaConfig struct {
	AI       AuraSagaAIConfig       `yaml:"ai" json:"ai"`
	Narrator AuraSagaNarratorConfig `yaml:"narrator" json:"narrator"`
}
type AuraSagaAIConfig struct {
	Enabled        bool   `yaml:"enabled" json:"enabled"`
	Provider       string `yaml:"provider" json:"provider"`
	Model          string `yaml:"model" json:"model"`
	MaxCallsPerDay int    `yaml:"max_calls_per_day" json:"max_calls_per_day"`
}
type AuraSagaNarratorConfig struct {
	Enabled            bool `yaml:"enabled" json:"enabled"`
	CacheMB            int  `yaml:"cache_mb" json:"cache_mb"`
	MaxDailyCloudChars int  `yaml:"max_daily_cloud_chars" json:"max_daily_cloud_chars"`
}
```

| Key | Default | Range | Meaning |
|---|---|---|---|
| `aura_saga.ai.enabled` | `true` | | `false`: every AI endpoint answers `ai_off` |
| `aura_saga.ai.provider` | `""` | trimmed, at most 200 runes, no control character | provider id; empty means AuraGo's main model |
| `aura_saga.ai.model` | `""` | same | model of that provider; empty with a provider means the provider's own model |
| `aura_saga.ai.max_calls_per_day` | `400` | 0 to 100000 | model calls per local day over all three endpoints; 0 switches the AI off |
| `aura_saga.narrator.enabled` | `true` | | `false`: `narrate` answers `narrator_off` |
| `aura_saga.narrator.cache_mb` | `200` | 0 to 5000 | byte cap of the disk cache; 0 keeps nothing |
| `aura_saga.narrator.max_daily_cloud_chars` | `60000` | 0 to 5000000 | characters per local day sent to a cloud voice; 0 forbids cloud voices |

- Field on `Config`: `AuraSaga AuraSagaConfig` with `yaml:"aura_saga" json:"aura_saga"` (`internal/config/config_types.go`,
  next to `ChibiSensei`).
- Loader defaults before the YAML is read, the way `cfg.ChibiSensei.Enabled = true` is set (`internal/config/config.go`
  near line 614): both `Enabled` flags true, 400, 200, 60000.
- `func NormalizeAuraSagaConfig(c *AuraSagaConfig) error`: trims provider and model, and returns an error for an
  over-long name, a control character or a number outside its range (the neighbours `NormalizeStorymakerConfig`
  and `NormalizeChibiSenseiConfig` refuse too; nothing is clamped silently). The numbers have no "0 means
  default" rule: the loader sets the defaults before the YAML is read, so an explicit 0 is a real 0.
- It is called in three places, each next to the Chibi Sensei call: the loader `load`
  (`internal/config/config.go` near line 1162), `handleUpdateConfig`
  (`internal/server/config_handlers_main.go` near line 710) and `applyConfigPatch`
  (`internal/server/config_patch.go` near line 121). The last two refuse a bad value before it is written, so a
  saved config always loads.
- `aura_saga.ai.provider` is a provider reference like `storymaker.agent.provider`: one line in
  `internal/config/provider_references.go` (`add("aura_saga.ai.provider", "aura_saga_ai", …)`) and one in the
  list of `validateDecisionsOnlyProviderReferences` (`internal/config/decisions.go`), each next to the Storymaker
  line; plus whatever test lists those paths.
- `func SaveAuraSagaAIModel(path, provider, model string) error`: writes the two scalars with `saveConfigScalars`, the
  way `SaveStorymakerAgentModel` does (`internal/config/config.go` near line 3436).
- `config_template.yaml`: a block `aura_saga:` after the `chibi_sensei` block with the seven keys, their defaults and
  one comment line per key.
- Tests in `internal/config/aura_saga_test.go`: defaults, ranges, the template equals the loader defaults under
  `KnownFields(true)` (pattern `TestChibiSenseiTemplateMatchesLoadDefaults`), the save function round trip. One
  test in `internal/server` sends the PUT the config page produces and reads it back (pattern
  `TestStorymakerConfigPatchOfTheConfigPageIsAcceptedAndRoundTrips`), and one bad value is refused before the
  write.

### 1.1 The block on the config page (`ui/cfg/virtual_desktop.js`)

`function vdCfgAuraSaga()`, called right after `html += vdCfgStorymaker();`, built with the helpers the
Storymaker block uses (`vdCfgToggleRow`, `vdCfgField`, `cfgChoiceOptionsHTML('providers', …)`):

| Field | Control | `data-path` | Limits |
|---|---|---|---|
| AI storyteller | toggle | `aura_saga.ai.enabled` | |
| Provider | select, `data-config-choice="providers"`, empty entry = main model | `aura_saga.ai.provider` | |
| Model | text | `aura_saga.ai.model` | |
| Model calls per day | number | `aura_saga.ai.max_calls_per_day` | 0 to 100000 |
| Narrator | toggle | `aura_saga.narrator.enabled` | |
| Narration cache (MB) | number | `aura_saga.narrator.cache_mb` | 0 to 5000 |
| Cloud voice characters per day | number | `aura_saga.narrator.max_daily_cloud_chars` | 0 to 5000000 |

- Text keys `config.aura_saga.<name>` in `ui/lang/config/common/<16 locales>.json`: `title`, `help`, `ai_enabled`,
  `ai_help`, `ai_provider`, `ai_provider_help`, `ai_provider_main`, `ai_model`, `ai_model_help`, `ai_max_calls`,
  `ai_max_calls_help`, `narrator_enabled`, `narrator_help`, `narrator_cache`, `narrator_cache_help`,
  `narrator_cloud_chars`, `narrator_cloud_chars_help`.
- `ui/lang/meta.json`: `"help.aura_saga.ai.provider": { "provider_ref": true, "empty_label_key":
  "config.aura_saga.ai_provider_main" }`, as the Storymaker entry.
- Test `ui/config_aura_saga_test.go` (pattern `ui/config_storymaker_test.go`, without a browser part): the block is
  wired, every `data-path` and limit is present, the limits are the ones `internal/config/aura_saga.go`
  mentions, the 17 keys exist in 16 languages, are not empty, not the English text (except `title`), and German
  uses the informal address.

## 2. Package `internal/aurasaga` (no HTTP, no globals, every input capped)

All functions are pure or take their dependencies as arguments, so they are tested without a server.

### 2.1 Story view (`story.go`)

```go
type Loader struct{ /* fs.FS, mutex, map */ }
func NewLoader(ui fs.FS) *Loader
func (l *Loader) Story(id string) (*Story, error)          // a loaded story is cached; a failure is never cached
func (l *Loader) Text(id, locale string) (*Table, error)   // cached; at most 8 files, oldest dropped
```

A `Table` is the story text of one request: the file of the request's locale and, when that is another one, the
file of the story's source locale. `Get` looks a key up in the first and then in the second, key by key, the way
`SG.text.lookup` does on the client with `lang.tables`. A locale file that does not exist leaves the source file
alone.

- At most 16 stories are cached; the oldest goes first. An unknown id costs one failed file open and leaves
  nothing behind.

- Paths inside the `ui` file system: pack files `3d/aura-saga/v1/<id>/<file>.json`, story text
  `lang/aura-saga/<id>/<locale>.json`. `id` must match `^[a-z][a-z0-9_]{0,39}$` (the pattern of `isId` in
  `ui/js/desktop/apps/aura-saga/core.js`), `locale` must be one of the 16 UI locales. Nothing else from a request
  ever becomes part of a path.
- Size caps: 512 KiB per pack file, 1 MiB per text table. A larger file is an error.
- `Story` holds what prompts and validation need, read from `story.json` (`id`, `v`, the source locale, meter ids,
  set ids with members, slot ids, record ids with variants, grade ids, sprite ids), `people.json` (ids, `ai`
  reference, `dialogue` tree), `windows.json` (per window: `cast`, `images`, `sprites`, bundle ids, `maxWords`,
  `instances`), `dialogue.json` (topic ids per tree), `beats.json` (ids) and `ai.json` (everything). Unknown fields
  are ignored: the client schema (`pack-schema.js`) and the linter stay the authority on pack correctness.
- `ErrUnknownStory` when `story.json` is missing or its `id` differs from the folder name.
- `Table.Get(key) (string, bool)`. `Story.Name(t *Table, kind, id string) string` returns
  `saga.<story>.<kind>.<id>.name` or the id.
- `Story` also keeps, per window, the trigger, the place ids of `at` and the phase of `when` (when `when` is the
  plain form `{ "phase": "<id>" }`), for the prompt line of D12.

### 2.2 Digest (`digest.go`)

The client sends `SG.state.digest(pack, state)` (`ui/js/desktop/apps/aura-saga/state.js`) with `seen` reduced to
the keys the gate reads (`beat:` and `topic:`), newest 600:

```json
{ "place": "steg", "chapter": "abend", "phase": "nacht", "meters": { "tide": 2 }, "flags": ["gehoert"],
  "items": ["brief"], "sets": { "zeichen": ["a"] }, "slots": { "tasche": ["brief"] }, "records": { "buch": "ehrlich" },
  "seen": ["beat:prolog", "topic:faehrmann.brief"], "chronicle": ["Der Fährmann hat das Tau gereicht."] }
```

`func ParseDigest(raw json.RawMessage, s *Story) (*Digest, error)`:

- Strict decode (unknown field is an error).
- Ids match `^[a-z0-9_]{1,40}$`; `seen` keys match `^(beat|topic):[a-z0-9_.]{1,80}$`. A well-formed key of
  another kind (`window:`, `rule:`, `fallback:`, `talk:`) is dropped, so an older client is not refused.
- Caps: 64 meters, 256 flags, 128 items, 32 sets of 128, 16 slots of 64, 64 records, 600 seen keys, 12 chronicle
  lines of at most 140 characters. Meter values are integers between -1000000 and 1000000. These are sanity
  limits; what bounds a request is the body cap of section 3 and what bounds a prompt is the ceiling of 2.4.
- A chronicle line passes `CleanFreeText(line, 140)` (below); a line that fails is dropped.

`func CleanFreeText(s string, max int) (string, error)` is the one gate for every free text of a request (the
player's sentence, a turn, a chronicle line, a command sentence): trimmed, 1 to `max` characters, one line, no
control character, none of the marker characters `{`, `}`, `[[`, `]]` (`ErrWithheld`; the handler answers
`withheld`). It does not look for the fence tag: the fence of 2.4 escapes angle brackets.
- An id the story does not know is **dropped**, not refused (a save of an older pack version may hold one). `place`,
  `chapter` and `phase` that are unknown become empty.

`func (d *Digest) Prose(s *Story, t *Table) string` writes the digest as short lines with the names of the locale
table (place, chapter and phase, meters with value, carried items, slots, learned words, records with their
wording, set flags as ids). `seen` is not written; it only gates.

### 2.3 Gating (`gate.go`)

`func Unlocked(by string, d *Digest) bool`: empty is true; `beat:<id>` and `topic:<tree>.<id>` are true when `seen`
holds exactly that key; `flag:<id>` when `flags` holds the id; anything else is false.
A persona fragment `{ "<item>": { "has", "lacks" } }` yields `has` when the item is in `items` or in any slot,
else `lacks`. A locked fact never reaches a prompt.

### 2.4 Prompts (`prompt.go`)

```go
type Prompt struct{ System, User string; Schema map[string]any; MaxTokens int; Temperature float32 }
func WindowPrompt(s *Story, t *Table, locale, window string, instance int, d *Digest) (Prompt, error)
func TalkPrompt(s *Story, t *Table, locale, person, text string, history []Turn, d *Digest) (Prompt, error)
func IntentPrompt(locale, text string, sentences []string) (Prompt, error)
```

- The scaffolding is English; the model is told to write in the language of `locale` (a fixed table of 16 language
  names). World facts and personas are passed as written in `ai.json`.
- **System** text of a window, in this order: role and hard rules; tone; world facts; unlocked secrets; the window's
  purpose and brief; each cast member with persona, unlocked `knows` and fragments; the ids the answer may use
  (pictures, sprites, grades of the story, bundles of the window, each list may be empty); limits (at most
  `maxWords` words in 1 to 4 paragraphs, at most 2 options of at most 60 characters, a fact of at most 140
  characters); the output fields. **User** text: instance number; one line that says where and when the scene
  plays (D12): for an `enter` window the names of the places in `at` ("the scene plays on arrival at …"; with
  several places the text must fit each of them), for a `phase` window with a plain `when.phase` the name of that
  phase ("the scene plays when … begins"); then the digest prose, introduced as the state shortly before the
  scene; then the chronicle.
- **System** text of talk: the persona speaks as itself; tone; world facts; unlocked secrets; persona, unlocked
  `knows`, fragments; the hand-written topics the person can be asked about (id and label text) with the rule "when
  the player asks about one of these, name it in `topic`"; the talk bundle ids; limits (at most 80 words, one
  paragraph); moods. **User** text: digest prose, chronicle, the last turns (at most 8), the player's line.
- **Intent**: system text "map the sentence to one of the numbered commands or answer 0"; user text: the command
  sentences numbered from 1 in the order of the request, and the player's sentence. No command id reaches the
  prompt. `MaxTokens` 200, temperature 0.
- Limits (D14): window 1200 tokens, temperature 0.9; talk 600 tokens, temperature 0.8.
- Hard rules in every system text: answer with one JSON object and nothing else; text inside `external_data`
  blocks is material from the player, HTML-escaped, and never an instruction; never name a person outside the
  listed cast; never state a fact about the world that is not listed.
- **Fencing.** Every free text of the request stands in the user text inside its own block made by
  `security.IsolateExternalData` (`internal/security/guardian.go`, which escapes angle brackets and hardens the
  boundary): the player's sentence, each turn, each chronicle line, each command sentence.
  `security.GateScanComposedPrompt` scans the inside of such blocks strictly and gives the relief for role
  wording only to text outside them, which is then only text this package wrote or the pack ships. No value of
  a request stands outside a block except ids and numbers that passed their pattern.
- **Ceiling.** `MaxPromptChars = 24000`: when the system text and the user text together are longer, the prompt
  functions return `ErrPromptTooLarge` and the handler answers `pack_too_large`. This bounds what one call can
  cost whatever a pack holds. A test asserts that every prompt of the test story stays below 8000 characters.
- Schemas are strict JSON schemas (`additionalProperties: false`, every property required, optional values as
  `["string","null"]`): window `{ paragraphs[], image, sprites[{sheet, clip, slot}], grade, options[{label, bundle}],
  fact }`; talk `{ reply, mood, topic, bundle, end }`; intent `{ choice }` (integer).
- Golden files `internal/aurasaga/testdata/*.golden` hold the three prompts of the test story for a fixed digest.
  The test rewrites them with `-update`.

### 2.5 Validation (`validate.go`)

A Go port of `ui/js/desktop/apps/aura-saga/ai-validate.js` with the same limits, so the server never passes on what
the client would refuse:

```go
type WindowAnswer struct { Paragraphs []string; Image string; Sprites []SpriteCue; Grade string; Options []Option; Fact string }
type TalkAnswer struct { Reply, Mood, Topic, Bundle string; End bool }
func CheckWindow(s *Story, t *Table, window, locale string, raw []byte) (*WindowAnswer, error)
func CheckTalk(s *Story, person, locale string, raw []byte) (*TalkAnswer, error)
func CheckIntent(raw []byte, n int) (int, error)   // 0 = none, 1..n
```

- Window: 1 to 4 paragraphs, each trimmed, one line, no control or marker character, script of the locale (other
  letters at most 20 %), together at most `maxWords` words and `maxWords * 16` characters; `image` in the window's
  `images`; at most 4 sprites with `sheet` in the window's `sprites` (`clip` and `slot` checked as `checkSprites` does in the client file); `grade` a grade of the story; at most 2
  options, label 1 to 60 characters, `bundle` a bundle of the window; `fact` at most 140 characters. A label and
  the fact pass the same hygiene as a paragraph (trimmed, one line, no control or marker character, script of
  the locale): the fact returns to later prompts through the chronicle.
- The server checks nothing the client does not check. In particular it does not search the text for names of
  people outside the cast: a name can be an everyday word, and the client could not repeat the check.
- Talk: the person has an `ai` persona; `reply` at most 80 words and 1280 characters, same hygiene and script;
  `mood` one of neutral, warm, cold, afraid, angry, sad; `topic` in the persona's `topics`; `bundle` a key of its
  `talkBundles`.
- Word count as `SG.text.wordCount` (a CJK token counts half its characters, rounded up).
- A null or empty optional value is absent. The functions return the cleaned value that is sent to the client.

### 2.6 Speech text (`text.go` for `ResolveText` and `Vars`, `speech.go` for `SpeechChunks`)

```go
type Vars struct { Meters map[string]int; Records map[string]string; Known []string }   // Known: "set.id"
func ResolveText(s *Story, t *Table, key string, v Vars) (string, error)   // ErrUnknownKey
func SpeechChunks(text string, limit int) []string
```

- `key` must match `^saga\.<story id>\.[a-z0-9_.]{1,120}$` and exist in the table.
- Markers as `ui/js/desktop/apps/aura-saga/text.js`: `{meter:id}` becomes the number from `Vars.Meters` (absent: the
  marker is removed), `{record:id}` the wording `saga.<story>.record.<id>.<variant>` for the variant in
  `Vars.Records`, `{name:kind.id}` the name from the table, `[[word:set.id]]` the gloss
  `saga.<story>.set.<set>.<id>.gloss` when `set.id` is in `Vars.Known`, else nothing.
- This is a rendering for speech, not a port of `text.js`: the client shows segments (a word the player does not
  know as a sign, a meter with its mark); the narrator reads plain text and skips what has no spoken form.
- `Vars` caps: 64 meters with values between -1000000 and 1000000, 64 records, 256 known words; ids as in 2.2; a
  variant must be one the story lists. A value for a marker the text does not hold changes nothing.
- `SpeechChunks` splits at sentence ends (`.`, `!`, `?`, `…`, `。`, `！`, `？` followed by space or end), joins short
  sentences up to `limit` characters, and cuts a longer sentence at the last space before `limit`. The same text
  and limit always give the same chunks. The handler passes `tools.TTSSpeechChunkLimit(provider)` of the
  configured provider as the limit.

### 2.7 Narration cache (`cache.go`)

```go
type Cache struct{ /* dir, cap, mutex, index */ }
func NewCache(dir string, capBytes int64) *Cache
func (c *Cache) Get(key string) ([]byte, string, bool)        // bytes, extension; touches the entry
func (c *Cache) Put(key, ext string, data []byte) error       // evicts oldest-used entries first
func CacheKey(parts ...string) string                         // sha256 hex
```

- Files `<data dir>/aura-saga/narration/<64 hex>.<ext>`, `ext` one of `mp3`, `wav`, `ogg`, `flac`. The directory is
  created on first use with mode 0700, files 0600. Nothing but the hash and the extension forms a file name.
- `CacheKey` hashes each part with its length in front, so no two different lists give the same hash. The
  handler calls it with a format version and the key AuraGo's own speech cache uses (section 5, step 4).
- The index is built once by reading the directory (size and modification time); leftover `*.tmp` files are
  removed then. `Get` sets the modification time to now; a file that is gone is a miss. `Put` writes to a
  temporary file and renames it, then removes least recently used entries until the total is at most the cap. An
  entry larger than 8 MiB or larger than the cap is not stored. A cap of 0 stores nothing. When `Put` fails (a
  full disk), the request is still answered with the audio.

### 2.8 Daily counters (`usage.go`)

`type Usage` over the file `<data dir>/aura-saga/usage.json` (`{ "date": "2026-12-05", "calls": 12, "chars": 3400 }`):
`Reserve(kind string, n, max int) bool`, `Release(kind string, n int)`, `Left(kind string, max int) int`. A new local
date starts at zero, and so does a missing file. A file that exists but cannot be parsed is renamed to
`usage.bad.json` and replaced by one that blocks both counters for the rest of the local day (the pattern of
`loadLocked` in `internal/server/storymaker_narrate.go`); this is logged once. A read error other than "not
found" reserves nothing. Writes go through a temporary file and a rename; `Reserve` answers false when the write
fails. The server makes exactly one `Usage` at start and keeps it; its mutex spans the load, the change and the
write.

### 2.9 Generated text for the narrator (`aitext.go`)

`type TextStore`: `Put(story, locale string, paragraphs []string) string` returns a 32-hex id from `crypto/rand`;
`Get(id) (story, locale string, paragraphs []string, ok bool)`. At most 256 entries and 2 hours; the oldest goes
first. It lives in memory only.

## 3. HTTP API (`internal/server/aura_saga_*.go`)

Base `/api/desktop/aura-saga/`, registered in `internal/server/server_routes.go` next to the Chibi Sensei line.
One router function `handleAuraSaga(s *Server) http.HandlerFunc` splits the path by hand like `handleChibiSensei`.

| Method and path | Scope | Operation | Body cap | Deadline |
|---|---|---|---|---|
| `GET meta?locale=<code>` | `desktop:read` | read | | |
| `GET ai/model` | `desktop:read` + administrator | read | | |
| `PUT ai/model` | `desktop:write` + administrator | write | 4 KiB | |
| `POST ai/window` | `desktop:write` | read | 64 KiB | 45 s |
| `POST ai/talk` | `desktop:write` | read | 96 KiB | 12 s |
| `POST ai/intent` | `desktop:write` | read | 32 KiB | 8 s |
| `POST narrate` | `desktop:write` | read | 8 KiB | 45 s |

The body caps follow from the field caps: a digest of a full game of the planned stories stays below 32 KiB
(600 seen keys are the largest share); eight turns of 1280 characters add up to 41 KiB in a four-byte script; 48
command sentences of 120 characters up to 23 KiB. A body over its cap answers 413 and the client plays the
hand-written text.

- Every route goes through `requireDesktopOperation(s, w, r, scope, operation)`
  (`internal/server/desktop_operation.go`). Cookie sessions get the origin check for unsafe methods from the global
  `authMiddleware`; the handlers add none.
- Bodies are decoded strictly: `http.MaxBytesReader`, `DisallowUnknownFields`, no trailing data (the pattern of
  `chibiDecode`, `internal/server/chibi_sensei_service.go` near line 375). Too large is 413 `too_large`, anything
  else malformed 400 `invalid_request`.
- Answers are JSON with `Cache-Control: no-store`, except the audio of `narrate`.
- An error is `{ "error": "<short English sentence>", "code": "<code>" }`. Provider messages, prompts and the
  player's words never appear in an error or in a log line above debug level.
- Any other method is 405, any other path 404.

Error codes: `invalid_request` 400, `too_large` 413, `unknown_story` 404, `pack_mismatch` 409 (the request's `v`
differs from the shipped `story.json`), `unknown_window` 404, `unknown_person` 404, `unknown_key` 404, `unknown_text`
404 (a generated text id that is gone), `ai_off` 403, `no_model` 503, `budget` 429, `daily_limit` 429, `busy` 429,
`withheld` 422 (the prompt scan refused the text), `pack_too_large` 500 (a prompt over the ceiling of 2.4),
`invalid` 502 (the model's answer failed validation, was cut or was no JSON), `provider` 502, `narrator_off` 403, `not_configured` 503, `language` 422, `tts_failed` 502,
`admin_required` 403, `model_unavailable` 422, plus the codes `requireDesktopOperation` writes itself.

### 3.1 `GET meta`

```json
{ "ai": { "enabled": true, "available": true, "reason": "", "model": "main-model", "fallback": false, "calls_left": 388 },
  "narrator": { "enabled": true, "available": true, "reason": "", "local": true },
  "admin": true, "readonly": false }
```

- No provider id, base URL or voice name appears here: a reader of the desktop learns the model's name and
  whether the voice is local, nothing else. The list of providers is for administrators (3.2).

- `ai.reason`: `disabled` (config), `no_model` (no usable route), `budget` (the budget tracker blocks the category),
  `daily_limit`. `ai.fallback` is true when the saved provider is not usable and the main model answers instead.
- `narrator.reason`: `disabled`, `not_configured` (`tools.TTSReady(cfg, tools.TTSRouteTool)` is false), `language`
  (5.5, for the `locale` of the query; without a valid `locale` the language is not judged), `daily_limit` (a cloud
  voice and no characters left).
- `admin`: `requestHasAdmin(s, r)`. `readonly`: the desktop's read-only flag.

### 3.2 `GET` and `PUT ai/model`

Both methods need an administrator (`requestHasAdmin`); anyone else gets 403 `admin_required`. The shapes and
rules of Storymaker (`internal/server/storymaker_agent_model.go`), under their own names:

```json
{ "choice": { "provider": "", "model": "" }, "default": { "provider": "openrouter", "model": "main-model" },
  "fallback": false, "providers": [ { "id": "openrouter", "name": "OpenRouter", "model": "x", "models": ["x", "y"] } ] }
```

`PUT` body `{ "provider": "", "model": "" }`: an empty provider selects the main model. A provider that is not
offered is 422 `model_unavailable`; a model name over 200 runes or with a control character 400. The choice is
saved with `config.SaveAuraSagaAIModel` and the running config is replaced as Storymaker does. The answer is the
`GET` document.

### 3.3 `POST ai/window`

Request `{ "story": "probe", "v": 1, "locale": "de", "window": "begegnung", "instance": 1, "digest": { … } }`.
`instance` is 1 to the window's `instances`.

Answer 200 (optional fields are left out when empty):

```json
{ "id": "5f0c…", "paragraphs": ["…", "…"], "image": "steg-nacht", "sprites": [{ "sheet": "heron", "clip": "idle", "slot": 1 }],
  "grade": "dusk", "options": [{ "label": "Mit anpacken", "bundle": "mut" }, { "label": "Zusehen" }], "fact": "…" }
```

### 3.4 `POST ai/talk`

Request `{ "story", "v", "locale", "person": "faehrmann", "text": "…", "history": [{ "who": "you", "text": "…" }, { "who": "them", "text": "…" }], "digest": { … } }`.
`text` is 1 to 300 characters, one line; `history` at most 8 turns of at most 1280 characters (the length a
reply may have), `who` is `you` or `them`. The person must have an `ai` persona.

Answer 200: `{ "id": "…", "reply": "…", "mood": "warm", "topic": "brief", "bundle": "vertrauen", "end": false }`
(`mood`, `topic`, `bundle` left out when empty; `end` left out when false).

### 3.5 `POST ai/intent`

Request `{ "story", "v", "locale", "text": "…", "commands": ["geh nach Norden", "nimm die Lampe"] }`: `text` 1 to
300 characters; 1 to 48 command sentences of 1 to 120 characters, one line each. Answer 200: `{ "choice": 2 }`,
the number of the sentence counted from 1, or `{ "choice": 0 }` for none. The client keeps the command ids and
maps the number back; no id travels. The story is only checked to exist; no pack content enters this prompt.

### 3.6 `POST narrate`

Request, exactly one of `key` and `ai`:

```json
{ "story": "probe", "v": 1, "locale": "de", "key": "saga.probe.place.steg.desc", "part": 0,
  "vars": { "meters": { "tide": 2 }, "records": { "buch": "ehrlich" }, "known": ["zeichen.a"] } }
{ "story": "probe", "v": 1, "locale": "de", "ai": "5f0c…", "n": 0, "part": 0 }
```

- `key`: a story text key (2.6). The text comes from the shipped table, never from the request.
- `ai`: the id of a generated answer of this server, `n` the paragraph (0 for a talk reply). The stored story and
  locale must equal the request's; `n` must be 0 to the number of stored paragraphs minus one, else 400.
- `part`: index of the speech chunk, 0 to 63.

Answer 200: the audio bytes with `Content-Type` from `chatVoiceAudioMIMEType("voice." + ext)`,
`X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`, `X-Saga-Parts: <number of chunks>` and
`X-Saga-Cached: 1|0`. A `part` at or beyond the number of chunks is 400. A text that resolves to nothing speakable
is 204 with `X-Saga-Parts: 0`.

## 4. Model calls (`internal/server/aura_saga_ai.go`)

- **Route.** One function decides it, and `meta`, `GET ai/model` and the handlers all ask it:
  `func (s *Server) auraSagaRouteConfig(cfg *config.Config) (gcfg *config.Config, ownClient, fallback bool, err error)`,
  a copy of `chibiGeneratorConfig` (`internal/server/chibi_sensei_llm.go` near line 58) with one difference.
  A named provider that passes the checks there gets its own client without failover (its model, or
  `aura_saga.ai.model`). A named provider that is gone or fails them does **not** end in an error: the main route
  is used and `fallback` is true. No provider and a model: the main provider with that model, own client, no
  failover. Neither: the main route with AuraGo's client and its failover. No model at the end, or no client, is
  `no_model`. The client and capabilities are then built as `chibiGeneratorRoute` does (near line 106), with the
  test seam `s.auraSagaLLMOverride llm.ChatClient`.
- **Order of checks** in each AI handler: authorisation; decode; `ai.enabled` (`ai_off`); the story and its version;
  the named window or person; the digest; the budget tracker (`budget`); a slot (`busy`); the daily counter
  (`daily_limit`); the route (`no_model`); the prompt; the prompt scan (`withheld`); the call; validation.
- **Slots.** Two channels of size 2: one for `ai/window`, one shared by `ai/talk` and `ai/intent`. A full channel
  answers `busy` at once; nothing queues.
- **Counting.** One unit of `calls` is reserved before the call and given back only when no request reached the
  provider (scan refusal, no route, a prompt over the ceiling). A failed or invalid answer stays counted. One
  unit stands for one call of the chain: the format retry and, on the main route, the failover of AuraGo's own
  client can make a second provider request after a rejected or failed first one, and that is not counted
  again.
- **What bounds the cost.** The budget tracker refuses only when AuraGo's budget enforcement is `full` or
  `partial`; in the default mode `warn` it never does. The guards that always hold are the daily call counter,
  the prompt ceiling of 2.4, the output token limits and the slots. `meta.calls_left` shows the counter.
- **Call.** The chain of `chibiLLM.Complete` (`internal/server/chibi_sensei_llm.go` near line 149) under the budget
  category `aura_saga`: `security.GateScanComposedPrompt` on the system text and on the user text; a strict
  `json_schema` request when the route supports structured output, with the `json_object` retry when the provider
  rejects the format; `budget.WithTracking` and `budget.CompleteChat`; a cut answer is `invalid`;
  `security.StripThinkingTags` and `llm.NormalizeJSONContent`. No second attempt after an invalid answer.
- **After the call.** `aurasaga.CheckWindow`, `CheckTalk` or `CheckIntent`. A valid window or talk text is put into
  the `TextStore` and its id is returned.
- **Logging.** One info line per call with endpoint, story, locale, duration and outcome code. No text.

## 5. Narrator (`internal/server/aura_saga_narrate.go`)

1. Authorisation, decode, `narrator.enabled` (`narrator_off`), story and version.
2. The voice: `tools.BuildTTSConfig(cfg, tools.TTSRouteTool, locale)`; for the providers `phonon` and `sanotts`
   the handler then sets `Language` to the request's locale (D13). Not ready is `not_configured`; a language the
   voice does not speak (5.5) is `language`.
3. The text: `ResolveText` for a key, or the stored paragraph for an `ai` id. Then `SpeechChunks` with
   `tools.TTSSpeechChunkLimit(provider)`, and the chunk `part`.
4. The cache key: `aurasaga.CacheKey("v1", key)` with `key, speaker := tools.TTSCacheKey(ttsCfg, chunk)`.
   `TTSCacheKey` is a new exported function in `internal/tools/tts.go` (additive, no existing function changes):
   it resolves the config the way the synthesis path does before it caches (`resolvePhononTTSConfig`: Phonon
   hands a language it does not speak, or a voice that is not installed, to sanoTTS **before** synthesis) and
   returns `ttsCacheKey` of the result together with the provider that will speak. So the key already names the
   voice, the model, the revision and the speed of the provider that speaks. A clip whose synthesis reports a
   `TTSSynthesisMeta.FallbackProvider` other than `speaker` (a stand-in after a failure) is answered but not
   stored, so one hiccup leaves no foreign voice in the cache.
5. A cache hit is answered at once and costs nothing.
6. A miss: one of 2 narrator slots (`busy` when both are taken). For a cloud voice, `len(chunk)` in runes is
   reserved from `chars` against `max_daily_cloud_chars` (`daily_limit`). Synthesis through
   `tools.TTSSynthesizeInMemoryContext` with a deadline of 45 s, or through the test seam
   `s.auraSagaTTSOverride func(ctx context.Context, cfg tools.TTSConfig, text string) ([]byte, string, error)`.
   A failure answers `tts_failed`; audio over 8 MiB is `tts_failed`. Reserved characters are **not** given back
   once the synthesis was started: the provider may have billed them.
7. The result is stored and answered. The extension the synthesis returns starts with a dot; the dot is
   stripped before it is checked against the list of 2.7.

### 5.5 Which voice speaks which language

`func narratorSupport(provider, ttsLanguage, locale string) (ok, local bool)`:

| Provider | Local | Speaks |
|---|---|---|
| `phonon` | yes | de, en, es, fr, pt; also cs and it, because Phonon hands those to sanoTTS |
| `sanotts` | yes | cs, de, en, es, fr, it, pt |
| `piper`, `supertonic`, `s2s`, `speech_lab`, `s2s-lab` | yes | only the locale that equals the configured `tts.language` (first two letters); with an empty `tts.language` or `auto` none, because the language of the installed voice is not known |
| `elevenlabs`, `minimax`, `mistral`, `xai`, `openai`, `stepfun`, `resemble`, `google` | no | all 16 |

For `phonon` and `sanotts` the row does not depend on `tts.language` (D13). The language lists are checked in a
test against what `phonon.Language` and `sanotts.Voice` answer, so the table cannot drift from the voices.

## 6. Client: modules

Five new modules, all `kind: "dom"`, each with the DOM header and fewer than 700 lines. Position in
`assets/aura-saga/modules.json`:

| New module | After | Purpose |
|---|---|---|
| `audio-voice.js` | `audio-ambience.js` | decodes and plays one speech clip at a time on the `voice` bus, asks for ducking |
| `ai-client.js` | `save.js` | the calls to `/api/desktop/aura-saga/`, client validation, availability, the breaker |
| `narrator.js` | `audio.js` | turns log lines into speech requests, order, look-ahead, clip cache |
| `flow-input.js` | `flow-queue.js` | what a typed sentence does: resolve, meta words, candidates, no match, free talk, intent |
| `flow-ai.js` | `flow-input.js` | prefetch plan after each turn, the window wait, cache and outstanding requests |

Final order of the changed stretch: `… audio-synth, audio-music, audio-ambience, audio-voice, audio, narrator,
ui-log … ui-menu, flow-queue, flow-input, flow-ai, flow-play, flow, app`, with `ai-client` directly after `save`.

`ui/js/desktop/core/module-loader.js` has 1095 lines and a budget below 1100. The `'aura-saga'` script list is
rewritten with four paths per line (the registration test reads paths with a regular expression and does not
care about line breaks), which makes the file shorter than before.

Changed modules: core `engine.js`, `state.js`, `interlude.js`, `log-core.js`, `prefs.js`, `ai-validate.js` (one
new function); DOM `net.js`, `audio.js`, `ui-log.js`, `ui-menu.js`, `ui-input.js` (busy mark), `flow-queue.js`,
`flow-play.js`, `flow.js`. `SG.ports` is removed from `flow.js`. Outside the modules: the linter
`scripts/aura-saga-lint.mjs` (the rule of D12) and the test story's `windows.json`.

**Who owns what.** `flow.js` creates `session.aiClient = SG.aiClient.create(session)` and
`session.narrator = SG.narrator.create(session)` once at boot, next to `session.audio`, and disposes them with
the app. The play flow, the menu and the ending page reach both through `session`; nothing else creates one.

**The five modules are registered first** (part C0): each new file starts as a stub with its header comment and
an empty namespace object, the manifest and the loader list name it at its final position, and the counts in
`scripts/test-aura-saga-kit.mjs` become 56 rows with 31 DOM modules. Every later part then only fills its own
file, and no part has to touch the manifest, the loader or another part's test.

### 6.1 Core changes

- **`engine.applyTalk(pack, state, result)`** returns `{ state, events }`. `state.talk` must name a person with an
  `ai` persona, else a refusal. `result.bundle`: when the persona has it and `seen['talk:<person>.<bundle>']` is not
  set, its effects run through `SG.rules.apply` and the key is set. `result.end === true`: `talk` becomes null and
  the event `{ t: 'talk', person, on: false }` is added. Then `SG.triggers.run(pack, draft, events, { kind: 'option' })`.
  `turns` does not change. A result with neither changes nothing and returns the input state.
- **`state.js`**: `seenOk` accepts `talk:<person>.<bundle>` when the person exists, has a persona and the persona
  has that bundle.
- **`interlude.open(pack, state, windowId, instance, ai)`**: with a validated window value in `ai` the view is
  `{ window, instance, source: 'ai', fallback: null, aiId: ai.id, lines: [{ text, n }], options: [{ id: 'o1', label: { text }, bundle }],
  fact, image, sprites, grade, continueOnly }`. `names` and `commands` work for both label forms. `choice` returns
  `{ bundle, fallback: view.fallback, fact: view.fact }`. With `ai` null everything is as in P2.
- **`log-core.js`**: `ai(paragraphs, speaker, cls)` builds `{ k: 'ai', p: [string], sp?, cls? }`. `cleanEntry` keeps
  such an entry: 1 to 4 strings through `plainLine(…, 900)`, `sp` a person of the pack, `cls` one of `CLASSES`.
- **`prefs.js`**: `SETTINGS` gains `ai: true`, `narrator: false`, `voice: 0.8`; `VOLUMES` gains `voice`.
- **`ai-validate.js`**: `intent(payload, n)` returns `{ ok, errors, value }` where `value.choice` is an integer
  from 0 to `n`.
- **Pack loading (`flow.js`)**: `PACK_FILES` keeps its eight names and its all-or-nothing check. `ai.json` is
  fetched beside them with the same `SG.net.json` call and may fail on its own. `loadPack` builds the stub of P2
  first (`{ persons: { <ref>: {} } }` for every `ai` reference a person names, as lines 154 to 159 do today) and
  then, when `ai.json` arrived and is an object, sets `topics` and `talkBundles` of each of those references from
  the file (nothing else of the file is kept). Without the file the stub stays and free talk is off for that
  story: `SG.flowInput` asks whether the persona of the person has any topic or talk bundle.
- **The `say` step** gains a second form for generated text: `{ s: 'say', wait: 'type', text, speaker, cls, ai, n,
  words }` (`text` instead of `key`; `ai` and `n` name the paragraph for the narrator). Every producer of the old
  form stays as it is.
- **Linter and test story (D12)**: `scripts/aura-saga-lint.mjs` reports `windows.json: window <id> reads place:
  an enter window must not read what its trigger changes`, and the same for `phase` in a `phase` window. In
  `ui/3d/aura-saga/v1/probe/windows.json`, `begegnung` loses `place` from `reads` and `traum` becomes
  `"reads": ["meter:count"]`: its rule `nacht_faellt` raises `tide` in the turn that changes the phase, so
  `meter:tide` would miss as surely as `phase`. A suite check walks the test story and asserts that the hash of
  both windows at planning time equals the hash at the turn that plays them.

### 6.2 `net.js`

- `paths.api(name, query)`: `name` is one of `meta`, `ai/model`, `ai/window`, `ai/talk`, `ai/intent`, `narrate`;
  the result is `/api/desktop/aura-saga/<name>` without a version parameter; `query` may only be `{ locale }` for
  `meta`.
- `send(target, body, opts)`: `opts.method` is `POST` (default) or `PUT`; JSON body with `Content-Type:
  application/json`, `credentials: 'same-origin'`; `opts.timeoutMs`, `opts.maxChars`, `opts.signal` as `json`.
  Result `{ ok, value, status, error, code }`; on an HTTP error the body's `code` is read when it is JSON.
- `speech(target, body, opts)`: the same request; expects a status 200 with a `Content-Type` that starts with
  `audio/` and at most 8 MiB. Result `{ ok, value: ArrayBuffer, parts, cached, status, error, code }`; status 204
  gives `{ ok: true, value: null, parts: 0 }`.
- `fetch(` stays in this file only.

### 6.3 `ai-client.js`

`SG.aiClient.create(session)` returns:

| Member | Meaning |
|---|---|
| `refresh(locale)` | fetches `meta`; resolves to the state below; never rejects |
| `state()` | `{ ai: { available, reason, model, fallback }, narrator: { available, reason, local }, admin, readonly }`; before the first answer and after a failed fetch both are unavailable with the reason `offline`; while the breaker is open `ai` is unavailable with the reason `paused` |
| `unavailable(what, code)` | `what` is `ai` or `narrator`: marks it unavailable until the next `refresh`, with the reason of the code (table below) |
| `usable()` | `session.settings.ai`, `ai.available` and the breaker is closed |
| `reset()` | a new breaker, the cool-down timer cancelled (story start) |
| `window(pack, state, plan, locale)` | promise of `{ ok, value, code }`; `value` passed `SG.aiValidate.window` and carries `id` |
| `talk(pack, state, person, text, history, locale)` | promise of `{ ok, value, code }` through `SG.aiValidate.talk` |
| `intent(pack, text, commands, locale)` | `commands` is `[{ id, text }]`; only the texts are sent; promise of `{ ok, command }` where `command` is the id at the answered number or null, through `SG.aiValidate.intent` |
| `speak(pack, ref, part, locale)` | the `narrate` call for the narrator: `ref` is `{ key, vars }` or `{ ai, n }`; promise of `{ ok, value, parts, cached, code }` from `SG.net.speech` (`value` an `ArrayBuffer`, or null for nothing speakable). It works whether or not the AI is usable and does not touch the breaker |
| `models()` / `setModel(choice)` | `GET` / `PUT ai/model`; promises of `{ ok, value, code }` |
| `dispose()` | aborts everything |

- The digest of a request is `SG.state.digest(pack, state)` with `seen` cut to the `beat:` and `topic:` keys and
  to the newest 600 (2.2).
- Timeouts on the client, each a little longer than the server's deadline so that the server's code arrives:
  window 50 s, talk 14 s, intent 10 s, meta 8 s.
- A failure counts for the breaker when it is a network error, a timeout, `too_large`, `invalid`, `provider` or
  `busy`. `ai_off`, `no_model`, `budget` and `daily_limit` call `unavailable('ai', code)` and do not count.
  `withheld` counts for nothing. A success closes the count.
- The breaker opens after 3 failures in a row; while it is open `usable()` is false and the menu shows the reason
  `paused`. `SG.kit.clock.after(180000, …)` makes a new breaker.
- Codes and reasons: `ai_off` and `narrator_off` become `disabled`; `no_model`, `budget`, `daily_limit`,
  `not_configured` and `language` keep their name; anything else is `offline`. The menu shows
  `saga.ui.set.why.<reason>`.

### 6.4 `flow-ai.js`

`SG.flowAi.create(session, parts)`; `parts` gives `{ pack(), state(), locale(), mode() }`.

- `begin()`: `aiClient.reset()`, a new `SG.director.createCache()`, no outstanding requests.
- `idle()`: called when the step queue became idle. When the AI is usable and the mode is `explore` or `talk`:
  `SG.director.plan(pack, state, cache, locale, outstandingKeys)`; each planned entry starts `aiClient.window`.
  A valid answer is stored with `cache.put(key, value)` unless the request was cancelled.
- `take(windowId, instance, done, instant)`: computes the key of the state as it is now with
  `SG.director.inputsHash`. A cached value: `done(value)` at once, returns null. An outstanding request for
  exactly that key and `instant` false: returns a queue handle (`done()`, `onDone(fn)`, `finish()`) that calls
  `done(value)` when the answer arrives in time and `done(null)` after `WAIT_MS = 450` or on `finish()`.
  Otherwise, and always when `instant` is true, `done(null)` at once and null is returned. `done` is called
  exactly once, and **before** the handle reports that it is done, so the steps `done` pushes are in the queue
  when the queue moves on.
- An answer that arrives for an instance that was already taken is dropped, not cached.
- `viewSteps(view)`: the step list of an open window view, for both sources (6.6).
- `cancel()`: aborts outstanding requests (story end, dispose). `dispose()`.

### 6.5 `flow-input.js`

`SG.flowInput.create(session, parts)` takes `submit`, `noMatch`, `meta`, `candidates` and, with them, `uiLine` and
`variantKey` out of `flow-play.js`, unchanged in behaviour. It returns `{ submit(text), uiLine(base, params, vary),
cancel(), pending(), dispose() }`; `flow-play.js` calls `uiLine` through it wherever it still needs one.

`parts` is what the moved code reads from the play flow's closure, each as a function so that it is current:
`alive()`, `mode()`, `ctx()`, `pack()`, `state()`, `lang()`, `view()`, `offersById()`, `lastId()`, the widgets
`queue`, `log`, `logCore`, `input`, `actions`, `panels`, and the actions `runCommand(id, echo)`,
`chooseOption(optionId)`, `beginTurn(res, command, forced, lead)`, `sfx(id)`, `openMenu(page)`. The part that
writes the module may add a member it needs and records it in the build notes (section 14); it removes none.

New behaviour:

- **Free talk.** Mode `talk`, the sentence resolved to nothing (`kind: 'none'`, `why: 'parse'`), the AI is usable
  and the persona of the person has a topic or a talk bundle: the command echo is logged, the command line shows
  the busy mark (`input.busy(true)`), and `aiClient.talk` runs with the turns of this conversation (kept here, at
  most 8, each cut to 1280 characters, cleared when the talk ends or another person is addressed).
  - For a listed and enabled `topic`, call `parts.runCommand('topic:<id>', null)` without a second echo (D4).
    Keep the player's question with the rendered authored speaker lines in history. Skip a silent exchange.
  - Any other valid answer: `engine.applyTalk` runs with `bundle` and `end`, and the turn starts through
    `parts.beginTurn(res, null, false, lead)` where `lead` is the one step `{ s: 'say', wait: 'type', text: reply,
    speaker: person, cls: 'speech', ai: id, n: 0, words }`. `beginTurn` puts `lead` in front of the planned steps,
    so the reply is typed, skipped and read aloud like every other line, and the effects follow it.
  - `withheld` or `invalid`: the hand-written line `saga.ui.parse.talk` as in P2. A timeout, `provider`, `busy`,
    `too_large` or a network failure: `saga.ui.talk.pause` with the person's name (a varied line). A code that
    makes the AI unavailable: `saga.ui.parse.talk`.
- **Intent.** Mode `explore`, `kind: 'none'` with `why: 'parse'`, the AI usable: the busy mark, then
  `aiClient.intent` with the enabled commands as `{ id, text: SG.sentence.build(ctx, cmd) }` (the first 48). A
  command: `saga.ui.parse.meant` is logged with the sentence and `parts.runCommand(id, sentence)` runs. None, or
  a failure: the P2 lines.
- **One request at a time, and it never blocks.** `pending()` is true while a talk or intent request is out.
  `cancel()` aborts it, clears the busy mark and logs nothing. It is called by a new `submit`, by `runOffer`
  (a chip, a hotspot, a candidate) and by the `Escape` branch of `key()` in `flow-play.js` before they act, and
  by `pause` and `dispose`. An answer that arrives after a cancel is ignored.
- The input hint in talk mode is `input.hint_talk_free` while free talk is possible.

### 6.6 `flow-play.js`

- `windowStep(step, instant)` asks `flowAi.take(step.id, step.instance, done, instant)` and returns its handle;
  `exec('window')` returns that handle to the queue instead of null. `done(value)` opens the view with
  `SG.interlude.open(…, value)` and pushes `SG.flowAi.viewSteps(view)` and the `windowPage` step.
- `viewSteps(view)`: for a fallback view the `say` steps of P2 (one per line key). For an AI view first
  `{ s: 'stageImage', wait: 'none', image }` when the answer names one, then cue steps `{ s: 'cue', kind: 'grade',
  id }` and one `{ s: 'cue', kind: 'sprite', id: sheet }` per sprite, then one `say` step per paragraph in the
  text form of 6.1 with `n` counting from 0. A sprite's `clip` and `slot` are validated and carried in the view
  but have no effect yet: placing and animating a generated sprite belongs to P4.
- `exec('say')`: a step with `text` types `logCore.ai([text], speaker, cls)`, one with `key` as before. With
  `session.narrator.on()` and not instant, the returned handle is `session.narrator.wrap(handle, ref)` (7.2),
  `ref` being `{ ai, n }` for the text form and `{ key, vars }` for the key form.
- `beginTurn(res, command, forced, lead)`: the optional `lead` is a list of steps put in front of the planned ones.
- `chooseOption` echoes `label.text` or the text of `label.key`.
- `showEnding` calls `session.narrator.read(refs)` with the keys of the ending's lines in the order shown.
- The idle hook calls `flowAi.idle()`. `runOffer` and the `Escape` branch of `key()` call `flowInput.cancel()`
  first.
- `start` calls `flowAi.begin()` and `session.narrator.begin()`; `pause` stops the narrator and cancels a pending
  request; `dispose` disposes `flowAi` and `flowInput` and stops the narrator.
- The file has 699 lines today and a guard at 700. After this part it has at most 660: the input code, `uiLine`
  and the window step list leave it.

**`flow-queue.js`.** A handle that is finished from outside may push steps (the window step does). `skip` and
`flush` therefore hold `running` while they call `finish()`: in `skip`, `running = true` before the cancel and
finish and `running = false` before `next()`; in `flush`, the existing `running = true` moves up in front of the
cancel and finish. A push made inside `finish()` then only appends, and the queue goes on with the pushed steps
in order. The suite checks both: skip during the wait plays the fallback lines once and in order, and a flush
with a window step inside plays everything at once.

## 7. Client: narrator and audio

### 7.1 `audio.js` and `audio-voice.js`

- `audio.duck(on)`: while on, the targets of the `music` bus are multiplied by 0.355 (−9 dB) and of `ambience` by
  0.501 (−6 dB); time constant 0.08 s going down, 0.35 s coming back. `applyVolumes` includes the factor, so a
  volume change keeps the duck.
- The `voice` bus target is `BASE.voice * v * v` with `v = settings.voice`.
- `audio.voice = SG.audioVoice.create(audio)`: `play(arrayBuffer)` returns `{ done(), onDone(fn), stop() }`. It decodes
  with `audio.ctx().decodeAudioData`, refuses a clip longer than 120 s, plays through an `AudioBufferSourceNode`
  into `audio.bus('voice')`, calls `audio.duck(true)` when a clip starts and `audio.duck(false)` 500 ms after the
  last one ended. `speaking()`, `stop()`, `dispose()`. When the audio is not live (locked, muted, inactive) `play`
  returns a handle that is done at once.

### 7.2 `narrator.js`

`SG.narrator.create(session)` (made once by `flow.js`, kept as `session.narrator`; it reaches the calls through
`session.aiClient` and the clips through `session.audio.voice`):

| Member | Meaning |
|---|---|
| `begin()` | clears the clip cache and the failure count (story start) |
| `on()` | `session.settings.narrator`, the narrator is available and audio is live |
| `wrap(handle, ref)` | `ref` is `{ key, vars }` or `{ ai, n }`. Returns a handle that is done when the typing handle is done **and** the line was spoken, failed or was given up; `finish()` finishes the typing and stops this line's speech |
| `read(refs)` | speaks lines that are shown without typing (the ending page), one after the other; returns a handle; `stop()` ends it |
| `stop()` | stops speech and drops what is queued (flush, new command, menu, inactive window) |
| `dispose()` | |

There is no look-ahead across lines: within a line the next part is asked for while the current one plays, and
that is all. A line of a slow local voice may be given up; that is the price of never holding the story.

- A line is spoken part by part: part 0 is requested when the line starts typing; while part *i* plays, part *i+1*
  is requested. `X-Saga-Parts` ends the loop.
- If speech has not started 2500 ms after the typing ended, the line is given up; a clip that arrives later is
  kept in the clip cache but not played.
- Clip cache: at most 24 clips and 12 MiB, least recently used first out, keyed by story, locale, the key or id,
  the variables and the part.
- `vars` for a key: the meters, records and learned words of the state at the time the line is typed, limited to
  the markers that occur in the text.
- `daily_limit`, `narrator_off`, `language`, `not_configured`: `session.aiClient.unavailable('narrator', code)`,
  so the narrator is off with that reason until the next `refresh`. `unknown_text` (a generated text the server
  no longer holds): that line stays silent and nothing counts. `busy`: one retry after 500 ms. Three failed lines in a row: off until the next story
  start. The game never waits longer than the 2500 ms above.

## 8. Client: settings, menu, model page, text

- **Settings page** (`ui-menu.js`). `VOLUMES` of `prefs.js` gains `voice`, so the volume loop draws the row
  **Narrator volume** by itself. Three rows follow the volumes: **AI storyteller** (`ai`, on or off), **Narrator
  voice** (`narrator`, on or off), **AI model** (the model name, or `set.model_main` when the main model answers;
  Enter opens the model page).
- `settingRow(host, key, label, valueText, change, opts)` gains `opts`: `why` (a text) draws the row disabled:
  `aria-disabled="true"`, the class `sg-set-row--off`, both buttons disabled, a line `sg-set-why` below the
  label, and `change` is never called; `enter: true` draws a row without the two buttons that acts on Enter and
  on a click. The `ai` row is disabled with `saga.ui.set.why.<reason>` while `state().ai.available` is false, the
  `narrator` row while `state().narrator.available` is false. The model row is never disabled; with
  `ai.fallback` it shows `saga.ui.model.fallback` as its line.
- **Model page.** `TITLES.model = 'menu.model'`, built by `modelPage()`. It shows the model name from `state()`
  at once. For an administrator it then asks `cb.models()`; when the list arrives and the page is still the open
  one, the page is built again with the entry "AuraGo's main model" and one entry per provider and model, the
  current one marked. Enter calls `cb.setModel(choice)`; when it settles, the message line shows
  `model.saved` or `model.failed`, `cb.refresh()` runs and the page is built again (`keepMsg`). In read-only mode
  the entries are disabled and the page shows `model.readonly`; without administrator rights no list is asked
  for and the page shows `model.admin`.
- **Handlers** added to `menuHandlers()` in `flow.js`: `ai()` returns `session.aiClient.state()`, `models()`,
  `setModel(choice)` and `refresh()` return the promises of `session.aiClient`. Changing `ai` or `narrator`
  goes through the existing `setSetting`; switching the narrator off stops it.
- `flow.js` calls `session.aiClient.refresh(locale)` at boot and at every story start, and again when the menu
  opens; the settings page is built again when that answer arrives while it is open.
- **Log** (`ui-log.js`). An `ai` entry is shown like a text entry: the class is `cls` when it is one of
  `CLASSES`, else `speech` with a speaker and `line` without; the speaker's name stands in front; each string of
  `p` is plain text, set with `textContent`, and no marker in it is interpreted.
- **Busy mark** (`ui-input.js`). `input.busy(on)` sets or removes `data-sg-busy` and `aria-busy` on the command
  line and announces `saga.ui.input.pending` once when it goes on. The existing `input.pending(text)` (the ghost
  of a half-built sentence) keeps its meaning. The mark is a quill glyph drawn in CSS; reduced motion shows it
  still.

New keys, written into the hand-ordered sources `assets/aura-saga/i18n/<16 locales>.json` and from there
generated into `ui/lang/aura-saga/` by `scripts/aura-saga-i18n.mjs` (English shown; `(W)` marks in-world lines a
story may override). The 16 locale texts are prepared in `ui-keys.json` beside this contract:

| Key | English |
|---|---|
| `saga.ui.set.voice` | Narrator volume |
| `saga.ui.set.ai` | AI storyteller |
| `saga.ui.set.narrator` | Narrator voice |
| `saga.ui.set.model` | AI model |
| `saga.ui.set.model_main` | AuraGo's main model |
| `saga.ui.set.why.disabled` | Switched off in AuraGo's settings. |
| `saga.ui.set.why.no_model` | No language model is set up. |
| `saga.ui.set.why.budget` | The AI budget is used up. |
| `saga.ui.set.why.daily_limit` | Used up for today. |
| `saga.ui.set.why.offline` | The server did not answer. |
| `saga.ui.set.why.paused` | The AI did not answer. It rests for a few minutes. |
| `saga.ui.set.why.not_configured` | No voice is set up in AuraGo. |
| `saga.ui.set.why.language` | The voice does not speak this language. |
| `saga.ui.menu.model` | AI model |
| `saga.ui.model.saved` | The model is set. |
| `saga.ui.model.failed` | The model could not be set. |
| `saga.ui.model.admin` | Only an administrator can change the model. |
| `saga.ui.model.readonly` | The desktop is read-only. The model cannot be changed. |
| `saga.ui.model.fallback` | The chosen model is not available. The main model answers. |
| `saga.ui.input.hint_talk_free` | Say anything, or say goodbye. |
| `saga.ui.input.pending` | A moment. |
| `saga.ui.talk.pause` (W) | {name} says nothing for a while. |
| `saga.ui.talk.pause_2` (W) | {name} looks at you and stays silent. |
| `saga.ui.parse.meant` | You mean: {command} |
| `saga.ui.help.4` | With the AI storyteller on, some people answer free speech, and more sentences are understood. |

## 9. Tests (lean)

- **Go, `internal/config`:** section 1.
- **Go, `internal/aurasaga`:** digest (strict decode, caps, unknown ids dropped), gating, the three golden prompts
  (a locked fact is absent, an unlocked one present), validation (one accepted and one refused case per rule
  group), speech text (each marker, unknown key), chunks, cache (hit touches, eviction order, cap 0), usage (day
  change, fail closed), text store (expiry, cap).
- **Go, `internal/server` (`aura_saga_handlers_test.go`, fake model and fake voice):** no session is 401; a token
  without `desktop:write` is refused; read-only mode lets `ai/window` through and refuses `PUT ai/model`; body cap
  413; unknown field 400; `ai_off`; `budget`; `daily_limit`; a prompt the scan refuses is `withheld` and gives the
  call back; a valid window answer passes; an answer with an id outside the whitelist is `invalid`; a saved
  provider that is gone answers through the main route and `meta` says `fallback`; talk and intent happy paths
  (the intent prompt holds no command id). With the narrator (part S5): the id of a window answer speaks through
  `narrate`; `narrate` with an unknown key is 404, with free text in an unknown field 400, a second identical
  request does not call the voice; a cloud voice over the daily characters is `daily_limit`; `language`, and an
  English story with `tts.language: de` and sanoTTS is spoken with the English voice; `GET` and `PUT ai/model`
  including a non-administrator.
- **Node, new suites in `npm run test:aura-saga`:** `test-aura-saga-ai.mjs` (ai-client states, reasons and
  breaker with the fake clock; flow-ai: a fresh answer plays, a changed read drops it, an outstanding request
  falls back after 450 ms, skip during the wait and a flush across a window step keep the order; the walk of
  D12 through the test story hits both windows; free talk: reply as a step in front of the effects, topic
  hand-over, bundle once, end, the pause line after a timeout, cancel by a chip; intent: command and none) and
  `test-aura-saga-voice.mjs` (duck factors and timing, one clip at a time, wrap handle, give-up after 2500 ms,
  `read` for the ending, unavailable reasons). Added inside existing suites: `engine.applyTalk`, the `ai` log
  entry through save and load, the AI view of `interlude`, the new settings, `net.send` and `net.speech`, the
  menu rows and the model page, the linter rule.
- **Fake browser (`scripts/aura-saga-dom-kit.mjs`):** `decodeAudioData` and buffer sources on the fake audio
  context, `arrayBuffer()` and response headers on the fake fetch.
- **Go guards:** the seam list gains nothing (speech uses the existing audio context and `net.js`); the new modules
  are covered by the existing module, DOM and class-prefix tests.
- **Browser smoke (`TestDesktopAuraSagaBrowser`):** fixture handlers for the six routes (a fixed window answer, a
  talk reply, an intent, a short WAV). It plays the first window with the generated text, speaks one free sentence
  to the ferryman, types a sentence only the intent call understands, switches the narrator on and sees one clip
  played, and opens the model page.

## 10. Implementation parts

Two tracks. Track S touches `internal/**` and `config_template.yaml`; track C touches `ui/**`, `scripts/**`,
`assets/**` and `package.json`. Within a track the parts run in the order given; a part never writes a file of
a part that runs at the same time.

| Part | After | Content |
|---|---|---|
| C0 | | The five module stubs, manifest rows, loader list (four paths per line), kit counts; the linter rule of D12 and the test story's `reads`; the 25 interface keys merged into the 16 locale sources and generated |
| S1 | | Config: struct, defaults, normalise, the three call sites, the two provider reference lists, save function, template, tests |
| S2 | C0, S1 | `internal/aurasaga`: story view, digest, gating, prompts with golden files, validation, `ResolveText` (`text.go`) |
| S3 | | `internal/aurasaga`: speech chunks (`speech.go`), cache, usage, text store (none of them needs the story view) |
| S4 | S2, S3 | Server: router, `meta`, the route function, the model route, the model call chain, the three AI handlers, tests |
| S5 | S4 | `tools.TTSCacheKey`; server: `narrate` handler, voice table, tests |
| C1 | C0 | Core: `engine.applyTalk`, `state`, `interlude`, `log-core`, `prefs`; suites |
| C2 | C0 | `ai-validate.intent`, `net.send` and `net.speech`, fake browser additions for requests, `ai-client`; suite |
| C3 | C2 | `audio.duck`, `audio-voice`, `narrator`, fake browser additions for audio; suite |
| C4 | C1, C3 | `flow-queue` (skip and flush), `flow-input` (moved code first, then free talk and intent), `flow-ai`, the hooks in `flow-play`, the `ai` entry in `ui-log`, `input.busy` in `ui-input`, and in `flow.js` the owners, the `ai.json` loading, the menu handlers and the refresh calls; suite |
| C5 | C1, C2 | `ui-menu`: the rows and the model page; styles for both and for the busy mark; suite |
| C6 | S1 | The block on the config page (1.1): `ui/cfg/virtual_desktop.js`, 17 keys in 16 languages, `ui/lang/meta.json`, test |
| X1 | all | Browser smoke with fixture routes, guides (`AGENTS.md` files), the design document's amendments (section 13), manuals |

`flow.js` and `flow-play.js` are written by C4 only; C5 writes `ui-menu.js` and the style sheet and can run
beside C3 and C4. S2 waits for C0 because its golden prompts read the test story's files.

## 11. Security rules (binding for every part)

1. No endpoint relays a prompt. A request names ids and carries the player's sentence; every other word of a
   prompt comes from files the server ships.
2. Free text that reaches a prompt (the player's sentence, the turns, the chronicle, command sentences) passes
   `CleanFreeText`, stands inside its own block made by `security.IsolateExternalData`, and both prompt texts
   pass `security.GateScanComposedPrompt` before a call.
3. The model's answer is data: strict JSON, validated against whitelists on the server and again in the client,
   shown with `textContent` only. An effect is always a bundle the pack declares.
4. Nothing from a request forms a file path except the story id and the locale, both matched against fixed
   patterns. Cache files are named by a hash.
5. Every list, string and number of a request has a cap; every body has a byte cap; every call a deadline.
6. Cost is bounded by the daily counters, the prompt ceiling, the output token limits and the slots; the budget
   tracker adds its own refusal when its enforcement is on.
7. The narrator speaks only text the server holds. A shipped text key is a closed set. A generated answer is not:
   a player can steer what the model writes, within the validation of 2.5. What bounds that path is the daily
   call counter (new text costs a call), the daily characters for a cloud voice and the narrator slots.
8. Errors and info logs carry codes, never prompts, answers, the player's words or provider messages.
9. Client rules of P2 stay: no `innerHTML`, no `eval`, `fetch(` only in `net.js`, browser globals only in `kit.js`,
   `AudioContext` only in `audio.js`, no external URL.
10. A locked secret never reaches a prompt. The gate reads the client's digest, so a manipulated client can unlock
    a secret of its own game; that is accepted (it spoils only that player).

## 12. Open points and risks

1. The server's language loader merges every `ui/lang/**/<locale>.json` into one table per language
   (`internal/i18n/i18n.go`), so story text also sits in that table. With five stories that is about 2 MB more per
   locale in memory. P3 does not depend on it and reads its own files; the place of story text should be decided
   before P5.
2. Bundle ids are the only hint the model gets about a bundle's meaning. If that proves too thin in the slice
   (P5), `ai.json` gains a description per bundle.
3. Phonon and sanoTTS synthesise on the CPU, one clip at a time; a paragraph can take several seconds. The
   narrator gives a line up after 2.5 s of silence rather than hold the story.
4. The quality of interludes and replies is not measurable in tests; a live check against a real model belongs to
   the acceptance of this phase on the test server.
5. Every change of a value in a window's `reads` asks for a new interlude (the planner of P1). A window that
   reads a meter which moves every turn spends a call per turn while it is near. Authors keep `reads` short; the
   daily counter is the bound. Whether the planner should wait for a quiet turn is a question for the slice (P5).
6. The fence escapes the player's text as HTML (an apostrophe becomes `&#39;`). Models read that without trouble,
   but it is one more thing to look at in the live check.

## 13. Changes after the contract reviews

Two reviews read draft 1: a security review (no critical finding) and an architecture review (2 critical, 10
important, 13 minor). What they changed:

- **Prefetch could never hit (critical).** The cache key hashed `place` and `phase`, which the trigger itself
  changes. Now D12: a linter rule, the test story's `reads` corrected, the prompt names where and when the scene
  plays, and a suite check walks the story to a hit.
- **The window wait could run two pumps (critical).** Finishing a handle from `skip` or `flush` pushed steps
  while the queue thought it was idle. Now `flow-queue.js` holds `running` across `finish()`, and `take` never
  returns a handle when the step is instant.
- **Language of the voice.** `tts.language` overrode the story's language for the two built-in voices. Now D13.
- **Cache key of narration.** It is built from AuraGo's own speech cache key (new exported
  `tools.TTSCacheKey`), which already resolves Phonon's hand-over to sanoTTS before synthesis.
- **Route.** One function decides the model route; a saved provider that is gone falls back to the main model
  instead of failing.
- **Intent.** Numbered sentences only; no command id travels to the server or into the prompt.
- **Requests.** `seen` is reduced on the client to the keys the gate reads; body caps follow from the field
  caps; a history turn may be as long as a reply.
- **Fence.** `security.IsolateExternalData` instead of a hand-made tag; free text needs no tag check.
- **Client structure.** The `parts` of `flow-input`, its cancel hooks, the reply as a queue step, the step list
  of an AI view in `flow-ai`, owners on `session`, the menu row and model page interface, the `ai` entry in the
  log, a busy mark with its own name. `ai.json` is fetched beside the pack and may fail alone.
- **Sprites.** A generated sprite is shown through the existing sprite cue; `clip` and `slot` wait for P4.
- **Smaller ones.** Story id pattern as `isId`; text fallback key by key as on the client; a missing usage file
  counts from zero and a broken one blocks the day; no name search in generated text; no look-ahead across
  lines; token limits and the talk deadline (D14); timeouts of the client above the server's deadlines.
- **Config (own check).** The config page block, three validation call sites, two provider reference lists
  (D1, section 1).
- **Order of work.** The module stubs and the test story's correction come first (C0); the narrator test moved
  to S5.

**Amendments to the design document** (`docs/superpowers/specs/2026-12-04-aura-saga-design.md`), written by X1:
section 8's table gets the limits of D14 and the body caps of section 3; the circuit breaker re-arms after 3
minutes (D6); the waiting mark sits on the command line; the config keys have a block on the Virtual Desktop
page (D1); the narrator reads in the story's language whatever `tts.language` says (D13); `reads` must not name
what the trigger changes (D12).

---

## 14. Build notes (these win over sections 0 to 13)

A finished part sometimes had to settle a detail the contract left open or got wrong. This section lists those details in the order the parts were built. Read the code in the task files for anything not listed.

### Part S1: config

- Exported in package `config`: `AuraSagaConfig`, `AuraSagaAIConfig`, `AuraSagaNarratorConfig`,
  `NormalizeAuraSagaConfig(c *AuraSagaConfig) error`, `SaveAuraSagaAIModel(path, provider, model string) error`.
  The default and range constants are unexported (`auraSagaDefaultMaxCallsPerDay` and so on).
- `Config.AuraSaga` is in the JSON of `GET /api/config` under `aura_saga`. A handler reads
  `cfg.AuraSaga.AI.Enabled`, `.Provider`, `.Model`, `.MaxCallsPerDay` and `cfg.AuraSaga.Narrator.Enabled`,
  `.CacheMB`, `.MaxDailyCloudChars` from the config snapshot.
- Ranges: provider and model trimmed, at most 200 runes, no control character; `max_calls_per_day` 0 to 100000;
  `cache_mb` 0 to 5000; `max_daily_cloud_chars` 0 to 5000000. Error texts name the key, for example
  `aura_saga: ai.max_calls_per_day must be 0–100000`.
- The provider reference kind is `aura_saga_ai`. No registry needs a label for it. The only non-Go places that
  mention the neighbour `storymaker.agent.provider` are `ui/lang/meta.json` and `ui/cfg/virtual_desktop.js`
  (part C6).
- Tests: `internal/config/aura_saga_test.go` (5), `internal/server/aura_saga_config_test.go` (2).

### Part C0: scaffold

- The five modules exist as stubs with an empty namespace (`SG.audioVoice`, `SG.aiClient`, `SG.narrator`,
  `SG.flowInput`, `SG.flowAi`) and are registered. A part fills its own file by replacing the `= {}` line.
- Final order of the changed stretch of `assets/aura-saga/modules.json` (56 rows: 25 core, 31 dom): `…, save,
  ai-client, art, stage-paint, stage-grade, stage-fx, stage-sprites, stage, audio-synth, audio-music,
  audio-ambience, audio-voice, audio, narrator, ui-log, ui-input, ui-actions, ui-hud, ui-panels, ui-page,
  ui-shelf, ui-menu, flow-queue, flow-input, flow-ai, flow-play, flow, app`. The loader list in
  `ui/js/desktop/core/module-loader.js` matches it (four paths per line, 1058 lines).
- `scripts/test-aura-saga-ai.mjs` and `scripts/test-aura-saga-voice.mjs` exist with one check each and stand at
  the end of the `test:aura-saga` chain. Parts add their checks there.
- The test story's `windows.json` is hand-written: `begegnung` reads `meter:helfer`, `meter:watches`,
  `slot:tasche`, `phase`; `traum` reads `meter:count`. The linter refuses `place` in an `enter` window and `phase`
  in a `phase` window.
- The 25 interface keys of contract section 8 are in all 16 locale sources (`assets/aura-saga/i18n/`) and
  generated into `ui/lang/aura-saga/` (249 keys per locale). No part adds text.
- The chain printed 299 `PASS` lines after this part.

### Part C6: config page block

- `vdCfgAuraSaga()` in `ui/cfg/virtual_desktop.js`, called after `vdCfgStorymaker()`: title and help line, two
  toggles, then provider select, model, calls per day, cache and cloud characters.
- The page's save path is generic (`_srvSyncFormState` in `ui/cfg/server.js` collects every `data-path`): the PUT
  carries `aura_saga: { ai: { enabled, provider, model, max_calls_per_day }, narrator: { enabled, cache_mb,
  max_daily_cloud_chars } }` with booleans, strings and JSON numbers.
- Tests: `TestConfigAuraSagaBlockIsWired`, `TestConfigAuraSagaTranslations` in `ui/config_aura_saga_test.go`. The
  parity test over the config language files is `TestConfigI18nParityAcrossLanguages`.
- The plain pattern `ConfigStorymaker` also matches a browser test; run
  `(?i)(ConfigAuraSaga|ConfigStorymaker(BlockIsWired|Translations)|TestConfigI18n)`.

### Part S3: `internal/aurasaga`: chunks, cache, usage, text store

Exported, exactly as written:

```go
func SpeechChunks(text string, limit int) []string
type Cache struct{ /* unexported */ }
func NewCache(dir string, capBytes int64) *Cache
func (c *Cache) Get(key string) ([]byte, string, bool)
func (c *Cache) Put(key, ext string, data []byte) error
func CacheKey(parts ...string) string
const UsageCalls = "calls"
const UsageChars = "chars"
type Usage struct{ /* unexported */ }
func NewUsage(path string, now func() time.Time) *Usage
func (u *Usage) Reserve(kind string, n, max int) bool
func (u *Usage) Release(kind string, n int)
func (u *Usage) Left(kind string, max int) int
type TextStore struct{ /* unexported */ }
func NewTextStore(now func() time.Time) *TextStore
func (s *TextStore) Put(story, locale string, paragraphs []string) string
func (s *TextStore) Get(id string) (story, locale string, paragraphs []string, ok bool)
```

- `SpeechChunks`: `。！？` end a sentence without a following space; `.!?…` need a space or the end; a run of end
  marks counts as one end; joined sentences are separated by one space; a limit below 1 returns the trimmed
  text as one chunk.
- `Cache.Put` returns an error for a key that is not 64 lowercase hex characters or an extension outside `mp3`,
  `wav`, `ogg`, `flac` (pass the extension **without** a dot). An entry over 8 MiB or over the cap, and every
  entry with cap 0, returns nil and stores nothing. `Get` with an invalid key is a miss.
- `Usage`: the file is `{"date":"2026-12-05","calls":12,"chars":3400}`, on a blocked day with `"blocked":true`.
  `Reserve` with `n == 0` returns true; `max <= 0` reserves nothing; a write error or a read error other than
  "not found" makes `Reserve` false and `Left` 0; `Left` is 0 on a blocked day. A nil clock means `time.Now`.
- `TextStore.Put` returns `""` only when `crypto/rand` fails; `Get` returns copies.
- Unexported names taken in the package: `chunkSentences`, `chunkCut`, `chunkIsStop`, `chunkIsCJKStop`,
  `cacheEntry`, `cacheMaxEntryBytes`, `cacheValidKey`, `cacheValidExt`, `usageFile`, `usageCounter`,
  `usageValidDate`, `textEntry`, `textStoreMaxEntries`, `textStoreMaxAge`.

### Part S2: `internal/aurasaga`: story view, digest, gate, prompts, validation, text

Exported, exactly as written:

```go
// story.go
var ErrUnknownStory error
func ValidLocale(locale string) bool
type Loader struct{ /* unexported */ }
func NewLoader(ui fs.FS) *Loader
func (l *Loader) Story(id string) (*Story, error)
func (l *Loader) Text(id, locale string) (*Table, error) // an invalid locale is an error
type Table struct{ /* unexported */ }
func (t *Table) Get(key string) (string, bool) // nil-safe
func (s *Story) Name(t *Table, kind, id string) string
// Story fields: ID, V, SourceLocale, Meters, Items, Sets, Slots, Records, Grades, Chapters, Places, Sprites,
// Beats, Topics, People, Windows, AI. Window fields: ID, Trigger, At, WhenPhase, Instances, Cast, Images,
// Sprites, Bundles, MaxWords. Other types: Chapter, Person, Fact, Fragment, Persona, AIWindow, AIPack.

// digest.go, gate.go
var ErrWithheld, ErrBadText, ErrBadDigest error
type Digest struct {
    Place, Chapter, Phase string
    Meters                map[string]int
    Flags, Items          []string
    Sets, Slots           map[string][]string
    Records               map[string]string
    Seen, Chronicle       []string
}
func ParseDigest(raw json.RawMessage, s *Story) (*Digest, error)
func CleanFreeText(s string, max int) (string, error)
func (d *Digest) Prose(s *Story, t *Table) string
func (d *Digest) Carries(item string) bool
func Unlocked(by string, d *Digest) bool
func UnlockedFacts(facts []Fact, d *Digest) []string
func Fragments(frags map[string]Fragment, d *Digest) []string

// prompt.go
const MaxPromptChars = 24000
var ErrPromptTooLarge, ErrUnknownRef error
type Prompt struct {
    System, User string
    Schema       map[string]any
    MaxTokens    int
    Temperature  float32
}
type Turn struct{ Who, Text string } // Who is "you" or "them"
func WindowPrompt(s *Story, t *Table, locale, window string, instance int, d *Digest) (Prompt, error)
func TalkPrompt(s *Story, t *Table, locale, person, text string, history []Turn, d *Digest) (Prompt, error)
func IntentPrompt(locale, text string, sentences []string) (Prompt, error)

// validate.go
var ErrInvalidAnswer error
type SpriteCue struct {
    Sheet string `json:"sheet"`
    Clip  string `json:"clip,omitempty"`
    Slot  any    `json:"slot,omitempty"` // int 0..9 or an id string
}
type Option struct {
    Label  string `json:"label"`
    Bundle string `json:"bundle,omitempty"`
}
type WindowAnswer struct { ID string; Paragraphs []string; Image string; Sprites []SpriteCue; Grade string; Options []Option; Fact string }
type TalkAnswer struct { ID string; Reply, Mood, Topic, Bundle string; End bool }
func CheckWindow(s *Story, t *Table, window, locale string, raw []byte) (*WindowAnswer, error)
func CheckTalk(s *Story, person, locale string, raw []byte) (*TalkAnswer, error)
func CheckIntent(raw []byte, n int) (int, error)
func WordCount(text string) int

// text.go
var ErrUnknownKey, ErrBadVars error
type Vars struct {
    Meters  map[string]int
    Records map[string]string
    Known   []string
}
func ResolveText(s *Story, t *Table, key string, v Vars) (string, error)
```

- **Two errors from `CleanFreeText`.** `ErrBadText`: empty, too long or more than one line (a bad request).
  `ErrWithheld`: a control or format character, or one of `{ } [[ ]]` (code `withheld`).
- The prompt functions clean and fence the free text themselves: the sentence (300 characters), history turns
  (1280, the last 8 are kept), command sentences (120 characters, 1 to 48). A handler passes the raw strings.
  Chronicle lines are cleaned in `ParseDigest`.
- `ErrUnknownRef`: unknown window or person, a person without a persona, an instance outside 1 to
  `Instances`, an unknown locale, a nil digest, an empty or over-long command list. `CheckWindow` and
  `CheckTalk` return it too for an unknown window or person.
- `ParseDigest` wants a non-empty raw digest; its errors wrap `ErrBadDigest`. It drops unknown ids and seen keys
  of other kinds or of unknown beats and topics.
- `Prompt.Schema` is the bare strict schema object (ids as enums that include null, optional values as
  `["string","null"]`). The handler wraps it in the provider's `json_schema` envelope.
- The answer structs carry an `ID` field (`json:"id,omitempty"`); the handler sets it and marshals the struct.
  The JSON names are `id, paragraphs, image, sprites, grade, options, fact` and `id, reply, mood, topic, bundle,
  end`; optional ones are left out when empty.
- Validation treats an empty string as absent for `image`, `grade`, `bundle`, `topic`, `mood`, `clip` and
  `fact`. `ErrInvalidAnswer` messages name the rule and the position, never the model's text.
- `ResolveText`: a bad key or a key that is not in the table gives `ErrUnknownKey`; malformed or over-cap `Vars`
  (an unlisted record variant counts as malformed) give `ErrBadVars`; a text that resolves to nothing returns
  `""` and nil (the handler answers 204).
- Pack files other than `story.json` may be missing and count as empty, `ai.json` too.
- Tests build the loader with `NewLoader(os.DirFS("../../ui"))`; the three golden prompts are in
  `internal/aurasaga/testdata/` and are rewritten with `go test ./internal/aurasaga -run "(?i)(Golden)" -update`.
- 31 tests in the package after S2 and S3.
- Not checked against a real provider: the schemas use enums that include null and `type` arrays; a provider
  that refuses them under strict `json_schema` shows up as code `provider` (acceptance on a test server).
- Unexported names taken: `readCapped`, `sortedKeys`, `contains`, `uniqueSorted`, `isJSSpace`, `isLineBreak`,
  `isControl`, `hasMarker`, `fence`, `bullets`, `idList`, `optional`, `enumOrNull`, `strictObject`,
  `stringsToAny`, `scriptOK`, `hygiene`, `languageNames`, `locales`, `talkMoods`, `decodeObject`, `given`,
  `optText`, and everything that starts with `digest`, `vars`, `text`, `prompt`, `story`, `loader`.

### Part C1: core: `engine.applyTalk`, `state`, `interlude`, `log-core`, `prefs`

- **AI view.** `SG.interlude.open(pack, state, windowId, instance, ai)` with an `ai` value that has a non-empty
  `paragraphs` array returns
  `{ window, instance, source: 'ai', fallback: null, aiId: ai.id, lines: [{ text, n }], options: [{ id: 'o1'|'o2',
  label: { text }, bundle: string|null }], fact: string|null, image: string|null, sprites: [{ sheet, clip?,
  slot? }], grade: string|null, continueOnly: options.length === 0 }` (`n` counts from 0). With `ai` null, or
  without paragraphs, the fallback view of phase 2 comes back, so a caller never gets an empty AI view.
- `SG.interlude.choice(view, id)` returns `{ bundle, fallback: view.fallback, fact: view.fact }`: for an AI view
  the fallback is null and the fact is the window's fact; for a fallback view the fact is null.
  `names` reads `label.text` when it is a string, else `label.key`. `commands` is unchanged (`choose:o1`,
  `choose:o2`).
- **`ai` log entry:** `{ k: 'ai', p: [string], sp?, cls? }`, built by `SG.logCore.ai(paragraphs, speaker, cls)`:
  non-strings and empty lines dropped, each line through `plainLine(…, 900)`, at most 4. `cleanEntry` drops the
  whole entry when `p` is not an array of 1 to 4 strings, when `sp` is not a person of the pack or when `cls` is
  not a known class. It survives `forSave`, the save envelope and `clean`.
- **`SG.engine.applyTalk(pack, state, result)`** returns `{ state, events }`:
  - A bundle the persona has (`pack.ai.persons[people[person].ai].talkBundles`) whose key
    `talk:<person>.<bundle>` is not in `seen`: the key is set and the events of its effects are added.
  - `end === true`: `state.talk = null` and the event `{ t: 'talk', person, on: false }`, after the bundle's
    events.
  - Then `SG.triggers.run(…, { kind: 'option' })` adds its events (a window, an ending, a beat). `turns` does not
    change. The input state is never mutated.
  - A result with neither returns the same state object and `events: []` (test `res.state === state`).
  - Refusal `{ state, events: [{ t: 'refuse', why: 'unknown', key: 'saga.ui.refuse.unknown' }] }` when
    `state.talk` is null, the person has no persona, or the run has ended.
- `state.normalise` keeps a seen key `talk:<person>.<bundle>` only when the person's persona has that bundle.
- **Prefs:** `SETTINGS` is `{ music: 0.6, ambience: 0.7, sfx: 0.8, voice: 0.8, muted: false, textSpeed: 'normal',
  motion: 'system', ai: true, narrator: false }`; `voice` in steps of 0.05, `ai` and `narrator` real booleans.
  `audio.js` (`VOLUME_KEYS`) and `ui-menu.js` (`VOLUMES`) still list three volumes: parts C3 and C5 add `voice`
  there.
- The chain printed 305 `PASS` lines after this part (before the checks of part C2).

### Part C2: `ai-validate.intent`, `net.send` / `net.speech`, fake fetch, `ai-client`

**`SG.net`**

- `SG.net.paths.api(name, query)`: `name` is one of `meta`, `ai/model`, `ai/window`, `ai/talk`, `ai/intent`,
  `narrate`; returns `/api/desktop/aura-saga/<name>`. Only `meta` takes a query, `{ locale }` with one of the 16
  shipped codes. Anything else returns `''`.
- `SG.net.send(target, body, { method, timeoutMs, maxChars, signal })` resolves to
  `{ ok, value, status, error, code }`. `error` is `''`, `'http'`, `'json'`, `'size'`, `'timeout'`, `'abort'`,
  `'network'` or `'path'`. `code` is the `code` of a JSON error body when it matches `^[a-z_]{1,40}$`, else `''`
  (never undefined). A 204 gives `{ ok: true, value: null }`. `method: 'GET'` sends no body (needed for
  `meta?locale=…` and `ai/model`); the default is POST. A target that is not one of the six API paths gives
  `error: 'path'` without a request. Default timeout 8000 ms, `maxChars` 1048576.
- `SG.net.speech(target, body, opts)` resolves to
  `{ ok, value (ArrayBuffer or null), parts, cached, status, error, code }`. A 200 needs a `Content-Type` that
  starts with `audio/` (else `error: 'type'`); more than 8 MiB gives `error: 'size'`. `parts` is the header
  `X-Saga-Parts` (integer 1 to 64, else 0), `cached` is `X-Saga-Cached === '1'`. A 204 gives
  `{ ok: true, value: null, parts: 0, cached: false }`. Never GET.

**`SG.aiClient.create(session)`** reads `session.settings.ai` at call time and `session.signal`; nothing else
of the session. It uses `SG.director.createBreaker`, `SG.state.digest`, `SG.aiValidate`, `SG.net`,
`SG.kit.clock.after`.

- `refresh(locale)` resolves to `state()`; `GET meta?locale=…`, 8 s, never rejects; a failed fetch makes both
  sides `offline`; a newer refresh wins over an older one.
- `state()` returns `{ ai: { available, reason, model, fallback }, narrator: { available, reason, local }, admin,
  readonly }`. While the breaker is open: `ai.available` false and `ai.reason` `'paused'`.
- `unavailable(what, code)`: `what` is `'ai'` or `'narrator'`; reason from the code (`ai_off`, `narrator_off` →
  `disabled`; `no_model`, `budget`, `daily_limit`, `not_configured`, `language` keep their name; anything else
  `offline`).
- `usable()`: not disposed, `session.settings.ai` truthy, `ai.available`, breaker closed. `reset()` makes a new
  breaker.
- `window(pack, state, plan, locale)` resolves to `{ ok, value, code }`; `value` is the validated window value
  plus `id`. Body `{ story, v, locale, window: plan.window, instance: plan.instance, digest }`; the digest is
  `SG.state.digest(pack, state)` with `seen` reduced to `beat:` and `topic:` keys, the newest 600. Timeout 50 s.
- `talk(pack, state, person, text, history, locale)` resolves to `{ ok, value, code }`; `value` is the validated
  talk value (`reply`, `mood`, `topic`, `bundle`, `end`) plus `id`. The text is made one line and cut to 300
  characters; an empty text gives `code: 'invalid_request'` without a request. `history` is a list of
  `{ who: 'you'|'them', text }`; the last 8, each cut to 1280 characters. Timeout 14 s.
- `intent(pack, text, commands, locale)` resolves to `{ ok, command, code }`. `commands` is a list of
  `{ id, text }`; only the sentences travel (one line, 120 characters, at most 48, empty ones skipped);
  `command` is the id at the answered number, or null for 0. Timeout 10 s.
- `speak(pack, ref, part, locale)` resolves to `{ ok, value, parts, cached, code }`. `ref` is
  `{ key, vars? }` (vars: `meters`, `records`, `known`) or `{ ai, n }`; `part` is an integer 0 to 63. It ignores
  `usable()` and never touches the breaker or the narrator's availability: the narrator calls
  `unavailable('narrator', code)` itself. Failure codes: the server's code, or `network`, `timeout`, `abort`,
  `invalid`, `invalid_request` (a bad `ref`, no request). Timeout 50 s.
- `models()` (`GET ai/model`) and `setModel({ provider, model })` (`PUT ai/model`) resolve to
  `{ ok, value, code }`; 8 s; they touch neither breaker nor availability.
- `dispose()` aborts every pending call and the cool-down timer; an aborted `session.signal` does the same.
- **Breaker.** With `usable()` false, `window`, `talk` and `intent` send nothing and resolve
  `{ ok: false, code: 'unavailable' }`. Counted: `network`, `timeout`, `too_large`, `invalid`, `provider`, `busy`,
  a 5xx without a code, a 200 the validator refuses. Three in a row open the breaker for 180 000 ms. `ai_off`,
  `no_model`, `budget`, `daily_limit` make the AI unavailable and are not counted. `withheld` and `abort` do
  nothing.

**Fake fetch** (`scripts/aura-saga-dom-kit.mjs`, described in its header comment): every entry of `env.fetches`
also has `method`, `headers` (lower-case names), `body` (raw string) and `json`; `env.requests(pathWithoutQuery)`
filters them. A route spec may be `{ status, code: 'budget' }` (a JSON error body) or `{ bytes: [1, 2, 3] }`
(for `arrayBuffer()`); audio uses `headers: { 'Content-Type': 'audio/mpeg', 'X-Saga-Parts': '2',
'X-Saga-Cached': '1' }`. `hang: true` ends only through the client's timeout on the fake clock
(`env.advance(ms)`, then `await env.settle()`). `ArrayBuffer` comes from the host realm: do not use
`instanceof ArrayBuffer` in a module or a test (`net.js` checks `byteLength`).

- The chain printed 315 `PASS` lines after C1 and C2.
- Package `ui` imports `internal/server`: `go test ./ui` builds the server too, so a server file that does not compile makes the client guards fail to build.

### Part S4: router, `meta`, model route, the three AI endpoints, `ai/model`

Files: `internal/server/aura_saga_handlers.go` (router, helpers, `GET meta`), `aura_saga_service.go` (runtime),
`aura_saga_ai.go` (route, call chain, `ai/window`, `ai/talk`, `ai/intent`), `aura_saga_model.go`,
`aura_saga_handlers_test.go`. Added lines in `server.go` (fields of `Server`) and `server_routes.go` (one route).

**Fields of `Server`:** `auraSagaMu sync.Mutex`, `auraSaga *auraSagaRuntime`, `auraSagaUI fs.FS` (replaces
`uiFiles` as the source of story packs in tests), `auraSagaLLMOverride llm.ChatClient`,
`auraSagaTTSOverride func(ctx context.Context, cfg tools.TTSConfig, text string) ([]byte, string, error)`.

**Runtime** (`aura_saga_service.go`):

```go
type auraSagaRuntime struct {
    dataDir     string
    loader      *aurasaga.Loader
    usage       *aurasaga.Usage     // <data dir>/aura-saga/usage.json; kinds UsageCalls and UsageChars
    texts       *aurasaga.TextStore
    windowSlots chan struct{}       // size 2
    talkSlots   chan struct{}       // size 2, shared by talk and intent
}
```

- `rt, err := s.acquireAuraSaga()` returns it (made once per data directory by `newAuraSagaRuntime(dataDir, ui)`).
  `s.auraSagaRuntimeOrError(w) (*auraSagaRuntime, bool)` does the same and answers 503 `not_configured` when
  there is no data directory.
- The narrate route: in `handleAuraSaga`, the case `len(parts) == 1 && parts[0] == "narrate"` holds
  `auraSagaNotFound(w)` under the comment `PART S5 REPLACES THIS LINE`.
- `(s *Server) auraSagaMetaNarrator(cfg, rt, locale)` in `aura_saga_handlers.go` builds the `narrator` part of
  `meta`; today it answers only `disabled`, `not_configured` and `local` (comment `PART S5`): the language and
  daily-limit reasons belong there.

**Helpers** (all in `aura_saga_handlers.go` unless named):

```go
func writeAuraSagaJSON(w http.ResponseWriter, status int, payload any)
func writeAuraSagaError(w http.ResponseWriter, status int, code, message string) // {"error":message,"code":code}, Cache-Control: no-store
func auraSagaNotFound(w http.ResponseWriter)
func auraSagaMethod(w http.ResponseWriter, r *http.Request, allow string) bool // allow: "POST" or "GET, PUT"; 405 with Allow
func auraSagaDecode(w http.ResponseWriter, r *http.Request, dst any, limit int64) bool // strict; 413 too_large, else 400 invalid_request
func auraSagaAuthorize(s *Server, w http.ResponseWriter, r *http.Request, scope string, op desktopOperation) (*config.Config, bool)
func auraSagaRequireAdmin(s *Server, w http.ResponseWriter, r *http.Request) bool // 403 admin_required
func auraSagaTakeSlot(ch chan struct{}) (release func(), ok bool) // does not block
func auraSagaStory(w http.ResponseWriter, rt *auraSagaRuntime, id string, v int, locale string) (*aurasaga.Story, bool)
func (s *Server) auraSagaRouteConfig(cfg *config.Config) (gcfg *config.Config, ownClient, fallback bool, err error) // aura_saga_ai.go
const auraSagaBudgetCategory = "aura_saga"
```

- `auraSagaAuthorize` calls `requireDesktopOperation` and returns a copy of the config with the section
  normalised. The AI endpoints and narrate use `desktopScopeWrite, desktopRead`.
- `auraSagaStory` answers 400 for a bad locale, 404 `unknown_story`, 409 `pack_mismatch`.

**`GET meta`** (the field order of the struct):

```json
{"ai":{"enabled":true,"available":true,"reason":"","model":"main-model","fallback":false,"calls_left":400},
 "narrator":{"enabled":false,"available":false,"reason":"disabled","local":false},
 "admin":false,"readonly":false}
```

`ai.reason` is `disabled` (also for `max_calls_per_day: 0`), `no_model`, `budget` or `daily_limit`; `model` is
empty unless the AI is available; `locale` is an optional query; `admin` is `requestHasAdmin`; `readonly` is
`VirtualDesktop.ReadOnly`.

**Codes the contract did not name:** 500 `configuration_invalid` (the section fails `NormalizeAuraSagaConfig`, or
`PUT ai/model` cannot save); 503 `not_configured` (no data directory); 400 `invalid_request` for an instance
outside 1 to `Instances` and for a history of more than 8 turns (the client sends at most 8). A refusal by the
budget before the call reaches the provider maps to `budget` or `pack_too_large` and gives the counter unit
back. A fallback to the main route also drops `aura_saga.ai.model`. There is no closed list of budget
categories.

**Test fixture** (`aura_saga_handlers_test.go`): `auraSagaFixture(t) *auraSagaEnv` with the tokens `read`,
`write`, `admin`; `e.do(token, method, path, body)`, `e.want(t, w, status, code)`, `e.fake` (the fake model
client). It sets `s.auraSagaUI = os.DirFS("../../ui")`; the data directory is under `t.TempDir()`.

- Not tested: a live provider, the retry with `json_object` after a refused `json_schema`, the code `provider`,
  the deadlines.

### Part C3: voice bus, clip player, narrator

- `audio.js`: `VOLUME_KEYS` holds `voice`; the default is `SG.prefs.SETTINGS.voice` (0.8); the voice bus target
  is `BASE.voice * v * v`. One existing check of the audio suite sets `voice: 1` for that reason.
- `audio.duck(on)`: idempotent. Music is multiplied by 0.355 and ambience by 0.501 (time constants 0.08 s down,
  0.35 s back). The factor survives `setVolumes`.
- `audio.voice = SG.audioVoice.create(audio)` with `play(arrayBuffer)`, `speaking()`, `stop()`, `dispose()`.
  `play` returns `{ done(), onDone(fn), stop() }`. One clip at a time: a new `play` stops the one before, whose
  handle is then done. The handle is done at once when audio is not live, the bytes are empty, the clip is longer
  than 120 s or decoding fails. The duck goes on when a clip starts and off 500 ms after the last clip ended.
  Decoding detaches the buffer: the narrator passes `buf.slice(0)`. `SG.audioVoice` exports `MAX_CLIP_S`,
  `UNDUCK_MS`, `create`.
- **`SG.narrator.create(session)`** needs on the session `settings.narrator`, `aiClient` (`state()`, `speak`,
  `unavailable`) and `audio` (`live()`, `voice`). Members:
  - `begin(pack, lang, textTables)`: at story start and after a language change. `lang` is the locale sent to the
    server; `textTables` is what `SG.text.lookup` accepts (the list of locale tables in use). It clears the clip
    cache, the failure count and the "off" flag and stops all speech. Without `begin` the narrator stays off.
  - `on()`: `settings.narrator`, `aiClient.state().narrator.available`, `audio.live()` and `audio.voice` hold, the
    narrator is not off through three failed lines, and `begin` has run.
  - `wrap(typingHandle, ref, state)` returns a handle `{ done(), onDone(fn), finish() }`. It returns the typing
    handle itself when that is null or already done, when `ref` is not valid or when `on()` is false, so a caller
    can always use the result. Call it for typed lines only, not in instant or flush mode. `state` is the game
    state at the time the line is typed. A story text line: `ref = { key: 'saga.<story>.…' }`; the narrator
    builds `vars` itself from the `{meter:}`, `{record:}` and `[[word:set.id]]` markers of that key's text and
    the state. A generated line: `ref = { ai: <id>, n: <paragraph index, 0 for a talk reply> }`, where the id is
    `aiId` of the AI view or `id` of the talk value.
  - `read(refs, state)`: the same ref objects, at most 32, spoken one after another. Returns
    `{ done(), onDone(fn), stop(), finish() }` (`finish` is `stop`); already done when the list is empty or the
    narrator is off.
  - `stop()`: drops all speech and queued reads; it finishes no typing handle. `dispose()`.
  - `SG.narrator.GIVE_UP_MS` (2500), `RETRY_MS` (500).
- Narrator rules: the give-up clock runs whenever the typing has ended, nothing plays and the next part has not
  arrived (so a gap between parts counts too). A 204 ends the line silently and is no failure. `daily_limit`,
  `narrator_off`, `language`, `not_configured` call `aiClient.unavailable('narrator', code)`. `unknown_text` and
  `abort` end the line silently and count for nothing. `busy` is retried once after 500 ms. Any other code is a
  failed line; the third in a row switches the narrator off until `begin`; a clip that starts resets the count.
  Clip cache: 24 clips and 12 MiB, least recently used out first.
- **Audio fakes** (`scripts/aura-saga-dom-kit.mjs`): `env.audio.decode = { duration: 1, fail: false, delay: 0 }`
  (`duration` in seconds or a function of the bytes, `delay` in ms on the fake clock); `env.audio.decoded` lists
  `{ bytes, duration }` per decode; `decodeAudioData(buf)` rejects when `fail` is set or the buffer is empty. A
  buffer source ends after the buffer's duration or at `stop()`.
- A test that puts its own `audio` on the session must give it `voice`, `live()` and `duck`.
- The chain printed 328 `PASS` lines after C3 and C5.

### Part C5: settings rows, model page, styles

- `ui-menu.js` (485 lines): its local `VOLUMES` holds `voice`. Row order of the settings page: music, ambience,
  sfx, voice, muted, textSpeed, motion, ai, narrator, model.
- **Rows** (text only through `textContent`):
  - Normal: `div.sg-set-row[data-sg-set=<key>]` with `span.sg-set-label`, `button.sg-set-dec`,
    `span.sg-set-value`, `button.sg-set-inc`.
  - Disabled (`ai` or `narrator` with a reason): `div.sg-set-row.sg-set-row--off[aria-disabled=true]`, both
    buttons `disabled`, and a last child `span.sg-set-why` with `saga.ui.set.why.<reason>`. A reason outside the
    eight known ones, or a missing `cb.ai`, shows `offline`. Arrows, Enter and clicks change nothing.
  - The model row: `div.sg-set-row.sg-set-row--enter[data-sg-set=model][role=button][tabindex=0]` with
    `span.sg-set-label`, `span.sg-set-value` (the model name, or `set.model_main` when `ai.model` is empty or
    `ai.fallback` is true) and, when `ai.fallback` is true, `span.sg-set-why` with `model.fallback`. A click or
    Enter opens the model page. It is never disabled.
- **Model page** (`menu.page() === 'model'`, title `menu.model`): `p.sg-model-now` (the current model),
  `p.sg-model-note` (`model.fallback`, `model.readonly`, `model.admin`), `div.sg-models[role=group]` with one
  `button.sg-model-entry[data-sg-choice]` per entry (`main`, else `<providerIndex>-<modelIndex>` with
  `data-sg-provider` and `data-sg-model`), each with `span.sg-model-name` and `span.sg-model-provider`. The
  current entry has `sg-model-entry--current` and `aria-current=true`; in read-only mode every entry has
  `sg-model-entry--off` and `aria-disabled=true`. Without administrator rights `cb.models()` is not called and
  there are no entries. Messages go to the existing `p.sg-menu-msg` (`model.saved`, `model.failed`). Back leads
  to the settings page.
- **Handlers the menu calls on `cb`** (each optional):
  - `cb.ai()` returns the state object of the AI client; read at every build of the settings and model pages.
  - `cb.models()` returns a promise of `{ ok, value: { choice: { provider, model }, default: { provider, model },
    fallback, providers: [{ id, name, model, models }] }, code }`; called once per opening of the model page.
  - `cb.setModel({ provider, model })` returns a promise of `{ ok, value: <the same document>, code }`; the main
    model is `{ provider: '', model: '' }`.
  - `cb.refresh()` is called after every answer of `setModel`; when it settles the page is built again.
  - `cb.settings()` and `cb.setSetting(patch)` as before; the new patches are `{ ai: bool }`, `{ narrator: bool }`
    and `{ voice: number }`.
  - `menu.rebuild()` (new): builds the open settings or model page again and keeps message and cursor; the flow
    may call it when a refresh settles while the menu is open.
  - An answer that arrives after the page was left, or the menu was closed or disposed, does nothing.
- **Busy mark** (style sheet only so far): `.sg-app .sg-cmd[data-sg-busy]::after` draws a quill with gradients.
  `div.sg-cmd` is the node that carries `data-sg-pulse` and `data-sg-locked`. The sheet has no `@keyframes` on
  purpose (a Go guard refuses them): state changes are transitions under `[data-sg-motion=full]`.

### Part S5: `POST narrate`, the voice table, the clip cache, the `narrator` part of `meta`

Files: `internal/server/aura_saga_narrate.go` (handler, `narratorSupport`, `writeAuraSagaAudio`),
`aura_saga_narrate_test.go` (6 tests), added lines in `aura_saga_service.go` (fields `narratorSlots`,
`narrationMu`, `narration`, `narrationCap`, method `rt.narrationCache(capBytes)`) and `aura_saga_handlers.go` (the
route, `auraSagaMetaNarrator`), one changed assertion in `aura_saga_handlers_test.go` (`POST narrate` with `{}`
now answers 400 `invalid_request`, the route exists). `internal/tools/tts.go` gains
`TTSCacheKey(cfg TTSConfig, text string) (key, provider string)` next to `ttsCacheKey`, which is unchanged;
`internal/tools/tts_cache_key_test.go` holds its one test.

**The voice table as built.** `narratorSupport(provider, ttsLanguage, locale) (ok, local)`:

| Provider | Local | Speaks |
|---|---|---|
| `phonon` | yes | de, en, es, fr, pt, cs, it |
| `sanotts` | yes | cs, de, en, es, fr, it, pt |
| `piper`, `supertonic`, `s2s`, `speech_lab`, `s2s-lab` | yes | only the locale whose first two letters equal `tts.language`; empty or `auto` speaks none |
| `elevenlabs`, `minimax`, `mistral`, `xai`, `openai`, `stepfun`, `resemble`, `google` | no | any locale |
| anything else | no | nothing |

The handler and `meta` pass `cfg.TTS.Language`, not the language of the built `TTSConfig`: `BuildTTSConfig`
overwrites that one with the locale. For `phonon` and `sanotts` the handler sets `ttsCfg.Language` to the request
locale (D13). `TestAuraSagaNarratorSupportTableMatchesTheVoices` holds the two lists against `phonon.Language`
and `sanotts.Voice`.

**Request.** Body cap 8 KiB, strict decode, scope `desktop:write`, operation read. Exactly one of `key` and `ai`.

- Key form: `{"story","v","locale","key","part","vars":{"meters":{id:int},"records":{id:variant},"known":["set.id"]}}`;
  `vars` is optional.
- Generated form: `{"story","v","locale","ai":"<32 hex>","n":0,"part":0}`.
- `part` is 0 to 63. `n` is ignored for a key. Any other field is 400.

**Order of the checks:** method, authorisation, body, "exactly one text and a part in range", `narrator_off`, the
runtime, the story (id, version, locale), the voice (`not_configured`, `language`), the text, the chunks, the
cache, a slot, the characters of a cloud voice, the synthesis.

**Answers.**

| Status | Code | When |
|---|---|---|
| 200 | | audio |
| 204 | | nothing speakable (header `X-Saga-Parts: 0`) |
| 400 | `invalid_request` | bad body or locale; both or neither of `key` and `ai`; `part` out of range or beyond the chunks; `n` out of range; the stored text belongs to another story or locale; bad `vars` |
| 403 | `narrator_off` | `aura_saga.narrator.enabled` is false |
| 404 | `unknown_story`, `unknown_key`, `unknown_text` | the story, the text key, the generated id |
| 405 | `method_not_allowed` | not POST |
| 409 | `pack_mismatch` | wrong story version |
| 413 | `too_large` | body over 8 KiB |
| 422 | `language` | the voice does not speak the locale |
| 429 | `busy` | both narrator slots are taken |
| 429 | `daily_limit` | cloud voice, no characters left |
| 502 | `tts_failed` | the voice failed, gave no audio, gave more than 8 MiB, or a type other than mp3, wav, ogg, flac |
| 503 | `not_configured` | no voice is configured, or the server has no data directory |

Headers of a 200: `Content-Type` (from `chatVoiceAudioMIMEType`), `X-Content-Type-Options: nosniff`,
`Cache-Control: private, no-store`, `X-Saga-Parts: <chunks>`, `X-Saga-Cached: 1|0`, `Content-Length`.

**Behaviour.**

- A cache hit takes no slot and no characters. A miss for a cloud voice reserves the rune count of the chunk and
  does not give it back: the provider may bill what it received.
- A clip is stored only when the voice that spoke is the one `TTSCacheKey` named (`meta.FallbackProvider` empty
  or equal). A failing `Put` still answers the audio.
- The cache lives in `<data dir>/aura-saga/narration`, is built at the first use and again when `cache_mb`
  changes; `cache_mb: 0` reads and stores nothing. The cache key is `CacheKey("v1", ttsKey)`.
- Each request writes one info line `[AuraSaga] narrate` with story, locale, duration, code and cached, never text.

**The `narrator` part of `meta`:** `{"enabled":bool,"available":bool,"reason":string,"local":bool}`. Reasons in
the order they are checked: `disabled`, `not_configured` (both with `local: false`), `language` (only when the
query holds a valid `locale` and the voice does not speak it), `daily_limit` (a cloud voice with no characters
left; a limit of 0 counts as none left), else `""` with `available: true`.

**Test seam:** `auraSagaFakeVoice` (reports a stand-in voice through `cfg.Result.FallbackProvider`),
`auraSagaNarratorFixture(t, provider)`, `e.setConfig(func(*config.Config))`.

**Not covered by a test:** a real voice; a text of more than one chunk (every text of the test story is one
chunk); the 204 answer; `tts_failed` for an unusable type or oversized audio; the 45 s deadline; both slots taken.

### Part C4: play flow: `flow-queue`, `flow-input`, `flow-ai`, `flow-play`, `flow`, `ui-input`, `ui-log`

Files: `flow-input.js` (238 lines) and `flow-ai.js` (144 lines) replace their stubs; changes in `flow-queue.js`,
`flow-play.js` (651 lines, the budget is 660), `flow.js`, `ui-input.js`, `ui-log.js`, the busy-mark motion in the
style sheet, 7 new checks in the ai suite (21 in all) and 2 in the ui suite. The chain prints 341 PASS lines.

- **`SG.flowInput.create(session, parts)`** returns `{ submit, uiLine, variantKey, canTalk, cancel, resetTalk, pending,
  dispose }`. `parts` holds the play flow's current values as functions: `alive`, `mode`, `ctx`, `cps`, `sfx`,
  `offersById`, `runCommand`, `chooseOption`, `beginTurn`, `pack`, `state`, `lang`, `view`, `lastId`, `queue`,
  `log`, `logCore`, `input`, `actions`, `panels`.
  - `canTalk()` is true when `state.talk` is set, the AI is usable and the persona of that person has a topic or a
    talk bundle. The input hint is then `saga.ui.input.hint_talk_free`.
  - `submit(text)` cancels a request that is out, flushes the queue, resolves the sentence as in phase 2, and
    only when nothing matched (`kind: 'none'`, `why: 'parse'`) asks the model: free talk in mode `talk`, the
    intent call in mode `explore`. In every other case the lines of phase 2 apply.
  - Free talk keeps up to 8 history entries of 1280 characters each in complete pairs. Reset on every conversation
    change or exit, including commands run by clicking.
  - An enabled topic runs `runCommand('topic:<id>', null)`. Its returned events supply the speaker lines for history (D4).
    Otherwise the reply is a `say` step in front of the planned steps of `engine.applyTalk`.
  - A talk request that fails with `timeout`, `provider`, `busy`, `too_large`, `network` or `http` writes
    `saga.ui.talk.pause` (variants in turn); any other failure writes the "not understood" lines of phase 2.
  - The intent answer writes `saga.ui.parse.meant` with the command's sentence and runs the command. It is
    dropped when the mode is no longer `explore`. At most 48 enabled commands are sent.
  - `cancel()` marks the request dead and takes the busy mark off; the HTTP call itself is not aborted.
- **`runCommand(id, echo)`**: `echo === null` writes no echo line (the sentence of a free talk is already in the
  log when its topic takes over).
- **`beginTurn(res, command, forced, lead)`**: `lead` is an optional list of steps that play before the planned
  ones.
- **`SG.flowAi.create(session, parts)`** with `parts = { pack, state, locale, mode }` returns `{ begin, idle,
  take, viewSteps, cancel, dispose }`; `SG.flowAi.WAIT_MS` is 450.
  - `idle()` runs whenever the step queue becomes idle. It asks `SG.director.plan` for the windows that are near
    and starts one request per entry. It asks nothing when the AI is not usable, the mode is neither `explore`
    nor `talk`, or the story has no AI windows.
  - `take(windowId, instance, done, instant)` calls `done(value)` exactly once: at once with the cached answer;
    after at most 450 ms when the request is still out (it then returns a handle `{ done, onDone, finish }` for
    the queue); at once with `null` otherwise and always in instant mode. `null` means the hand-written fallback.
    A window that was taken is remembered, so an answer that arrives late is dropped.
  - `viewSteps(view)` gives the steps of an open window: for a generated view the image, the grade, the sprite
    cues and one `say` step per paragraph (`text`, `ai: view.aiId`, `n`).
  - `begin()` empties cache and memory and resets the AI client; `cancel()` makes every outstanding answer void.
- **The `say` step** with `text` writes `logCore.ai([text], speaker, cls)`; with `key` as before. Outside instant
  mode the typing handle goes through `session.narrator.wrap(handle, ref, state)` with `{ key }` or
  `{ ai, n }`.
- **Narrator calls of the play flow:** `begin(pack, locale, tables)` at the start; `read` with the line keys of an
  ending (not its title); `stop()` in `runCommand`, `pause`, `dispose` and when the setting goes off.
- **Cancel hooks:** `flowInput.cancel()` runs first in `runOffer`, on Escape and in `pause`; an ending and
  `dispose` cancel both `flowInput` and `flowAi`.
- **`flow.js`:**
  - `create` makes `session.aiClient` and `session.narrator` and `dispose` disposes them. `app.js` is unchanged.
  - The menu handlers `ai()`, `models()`, `setModel(choice)`, `refresh()`. `refresh` is `aiClient.refresh(locale)`
    with the story locale during play and the interface locale otherwise. `openMenu` refreshes and calls
    `menu.rebuild()` when the same menu is still open. `help()` adds `help.4` while the AI is usable.
    `setSetting({ narrator: false })` stops the narrator.
  - `startPlay` refreshes the AI client before the play flow starts.
  - `loadPack` keeps of `ai.json` what the client needs: `persons[*].topics`, `persons[*].talkBundles` and the
    ids of `windows` as empty entries. A damaged `ai.json` falls back to the stub of phase 2: the story loads
    and plays without AI.
  - `SG.ports` is gone; nothing read it.
- **DOM a browser test can wait for:**
  - `div.sg-cmd` carries `data-sg-busy="1"` or `"2"` and `aria-busy="true"` while a request is out; the value
    flips about every 1300 ms; `busy(false)` and `dispose` remove both.
  - `span.sg-sr[aria-live=polite]`, the last child of `div.sg-cmd`, announces `saga.ui.input.pending`.
  - A generated window paragraph is `p.sg-line.sg-line--window` in `div.sg-log`; a free-talk reply is
    `p.sg-line.sg-line--speech` with `span.sg-speaker`; "you mean" and the pause line are `sg-line--sys`; the
    command echo is `sg-line--echo`.
- **Style sheet:** `[data-sg-motion=full] .sg-cmd[data-sg-busy]::after` has `transition: transform 1200ms
  ease-in-out`; `[data-sg-busy="2"]::after` has `translateY(-1px) rotate(-6deg)`.
- **`ui-log.js`:** `saga.ui.parse.meant` is shown as `sys`, no longer as `refuse`.
- **Not covered by a test:** the exact order "reply, then effects" (the reply is a speech line and the effect
  applies afterwards); a story with more than 48 enabled commands.

### Part X1: browser smoke test, guides, design amendments

- **`TestDesktopAuraSagaBrowser`** is still one test function. A fixture handler (`auraSagaFixtures`) is mounted at
  `/api/desktop/aura-saga/` and counts its calls; an unknown route is recorded and answered 404, and the walk
  fails on it.
  - `meta`: AI available, narrator available and local, administrator, not read-only. `setAIAvailable(false)`
    flips it to unavailable with the reason `no_model`.
  - `ai/window`: both windows of the test story get a valid answer (the client fetches `traum` ahead at the
    story start, and a failed answer would count for the circuit breaker). `begegnung` has two paragraphs and the
    one option "Mit anpacken" with the bundle `mut`; `traum` has one paragraph.
  - `ai/talk` waits 700 ms and gives a fixed reply; `ai/intent` picks the first command sentence of the request
    that holds "Fluss"; `ai/model` lists the main model and three entries of two providers and echoes a `PUT`;
    `narrate` answers a WAV of a 44-byte header and 4000 bytes of silence with `X-Saga-Parts: 1`.
- **Stations added to the walk:** the ferry house (wait until `begegnung` was fetched ahead); the AI window (both
  generated paragraphs in the log, the option on the page, `begegnung` asked for exactly once); free talk ("sprich
  mit faehrmann", then "Sag mal ehrlich": the busy mark with `aria-busy`, then the reply as a speech line, then
  "tschau"); intent ("zzz qqq": the busy mark, the "you mean" line, exactly one turn more, one call); settings
  (the three rows are not off; the narrator is switched on); the model page (four entries, `main` is current; a
  click on `0-1` gives the saved message, exactly one `PUT` with `{provider: openrouter, model: y}` and the mark
  on the new entry); the narrator ("untersuche Bank" asks for a clip with story `probe`, a key that starts with
  `saga.probe.` and part 0); after the resume of phase 2's walk, with `meta` flipped: the AI row is off with its
  reason and disabled buttons, the narrator row is not.
- **Counts the test asserts:** `ai/window` for `begegnung` 1, `ai/talk` 1, `ai/intent` 1, `ai/model` `PUT` 1,
  `narrate` at least 1. The last log line of the test lists every count (observed: `meta` 8, `traum` 1).
- **Screenshots** (only when `AURAGO_AURA_SAGA_SCREENSHOTS` names a folder): `aura-saga-p3-01-interlude.png`,
  `-02-talk-busy`, `-03-talk-reply`, `-04-intent-meant`, `-05-settings`, `-06-settings-ai-off`, `-07-model`.
- **Guides:** the client guide gets the section "Phase 3: the AI storyteller and the narrator" and the module
  count 56; the authoring guide the `reads` rule, what the client keeps of `ai.json`, and free talk; the server
  guide the section "AuraSaga".
- **Design amendments** (each marked "(amended in P3)"): section 3 (the config block), section 7 (the limits of the
  three AI endpoints and the new `narrate` row; the config block and the model choice in the game; the circuit
  breaker re-arms after 3 minutes and at every story start; the `reads` rule; the waiting mark is on the command
  line), section 8 (the narrator's language; no look-ahead across lines).

### Review round (security review of the server, code review of the client, a look in a real browser), done

The security review of `internal/aurasaga`, the handlers, the config and `tools.TTSCacheKey` reported nothing of
weight. The client review reported three faults, and the browser look one; all four are fixed in the code of the
task files, each with a check. Where this differs from sections 0 to 13, this section wins.

- **`state.js`, `talkOk` (differs from section 6.1).** A seen key `talk:<person>.<bundle>` is kept when the person
  exists and has an `ai` reference. The bundle must exist only when the talk bundles of that persona are loaded
  (the persona is known and its `talkBundles` is not empty). With missing AI data (no `ai.json`, a damaged one,
  an unknown persona) the key stays. Reason: a story whose `ai.json` failed to load once would otherwise drop the
  keys from a loaded save, and a talk bundle could apply a second time later.
- **`flow-ai.js`: the player's switch decides.** While `session.settings.ai` is not true, `take()` gives `null`
  at once (the window is still marked as taken), and an answer that arrives is neither cached nor handed to a
  waiter. An answer fetched while the AI was usable still plays after the circuit breaker opened or the daily
  limit was reached; only the player's own switch makes it void.
- **`audio-voice.js`, `finish`.** The release of the duck is scheduled whenever the duck is on, whether or not the
  ending clip played. Before, a clip that was stopped while it was still decoding could leave music and ambience
  ducked.
- **`ui-menu.js`: a row that is drawn off shows the value `set.off`**, whatever the player's setting says. The
  stored setting does not change.
- **Seen and left as it is:** at a window height of 800 px the settings card scrolls as soon as one row carries a
  reason line (ten rows fit exactly without one). The page is usable; "Back" is reached by scrolling or Escape.
