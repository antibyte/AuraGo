package robinson

// Kinds of facts the world produces on its own: what the weather and the temperature do to the
// agent. A tool returns its own facts; these are queued and handed over with the result of the
// step that let the time pass.
const (
	FactWeather     = "weather"
	FactPhase       = "phase"
	FactTemperature = "temperature"
	FactReaction    = "reaction"
)

// Kinds of reactions: what the world did to the agent or to the island.
const (
	ReactionWet              = "wet"
	ReactionDried            = "dried"
	ReactionPoisoned         = "poisoned"
	ReactionSick             = "sick"
	ReactionVomited          = "vomited"
	ReactionFireSpread       = "fire_spread"
	ReactionBurned           = "burned"
	ReactionDestroyed        = "destroyed"
	ReactionFireOut          = "fire_out"
	ReactionLightning        = "lightning"
	ReactionSharks           = "sharks"
	ReactionDrunk            = "drunk"
	ReactionExhausted        = "exhausted"
	ReactionBadRest          = "bad_rest"
	ReactionShelterDamaged   = "shelter_damaged"
	ReactionShelterCollapsed = "shelter_collapsed"
	ReactionFlotsam          = "flotsam"
	ReactionSpoiled          = "spoiled"
	ReactionCrabFled         = "crab_fled"
	ReactionTorchOut         = "torch_out"
	ReactionPalmEmpty        = "palm_empty"
	ReactionInterrupted      = "interrupted"
)

// ReactionKinds lists the kinds of reactions; the user interface shows a sentence for each of them.
var ReactionKinds = []string{
	ReactionWet, ReactionDried, ReactionPoisoned, ReactionSick, ReactionVomited,
	ReactionFireSpread, ReactionBurned, ReactionDestroyed, ReactionFireOut, ReactionLightning,
	ReactionSharks, ReactionDrunk,
	ReactionExhausted, ReactionBadRest, ReactionShelterDamaged, ReactionShelterCollapsed,
	ReactionFlotsam, ReactionSpoiled, ReactionCrabFled, ReactionTorchOut,
	ReactionPalmEmpty, ReactionInterrupted,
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
	w.notePhase()
	w.refreshTemperature()
	w.noteTemperature()
	w.updateWet(minutes)
	w.updatePoison(minutes)
	w.updateDrunk(minutes)
}

// notePhase reports the daylight phase when it changes.
func (w *World) notePhase() {
	phase := w.Clock.DayPhase()
	if w.lastPhase == "" {
		w.lastPhase = phase
		return
	}
	if phase == w.lastPhase {
		return
	}
	w.lastPhase = phase
	w.note(Fact{Kind: FactPhase, Type: phase})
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

// updateWet keeps the agent wet while it rains outside a shelter or wades in shallow water, and
// dries it otherwise (faster by a campfire or in the midday sun).
func (w *World) updateWet(minutes int) {
	wx := w.Weather()
	wetWeather := isWetWeather(wx.Kind) && !w.sheltered()
	wading := w.At(w.Agent.X, w.Agent.Y) == ShallowWater
	if wetWeather || wading {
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
	} else if (wx.Kind == WeatherClear || wx.Kind == WeatherHeatwave) && w.Clock.DayPhase() == PhaseMidday && !w.sheltered() {
		drying *= WetSunFactor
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
