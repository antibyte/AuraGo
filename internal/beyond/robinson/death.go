package robinson

// The causes of death. The world names the one that took the last health off the agent, the user
// interface draws a body for it and tells the reason in the log.
const (
	DeathNone   = ""
	DeathSharks = "sharks"
	DeathFire   = "fire"
	DeathPoison = "poison"
	DeathHunger = "hunger"
	DeathThirst = "thirst"
	DeathCold   = "cold"
	DeathHeat   = "heat"
	DeathRum    = "rum"
)

// DeathCauses lists the causes of death; every cause has a body and a sentence in the user
// interface.
var DeathCauses = []string{
	DeathSharks, DeathFire, DeathPoison, DeathHunger,
	DeathThirst, DeathCold, DeathHeat, DeathRum,
}

// harm takes health off the agent and names the cause. The last harm before the end is the cause
// of the death; when it takes the last health off him, he dies at once.
func (w *World) harm(amount float64, cause string) {
	if amount <= 0 {
		return
	}
	w.Agent.Vitals.Health = clampVital(w.Agent.Vitals.Health - amount)
	w.lastHarm = cause
	w.dieIfDead(cause)
}

// dieIfDead ends the agent when his health is gone and names the cause of his death. The cause
// that is named wins; without one the last harm of the world is the cause. The effect names the
// tile he died on, so that the fall is shown where the body lies.
func (w *World) dieIfDead(cause string) {
	if w.Agent.Dead || w.Agent.Vitals.Health > 0 {
		return
	}
	if cause == DeathNone {
		cause = w.lastHarm
	}
	w.Agent.Dead = true
	w.Agent.Cause = cause
	w.note(Fact{Kind: FactDied, Type: cause})
	p := Point{X: w.Agent.X, Y: w.Agent.Y}
	w.noteFX(Effect{Kind: FXDeath, Type: cause, To: &p})
}
