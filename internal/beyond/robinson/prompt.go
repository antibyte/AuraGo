package robinson

import (
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"unicode/utf8"

	"aurago/internal/beyond"
	"aurago/internal/security"
)

// Task is the sentence the agent receives as its task.
const Task = "Du bist alleine auf einer einsamen Insel und musst überleben."

// Limits of one step's prompt.
const (
	// MaxPromptRunes is the target length for the role and world prompts together.
	MaxPromptRunes  = 24000
	MaxKnownObjects = 40
	MaxLogEntries   = 12
	MaxFactsInLog   = 12
	minUserRunes    = 1500
)

// PromptInput is everything one step's prompt is built from.
type PromptInput struct {
	PersonaName   string
	PersonaBody   string
	PersonaTraits string
	Locale        string
	World         *World
	// Log holds the entries of the last steps, oldest first.
	Log []Entry
}

// Build returns the system and the user prompt of one step. Everything the agent sees is wrapped
// as external data; the call to act stays outside of it. The persona is kept in full for the
// model-context check.
func Build(in PromptInput) (system, user string) {
	system = buildSystem(in)
	budget := MaxPromptRunes - utf8.RuneCountInString(system)
	if budget < minUserRunes {
		budget = minUserRunes
	}
	log := in.Log
	if len(log) > MaxLogEntries {
		log = log[len(log)-MaxLogEntries:]
	}
	objects := MaxKnownObjects
	for {
		out := renderUser(in, log, objects)
		if utf8.RuneCountInString(out) <= budget {
			return system, out
		}
		if len(log) > 0 {
			log = log[1:]
			continue
		}
		if objects > 10 {
			objects -= 10
			continue
		}
		return system, out
	}
}

func buildSystem(in PromptInput) string {
	var b strings.Builder
	b.WriteString("You are alone on a deserted island and must survive.\n")
	b.WriteString("Your task: \"")
	b.WriteString(Task)
	b.WriteString("\"\n\n")
	b.WriteString("Act as the island's castaway.")
	if name := strings.TrimSpace(in.PersonaName); name != "" {
		b.WriteString(" Here your name is ")
		b.WriteString(name)
		b.WriteString(".")
	}
	if body := strings.TrimSpace(in.PersonaBody); body != "" {
		b.WriteString("\n\nYour personality:\n")
		b.WriteString(body)
		if traits := strings.TrimSpace(in.PersonaTraits); traits != "" {
			b.WriteString("\n\nYour tendencies: ")
			b.WriteString(traits)
		}
		b.WriteString("\n\n" + beyond.PersonaRoleGuidance)
	}
	b.WriteString("\n\nRules:\n")
	b.WriteString("- Choose exactly one tool per step and call it once.\n")
	b.WriteString("- The text you write next to the tool call is your inner voice. Write it in ")
	b.WriteString(beyond.LanguageName(in.Locale))
	b.WriteString(", the language of the user interface, in one to three sentences.\n")
	b.WriteString("- Coordinates are x (column, 0 to 39) and y (row, 0 to 27) as on the map.\n")
	b.WriteString("- Use only object ids that are listed; ids are numbers. The id 0 stands for your lighter.\n")
	b.WriteString("- You carry at most two objects. Your lighter and your shovel are always with you and cannot be dropped.\n")
	b.WriteString("- Every tool takes time: hunger, thirst and energy fall.\n")
	b.WriteString("- The weather changes every three hours: clear, cloudy, fog, rain, storm or heatwave, with wind from 0 to 3. A forecast hints at the next slot. Rain and storm soak you (wading in shallow water also wets you) unless you stand in a shelter.\n")
	b.WriteString("- Daylight passes through dawn, morning, midday, afternoon, dusk and night; tides cycle between low, mid and high (affecting shallow water speed, foraging and low-tide shark range). Visibility drops at night, in fog and in storms, and grows with a lit torch, campfire or from high rock/mountain ground.\n")
	b.WriteString("- You feel the temperature as a level from -5 (freezing) to +5 (burning), shaped by time of day, weather, wind, biome microclimate (shade in jungle or under palms, hot midday sand, chilly mountains/water) and shelter tier. Cold costs energy and health; heat costs thirst and health.\n")
	b.WriteString("- A burning campfire within two tiles warms you by 10 degrees and can be refueled with sticks, driftwood, planks or palm fronds. A lean-to shelter warms by 6, a rope-reinforced shelter by 8 (stormproof), and a wooden hut by 10 (stormproof); severe storms wear down unreinforced shelters outside the jungle. A stone cairn breaks wind and shields nearby campfires from sparks and rain.\n")
	b.WriteString("- A hut is four posts and a roof of boards; it burns down if an unshielded fire is lit within two tiles when wind is 3 or more.\n")
	b.WriteString("- Perishable food spoils over time (faster in heat); cooking fish, crab, or roasting mushrooms/roots/berries at a burning campfire extends freshness and removes poison/sickness. Crabs scuttle and flee when approached unless stunned; dug holes stop wildfire spread and collect rainwater.\n")
	b.WriteString("- On one side of the island a shipwreck lies in the water. Its hold holds an axe, a hammer, planks, nails, a rope, cloth and a bottle of rum. Swim in, take what you need and get out again.\n")
	fmt.Fprintf(&b, "- Sharks hunt in some of the water around the island and you do not know where: every ten minutes you swim where they hunt they take %d health off you (less with an axe in hand). Look before you swim, do not stay in the water longer than you must and get out again.\n", SharkDamage)
	b.WriteString("- An axe in your hand fells a palm (gives three fronds, two sticks and a coconut) or chops driftwood/planks into sticks. A shell can carry fresh water; cloth dries wet clothes; a hammer breaks rock for stones and repairs shelters.\n")
	b.WriteString("- A bandage heals 10. The rum of the wreck is drunk, not eaten: it makes you drunk for two hours, you sleep deep in it, but you lose one health every hour while it lasts.\n")
	b.WriteString("- Fresh water is at the spring (the * tile); an open coconut is food and water.\n")
	b.WriteString("- On one side of the island a small mountain rises (the ^ tiles); it is slow to climb and its cliff (#) looks to the sea, and a cliff cannot be walked over.\n")
	b.WriteString("- Food can be poisonous: a mushroom, a berry or a root sometimes is, and you only learn it after you have eaten it. Raw fish and raw crab can make you sick for two hours.\n")
	fmt.Fprintf(&b, "- Fire spreads: a burning campfire sets grass and jungle next to it alight when the wind is %d or more, a burning tile spreads whatever the weather. A burning tile burns for %d minutes, hurts you and burns what stands on it. Rain puts burning tiles out quickly and a campfire after %d minutes of rain; its fuel stays. Beat a fire out with extinguish: %d minutes, %d with a palm frond in your hand or within reach.\n", CampfireSparkWind, FireTileMinutes, FireRainMinutes, ExtinguishMinutes, ExtinguishFrondMinutes)
	b.WriteString("- You can make new things with craft (object_ids = the objects you combine): ")
	for i, r := range recipes {
		if i > 0 {
			b.WriteString("; ")
		}
		b.WriteString(recipeText(r))
	}
	b.WriteString(". Cooked food is never poisonous and never makes you sick. Use a poultice (use with its object_id) to end poison and sickness and to heal. A basket in your hand lets you carry one object more; a torch warms you by ")
	fmt.Fprintf(&b, "%d degrees and lets you see %d tiles further.\n", TorchWarmth, TorchSight)
	b.WriteString("- Use carry_to to stage materials on one tile, then stand there and craft from fresh items within reach. Use only one recipe at a time. A wood pile can be lit, a cairn shields a fire. Build new camp equipment on a free land tile.\n")
	b.WriteString("- Set a fish_trap in shallows or on sand directly beside them (4 hours, twice as fast at high tide, stops at low tide). Plant a garden on grass or jungle (12 hours, rain doubles growth, heat pauses it). Use forage on the ready tile for fish or a root, even during forage cooldown. Each refills after harvest.\n")
	b.WriteString("- A solar_still supplies one drink or shell refill after four clear daylight hours (07-18, twice as fast in heat). Rest on a hammock for 8 extra energy/hour. Fruit rations (+42 hunger, +8 thirst) keep for a week in mild weather. Roast berries first to remove possible poison. Fish stew restores 75 hunger and 25 thirst.\n")
	b.WriteString("- Plan ahead: water first, then food, then fire and shelter before a cold night.\n")
	return b.String()
}

// Give the model executable combinations and at most three near misses.
// Keep the order stable, including when several ingredients would fit.
func writeCraftOptions(b *strings.Builder, w *World, known []*Object) {
	shop := w.workshop()
	var ready, plans []string
	for _, r := range recipes {
		if ids := shop.Ready[r.Name]; len(ids) != 0 {
			encoded, _ := json.Marshal(ids)
			ready = append(ready, fmt.Sprintf("%s object_ids=%s", r.Name, encoded))
			continue
		}
		if len(plans) == 3 {
			continue
		}
		var missing string
		var count, total int
		for typ, need := range r.Needs {
			total += need
			if need > shop.Stock[typ] {
				count += need - shop.Stock[typ]
				missing = typ
			}
		}
		if count == 0 {
			plans = append(plans, r.Name+" blocked: "+shop.Blocked[r.Name])
		} else if count == 1 && total > 1 && shop.Blocked[r.Name] == "" {
			plans = append(plans, r.Name+" needs one more "+missing+carryHint(w, known, missing))
		}
	}
	if len(ready) > 0 {
		fmt.Fprintf(b, "Ready to craft: %s\n", strings.Join(ready, "; "))
	}
	if len(plans) > 0 {
		fmt.Fprintf(b, "Nearby recipes: %s\n", strings.Join(plans, "; "))
	}
}

// Only suggest a round trip for an ingredient the agent already knows about.
func carryHint(w *World, known []*Object, typ string) string {
	if len(w.hand()) >= w.carryLimit() {
		return ""
	}
	for _, o := range known {
		if o.Type != typ || o.Carried || o.Spoiled || w.inReach(o.X, o.Y) || w.hasOnTop(o.ID) || liveCrab(o) {
			continue
		}
		if w.burning(o.X, o.Y) || w.sharksSeen && w.sharkWater(o.X, o.Y) {
			continue
		}
		if _, _, ok := w.Path(w.agentPoint(), Point{X: o.X, Y: o.Y}); ok {
			return fmt.Sprintf(" (carry_to object_id=%d x=%d y=%d)", o.ID, w.Agent.X, w.Agent.Y)
		}
	}
	return ""
}

func renderUser(in PromptInput, log []Entry, objects int) string {
	w := in.World
	w.refreshTemperature()
	var b strings.Builder
	b.WriteString("Map of the island (x = column, y = row):\n")
	b.WriteString(w.Map())
	b.WriteString("\n\nPlaces (name at x,y radius):\n")
	for _, p := range w.Places {
		fmt.Fprintf(&b, "- %s at %d,%d radius %d\n", p.ID, p.X, p.Y, p.Radius)
	}
	known := w.KnownObjects()
	if len(known) > objects {
		known = known[:objects]
	}
	fmt.Fprintf(&b, "\nKnown objects (nearest first, at most %d):\n", MaxKnownObjects)
	for _, o := range known {
		note := ""
		if o.Stack != 0 {
			note = fmt.Sprintf(" (stacked on %d)", o.Stack)
		}
		if o.Stunned {
			note += " (stunned)"
		}
		if o.Cooked {
			note += " (roasted)"
		}
		if o.Spoiled {
			note += " (spoiled)"
		} else if o.Freshness > 0 && o.Freshness < 50 {
			note += fmt.Sprintf(" (freshness %d%%)", o.Freshness)
		}
		if o.Type == TypeTorch {
			if o.Lit {
				note += fmt.Sprintf(" (lit, %d min)", o.Fuel)
			} else {
				note += " (unlit)"
			}
		}
		if o.Water > 0 {
			note += fmt.Sprintf(" (water %d)", o.Water)
		}
		fmt.Fprintf(&b, "- %d %s at %d,%d%s\n", o.ID, o.Type, o.X, o.Y, note)
	}
	b.WriteString("\nState:\n")
	fmt.Fprintf(&b, "- day %d, %02d:%02d (%s), tide %s, sight %d tiles\n", w.Clock.Day, w.Clock.Minutes/60, w.Clock.Minutes%60, w.Clock.DayPhase(), w.Tide(), w.sight())
	fmt.Fprintf(&b, "- position %d,%d on %s\n", w.Agent.X, w.Agent.Y, w.At(w.Agent.X, w.Agent.Y).String())
	if p, ok := w.sharksInSight(); ok {
		fmt.Fprintf(&b, "- sharks: you see them in the water around the shipwreck at %d,%d, within %d tiles of it\n", p.X, p.Y, SharkRange)
	}
	v := w.Agent.Vitals
	fmt.Fprintf(&b, "- vitals: hunger %.0f, thirst %.0f, energy %.0f, health %.0f\n", v.Hunger, v.Thirst, v.Energy, v.Health)
	weather := w.Weather()
	forecast := ""
	if weather.NextKind != "" {
		forecast = fmt.Sprintf(", next %s wind %d", weather.NextKind, weather.NextWind)
	}
	fmt.Fprintf(&b, "- weather: %s, wind %d, until %02d:%02d%s\n", weather.Kind, weather.Wind, weather.Until/60, weather.Until%60, forecast)
	fmt.Fprintf(&b, "- temperature: %.1f degrees, felt level %+d (%d freezing to +%d burning)\n", w.Agent.Temp, w.Agent.Felt, MinFelt, MaxFelt)
	if len(w.Agent.Status) > 0 {
		conditions := make([]string, 0, len(w.Agent.Status))
		for _, s := range w.Agent.Status {
			conditions = append(conditions, fmt.Sprintf("%s (%d min)", s.Kind, s.Minutes))
		}
		fmt.Fprintf(&b, "- conditions: %s\n", strings.Join(conditions, ", "))
	}
	if len(w.Fires) > 0 {
		nearest := w.Fires[0]
		best := abs(nearest.X-w.Agent.X) + abs(nearest.Y-w.Agent.Y)
		for _, f := range w.Fires[1:] {
			if d := abs(f.X-w.Agent.X) + abs(f.Y-w.Agent.Y); d < best {
				nearest, best = f, d
			}
		}
		fmt.Fprintf(&b, "- fires: %d burning tiles (the ! tiles on the map), nearest at %d,%d\n", len(w.Fires), nearest.X, nearest.Y)
	}
	fmt.Fprintf(&b, "- tools: lighter, shovel; carrying %d of %d:", len(w.hand()), w.carryLimit())
	for _, o := range w.hand() {
		fmt.Fprintf(&b, " %d %s", o.ID, o.Type)
	}
	b.WriteString("\n")
	writeCraftOptions(&b, w, known)
	structures := 0
	for _, s := range w.Structures {
		if !s.Removed {
			structures++
		}
	}
	if structures > 0 {
		b.WriteString("\nStructures:\n")
		for _, s := range w.Structures {
			if s.Removed {
				continue
			}
			state := ""
			if s.Kind == StructureCampfire {
				if s.Burning {
					state = fmt.Sprintf(" (burning, %d minutes of fuel)", s.Fuel)
				} else {
					state = " (burned out)"
				}
			}
			if s.Goal > 0 {
				state = fmt.Sprintf(" (%d%%)", s.Progress*100/s.Goal)
				if s.Progress == s.Goal {
					state = " (ready, forage here)"
					if s.Kind == StructureStill {
						state = " (ready, drink here)"
					}
				}
			}
			if s.Kind == StructureRainCatcher {
				if s.Water >= RainCatcherMinutes {
					state = " (full, drink with drink)"
				} else {
					state = fmt.Sprintf(" (empty, %d of %d minutes of rain)", s.Water, RainCatcherMinutes)
				}
			}
			if s.Kind == StructureShelter || s.Kind == StructureHut {
				if s.Reinforced && s.Kind == StructureShelter {
					state = fmt.Sprintf(" (reinforced, durability %d%%)", s.Durability)
				} else if s.Durability > 0 && s.Durability < 100 {
					state = fmt.Sprintf(" (durability %d%%)", s.Durability)
				}
			}
			if s.Kind == StructureCairn {
				state = " (windbreak & fire shield)"
			}
			fmt.Fprintf(&b, "- %d %s at %d,%d%s\n", s.ID, s.Kind, s.X, s.Y, state)
		}
	}
	if holes := w.waterHolePoints(); len(holes) > 0 {
		b.WriteString("\nWater holes:\n")
		for _, h := range holes {
			fmt.Fprintf(&b, "- rainwater hole at %d,%d\n", h.X, h.Y)
		}
	}
	if len(log) > 0 {
		b.WriteString("\nLog of your last steps (oldest first):\n")
		for _, e := range log {
			b.WriteString("- ")
			b.WriteString(renderEntry(e))
			b.WriteString("\n")
		}
	}
	return security.IsolateExternalData(b.String()) + "\n\nChoose the next tool."
}

// renderEntry renders one log entry in a compact, language-neutral form.
func renderEntry(e Entry) string {
	var b strings.Builder
	fmt.Fprintf(&b, "step %d: %s", e.Step, e.Tool)
	for _, part := range renderArgs(e.Args) {
		b.WriteString(" ")
		b.WriteString(part)
	}
	if e.OK {
		fmt.Fprintf(&b, " result ok, %d min", e.Minutes)
	} else {
		fmt.Fprintf(&b, " result failed: %s", e.Error)
	}
	shown := e.Facts
	more := 0
	if len(shown) > MaxFactsInLog {
		more = len(shown) - MaxFactsInLog
		shown = shown[:MaxFactsInLog]
	}
	for _, f := range shown {
		b.WriteString("; ")
		b.WriteString(renderFact(f))
	}
	if more > 0 {
		fmt.Fprintf(&b, "; +%d more", more)
	}
	return b.String()
}

func renderArgs(a Args) []string {
	var parts []string
	if a.X != nil {
		parts = append(parts, fmt.Sprintf("x=%d", *a.X))
	}
	if a.Y != nil {
		parts = append(parts, fmt.Sprintf("y=%d", *a.Y))
	}
	if a.ObjectID != nil {
		parts = append(parts, fmt.Sprintf("object_id=%d", *a.ObjectID))
	}
	if a.TargetID != nil {
		parts = append(parts, fmt.Sprintf("target_id=%d", *a.TargetID))
	}
	if len(a.ObjectIDs) > 0 {
		ids := make([]string, 0, len(a.ObjectIDs))
		for _, id := range a.ObjectIDs {
			ids = append(ids, strconv.Itoa(id))
		}
		parts = append(parts, "object_ids=["+strings.Join(ids, ",")+"]")
	}
	if a.Radius != nil {
		parts = append(parts, fmt.Sprintf("radius=%d", *a.Radius))
	}
	if a.Minutes != nil {
		parts = append(parts, fmt.Sprintf("minutes=%d", *a.Minutes))
	}
	return parts
}

func renderFact(f Fact) string {
	parts := []string{f.Kind}
	if f.Object != 0 {
		parts = append(parts, fmt.Sprintf("object=%d", f.Object))
	}
	if f.Type != "" {
		parts = append(parts, "type="+f.Type)
	}
	if f.Target != 0 {
		parts = append(parts, fmt.Sprintf("target=%d", f.Target))
	}
	if f.X != nil && f.Y != nil {
		parts = append(parts, fmt.Sprintf("at %d,%d", *f.X, *f.Y))
	}
	if f.N != 0 {
		parts = append(parts, fmt.Sprintf("n=%d", f.N))
	}
	return strings.Join(parts, " ")
}
