package robinson

import "testing"

// TestTheSharksKillTheAgentAndNameTheCause pins that the sharks that eat the agent are the cause of
// his death, that the world tells the step about it and that the animation of the fall is asked for.
func TestTheSharksKillTheAgentAndNameTheCause(t *testing.T) {
	w := testWorld(t)
	w.wreck = Point{X: 12, Y: 12}
	w.set(11, 12, ShallowWater)
	w.Agent.X, w.Agent.Y = 11, 12
	w.Agent.Vitals.Health = 5
	w.advance(60, false)
	if !w.Agent.Dead {
		t.Fatalf("the sharks did not kill the agent: %+v", w.Agent.Vitals)
	}
	if w.Agent.Cause != DeathSharks {
		t.Fatalf("the cause of the death is %q, want %q", w.Agent.Cause, DeathSharks)
	}
	facts := w.takePendingFacts()
	dead := false
	for _, f := range facts {
		if f.Kind == FactDied {
			dead = true
			if f.Type != DeathSharks {
				t.Fatalf("the fact of the death names %q, want %q", f.Type, DeathSharks)
			}
		}
	}
	if !dead {
		t.Fatalf("the world did not report the death: %+v", facts)
	}
	fx := w.takePendingFX()
	fell := false
	for _, e := range fx {
		if e.Kind == FXDeath {
			fell = true
			if e.Type != DeathSharks {
				t.Fatalf("the animation of the fall names %q, want %q", e.Type, DeathSharks)
			}
		}
	}
	if !fell {
		t.Fatalf("the world did not ask for the fall: %+v", fx)
	}
}

// TestTheFireKillsTheAgentAndNamesTheCause pins the fire as a cause of death.
func TestTheFireKillsTheAgentAndNamesTheCause(t *testing.T) {
	w := testWorld(t)
	w.Agent.Vitals.Health = 5
	w.Fires = []Fire{{X: w.Agent.X, Y: w.Agent.Y, Minutes: 30}}
	w.advance(60, false)
	if !w.Agent.Dead {
		t.Fatalf("the fire did not kill the agent: %+v", w.Agent.Vitals)
	}
	if w.Agent.Cause != DeathFire {
		t.Fatalf("the cause of the death is %q, want %q", w.Agent.Cause, DeathFire)
	}
}

// TestThePoisonKillsTheAgentAndNamesTheCause pins the poison as a cause of death.
func TestThePoisonKillsTheAgentAndNamesTheCause(t *testing.T) {
	w := testWorld(t)
	w.Agent.Vitals.Health = 5
	food := foodWith(t, w, TypeMushroom, func(o *Object) bool { return o.Poison })
	res := Dispatch(w, call(ToolEat, Args{ObjectID: intp(food.ID)}))
	if res.Error != "" {
		t.Fatalf("the agent could not eat: %s", res.Error)
	}
	if !w.Agent.Dead {
		t.Fatalf("the poison did not kill the agent: %+v", w.Agent.Vitals)
	}
	if w.Agent.Cause != DeathPoison {
		t.Fatalf("the cause of the death is %q, want %q", w.Agent.Cause, DeathPoison)
	}
	// The death travels with the step: the log names the cause and the window asks for the fall.
	dead := false
	for _, f := range res.Facts {
		if f.Kind != FactDied {
			continue
		}
		dead = true
		if f.Type != DeathPoison {
			t.Fatalf("the fact of the death names %q, want %q", f.Type, DeathPoison)
		}
	}
	if !dead {
		t.Fatalf("the step does not report the death: %+v", res.Facts)
	}
	fell := false
	for _, e := range res.FX {
		if e.Kind != FXDeath {
			continue
		}
		fell = true
		if e.Type != DeathPoison {
			t.Fatalf("the animation of the fall names %q, want %q", e.Type, DeathPoison)
		}
		if e.To == nil || e.To.X != w.Agent.X || e.To.Y != w.Agent.Y {
			t.Fatalf("the fall is shown on %v, want the tile of the agent %d,%d", e.To, w.Agent.X, w.Agent.Y)
		}
	}
	if !fell {
		t.Fatalf("the step does not ask for the fall: %+v", res.FX)
	}
}

// TestTheHungerAndTheThirstKillTheAgentAndNameTheCause pins that an agent without food and without
// water dies of it and that the cause names what was missing.
func TestTheHungerAndTheThirstKillTheAgentAndNameTheCause(t *testing.T) {
	w := testWorld(t)
	// Starving costs three health an hour, so one health is enough to run out of.
	w.Agent.Vitals.Health = 1
	w.Agent.Vitals.Hunger = 0
	w.Agent.Vitals.Thirst = 0
	w.advance(60, false)
	if !w.Agent.Dead {
		t.Fatalf("the thirst did not kill the agent: %+v", w.Agent.Vitals)
	}
	if w.Agent.Cause != DeathThirst {
		t.Fatalf("the cause of the death is %q, want %q", w.Agent.Cause, DeathThirst)
	}

	hungry := testWorld(t)
	hungry.Agent.Vitals.Health = 1
	hungry.Agent.Vitals.Hunger = 0
	hungry.Agent.Vitals.Thirst = 40
	hungry.advance(60, false)
	if !hungry.Agent.Dead {
		t.Fatalf("the hunger did not kill the agent: %+v", hungry.Agent.Vitals)
	}
	if hungry.Agent.Cause != DeathHunger {
		t.Fatalf("the cause of the death is %q, want %q", hungry.Agent.Cause, DeathHunger)
	}
}

// TestTheFallIsShownWhereTheAgentDied pins that the fall belongs to the tile the agent died on and
// not to the one he came from: the body of the run follows the fall.
func TestTheFallIsShownWhereTheAgentDied(t *testing.T) {
	w := testWorld(t)
	w.wreck = Point{X: 12, Y: 12}
	w.set(11, 12, ShallowWater)
	w.Agent.Vitals.Health = 5
	res := Dispatch(w, call(ToolWalkTo, Args{X: intp(11), Y: intp(12)}))
	if res.Error != "" {
		t.Fatalf("the agent could not walk into the water: %s", res.Error)
	}
	if !w.Agent.Dead {
		t.Fatalf("the sharks did not kill the agent: %+v", w.Agent.Vitals)
	}
	for _, e := range res.FX {
		if e.Kind != FXDeath {
			continue
		}
		if e.To == nil || e.To.X != 11 || e.To.Y != 12 {
			t.Fatalf("the fall is shown on %v, want the tile 11,12 where the agent died", e.To)
		}
		return
	}
	t.Fatalf("the step does not ask for the fall: %+v", res.FX)
}

// TestEveryCauseOfDeathHasItsOwnName pins that the causes are the ones the user interface draws a
// body for and that they are all named.
func TestEveryCauseOfDeathHasItsOwnName(t *testing.T) {
	if len(DeathCauses) != 8 {
		t.Fatalf("there are %d causes of death, want 8", len(DeathCauses))
	}
	seen := make(map[string]bool, len(DeathCauses))
	for _, cause := range DeathCauses {
		if cause == DeathNone || cause == "" {
			t.Fatalf("the cause %q is empty", cause)
		}
		if seen[cause] {
			t.Fatalf("the cause %q is listed twice", cause)
		}
		seen[cause] = true
	}
}
