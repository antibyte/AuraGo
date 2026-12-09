package robinson

// Conditions of the agent.
const (
	StatusWet       = "wet"
	StatusPoisoned  = "poisoned"
	StatusSick      = "sick"
	StatusDrunk     = "drunk"
	StatusExhausted = "exhausted"
)

// StatusKinds lists the conditions; the user interface shows a name for each of them.
var StatusKinds = []string{StatusWet, StatusPoisoned, StatusSick, StatusDrunk, StatusExhausted}

// How long a condition lasts and how fast it fades.
const (
	WetMinutes    = 120 // how long the agent stays wet after the rain has stopped
	WetFireFactor = 3   // a burning campfire dries the agent this much faster
	WetSunFactor  = 2   // midday sun dries the agent this much faster

	DrunkMinutes       = 120 // how long the buzz of the rum lasts
	DrunkRestFactor    = 1.5 // the agent rests deeper while it is drunk
	DrunkHealthPerHour = 1   // what the hangover costs an hour

	ExhaustedEnergyThreshold = 10 // energy at or below which exhaustion sets in
	ExhaustedRecoverEnergy   = 25 // energy above which exhaustion clears
)

// Status is one condition of the agent and the minutes it still lasts.
type Status struct {
	Kind    string `json:"kind"`
	Minutes int    `json:"minutes"`
}

// hasStatus reports whether the agent carries the condition.
func (w *World) hasStatus(kind string) bool {
	_, ok := w.statusMinutes(kind)
	return ok
}

// statusMinutes returns the minutes the condition still lasts.
func (w *World) statusMinutes(kind string) (int, bool) {
	for _, s := range w.Agent.Status {
		if s.Kind == kind {
			return s.Minutes, true
		}
	}
	return 0, false
}

// setStatus gives the condition with a fresh duration; a condition the agent already has is renewed.
func (w *World) setStatus(kind string, minutes int) {
	for i := range w.Agent.Status {
		if w.Agent.Status[i].Kind == kind {
			w.Agent.Status[i].Minutes = minutes
			return
		}
	}
	w.Agent.Status = append(w.Agent.Status, Status{Kind: kind, Minutes: minutes})
}

// tickStatus lets the condition run for a number of minutes and reports whether it ran out.
func (w *World) tickStatus(kind string, minutes int) bool {
	for i := range w.Agent.Status {
		if w.Agent.Status[i].Kind != kind {
			continue
		}
		w.Agent.Status[i].Minutes -= minutes
		if w.Agent.Status[i].Minutes > 0 {
			return false
		}
		w.Agent.Status = append(w.Agent.Status[:i], w.Agent.Status[i+1:]...)
		return true
	}
	return false
}

// endStatus takes the condition away at once, as a poultice ends the poison and the sickness.
func (w *World) endStatus(kind string) {
	for i := range w.Agent.Status {
		if w.Agent.Status[i].Kind != kind {
			continue
		}
		w.Agent.Status = append(w.Agent.Status[:i], w.Agent.Status[i+1:]...)
		return
	}
}

// updateDrunk lets the buzz of the rum run out.
func (w *World) updateDrunk(minutes int) {
	w.tickStatus(StatusDrunk, minutes)
}
