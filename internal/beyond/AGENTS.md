# Beyond — Child DOX Contract

## Purpose

Beyond ("Beyond normality") is the AuraGo Desktop app with two watch-only AI experiments: the Stuhkreis (four drawn personalities discuss a topic) and Robinson (one agent survives alone on a generated island). This package holds everything that is independent of HTTP and of the model client: the fixed tables, the run store with its event stream, the daily call counter and, in two sub-packages, the pure logic of the two experiments.

## Ownership

- `personas.go`, `topics.go`: the twelve built-in personalities and the ten topics in rising order. Topic texts are not stored here; the server reads them localised from the desktop table with `i18n.T(locale, Key)`.
- `runs.go`: `Run` (status, reason, strictly monotone event sequence, ring buffer, snapshot) and `Store` (parallel limit, retention, sweep).
- `usage.go`: the daily counter of model calls in `<data>/beyond/usage.json`.
- `locale.go`: English language names, used by the prompts to name the language the model has to answer in.
- `stuhkreis/`: drawing a cast, the order of speakers, the transcript, the prompt of one turn, the answer schema and the validation of a model answer.
- `robinson/`: island generation, objects and structures, the agent's world tools, the ASCII map, the prompt of one step, the tool schemas, the weather, the temperature, the conditions of the agent, the hidden poison of the food, the fires and the things the agent makes of the island.
- The server owns HTTP, the model client and both run loops (`internal/server/beyond_*.go`), the configuration lives in `internal/config/beyond.go`, the Desktop app in `ui/js/desktop/apps/beyond/` and the art pipeline in `assets/beyond/`.

## Local Contracts

- Language-neutral data only. Events, facts, animation hints, error codes, statuses and end reasons are identifiers, numbers and types; the user interface translates them through `desktop.beyond_*`. No user-facing text is generated here.
- A run owns the state. `Run.Poll(since)` reads events, cursor, status and any required snapshot together. A client behind `EventBuffer` (1000) events receives `resync` and rebuilds from that snapshot. Stuhkreis uses `Run.Publish` so each contribution and the summary advance the event sequence and snapshot together.
- Statuses are `starting`, `running`, `stopping`, `stopped`, `finished`, `failed`; the end reasons are `limit`, `stopped`, `revoked`, `provider`, `budget`, `daily_limit`, `no_model`, `no_tools`, `invalid`, `cut`, `unusable`, `withheld`, `context`, `dead`, `gave_up`, `time_limit`. `invalid` is an answer that arrived and does not fit the required form; `cut`, `unusable`, `withheld` and `context` name why a call produced no answer at all.
- The store allows `maxParallel` active runs (at least one) and answers `ErrBusy` beyond that. It keeps at most `MaxKeptRuns` (21) runs and drops finished runs after `RunRetention` (30 minutes). Runs live in memory only; a server restart loses them.
- The counter fails closed: an unreadable or unparsable `usage.json` is renamed to `usage.bad.json` and blocks the rest of the day. `Reserve` writes before it reports success, `Release` never goes below zero and never unblocks a day, `Left` answers 0 when the day is blocked.
- Stuhkreis casts draw `Seats` (4) different personas without modulo bias and are startable once within `CastTTL` (10 minutes). In each round, an addressed seat still due takes precedence and otherwise the next eligible seat clockwise speaks. Across round boundaries consecutive turns also go to different seats. A contribution has 1 to `MaxMessageRunes` (600) characters, no control character except a line break, a mood from `Moods` and the name of another seat or a null address. An invalid answer wraps `ErrInvalidReply`. The retry uses the fixed `RetryReminder` and the accepted transcript.
- At the planned end, `Cast.RandomSpeaker` draws the summary speaker uniformly from the cast. The closing prompt preserves the persona and fits the complete accepted transcript, using the same isolation boundary and a null address. The `summary` event and snapshot field are separate from the numbered turns.
- Robinson: the island is `Width` × `Height` (40 × 28) tiles, generated from a seed and rejected when the land share is outside `MinLandShare`–`MaxLandShare` or the border is not water. `Dispatch` is the only way into the world: it takes a `Call` and answers a `Result` with facts, animation hints and a delta. Unknown tools and bad arguments never panic; `MaxErrorsInRow` (3) failed calls in a row end the run.
- The world tools never reach the agent's tool system. Everything a model can do is one of the sixteen tools in `ToolNames`; there is no path from a Robinson call to `agent.DispatchToolCall`.
- Crafting (`craft.go`): `recipes` is the table of what the agent can make; a `craft` call names the objects in `object_ids` and the first recipe whose ingredients they match wins, so a set that fits two recipes makes the earlier one. The ingredients are used up whether they were carried or lay within reach, and what they make is an object in the hand or a structure on the agent's tile. The six recipes are the torch, the poultice, the basket, cooked fish, cooked crab and the rain catcher; cooked food is never poisonous and never makes the agent sick, a basket in the hand raises `carryLimit` by `BasketBonus`, a torch within reach adds `TorchWarmth` and `TorchSight`, a poultice is used with `use` and ends `poisoned` and `sick` and heals `PoulticeHealth`, and a rain catcher fills with rain up to `RainCatcherMinutes` and can be drunk from. Cooking needs a burning campfire within reach and answers `no_fire` without one. The table and its rendering are internal to the package: the prompt lists every recipe through `recipeText`.
- Robinson's weather (`weather.go`) is a pure function of the island's `DerivedSeed` and a slot of `WeatherSlotMinutes` (3 hours); the first `calmSlots` slots are clear, so every run starts in fair weather. The kinds are `clear`, `cloudy`, `rain`, `storm` with a wind from 0 to 3.
- The felt temperature (`temperature.go`) is the air of the day, the weather, the wind and wetness, plus what a shelter and a burning campfire change. The agent carries it as `Agent.Temp` in degrees Celsius and as `Agent.Felt`, a level from -5 (freezing) to +5 (burning). Cold costs energy and health, heat costs thirst and health, per level and hour. The night temperature replaces the old rule that a night without fire or shelter costs health.
- Time passes in chunks of `advanceChunkMinutes` (10), so that the weather and the temperature are evaluated several times per hour. What the world notices outside of a tool — a change of the weather or of the felt level, getting wet, drying — is queued in `pendingFacts` and handed over with the facts of the step that let the time pass. A change of the weather or of the felt level is a fact of its own kind; what the world does to the agent or to the island is one fact of the kind `FactReaction` with the reaction in `Type`. `ReactionKinds` lists the reactions, the user interface shows a sentence for each of them, the prompt renders them in the log.
- Food can be poisonous (`poison.go`): `Object.Poison` is a pure function of the island's `DerivedSeed` and the object's id, is never serialised and never reaches the prompt, and shows only in what eating does — `poisoned` for `PoisonMinutes` with health and thirst lost at once and one vomiting `VomitAfter` minutes before it ends, or `sick` for `SickMinutes` after raw fish or crab. `StatusKinds` lists the conditions of the agent; the user interface shows a name for each of them.
- Fire (`fire.go`): `World.Fires` holds the burning tiles with the minutes they still burn. Grass and jungle burn readily, sand weakly, rock, cliff, water and the spring not at all. A burning campfire tries to set grass and jungle next to it alight when the wind is `CampfireSparkWind` (2) or more and it does not rain, a burning tile also sand whatever the weather, with `FireSpreadBase` percent plus `FireSpreadWind` per wind level in every chunk of time; rain stops the spread and burns a tile down `FireRainFactor` times as fast. Every roll of the spread and of the lightning belongs to a chunk of ten minutes and is made once (`oncePerChunk`), however many steps fall into it, so that short steps do not roll more often than long ones. A burning tile destroys the objects on it, the palm, a shelter, a wood pile and a rain catcher, while a campfire and a cairn of stones stay, and costs the agent `BurnHealth` per chunk. Rain puts a burning campfire out after `FireRainMinutes`; the fuel stays, so `light_fire` lights it again. A storm strikes with `LightningChance` percent per chunk. `extinguish` beats out a tile within reach in `ExtinguishMinutes`, or `ExtinguishFrondMinutes` with a palm frond in the hand or within reach, and answers `not_burning` on a tile that does not burn. Snapshot and delta always carry the complete list of fires; the delta adds `palms` and `removed_structures` when a palm burned or a structure burned down. The map shows a burning tile as `!`.
- Each role prompt preserves the complete profile body and the persona's supplied tendencies. `PersonaRoleGuidance` scopes the profile to characterization. The experiment supplies the role, task and available actions. Fit the conversation or world data around the profile and let the server check the complete prompt against the model context.

## Work Guidance

- Keep these packages free of HTTP, of the model client and of user-facing text; the server drives them.
- Extend a table instead of special-casing: a new persona, topic, mood, tool, error code or fact is one entry plus a translation key in all sixteen locales.
- A new world tool needs a `ToolSchemas` entry (the user interface list follows from it), a dispatcher case and a test in `actions_test.go`.
- A new reaction needs an entry in `ReactionKinds`, a sentence in `robinson-log.js` and a translation key in all sixteen locales; the registration test checks all three. Every kind is reported once per step, however often it happens.
- A new error code needs its group in `ERROR_GROUP` of `robinson-log.js` and its entry in the code list of `TestBeyondTextKeysComplete`.
- A new condition needs an entry in `StatusKinds` and a translation key in all sixteen locales.
- Model text is untrusted. The prompt builders wrap it through `security.IsolateExternalData`; the call to act stays outside the isolation block. Nothing of a model answer reaches an error message or a log line.

## Verification

- `go vet ./internal/beyond/...` and `go test ./internal/beyond/... -count=1`.
- `go test ./internal/server -run Beyond -count=1` for the HTTP layer and both loops.
- `go test ./ui -run 'TestBeyond|TestDesktopBeyondBrowser' -count=1`; the browser test needs `AURAGO_RUN_BROWSER_SMOKE=1`.
- The tables are compared with their sources of truth: `personas_test.go` against `prompts/personalities/*.md` and `ui/img/personas/animated/catalog.json`, and the topic keys against the desktop locale tables.

## Child DOX Index

| Area | Guide |
| --- | --- |
| Art pipeline and sprite sheets | `assets/beyond/AGENTS.md` |
| Desktop app modules | `ui/js/desktop/apps/AGENTS.md` |
| HTTP routes, model client and run loops | `internal/server/AGENTS.md` |
| Operator guide | `documentation/beyond.md` |
