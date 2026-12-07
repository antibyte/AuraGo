package robinson

// Kinds of facts the world produces on its own: what the weather and the temperature do to the
// agent. A tool returns its own facts; these are queued and handed over with the result of the
// step that let the time pass.
const (
	FactWeather     = "weather"
	FactTemperature = "temperature"
	FactReaction    = "reaction"
)

// Kinds of reactions: what the world did to the agent or to the island.
const (
	ReactionWet        = "wet"
	ReactionDried      = "dried"
	ReactionPoisoned   = "poisoned"
	ReactionSick       = "sick"
	ReactionVomited    = "vomited"
	ReactionFireSpread = "fire_spread"
	ReactionBurned     = "burned"
	ReactionDestroyed  = "destroyed"
	ReactionFireOut    = "fire_out"
	ReactionLightning  = "lightning"
	ReactionSharks     = "sharks"
	ReactionDrunk      = "drunk"
)

// ReactionKinds lists the kinds of reactions; the user interface shows a sentence for each of them.
var ReactionKinds = []string{
	ReactionWet, ReactionDried, ReactionPoisoned, ReactionSick, ReactionVomited,
	ReactionFireSpread, ReactionBurned, ReactionDestroyed, ReactionFireOut, ReactionLightning,
	ReactionSharks, ReactionDrunk,
}

// feltUnknown is the level stored before the agent has felt a temperature for the first time.
const feltUnknown = 99

// note queues what the world noticed outside of a tool.
func (w *World) note(facts ...Fact) { w.pendingFacts = append(w.pendingFacts, facts...) }

// noteFX queues an animation hint the world produced outside of a tool.
func (w *World) noteFX(fx ...Effect) { w.pendingFX = append(w.pendingFX, fx...) }

// takePendingFacts hands out the queued facts and empties the queue.
func (w *World) takePendingFacts() []Fact {
	if len(w.pendingFacts) == 0 {
		return nil
	}
	out := w.pendingFacts
	w.pendingFacts = nil
	return out
}

// takePendingFX hands out the queued animation hints and empties the queue.
func (w *World) takePendingFX() []Effect {
	if len(w.pendingFX) == 0 {
		return nil
	}
	out := w.pendingFX
	w.pendingFX = nil
	return out
}

// reactToEnvironment applies what the weather, the temperature and the food do to the agent during
// a step of time: it reports a change of the weather and of the felt temperature, keeps the agent's
// clothes wet while it rains and lets the poison and the sickness run.
func (w *World) reactToEnvironment(minutes int) {
	w.noteWeather()
	w.refreshTemperature()
	w.noteTemperature()
	w.updateWet(minutes)
	w.updatePoison(minutes)
	w.updateDrunk(minutes)
}

// noteWeather reports the weather when it has changed since the last look.
func (w *World) noteWeather() {
	weather := w.Weather()
	if w.lastWeather == "" {
		w.lastWeather = weather.Kind
		return
	}
	if weather.Kind == w.lastWeather {
		return
	}
	w.lastWeather = weather.Kind
	w.note(Fact{Kind: FactWeather, Type: weather.Kind, N: weather.Wind})
}

// noteTemperature reports the felt temperature when its level has changed since the last look.
func (w *World) noteTemperature() {
	if w.lastFelt == feltUnknown {
		w.lastFelt = w.Agent.Felt
		return
	}
	if w.Agent.Felt == w.lastFelt {
		return
	}
	w.lastFelt = w.Agent.Felt
	w.note(Fact{Kind: FactTemperature, N: w.Agent.Felt})
}

// updateWet keeps the agent wet while it rains outside a shelter and dries it otherwise.
func (w *World) updateWet(minutes int) {
	if isWetWeather(w.Weather().Kind) && !w.sheltered() {
		if !w.hasStatus(StatusWet) {
			w.react(ReactionWet)
		}
		w.setStatus(StatusWet, WetMinutes)
		return
	}
	if !w.hasStatus(StatusWet) {
		return
	}
	drying := minutes
	if w.warm() {
		drying *= WetFireFactor
	}
	if w.tickStatus(StatusWet, drying) {
		w.react(ReactionDried)
	}
}

// react queues the fact of a reaction of the world. A kind is reported once per step, however
// often it happens while the step runs.
func (w *World) react(kind string) {
	if w.reacted == nil {
		w.reacted = make(map[string]bool)
	}
	if w.reacted[kind] {
		return
	}
	w.reacted[kind] = true
	w.note(Fact{Kind: FactReaction, Type: kind})
}
