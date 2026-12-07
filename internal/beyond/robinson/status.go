package robinson

// Conditions of the agent.
const (
	StatusWet = "wet"
)

// How long a condition lasts and how fast it fades.
const (
	WetMinutes    = 120 // how long the agent stays wet after the rain has stopped
	WetFireFactor = 3   // a burning campfire dries the agent this much faster
)

// Status is one condition of the agent and the minutes it still lasts.
type Status struct {
	Kind    string `json:"kind"`
	Minutes int    `json:"minutes"`
}

// hasStatus reports whether the agent carries the condition.
func (w *World) hasStatus(kind string) bool {
	for _, s := range w.Agent.Status {
		if s.Kind == kind {
			return true
		}
	}
	return false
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
