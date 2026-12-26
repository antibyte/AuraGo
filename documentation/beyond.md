# Beyond (Beyond normality)

Beyond is a Desktop app for watching four AI experiments. In **Incognito**,
three raccoons try to pass for one human. **The Oracle of Hintertupfingen**
tries to make a preposterous prediction come true. **Stuhlkreis** brings four
personalities together for a late-night debate. **Robinson** strands one agent on an island
with a lighter and a shovel. All four run on the AuraGo host.

## Music and effects

Open **Sound** in any experiment to adjust **Music**, **Ambience** and
**Effects** separately. Move a slider to zero to mute that part. Music and
ambience drop in volume while Phonon reads a line. Stop the run or return
to the programme to silence playback.

Each experiment has its own short instrumental loop. Listen for the coat
and stumbles in Incognito, the latch, shower and wonders in the village,
and the microphone switch and paper notes in Stuhlkreis. Robinson has
surf, steps and sounds for digging, crafting and lighting a fire.
The ElevenLabs music and effects ship with the app. Playback needs no
ElevenLabs account, API key or credits.

## Enable Beyond

Open **Beyond** from the start menu (category AI). The start page shows the
logo, the model in use and the calls left today. When something is missing, a
banner names the reason and the start buttons stay disabled.

```yaml
beyond:
  enabled: true
  provider: ""            # empty = AuraGo's main model
  model: ""
  max_calls_per_day: 3000 # 0 switches the AI off
  max_parallel_runs: 2
  stuhkreis:
    max_turns: 24
    turn_delay_ms: 1500
  robinson:
    max_steps: 2000
    max_days: 7
    seed: 0               # 0 = a new island for every run
```

| Key | Allowed values | Meaning | Default |
| --- | --- | --- | --- |
| `enabled` | `true` / `false` | Switches the app off; starts are refused. | `true` |
| `provider`, `model` | up to 200 characters, no control characters | Empty means AuraGo's main model. | `""` |
| `max_calls_per_day` | 0–100000 | Model calls per day; 0 switches the AI off. | 3000 |
| `max_parallel_runs` | 1–4 | Runs at the same time; a further start is refused as "busy". | 2 |
| `stuhkreis.max_turns` | 4–60 | Contributions of one discussion. | 24 |
| `stuhkreis.turn_delay_ms` | 0–10000 | Pause between two contributions. | 1500 |
| `robinson.max_steps` | 10–10000 | Steps of one survival run. | 2000 |
| `robinson.max_days` | 1–30 | Game days of one survival run. | 7 |
| `robinson.seed` | any 64-bit number | Fixed island; 0 draws a new one for every run. | 0 |

The defaults are set before the YAML is read, so an explicit `0` or `false`
stays a real value. Nothing is clamped: a number outside its range makes the
configuration invalid. A misspelled key is ignored silently: the loader does
not complain about unknown keys, so `max_call_per_day` leaves the default in
place and reports no error.

Administrators pick provider and model on the start page; the choice is written
to `config.yaml` as `beyond.provider` and `beyond.model`. An empty provider
uses the main route.

A start is refused when Beyond is switched off, no model is configured, the
daily budget is used up or the daily call limit is reached. The banner names
the reason with its technical id: "No model is configured." ("no_model"), "The
daily budget is used up." ("budget") or "The daily call limit is reached."
("daily_limit"). Robinson also needs a model that can call tools — otherwise the
run ends at once with "no_tools" ("The chosen model does not support tool
calls.").

A read-only desktop refuses every start; stopping a running experiment stays
possible.

## Pause and resume

Select **Pause** in the header of any running experiment. Wait for **Resume**
and the expiry time before leaving. You can now return to the programme or
close the Beyond window. Keep the browser tab open. In that tab, open Beyond
again, select the experiment under **Paused**, then choose **Resume**.
Choose **Stop** to end it and free its place.

An outstanding model request can finish and count towards the budget. Beyond
holds the answer and starts no further requests while paused. Pauses share
24 hours per run. They preserve the remaining active time (45 minutes,
or four hours for Robinson). The run still occupies one parallel place.
A paused Oracle day also reserves its village. A server restart or revocation
ends the run. The tab stores only its reference, experiment type and expiry.

In the open window, narration and animation continue from the paused position.
Reopening restores the latest server state and transcript. It skips past speech
and animation. If the server has already finished and only playback remains,
you can pause that playback while the window stays open.

## Incognito

Pick a restaurant visit, a kindergarten job interview, an apartment viewing,
a driving test or a wedding speech. You can reshuffle the three personalities
before the start. Each cast is good for one performance. Starting another
performance draws a fresh cast.

The top raccoon sees the room and speaks to the human. The middle one looks
through a buttonhole and handles objects. The bottom one sees the floor
and keeps everyone upright. All three choose independently before a round
is resolved. Taps and nudges travel one seat. A whisper reaches the others
but raises suspicion. The human reacts to what is visible and audible.

Open the coat to see who is losing their balance. The audience can do this
without exposing the trio. Two matching actions advance one of five tasks.
Suspicion reaching 100 or balance reaching zero ends the disguise. The trio
has 15 rounds. The closing panel names the top performer and the rounds
with the biggest mishap and the closest escape.

## The Oracle of Hintertupfingen

The first morning starts with a race. Can the mayor be persuaded to give
Hilda the hen a gold medal? There are 24 stories and eight animals, giving
192 pairings before exclusions for existing ownership.

One start runs a village day from 07:00 to 23:00 in 16 steps. The oracle
can spend seven wonders from a catalogue of 18 interventions. Waiting costs
no wonder. A knock draws a resident to a place, food attracts an animal
and a redirected sign can set up a race. The people involved still get to
approve, bargain or object. The model decides for the oracle and important
witnesses. The host simulates the routines of 16 residents, their animals,
12 buildings, the village square, the pond and the race track.

The village is shared across windows of this Desktop. Only one day can run
at a time. Completing a day saves the outcome, even if the prophecy failed.
Reputation, relationships, ownership and unrepaired damage carry forward.
The village paper keeps the most recent 100 daily results. Starting a new
village requires confirmation and replaces this shared history. A stale
window cannot overwrite a more recent day.

Stopping a simulation before the evening save leaves the previous day
intact. The host can finish while you are still watching the last lines.
Stopping playback after that point leaves the already saved day intact.

### Camera and speech in Incognito and the Oracle

Drag the stage, zoom with the wheel or the plus and minus buttons, and use
**1:1** for an overview. Switch the director back on to follow the action.
Reduced motion starts with a fixed view. Playback speed changes only the
presentation. The server still applies the same model budget and decisions.

Sound starts with the performance. With Phonon selected and both voices installed for your
language, you can turn on spoken lines and adjust the voice mix. Speech is
local, uses the accepted dialogue and does not add model calls. The transcript
remains available if a voice cannot play.

Each raccoon round needs three model decisions and at most one human response,
up to 60 calls before retries. An Oracle day needs at most 16 oracle decisions
and seven witness decisions before retries. There is at most one retry per
decision. A day can continue without further oracle calls after success or
after the last wonder. Opening the paper, changing the camera and previewing
scenes make no model calls.

## Stuhlkreis

1. Open **Stuhlkreis**. Four of the twelve personalities take a seat in the
   illustrated studio. **Reshuffle** draws a new cast. You have ten minutes
   to start a discussion with each cast. Starting again draws fresh guests.
   Configuration and API paths keep the original spelling `stuhkreis`.
2. Choose one of the ten topics — they climb from everyday questions through
   philosophy to the absurd. **Random topic** picks one.
3. Press **Start** to watch the guests debate. The camera follows the speaker
   and frames both guests for direct replies. Click any portrait for a close-up,
   use the wheel to zoom and drag to pan. Double-click for the full stage.
   Switch the director back on to follow the conversation again. Reduced
   motion starts in overview and displays each contribution immediately.
4. **Speed** (1×, 2×, 4×) controls the typewriter and stage effects. The
   scrolling transcript retains the full text, mood, addressee and summary.
   Use the sound controls below the stage to mix music, room, effects and voice.
5. **Read aloud** appears when Phonon is selected in Speech Output and the local voices are ready for the discussion language. It reads contributions and the summary in order with the matching bundled voice for each speaker. Turn it off at any time. The browser remembers the setting.
6. **Stop** ends the discussion and playback. The transcript stays visible.

Each contribution starts with one model call. The speaker's full personality
text and tendencies shape the role. Beyond supplies the discussion, the output
rules and the speaker's name. Seat 0 opens. Each participant speaks once per
round. An addressed person who is still due speaks next, otherwise the next
eligible seat clockwise takes the turn. The model returns a JSON
object with `message`, `mood` and `addressed`. It can get one retry per
contribution.

| First answer | Retry |
| --- | --- |
| Does not fit the form | Plain JSON with a reminder and the usual allowance |
| Cut off at the token limit | Larger allowance if the route has room for it |
| Nothing usable in it | Reminder and a larger allowance when possible |

Stuhlkreis starts with an output allowance of 1,200 tokens. Reasoning routes
start with a target of 8,192 because hidden reasoning shares that allowance.
Both the model's output limit and its available context can lower the allowance.
The operator log records the fitted limit and any reasoning usage the provider
reports. The run ends when the retry fails or the cut answer has no room for
a larger allowance.

After `stuhkreis.max_turns` contributions, Beyond draws one of the four
participants to summarize the whole discussion in their own voice. The summary
has its own entry and uses one additional model call. **Stop** ends the run
at once. Speech playback uses local Phonon for German, English, Spanish, French
and Portuguese. The text remains available in every interface language.

## Robinson

1. Open **Robinson** and pick a personality; **Random** is the default.
2. **Start** generates an island. The seed is shown next to the controls; set
   it as `robinson.seed` to get the same island again. **New island** starts
   another run.
3. Watch the top-down map: water, terrain, decoration, objects, structures and
   the agent, with a caption for the current action. The HUD shows day, clock,
   the four vitals, the weather, the felt temperature with its level, the
   conditions of the agent, what it carries and the steps of the run with the
   button that fills them up. A thought bubble over the figure shows the latest
   thought of the agent for five seconds.
4. The first step centres the camera on the castaway at 4×. Use the wheel or
   the − and + buttons to zoom. Drag to pan. Double-click or press the zoom
   value to see the whole island. The target button finds the castaway again.
   At close range the camera follows the next move. Hover to identify a sprite.
5. **Diary** pairs thoughts with timed actions and harvest alerts. **Workshop**
   shows how many recipes the agent can make here, each ingredient count, cooking
   and building requirements, food values and production progress. Select a camp
   station to centre the camera on it. The agent chooses what to make. The log,
   tools and legend expand below these tabs.
6. **Speed** (1×, 2×, 4×) sets the animation speed. **Stop** ends the run.

The steps of the run are counted in the HUD. A run that has used them up ends
with the reason "limit" and keeps its island: the button that fills the steps
up asks the server for 500 more steps, and the run goes on where it stopped.

Each Robinson model attempt has up to two minutes to finish. A timeout,
temporary provider outage or rate limit can trigger one retry of the same step.
If the provider rate-limits the call and supplies `Retry-After`, Robinson waits
for that delay and ends the run when it exceeds two minutes. A provider error
that survives the retry ends the run with "provider" ("The model provider
reported an error."). The AI budget and daily call limit also apply to the
retry. Only a successful answer advances the island.

The diary tells in plain text what the agent did: below its thought stands the
action of the same step — "digs a hole at 12,14", "lights a fire", "picks up a
coconut". The sentence comes from the tool and its arguments and follows the
language of the diary. A step that failed keeps its cause in the log and gets no
line in the diary.

The island is a 40×28 grid generated from the seed: deep water, shallow water,
sand, grass, jungle, rock, cliffs, a fresh-water spring and a small mountain.
The heights are smoothed before they are cut into the terrains, so the coast of
the island follows a curve and not the staircase of the tiles; on the map the
corners of the land that look to the water are round and the foam breaks on
them. Deep water and cliffs cannot be crossed; shallow water, jungle, rock and
the mountain take twice as long. One side of the island carries the mountain —
north, east or west, drawn from the seed; the south belongs to the start
beach — and its cliff looks to the sea. Every object can be reached from the
start beach. The tiles the agent digs stay holes on the map.

Each step starts with one model call. The castaway receives the full personality
text and tendencies, the map, known objects, vitals and recent log entries.
It answers with a thought and at most one tool call. Further tool calls in a
complete answer are ignored and reported. The default allowance is 600 tokens,
with the same reasoning and context rules as in Stuhlkreis. A cut answer is
discarded in full and can get one retry with a larger allowance. If recovery
fails, the run ends with the token-limit message.

### Tools of the castaway

| Tool | Parameters | Effect | Time |
| --- | --- | --- | --- |
| `look` | `radius` | Describes the surroundings | 2 min |
| `walk_to` | `x`, `y` | Walks along a path; fails when the target cannot be reached | 3 min per tile, 6 on slow ground |
| `pick_up` | `object_id` | Takes an object into the hand (two fit, three with a basket) | 1 min |
| `drop` | `object_id` | Puts a carried object down | 1 min |
| `carry_to` | `object_id`, `x`, `y` | Fetches the object and brings it to the place | sum of its parts |
| `use` | `object_id`, `target_id` | Fixed recipes: lighter on a wood pile, coconut on stone or rock, sticks and palm fronds for a shelter, a poultice on the agent, the axe on a palm, a bandage on the agent | 5 min |
| `throw` | `object_id`, `x`, `y` | Throws up to six tiles; a hit palm drops a coconut, a hit crab is stunned, deep water loses the object | 2 min |
| `stack` | `object_id`, `target_id` | Puts any object on any other within reach: a stone on a frond, a frond on a stone, a tool on a plank. Three sticks or driftwood become a wood pile, three stones a cairn; a pile of mixed things stays a pile | 3 min |
| `dig` | `x`, `y` | Digs with the shovel: root, water or nothing; the hole stays visible on the map, acts as a firebreak and collects rainwater | 20 min, energy −8 |
| `forage` | `x`, `y` (optional) | Harvests a ready trap or garden on the current or a neighbouring tile. Otherwise searches the biome (12-hour cooldown per tile) and widens sight on mountains | 15 min, energy −5 |
| `light_fire` | `target_id` | Lights a wood pile with the lighter | 5 min |
| `extinguish` | `x`, `y` | Beats out the fire on a tile within reach; a palm frond in the hand or within reach makes it faster | 15 min, 5 min with a frond |
| `craft` | `object_ids` | Combines the named objects into one new thing (see below) | 5–30 min |
| `eat` | `object_id` | Eats food in reach, including cooked dishes and packed rations | 5 min |
| `drink` | `object_id` (optional) | Drinks from a spring, full catcher or still, rainwater hole, filled shell, open coconut or rum bottle | 5 min |
| `rest` | `minutes` | Sleeps 30–480 minutes. A nearby shelter and a hammock on the sleeping tile improve recovery | — |
| `wait` | `minutes` | Waits 10–120 minutes | — |

The lighter and the shovel are always with the agent and cannot be dropped.
Three failed calls in a row end the run with "invalid"; three answers in a row
without a tool call end it with "gave_up" ("The agent gave up.").

### Vitals and time

Hunger, thirst, energy and health run from 100 down to 0. Per game hour hunger
falls by 4, thirst by 6 and energy by 5 while awake; resting restores 12, more in
a shelter. Health falls by 3 per hour while hunger or thirst is 0 and recovers by
1 per hour while all vitals are above 40. The run ends when health reaches 0.

### The death of the castaway

When his health is gone, the castaway dies: the map shows the fall and then his
body, with the blood around it, and the log names the cause of the death in one
sentence. The body belongs to the cause, so a castaway that the sharks ate lies
differently than one that burned. The run ends with the reason "dead" and the
island keeps the body on the map.

| Cause | What took the last health off him |
| --- | --- |
| `sharks` | The water of the wreck: 10 health per ten minutes there |
| `fire` | A tile that burns: 10 health per ten minutes while he stands in it |
| `poison` | The poison of a mushroom, a berry or a root: 8 health at once |
| `hunger` | Hunger at 0: 3 health an hour |
| `thirst` | Thirst at 0: 3 health an hour |
| `cold` | The cold from level −2 down: 2 to 9 health an hour |
| `heat` | The heat from level +4 up: 3 to 6 health an hour |
| `rum` | The headache of the rum: 1 health an hour |

The cause that took the last health off him is the cause of the death. When
several take health away in the same step, the vitals come first — thirst
before hunger — then the rum, then the cold and the heat. A dead agent stays
dead: the health does not recover at zero, so nothing heals him afterwards.

### Weather, daylight phases, tides and temperature

The weather changes every three hours and is deterministic per island: `clear`,
`cloudy`, `fog`, `rain`, `storm` or `heatwave`, with wind 0–3 and a forecast
for the next slot. Rain, storm and wading in shallow water soak the agent unless
sheltered; drying is sped up by a campfire, midday sun or a `cloth`.

Daylight advances through six phases (`dawn`, `morning`, `midday`, `afternoon`,
`dusk`, `night`), and coastal tides cycle every 12 hours (`low`, `mid`, `high`),
affecting shallow-water speed, coastal foraging and low-tide shark range. Visibility
narrows in darkness, fog and storms, and grows with a lit torch, campfire or
mountain vantage point.

The felt temperature (−5 freezing to +5 burning) reflects air temperature (peaking
at 14:00, troughing at 02:00), weather, biome microclimate (shade in jungle or under
palms, midday sand heat, mountain/water chill), cairn/terrain windbreaks, shelter
tier (lean-to, rope-reinforced shelter, hut), campfires, lit torches, wetness and
rum. Severe storms wear down unreinforced shelters outside the jungle.

| Level | Cold: energy / health per hour | Level | Heat: thirst / health per hour |
| --- | --- | --- | --- |
| −1 | −2 / 0 | +1 | −1 / 0 |
| −2 | −3 / −2 | +2 | −2 / 0 |
| −3 | −4 / −4 | +3 | −4 / 0 |
| −4 | −5 / −6 | +4 | −6 / −3 |
| −5 | −6 / −9 | +5 | −9 / −6 |

### Food, poison and reactions

Some food is poisonous, and the agent cannot see it: whether a mushroom, a berry or a
root is poisonous is fixed by the island's seed and the object's id and stays out of the
map, the prompt and the snapshot. The agent learns it only after eating.

| Food | Poisonous | Effect |
| --- | --- | --- |
| Mushroom | 40 % | `poisoned` for 3 hours: −8 health and −10 thirst at once, one vomiting (−15 hunger, −10 thirst) an hour before it ends |
| Berries | 25 % | the same |
| Root | 10 % | the same |
| Raw fish, raw crab | — | 25 % `sick` for 2 hours |
| Open coconut | never | — |

Every reaction of the world — getting wet, drying, poison, sickness, vomiting, a spreading
fire, a burn, a structure that burned down, a fire that the rain put out, a lightning
strike — is one fact of the kind `reaction` and reaches the agent before the facts of the
step itself. Every kind is reported once per step. The log shows it as a sentence and sets
it apart from the agent's own actions; the HUD shows the conditions with the hours they
still last.

### Fire and wildfire

A campfire burns for eight hours and warms the agent, but it is not harmless: every ten
minutes a burning campfire tries to set the grass and the jungle next to it alight, and
that only when the wind is 2 or more and it does not rain. A burning tile does the same
to its neighbours, sand included, whatever the weather. The chance is 10 % plus 8 %
per wind level; sand burns half as readily as grass and jungle. Rock, cliffs, water and
the spring do not burn. Every roll belongs to a ten-minute stretch of time, not to a
step: an agent that takes many short steps does not set the island alight more often
than one that takes long steps.

| What happens | Consequence |
| --- | --- |
| A tile burns | It burns for 30 minutes, destroys the objects on it, the palm, a shelter, a wood pile and a rain catcher — a campfire and a cairn of stones stay — and costs the agent 10 health per ten minutes while it stands in it |
| It rains | Tiles burn down six times as fast and stop spreading; a burning campfire goes out after 30 minutes of rain and keeps its fuel, so `light_fire` lights it again |
| A storm | A lightning strike sets a tile alight now and then (4 % per ten minutes) |
| The agent beats out a fire | `extinguish` on a tile within reach: 15 minutes, 5 with a palm frond; a tile that does not burn answers `not_burning` |

The map shows a burning tile as `!`, the prompt names the number of burning tiles and the
nearest one, and the window draws the flames, their glow at night and the tooltip
"Burning tile". Fires spread deterministically: the same island and the same actions burn
the same way.

### Crafting

The agent receives the exact `object_ids` for each available recipe. For a recipe
one item short it can also get a `carry_to` suggestion to fetch a known ingredient
and bring it back to the work site. It can stage materials on the ground over several
trips. The `craft` action checks the full combination, reach, freshness, tools, fire
and site before consuming ingredients. A failed attempt uses a step and leaves the
clock and materials intact.

| Recipe | Ingredients | Makes | Time |
| --- | --- | --- | --- |
| Torch | stick + palm frond + vine | Warms by 6 degrees and lets the agent see two tiles further while it is in the hand or within reach | 10 min |
| Poultice | palm frond + vine | `use` it: ends poison and sickness and restores 25 health | 10 min |
| Basket | vine + 2 palm fronds | Carries one object more while it is in the hand | 15 min |
| Cooked fish | fish at a burning campfire | +35 hunger, never poisonous and never sickening | 5 min |
| Cooked crab | a stunned crab at a burning campfire | +30 hunger, never poisonous and never sickening | 5 min |
| Rain catcher | 3 palm fronds + 2 sticks | A structure on the agent's tile that fills with rain and can be drunk from (45 thirst) | 20 min |
| Bandage | cloth | `use` it: restores 10 health | 10 min |
| Plank | driftwood | A board sawn from the driftwood of the beach | 15 min |
| Rope | 3 vines | A rope twisted from the vines of the jungle | 15 min |
| Hut | 3 planks + 2 nails + a rope, with the hammer in the hand | A structure on the agent's tile: four posts and a roof of planks | 30 min |
| Wood pile | 3 sticks | A pile ready for the lighter | 10 min |
| Cairn | 3 stones | A windbreak that shields a nearby campfire | 10 min |
| Fish trap | 2 sticks + vine + palm frond | One fish per 4 effective hours | 20 min |
| Garden | root + 2 sticks + palm frond | One root per 12 effective hours | 25 min |
| Solar still | cloth + shell + 2 sticks | One drink (+45 thirst) or shell refill per 4 effective hours | 25 min |
| Hammock | rope + 2 palm fronds + 2 sticks | Rest on its tile for 8 extra energy per hour | 20 min |
| Fruit ration | berries + open coconut + palm frond | +42 hunger and +8 thirst, keeps for 7 days in mild weather | 15 min |
| Fish stew | fish + root + open coconut at a burning campfire | +75 hunger and +25 thirst, keeps for 36 hours in mild weather | 15 min |

Roast berries over a fire before packing a ration to remove any poison. Cooking
fish, crab or stew requires a burning campfire within reach. Stun a crab first.
The hammer stays in the agent's hand after building a hut.

### Running a camp

Build a wood pile, cairn, still or hammock on a free land tile. A garden needs grass
or jungle. A trap needs shallow water or sand sharing an edge with shallow water.
Fire can destroy the equipment. A cairn can help protect the camp.

The trap works twice as fast at high tide and pauses at low tide. Rain and storms
double garden growth. Heatwaves pause growth. The still runs in clear weather from
07:00 until 18:00 and works twice as fast in a heatwave during those hours.

Each station holds one yield and waits until collected. Use `forage` on a ready
trap or garden to collect its food independently of the tile's usual cooldown.
Drink near a full still or use a shell to take water away. The next cycle starts
when the station empties. The diary announces a full station once per cycle.

### The shipwreck and the sharks

One side of the island carries a shipwreck in the water, at least eight tiles away from
the start beach. Its hold holds an axe, a hammer, three planks, two nails, a rope, a
cloth and a bottle of rum. The things lie on the wreck and in the water around it, so the
agent has to swim for them. The water within three tiles of the wreck is the water of the
sharks: every ten minutes the agent spends there costs 10 health, and the log names the
bite. The map shows the wreck as `w`. The window names the sharks too: the pointer
over the water where a fin swims says so. Only the tiles that carry a fin answer, and a
thing that lies in that water keeps its own name.

The castaway knows that sharks hunt in the water, but not where they hunt: the rules
tell him that they are out there and what they cost him, his map shows the wreck and
never the fins, and looking around does not show them either. He is told to look before
he swims and to stay in the water as short as he can.

One place of the island leads him to the water: the beach by the shipwreck, the tile of
sand closest to the wreck that he can walk to over the land. When he stands there, the
fins show themselves and his prompt tells him where the water of the sharks is: the
three tiles around the wreck. The cargo of the wreck lies in that water, so he has to
weigh the risk — every ten minutes he swims there, ten health are gone.

Where the sharks hunt he learns the hard way, from the bite that the log names — and the
log is in the prompt of his next step.

The axe of the wreck cuts down a palm: the palm leaves three fronds and a coconut behind.
The rum is drunk, not eaten: it quenches 15 thirst and makes the agent drunk for two
hours — a sleep then restores half as much energy again, and the headache costs 1 health
an hour. The bandage is made of the cloth of the wreck and restores 10 health when it is
used.

### The hut

The hut is the second shelter of the island: four posts and a roof of planks. The agent
builds it from the wreck — three planks, two nails and a rope, with the hammer in
the hand — or from the island: a plank sawn from a driftwood and a rope twisted from three
vines take the place of the ones of the wreck, the nails still come from it. The hut stands
on the agent's tile. A fire that is lit within two tiles burns
the hut down, but only when the wind is 3 or more; with a calmer wind the hut stands.

### What a run costs

The night numbers below were measured on 40 islands (seeds 1 to 40) with an agent that
sits still and keeps its vitals full. The scripted agents that play through the tools with
the limits of the server loop were measured before a campfire needed wind to spark.

| One night, 20:00 to 06:00 | Health lost on average | Worst night of 280 |
| --- | --- | --- |
| Nothing | 66 | 90 |
| A shelter | 33 | 71 |
| A campfire, with no wildfire | 32 | 72 |
| A shelter and a campfire on bare ground | 8 | 42 |
| A shelter and a torch | 9 | 53 |
| A shelter, a torch and a campfire on bare ground | 1 | 22 |
| A shelter and a campfire next to grass or jungle | 25 | 100 |

- One night without protection does not kill; two do.
- A campfire next to grass or jungle sets the island alight in about one night of three
  (105 of 280 nights, and only when the wind is 2 or more and it does not rain); in a
  quarter of the nights the fire reaches the agent's own tile, and an agent that does
  nothing dies in one night of eleven. A campfire on bare ground, with no grass and no
  jungle next to it, started none in 280 nights. Such a spot lay within two tiles of the
  agent's start on every island measured.
- Rain puts a campfire out in two nights out of three and leaves the fuel. A torch is not
  affected by rain. The agent can forage for more vines to craft torches.
- Food availability changes as the agent forages, harvests its camp and gathers
  coconuts. Heat speeds up spoilage. A trap or garden can keep producing over
  several days if the agent returns to collect the harvest.
- The default `robinson.max_steps` is 2000. The HUD can add 500 steps when the
  agent runs out. The configured game-day limit ends the run with "time_limit"
  ("The maximum number of days is reached."), and the daily model budget applies
  as well.

## Costs, limits and safety

- Contributions, steps and their retries count against the AuraGo budget
  (category `beyond`) and the daily limit.
- At most `max_parallel_runs` runs run at the same time; a further start is
  refused as "busy".
- The castaway can only use the tools of the table. AuraGo's own tools are not
  reachable from an experiment.
- Model texts are treated as untrusted data: they are wrapped as external data,
  scanned before sending and shown as plain text only.
- Closing the window requests a stop unless the server confirmed a pause.
  Runs and transcripts are held in memory.
  Completed Oracle days survive restarts as structured facts in the Desktop
  database. Village saves contain no dialogue or prompts.
- A run the user stops ends with the reason "stopped" ("Stopped by you."); a run
  the server takes away — after a read-only switch or a new configuration —
  ends with "revoked" ("The run was ended by the server.").
- With the system setting for reduced motion, contributions appear at once and
  the island is drawn without animation.

## Troubleshooting

| Symptom | Reason | What to do |
| --- | --- | --- |
| The start buttons stay disabled, a banner names the reason | Beyond off, no model, budget or daily limit | Check `beyond.enabled`, `max_calls_per_day`, the model route and the budget |
| A start is refused as "busy" | `max_parallel_runs` is reached | Stop a running experiment or raise the limit |
| The village is busy | A day is already running | Wait for that day to finish or stop it in its window |
| The village has changed | Another window finished a day or started a new village | Check the refreshed village before starting |
| The village cannot be loaded or saved | The Desktop database could not be read or updated | Check storage availability and permissions before retrying |
| Robinson ends at once with "no_tools" | The selected model cannot call tools | Pick a model with tool calling |
| Robinson ends with "provider" | The provider rejected the request or the retry failed | Look for `provider_category` and `provider_http_status` in the server's `[Beyond] model call` entry. Check the selected provider account or pick another configured model with tool calling |
| The discussion ends with "invalid" | The model did not answer in the required form twice | Try another model |
| The experiment ends with "cut" | The output reached the token limit, and the retry either reached its limit or could not increase the allowance | Check the fitted limit and reported reasoning usage. A model with lower reasoning demand can leave more room for the reply |
| The discussion ends with "unusable" | The model answered with nothing the experiment can use, twice | Try another model |
| The discussion ends with "withheld" | The security scan kept the prompt from the provider | Check the personality texts in `prompts/personalities/` |
| The discussion ends with "context" | The prompt does not fit the context of the model | Pick a model with a larger context window |
| Robinson ends with "invalid" | The agent tried a step the island does not allow three times in a row | Start again; a new island is drawn |
| No island appears after a start | The seed produced no valid island | Start again; a new seed is drawn |
| Nothing is animated | Reduced motion is switched on | Turn the animation setting of the system on |
