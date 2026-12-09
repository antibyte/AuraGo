package robinson

// How likely a kind of food is poisonous, in percent. Mushrooms, berries and roots are the risky
// food; a coconut never is. Raw fish and raw crab carry their own risk.
const (
	PoisonMushroom = 40
	PoisonBerries  = 25
	PoisonRoot     = 10
	RawSickChance  = 25
)

// What the poison and the sickness do.
const (
	PoisonMinutes = 180 // how long the poison lasts
	SickMinutes   = 120 // how long the sickness lasts
	VomitAfter    = 60  // the agent vomits once, when the poison has this many minutes left
	PoisonHealth  = 8   // health the poison costs at once
	PoisonThirst  = 10  // thirst the poison costs at once
	VomitHunger   = 15  // hunger the vomiting costs
	VomitThirst   = 10  // thirst the vomiting costs
)

// Seeds of the hidden properties, so that they do not repeat the patterns of the terrain.
const (
	poisonSeed = 0x504F4953
	sickSeed   = 0x5349434B
)

// poisonChance returns the share of a kind of food that is poisonous, in percent.
func poisonChance(typ string) int {
	switch typ {
	case TypeMushroom:
		return PoisonMushroom
	case TypeBerries:
		return PoisonBerries
	case TypeRoot:
		return PoisonRoot
	default:
		return 0
	}
}

// poisonous reports whether an object is poisonous. It is a pure function of the island's seed and
// the object's id, so an island always has the same poisonous food, and nothing of it reaches the
// agent or the client before the agent has eaten it.
func (w *World) poisonous(o *Object) bool {
	chance := poisonChance(o.Type)
	if chance <= 0 {
		return false
	}
	return int(lattice(w.DerivedSeed^poisonSeed, o.ID, 0)*100) < chance
}

// makesSick reports whether the raw fish or the raw crab of this object makes the agent sick.
func (w *World) makesSick(o *Object) bool {
	if o.Type != TypeFish && o.Type != TypeCrab {
		return false
	}
	return int(lattice(w.DerivedSeed^sickSeed, o.ID, 0)*100) < RawSickChance
}

// digest applies what a food does to the agent besides its hunger and thirst: spoilage, poison or
// sickness. Roasted or cooked food is safe unless it has spoiled.
func (w *World) digest(o *Object) {
	v := &w.Agent.Vitals
	switch {
	case o.Spoiled:
		w.setStatus(StatusSick, SickMinutes)
		w.react(ReactionSpoiled)
	case o.Cooked:
		return
	case o.Poison:
		w.setStatus(StatusPoisoned, PoisonMinutes)
		w.harm(PoisonHealth, DeathPoison)
		v.Thirst = clampVital(v.Thirst - PoisonThirst)
		w.react(ReactionPoisoned)
	case w.makesSick(o):
		w.setStatus(StatusSick, SickMinutes)
		w.react(ReactionSick)
	}
}

// updatePoison lets the poison and the sickness run for a number of minutes. The agent vomits once
// while the poison works: in the step in which the poison falls to VomitAfter minutes.
func (w *World) updatePoison(minutes int) {
	if minutes <= 0 {
		return
	}
	if left, ok := w.statusMinutes(StatusPoisoned); ok && left > VomitAfter && left-minutes <= VomitAfter {
		v := &w.Agent.Vitals
		v.Hunger = clampVital(v.Hunger - VomitHunger)
		v.Thirst = clampVital(v.Thirst - VomitThirst)
		w.react(ReactionVomited)
	}
	w.tickStatus(StatusPoisoned, minutes)
	w.tickStatus(StatusSick, minutes)
}
