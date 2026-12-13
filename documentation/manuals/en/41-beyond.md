# Chapter 41: Beyond — two AI experiments to watch

Beyond is an app on the Virtual Desktop with two experiments that you only watch. In the **Stuhkreis**, four of
the twelve built-in AuraGo personalities discuss a topic with each other. In **Robinson**, a single agent tries to
survive alone on a randomly generated island. Both experiments run on the AuraGo server; the window only shows
what happens.

You steer nothing. You can watch, zoom, read and — in Robinson — fill up the step count of the run. You cannot
interfere with the world itself: no commands to the agent, no moving objects, no building an island.

Beyond is switched on out of the box, but it needs a model. Without a model, without a daily budget or with the
daily limit reached, the start page refuses every start and names the reason. Every window runs at most one
experiment; how many runs may go at the same time is set by `beyond.max_parallel_runs` (default 2).

## Opening and enabling Beyond

Open **Beyond** in the start menu under the **AI** category. The start page shows the logo, the subtitle "Two AI
experiments to watch.", two cards with **Open** and, above them, the facts about the operation: the **Model** in use
and the **calls left today**.

If something is missing, a banner appears above the cards and the start buttons stay disabled:

| Banner | Cause | Fix |
| --- | --- | --- |
| Beyond is switched off in the settings. | `beyond.enabled: false` | set `enabled: true` in the `config.yaml` |
| No model is configured. | neither provider nor model | choose a model (administrator) or set `beyond.model` |
| The daily budget is used up. | the AuraGo AI budget for the category `beyond` | raise the budget or wait for the next day |
| The daily call limit is reached. | `beyond.max_calls_per_day` | raise the value or wait for the next day |

### Model and provider

Only administrators see the **Model** box. There you pick the provider and type the model; the suggestion list
fills itself from the configured providers. **Default model** (an empty provider) means: AuraGo uses its main
model. **Save model** writes `beyond.provider` and `beyond.model` into the `config.yaml` and takes effect at once.
The model applies to both experiments.

Robinson additionally needs a model that can call tools. Otherwise the run ends at once with the reason "The
chosen model does not support tool calls."

### Read-only desktop

On a read-only desktop AuraGo refuses every start; the start page says so: "The desktop is read-only: starting is
locked, stopping is allowed." A running experiment can still be stopped.

### Configuration

The `beyond` block lives in the `config.yaml`. The web interface has no section of its own for it; you change the
values in the file, and they apply once AuraGo loads the configuration again — certainly after a restart of the
server.

| Key | Allowed values | Meaning | Default |
| --- | --- | --- | --- |
| `enabled` | `true` / `false` | Switches both experiments off; starts are refused | `true` |
| `provider` | up to 200 characters, no control characters | Provider for both experiments; empty = AuraGo's main model | `""` |
| `model` | up to 200 characters, no control characters | Model; empty = the model of the provider | `""` |
| `max_calls_per_day` | 0–100000 | Model calls per day; 0 switches the AI off | 3000 |
| `max_parallel_runs` | 1–4 | Runs at the same time; a further start is refused | 2 |
| `stuhkreis.max_turns` | 4–60 | Contributions of one discussion | 24 |
| `stuhkreis.turn_delay_ms` | 0–10000 | Pause between two contributions | 1500 |
| `robinson.max_steps` | 10–10000 | Steps of one survival run | 2000 |
| `robinson.max_days` | 1–30 | Game days of one survival run | 7 |
| `robinson.seed` | any 64-bit number | Fixed island; 0 draws a new one for every run | 0 |

The defaults are set before the YAML is read: an explicit `0` or `false` stays a real value. Nothing is clamped — a
number outside its range makes the configuration invalid, and Beyond then starts nothing.

## What you see and what you can do

| What you watch | What you can do |
| --- | --- |
| Stuhkreis | Read contributions, change the speed, switch read-aloud on and off, stop the run |
| Robinson | Zoom and pan the map, read the thoughts, read the diary and the workshop, focus camp stations, stop the run |
| Both | Read the counter of contributions or steps, check the calls left today |

What does not work: You cannot give the model an instruction, order Robinson around, draw a map, build an island
or pick a figure. The world reacts to the model and nothing else. Your only intervention in a run is stopping it —
and, in Robinson, filling up its steps.

## Stuhkreis

### The circle

When you open the view, AuraGo draws four different personalities from the twelve built-in AuraGo personalities
and shows them with their pictures. **Reshuffle** draws a new cast. A drawn cast stays startable for ten minutes and
is used up by the start.

### The topic

There are ten topics in rising levels: from everyday life through interpersonal and societal questions to
technology, philosophy, profundity and absurdity. The list shows "Level N · Category · Text" for every topic.
**Random topic** picks one. The discussion runs in the language of the interface.

### The run

**Start** begins the discussion. The active speaker is highlighted in the circle, and above the chat stands who is
thinking ("{name} is thinking …"). Every contribution appears in the chat with a name, a mood and the person it is
addressed to ("to {name}"). The contributions are typed out character by character; **Speed** (1×, 2×, 4×) sets the
pace.

The order is fair: every person speaks once per round. If someone who is still due is addressed, that person
speaks next; otherwise the next free seat clockwise takes the turn.

After `stuhkreis.max_turns` contributions (24 by default), AuraGo draws one of the four and lets them summarize the
whole discussion. The summary stands as its own entry below the chat and costs one additional model call.

### Read aloud

**Read aloud** appears only when Phonon is selected as the speech output and the local voices for the language of
the discussion are ready. Then the app reads the contributions and the summary in order with the matching voice.
The button can be switched at any time, and the browser remembers the setting. If the speech output is unavailable
at that moment, the app reports "Read aloud is temporarily unavailable." and stops the playback.

Phonon speaks German, English, Spanish, French and Portuguese. The text remains available in every interface
language.

### Status and end

At the end of the toolbar stands the state ("Running", "Finished", "Failed", "Stopped") with the reason, next to
it the counter "Turns: 12 of 24". The reasons for an ending:

| Reason | What happened |
| --- | --- |
| The planned number of turns is reached. | The discussion ran its planned course. |
| Stopped by you. | You clicked **Stop**; the transcript stays. |
| The run was ended by the server. | Configuration, read-only mode or the server ended the run. |
| The model provider reported an error. | The provider rejected the request. |

When the discussion ends in a model error — wrong form, a cut answer, no usable content, a withheld prompt or a prompt
that is too long — the status line names the exact reason; all of them are listed in the troubleshooting section at
the end of the chapter. If a model is missing, the budget is empty or the daily limit is reached, the start page
names the reason before you start anything.

Every contribution costs exactly one model call, the summary one more. A contribution may be retried once:

| First answer | Second attempt |
| --- | --- |
| Does not fit the form | plain JSON with a reminder and the usual allowance |
| Cut off at the token limit | a larger allowance if the route has room for it |
| Nothing usable in it | a reminder and a larger allowance if possible |

## Robinson

### The run

Pick the personality of Robinson above (**Random** is the default) and press **Start**. The server generates the
island, the seed stands in the toolbar and makes the run repeatable: set it as `robinson.seed` to get the same
island again. **New island** starts another run.

### The island

The island is a grid of 40 × 28 tiles generated from the seed: deep water, shallow water, sand, grass, jungle,
rock, cliffs, a fresh-water spring and a small mountain. The heights are smoothed before they are cut into the
terrains, so the coast follows a curve and not the staircase of the tiles. The mountain stands on one side of the
island — north, east or west, drawn from the seed —; the south belongs to the start beach. Everything on the island
is reachable from the start beach. What the agent digs stays as a hole on the map. Deep water and cliffs cannot be
crossed; shallow water, jungle, rock and the mountain cost double the time.

### The map

The map is a view of its own with four buttons in the bottom right:

| Button | Effect |
| --- | --- |
| − | Zoom out |
| 1× (the current zoom level) | show the whole island |
| + | Zoom in |
| ◎ | centre on Robinson |

The mouse wheel zooms around the pointer, dragging moves the island, a double click resets the view. The hint below
the map names it: "Mouse wheel: zoom · Drag: move · Double-click: reset the view". The zoom ranges from 1× to 4×. On
the first step the map jumps to the closest zoom and puts Robinson in the middle; while a zoom level is active, the
map follows him as far as the pan limit allows. When you point at an object, a structure, a decoration, a burning
tile or a shark, a box names what lies there.

Above the figure floats the speech bubble with the latest thought — for five seconds, cut at 160 characters.

### The HUD

Above the map stands the bar with the state of the run:

| Field | Content |
| --- | --- |
| Day and clock | Game day and time; a marker shows the night (20:00 to 06:00) |
| Time of day and tide | one of six phases (dawn, morning, midday, afternoon, dusk, night) and the tide (low, mid, high) |
| Weather | clear, cloudy, fog, rain, storm or heatwave, plus the wind from 0 to 3 |
| Forecast | the weather of the next slot if it differs |
| Temperature | the air temperature in °C and the level of the felt temperature |
| Conditions | what afflicts the agent, with the hours it still lasts (wet, drunk, poisoned, sick, exhausted) |
| Hunger, thirst, energy, health | four bars from 0 to 100 |
| Hand | the carried objects, otherwise "empty" |
| Steps | "Steps: 312 / 2000" and the button **Fill up steps** |

### Diary and workshop

Next to the map stand **Diary** and **Workshop** as two tabs.

The **Diary** carries the thoughts of the agent and below each one a sentence about what it did: "digs a hole at
12,14", "lights a fire", "picks up a coconut", "walks to 9,20". The sentence is built from the tool and its
arguments. A step without a thought gets an entry of its own, a failed step gets no action line — only the reason
in the log. The diary keeps the last 60 entries.

The **Workshop** shows what the agent can build here: every recipe with the number of ingredients in reach against
the number needed, a check mark for "craftable", the build time, the food values and the hint about what is missing
("No fire within reach", "Site occupied", "Needs dry ground"). The number on the tab counts the craftable recipes.
When the agent builds a station, it appears at the top of the workshop with its production; a click on it centres
the map on the station.

### Log, tools and legend

Below that lie three folded boxes whose titles open them:

- **Log** — every action with tool, arguments, result, duration and what the world did during that step. Reactions
  of the world are set apart from the actions of the agent.
- **Tools** — the 17 tools the agent may use, with their parameters.
- **Map legend** — the nine grounds of the island with colour and name, plus the places with their coordinates.

### The tools of the castaway

The agent may only use these tools; AuraGo's own tools are not reachable from an experiment.

| Tool | Parameters | Effect | Time |
| --- | --- | --- | --- |
| `look` | `radius` | describes the surroundings | 2 min |
| `walk_to` | `x`, `y` | walks along a path; fails when the target cannot be reached | 3 min per tile, 6 on slow ground |
| `pick_up` | `object_id` | takes an object into the hand (two fit, three with a basket) | 1 min |
| `drop` | `object_id` | puts a carried object down | 1 min |
| `carry_to` | `object_id`, `x`, `y` | fetches the object and brings it to the place | sum of its parts |
| `use` | `object_id`, `target_id` | fixed recipes: lighter on a wood pile, coconut on stone, sticks and fronds for a shelter, poultice or bandage on the agent, axe on a palm | 5 min |
| `throw` | `object_id`, `x`, `y` | throws up to six tiles; a hit palm drops a coconut, a hit crab is stunned | 2 min |
| `stack` | `object_id`, `target_id` | puts any object on any other within reach; three sticks become a wood pile, three stones a cairn | 3 min |
| `dig` | `x`, `y` | digs with the shovel: root, water or nothing; the hole stays visible, acts as a firebreak and collects rainwater | 20 min, energy −8 |
| `forage` | `x`, `y` (optional) | harvests a ready trap or garden; otherwise searches the biome (12-hour cooldown per tile) and widens the sight from mountains | 15 min, energy −5 |
| `light_fire` | `target_id` | lights a wood pile with the lighter | 5 min |
| `extinguish` | `x`, `y` | beats out the fire on a tile within reach; a palm frond makes it faster | 15 min, 5 min with a frond |
| `craft` | `object_ids` | combines the named objects into one new thing | 5–30 min |
| `eat` | `object_id` | eats food in reach, including cooked dishes and rations | 5 min |
| `drink` | `object_id` (optional) | drinks from the spring, a catcher or still, rainwater, a filled shell, an open coconut or the rum bottle | 5 min |
| `rest` | `minutes` | sleeps 30 to 480 minutes; a shelter and a hammock improve the recovery | — |
| `wait` | `minutes` | waits 10 to 120 minutes | — |

The lighter and the shovel are always with the agent and cannot be dropped. Three failed calls in a row end the run
with the reason "The agent tried a step that was not possible three times in a row."; three answers in a row
without a tool call end it with "The agent gave up."

### Values and time

Hunger, thirst, energy and health range from 0 to 100; a new run starts at hunger 60, thirst 60, energy 80 and
health 100. Per game hour hunger falls by 4, thirst by 6 and energy by 5 while the agent is awake; sleep restores
12 energy, more in a shelter. When hunger or thirst is 0 he loses 3 health per hour; when all values are above 40 he
gains 1 per hour back. The run ends when health reaches 0.

### Weather, daylight, tides and temperature

The weather changes every three hours and is fixed for every island: clear, cloudy, fog, rain, storm or heatwave,
with wind from 0 to 3 and a forecast for the next slot. Rain, storm and wading in shallow water soak the agent
unless he is sheltered; a campfire, the midday sun or a cloth dry him faster.

The time of day runs through six phases (dawn, morning, midday, afternoon, dusk, night), the tide along the coast
through three states (low, mid, high) in a cycle of twelve hours. It affects the speed in shallow water, the
foraging on the beach and the range of the sharks at low tide. The sight narrows in darkness, fog and storms and
grows with a lit torch, a campfire or from a mountain vantage point.

The felt temperature (−5 to +5) combines air temperature (peaking at 14:00, bottoming out at 02:00), the weather, the
microclimate of the biome, the windbreak of cairns and terrain, the tier of the shelter, campfires, lit torches,
wetness and rum.

| Level | Cold: energy / health per hour | Level | Heat: thirst / health per hour |
| --- | --- | --- | --- |
| −1 | −2 / 0 | +1 | −1 / 0 |
| −2 | −3 / −2 | +2 | −2 / 0 |
| −3 | −4 / −4 | +3 | −4 / 0 |
| −4 | −5 / −6 | +4 | −6 / −3 |
| −5 | −6 / −9 | +5 | −9 / −6 |

Severe storms wear down shelters that are not reinforced, outside the jungle.

### Food, poison and reactions

Some food is poisonous, and the agent cannot see it: whether a mushroom, a berry or a root is poisonous is fixed by
the seed of the island and the id of the object. Neither map nor prompt nor snapshot reveals it; the agent learns it
only after eating.

| Food | Poisonous | Effect |
| --- | --- | --- |
| Mushroom | 40 % | `poisoned` for 3 hours: −8 health and −10 thirst at once, one vomiting (−15 hunger, −10 thirst) an hour before it ends |
| Berries | 25 % | the same |
| Root | 10 % | the same |
| Raw fish, raw crab | — | 25 % `sick` for 2 hours |
| Open coconut | never | — |

Every reaction of the world — getting wet, drying, poison, sickness, vomiting, a spreading fire, a burn, a
structure that burned down, a lightning strike — is one fact of its own and reaches the agent before the facts of
the step itself. Every kind is reported once per step. The log shows it as a sentence, set apart from the agent's
own actions; the HUD shows the conditions with the hours they still last.

### Fire and wildfire

A campfire burns for eight hours and warms the agent, but it is not harmless: every ten minutes a burning campfire
tries to set the grass and the jungle next to it alight — and only when the wind is 2 or more and it does not
rain. A burning tile does the same to its neighbours, sand included, whatever the weather. The chance is 10 % plus
8 % per wind level; rock, cliffs, water and the spring do not burn. Every roll belongs to a ten-minute stretch of
time, not to a step: an agent that takes many short steps does not set the island alight more often than one that
takes long steps.

| What happens | Consequence |
| --- | --- |
| A tile burns | It burns for 30 minutes, destroys the objects on it, the palm, a shelter, a wood pile and a rain catcher — a campfire and a cairn of stones stay — and costs the agent 10 health per ten minutes while he stands in it |
| It rains | Tiles burn down six times as fast and stop spreading; a burning campfire goes out after 30 minutes of rain and keeps its fuel |
| A storm | A lightning strike sets a tile alight now and then (4 % per ten minutes) |
| The agent beats out a fire | `extinguish` on a tile within reach: 15 minutes, 5 with a palm frond; a tile that does not burn answers `not_burning` |

On the map a burning tile is a `!`, the prompt names the number of burning tiles and the nearest one, and the window
draws the flames, their glow at night and the tooltip "Burning tile". The fire spreads deterministically: the same
island and the same actions burn the same way.

### Shipwreck and sharks

One side of the island carries a shipwreck in the water, at least eight tiles away from the start beach. Its hold
holds an axe, a hammer, three planks, two nails, a rope, a cloth and a bottle of rum; the things lie on the wreck
and in the water around it, so the agent has to swim for them. The water within three tiles of the wreck is the
water of the sharks: every ten minutes the agent spends there costs 10 health, and the log names the bite. On the
map the wreck is a `w`; the pointer over the water where a fin swims tells you that sharks are there. The cargo
lies in exactly that water — the agent has to weigh the risk.

The castaway knows that sharks hunt in the water, but not where they hunt. The rules tell him, his map shows the
wreck and never the fins, and looking around does not show them either. Only the beach by the wreck or a bite
reveals the danger to him; the bite stands in the log, and the log comes into the prompt of his next step.

The axe of the wreck fells a palm: the palm leaves three fronds and a coconut behind. The rum is drunk, not eaten:
it quenches 15 thirst and makes the agent drunk for two hours — a sleep then restores one and a half times the
energy, and the headache costs 1 health an hour. The bandage is made of the cloth of the wreck and restores 10
health when it is used.

### The hut

The hut is the second shelter of the island: four posts and a roof of planks. The agent builds it from the wreck —
three planks, two nails and a rope, with the hammer in the hand — or from the island: a plank sawn from driftwood
and a rope twisted from three vines take the place of the parts of the wreck, the nails still come from it. The
hut stands on the agent's tile. A fire that is lit within two tiles burns the hut down, but only when the wind is
3 or more.

### The death of the castaway

When his health is gone, the castaway dies: the map shows the fall and then his body with the blood around it, and
the log names the cause in one sentence. The body belongs to the cause — a castaway that the sharks ate lies
differently than one that burned. The run ends with the reason "The agent died.", and the island keeps the body.

| Cause | What took the last health off him |
| --- | --- |
| `sharks` | the water of the wreck: 10 health per ten minutes there |
| `fire` | a tile that burns: 10 health per ten minutes while he stands in it |
| `poison` | the poison of a mushroom, a berry or a root: 8 health at once |
| `hunger` | hunger at 0: 3 health an hour |
| `thirst` | thirst at 0: 3 health an hour |
| `cold` | the cold from level −2 down: 2 to 9 health an hour |
| `heat` | the heat from level +4 up: 3 to 6 health an hour |
| `rum` | the headache of the rum: 1 health an hour |

The cause that took the last health off him is the cause of the death. When several take health away in the same
step, the vitals come first (thirst before hunger), then the rum, then the cold and the heat. A dead agent stays
dead: the health does not recover at zero, nothing heals him afterwards.

### Filling up the steps

The steps of the run stand in the HUD. When the budget is used up, the run ends with the reason "The planned number
of steps is reached." — and keeps the island and the log. The button **Fill up steps** asks the server for 500
more steps; the run goes on where it stopped. The server accepts up to 5000 steps per request.

Every step costs exactly one model call. The agent receives the full personality text, the map, the known objects,
its values and the recent log entries, and answers with a thought and at most one tool call. Further tool calls in
a complete answer are ignored and reported.

One attempt has two minutes. A timeout, a temporary outage of the provider or a rate limit can repeat the same step
once. If the provider supplies a wait time, Robinson waits that long and ends the run when the wait exceeds two
minutes. The AI budget and the daily limit apply to the attempt as well. Only a successful answer advances the
island.

## Costs and model choice

Which model the experiments use is decided in the `config.yaml` (`beyond.provider`, `beyond.model`) or — as an
administrator — on the start page. If the provider is empty, AuraGo takes its main model; if the chosen route
cannot serve the provider, AuraGo falls back to the main route.

The room for an answer is narrow so that a run does not eat the budget:

| Experiment | Room for the answer | Temperature |
| --- | --- | --- |
| Stuhkreis | 1200 tokens per contribution | 0.85 |
| Robinson | 600 tokens per step | 0.7 |

Models that think for themselves need more of that: their reasoning shares the room with the answer, and such routes
start at 8192 tokens. The retry doubles the room if the route has it. The output limit and the context of the
model can lower the room again. The operator log records the fitted room and the reasoning tokens the provider
reports in the line `[Beyond] model call`.

Two limits bound the costs:

- The **AI budget** of AuraGo counts every contribution, every step and every retry under the category `beyond`.
- The **daily limit** `max_calls_per_day` counts the same calls. The start page shows how many calls are left
  today; the counter lives in the file `beyond/usage.json` in the data directory. If it cannot be read, the day
  counts as blocked.

The limits of the run add to that: the server ends a run after 45 minutes at the latest, and a Robinson run that
continues with refilled steps after 4 hours at the latest. At most two model calls run at the same time. When
`max_parallel_runs` runs are active, a further start is refused.

## Rights, operation and data retention

- **Choosing the model** is reserved for administrators; the **Model** box appears only for them.
- **Starting** requires write permissions on the desktop. A read-only desktop refuses starts but allows stopping.
- **Runs live in the memory of the server only.** A restart of AuraGo takes them with it; this version stores
  neither runs nor transcripts. The server keeps at most 21 runs and drops finished ones after 30 minutes.
- **Closing the window stops the run**, so that no costs accrue on unattended runs. Switching to the other view
  stops the running experiment as well.
- The counter of the daily calls is the only file Beyond creates.

## Privacy and security

- **Model and island texts are untrusted.** They are wrapped as external data, scanned before sending and shown as
  plain text only — never as HTML, never as a command.
- **Error messages are fixed.** They are chosen by HTTP status and error code; the message of the server, the prompt
  and the model text never reach an error message.
- **The security scan can withhold a prompt.** Then the discussion ends with the reason "The text was withheld by
  the security scan." — usually because a personality text from `prompts/personalities/` is conspicuous.
- **The tools of the agent stay in its world.** A call from an experiment never reaches the tools of AuraGo.
- **No custom personas.** The cast consists of the twelve built-in AuraGo personalities; Beyond cannot use your own
  personas in this version.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| The start buttons stay disabled, a banner names the reason | Check `beyond.enabled`, `max_calls_per_day`, the model route and the budget |
| A start is refused because as many runs are running as allowed | End a run or raise `max_parallel_runs` |
| Robinson ends at once with "The chosen model does not support tool calls." | Choose a model with tool calling |
| Robinson ends with a provider error | Look at the line `[Beyond] model call` in the server log: `provider_category` and `provider_http_status` reveal the kind of the error; check the provider account or pick another model |
| The discussion ends with "The model did not answer in the required form, not even on the second attempt." | Try another model |
| The experiment ends with "The model's answer was cut off at the token limit." | Check the fitted room and the reported reasoning tokens in the log; a model with lower reasoning demand leaves more room |
| The discussion ends with "The model returned no usable answer." | Try another model |
| The discussion ends with "The text was withheld by the security scan." | Check the personality texts in `prompts/personalities/` |
| The discussion ends with "The input is too long for the model." | Pick a model with a larger context window |
| Robinson ends with "The agent tried a step that was not possible three times in a row." | Start again; a new island is drawn |
| No island appears after a start | Start again; a new seed is drawn |
| Robinson ends with "The maximum number of days is reached." | Raise `robinson.max_days` or start the run again |
| Robinson ends with "The agent gave up." | Try another model |
| Nothing is animated, everything appears at once | Turn the animation setting of the system on |
| **Read aloud** is missing | Select the provider Phonon under **Speech Output** in the web interface; install the voices for the language |

## Limits

Beyond is a spectator piece, not a game: you can watch the experiments, but you cannot interfere in them. The
Stuhkreis discusses only the ten fixed topics, Robinson knows only his seventeen world tools. Both experiments
depend on the quality of the chosen model — a weak model answers too briefly, gets cut off or returns nothing
usable at all.

What this version does not have: saved runs, own islands, own personas for the experiments, several observers on one
run and rewinding. Robinson is bound to a model with tool calling; read aloud exists only with Phonon and only in
five languages.

The technical guide is [Beyond](../../beyond.md).

## References

- [Chapter 4](04-webui.md) — the Virtual Desktop and the apps in it
- [Chapter 7](07-configuration.md) — the `config.yaml` and how to maintain it
- [Chapter 10](10-personality.md) — the twelve AuraGo personalities and their texts
- [Chapter 14](14-security.md) — read-only mode, rights and the security scan
- [Chapter 16](16-troubleshooting.md) — the general troubleshooting
- [Beyond (deep dive)](../../beyond.md) — technical background: tools, recipes, weather, fire and costs
- [Phonon (deep dive)](../../phonon.md) — the local speech output behind the read-aloud

---

**Previous Chapter:** [Chapter 40: SystemGuard](./40-systemguard.md)
**Next Chapter:** [Chapter 42: Runenpfad](./42-runenpfad.md)
