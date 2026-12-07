package robinson

import (
	"encoding/json"
	"strings"
	"testing"
)

// foodWith returns an object of the given type on the agent's tile whose hidden property is as
// wanted; the objects it rejects are removed again.
func foodWith(t *testing.T, w *World, typ string, want func(*Object) bool) *Object {
	t.Helper()
	for i := 0; i < 500; i++ {
		o := place(w, typ, w.Agent.X, w.Agent.Y)
		if want(o) {
			return o
		}
		w.removeObject(o)
	}
	t.Fatalf("no %s with the wanted property on this island", typ)
	return nil
}

func TestPoisonIsHiddenAndDeterministic(t *testing.T) {
	w := testWorld(t)
	w.DerivedSeed = 7
	m := place(w, TypeMushroom, 10, 12)
	raw, err := json.Marshal(m)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(strings.ToLower(string(raw)), "poison") {
		t.Fatalf("the hidden field reached the JSON: %s", raw)
	}
	snap, err := json.Marshal(w.Snapshot())
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(strings.ToLower(string(snap)), "poison") {
		t.Fatal("the hidden field reached the snapshot")
	}
	if w.poisonous(&Object{ID: m.ID, Type: TypeMushroom}) != m.Poison {
		t.Fatal("poisonous is not a function of the seed and the id")
	}
	if w.poisonous(&Object{ID: m.ID, Type: TypeCoconutOpen}) || w.poisonous(&Object{ID: m.ID, Type: TypeFish}) {
		t.Fatal("a coconut or a fish is poisonous")
	}

	// The same seed poisons the same objects.
	other := testWorld(t)
	other.DerivedSeed = 7
	if other.addObject(TypeMushroom, 10, 12).Poison != m.Poison {
		t.Fatal("the same seed gives a different poison")
	}
}

func TestDigestAppliesPoisonAndSickness(t *testing.T) {
	w := testWorld(t)
	w.DerivedSeed = 7
	o := foodWith(t, w, TypeMushroom, func(o *Object) bool { return o.Poison })
	before := w.Agent.Vitals
	w.digest(o)
	v := w.Agent.Vitals
	if v.Health != before.Health-PoisonHealth || v.Thirst != before.Thirst-PoisonThirst {
		t.Fatalf("vitals = %+v, want health -%d and thirst -%d", v, PoisonHealth, PoisonThirst)
	}
	if left, ok := w.statusMinutes(StatusPoisoned); !ok || left != PoisonMinutes {
		t.Fatalf("poison = %d minutes, want %d", left, PoisonMinutes)
	}
	if facts := w.takePendingFacts(); len(facts) != 1 || facts[0].Kind != FactReaction || facts[0].Type != ReactionPoisoned {
		t.Fatalf("facts = %+v, want one reaction of the kind %q", facts, ReactionPoisoned)
	}

	// Raw fish makes the agent sick without costing anything at once.
	f := foodWith(t, w, TypeFish, func(o *Object) bool { return w.makesSick(o) })
	before = w.Agent.Vitals
	w.digest(f)
	if w.Agent.Vitals != before {
		t.Fatalf("sickness changed the vitals: %+v", w.Agent.Vitals)
	}
	if left, ok := w.statusMinutes(StatusSick); !ok || left != SickMinutes {
		t.Fatalf("sickness = %d minutes, want %d", left, SickMinutes)
	}
	if facts := w.takePendingFacts(); len(facts) != 1 || facts[0].Type != ReactionSick {
		t.Fatalf("facts = %+v, want one reaction of the kind %q", facts, ReactionSick)
	}
}

func TestEatingPoisonousFoodIsReportedFirst(t *testing.T) {
	w := testWorld(t)
	w.DerivedSeed = 7
	o := foodWith(t, w, TypeMushroom, func(o *Object) bool { return o.Poison })
	res := Dispatch(w, call(ToolEat, Args{ObjectID: intp(o.ID)}))
	wantOK(t, res)
	if !hasReaction(res, ReactionPoisoned) || !w.hasStatus(StatusPoisoned) {
		t.Fatalf("the agent is not poisoned: %+v", res.Facts)
	}
	if len(res.Facts) == 0 || res.Facts[0].Kind != FactReaction || res.Facts[0].Type != ReactionPoisoned {
		t.Fatalf("the reaction is not the first fact: %+v", res.Facts)
	}
	if !hasFact(res, FactAte) {
		t.Fatalf("the step itself is not reported: %+v", res.Facts)
	}
	if len(res.World.Agent.Status) != 1 || res.World.Agent.Status[0].Kind != StatusPoisoned {
		t.Fatalf("delta status = %+v", res.World.Agent.Status)
	}
}

func TestHarmlessFoodDoesNothing(t *testing.T) {
	w := testWorld(t)
	w.DerivedSeed = 7
	o := foodWith(t, w, TypeMushroom, func(o *Object) bool { return !o.Poison })
	res := Dispatch(w, call(ToolEat, Args{ObjectID: intp(o.ID)}))
	wantOK(t, res)
	if hasReaction(res, ReactionPoisoned) || hasReaction(res, ReactionSick) || len(w.Agent.Status) != 0 {
		t.Fatalf("harmless food did something: %+v", res.Facts)
	}
}

func TestPoisonMakesTheAgentVomitOnce(t *testing.T) {
	w := testWorld(t)
	w.DerivedSeed = 7
	w.Agent.Vitals = Vitals{Hunger: 100, Thirst: 100, Energy: 100, Health: 100}
	o := foodWith(t, w, TypeMushroom, func(o *Object) bool { return o.Poison })
	res := Dispatch(w, call(ToolEat, Args{ObjectID: intp(o.ID)}))
	wantOK(t, res)
	if hasReaction(res, ReactionVomited) {
		t.Fatalf("the agent vomited at once: %+v", res.Facts)
	}

	// The poison has PoisonMinutes - EatMinutes left; the agent vomits when VomitAfter are left.
	res = Dispatch(w, call(ToolWait, Args{Minutes: intp(WaitMaxMinutes)}))
	wantOK(t, res)
	if !hasReaction(res, ReactionVomited) {
		t.Fatalf("the agent did not vomit: %+v", res.Facts)
	}
	left := PoisonMinutes - EatMinutes - WaitMaxMinutes
	if got, ok := w.statusMinutes(StatusPoisoned); !ok || got != left {
		t.Fatalf("poison = %d minutes, want %d", got, left)
	}

	res = Dispatch(w, call(ToolWait, Args{Minutes: intp(left)}))
	wantOK(t, res)
	if hasReaction(res, ReactionVomited) {
		t.Fatalf("the agent vomited twice: %+v", res.Facts)
	}
	if w.hasStatus(StatusPoisoned) || w.hasStatus(StatusSick) {
		t.Fatalf("the poison did not run out: %+v", w.Agent.Status)
	}
}

func TestRawFishAndCrabCarryTheirOwnRisk(t *testing.T) {
	w := testWorld(t)
	w.DerivedSeed = 11
	sick := 0
	for id := 1; id <= 200; id++ {
		if w.makesSick(&Object{ID: id, Type: TypeFish}) {
			sick++
		}
	}
	if sick < 25 || sick > 75 {
		t.Fatalf("%d of 200 raw fish make the agent sick, want about %d", sick, 200*RawSickChance/100)
	}
	if w.makesSick(&Object{ID: 1, Type: TypeBerries}) || w.makesSick(&Object{ID: 1, Type: TypeCoconutOpen}) {
		t.Fatal("berries or an open coconut are raw fish")
	}
}

func TestThePromptNeverRevealsThePoison(t *testing.T) {
	w, err := Generate(3)
	if err != nil {
		t.Fatal(err)
	}
	system, user := Build(PromptInput{Locale: "en", World: w})
	if strings.Contains(strings.ToLower(user), "poison") {
		t.Fatal("the user prompt names the poison")
	}
	if !strings.Contains(system, "Food can be poisonous") {
		t.Fatal("the system prompt does not warn about poisonous food")
	}
}
