package robinson

import "testing"

// TestWreckLiesInTheWaterAndHoldsItsThings pins that a wreck stands in the water on one side of
// the island, far enough from the start, and that its hold holds what the agent needs.
func TestWreckLiesInTheWaterAndHoldsItsThings(t *testing.T) {
	found := 0
	for seed := uint64(1); seed <= 30; seed++ {
		w, err := Generate(seed)
		if err != nil {
			t.Fatalf("seed %d: %v", seed, err)
		}
		if w.wreck == (Point{}) {
			continue
		}
		found++
		if w.At(w.wreck.X, w.wreck.Y) != ShallowWater {
			t.Fatalf("seed %d: the wreck at %d,%d is not in the water", seed, w.wreck.X, w.wreck.Y)
		}
		if d := abs(w.wreck.X-w.Agent.X) + abs(w.wreck.Y-w.Agent.Y); d < 8 {
			t.Fatalf("seed %d: the wreck is only %d tiles from the start", seed, d)
		}
		if countStructures(w, StructureWreck) != 1 {
			t.Fatalf("seed %d: the island has %d wrecks", seed, countStructures(w, StructureWreck))
		}
		hold := map[string]int{}
		for _, o := range w.Objects {
			if o.Removed {
				continue
			}
			if abs(o.X-w.wreck.X) <= 2 && abs(o.Y-w.wreck.Y) <= 2 {
				hold[o.Type]++
			}
		}
		for _, typ := range []string{TypeAxe, TypeHammer, TypePlank, TypeNails, TypeRope, TypeCloth, TypeRum} {
			if hold[typ] == 0 {
				t.Fatalf("seed %d: the hold has no %s: %v", seed, typ, hold)
			}
		}
		// The hold holds what the hut needs: three planks, two nails and a rope.
		if hold[TypePlank] < 3 || hold[TypeNails] < 2 || hold[TypeRope] < 1 {
			t.Fatalf("seed %d: the hold is too small for the hut: %v", seed, hold)
		}
		// The wreck is a place of the island and the map shows it.
		p, ok := w.Place("shipwreck")
		if !ok || p.X != w.wreck.X || p.Y != w.wreck.Y {
			t.Fatalf("seed %d: the place of the wreck = %+v", seed, p)
		}
		if !containsRune(w.Map(), SymWreck) {
			t.Fatalf("seed %d: the map does not show the wreck", seed)
		}
	}
	if found < 20 {
		t.Fatalf("only %d of 30 islands have a wreck", found)
	}
}

// TestTheHutIsBuiltFromTheWreck pins that the hold of the wreck holds what the hut needs and that
// the agent builds the hut from it, with the hammer in the hand.
func TestTheHutIsBuiltFromTheWreck(t *testing.T) {
	w, err := Generate(4)
	if err != nil {
		t.Fatal(err)
	}
	if w.wreck == (Point{}) {
		t.Skip("this island has no wreck")
	}
	// The castaway swims to the wreck and stands on it.
	w.Agent.X, w.Agent.Y = w.wreck.X, w.wreck.Y
	var hammer *Object
	var rope *Object
	planks := []*Object{}
	nails := []*Object{}
	for _, o := range w.Objects {
		if o.Removed {
			continue
		}
		switch o.Type {
		case TypeHammer:
			hammer = o
		case TypeRope:
			rope = o
		case TypePlank:
			planks = append(planks, o)
		case TypeNails:
			nails = append(nails, o)
		}
	}
	if hammer == nil || rope == nil || len(planks) < 3 || len(nails) < 2 {
		t.Fatalf("the hold of the wreck is too small: hammer=%v rope=%v planks=%d nails=%d",
			hammer != nil, rope != nil, len(planks), len(nails))
	}
	// The hammer in the hand, the ingredients of the hut within reach.
	wantOK(t, Dispatch(w, call(ToolPickUp, Args{ObjectID: intp(hammer.ID)})))
	ingredients := make([]*Object, 0, 6)
	ingredients = append(ingredients, planks[:3]...)
	ingredients = append(ingredients, nails[:2]...)
	ingredients = append(ingredients, rope)
	res := Dispatch(w, craftCall(ingredients...))
	wantOK(t, res)
	if countStructures(w, StructureHut) != 1 {
		t.Fatalf("the island has %d huts, want one", countStructures(w, StructureHut))
	}
}

// containsRune reports whether the text holds the given rune.
func containsRune(text string, r rune) bool {
	for _, c := range text {
		if c == r {
			return true
		}
	}
	return false
}

// TestSharksBiteOnlyInTheirWater pins that the sharks take health from the agent who swims in the
// water around the wreck and from nobody else.
func TestSharksBiteOnlyInTheirWater(t *testing.T) {
	w, err := Generate(4)
	if err != nil {
		t.Fatal(err)
	}
	if w.wreck == (Point{}) {
		t.Skip("this island has no wreck")
	}
	// The agent swims in the water of the wreck.
	w.Agent.X, w.Agent.Y = w.wreck.X, w.wreck.Y
	if !w.sharkWater(w.Agent.X, w.Agent.Y) {
		t.Fatalf("the water at the wreck %d,%d is not shark water", w.wreck.X, w.wreck.Y)
	}
	health := w.Agent.Vitals.Health
	if !w.sharkBite(SharkDamageMinutes) {
		t.Fatal("the sharks did not bite in their own water")
	}
	lost := health - w.Agent.Vitals.Health
	if lost != float64(SharkDamage) {
		t.Fatalf("ten minutes in the shark water cost %v health, want %d", lost, SharkDamage)
	}
	// On the land there are no sharks.
	w.Agent.Y = w.Agent.Y + Height/2
	for w.At(w.Agent.X, w.Agent.Y) != Sand && w.At(w.Agent.X, w.Agent.Y) != Grass {
		w.Agent.Y--
	}
	health = w.Agent.Vitals.Health
	if w.sharkBite(SharkDamageMinutes) {
		t.Fatal("the sharks bit the agent on the land")
	}
	if w.Agent.Vitals.Health != health {
		t.Fatalf("the agent lost health on the land: %v", health-w.Agent.Vitals.Health)
	}
}

// TestTheAxeFellsAPalm pins that the axe of the wreck cuts down a palm and that the palm leaves its
// fronds and its coconut behind.
func TestTheAxeFellsAPalm(t *testing.T) {
	w := testWorld(t)
	w.Palms = append(w.Palms, Point{w.Agent.X, w.Agent.Y})
	axe := carried(w, TypeAxe)
	res := Dispatch(w, call(ToolUse, Args{ObjectID: intp(axe.ID)}))
	wantOK(t, res)
	if len(w.Palms) != 0 {
		t.Fatalf("the palm still stands: %+v", w.Palms)
	}
	fronds, coconuts := 0, 0
	for _, o := range w.Objects {
		if o.Removed || o.X != w.Agent.X || o.Y != w.Agent.Y {
			continue
		}
		switch o.Type {
		case TypePalmFrond:
			fronds++
		case TypeCoconut:
			coconuts++
		}
	}
	if fronds != PalmFrondsFromFall || coconuts != 1 {
		t.Fatalf("the felled palm left %d fronds and %d coconuts", fronds, coconuts)
	}
	// Without a palm on the tile there is nothing to fell.
	other := testWorld(t)
	empty := carried(other, TypeAxe)
	wantFail(t, Dispatch(other, call(ToolUse, Args{ObjectID: intp(empty.ID)})), ErrNoTarget)
}

// TestTheRumMakesTheAgentDrunk pins that the rum of the wreck is drunk and not eaten, that it
// quenches a little and that the buzz lasts two hours.
func TestTheRumMakesTheAgentDrunk(t *testing.T) {
	w := testWorld(t)
	rum := carried(w, TypeRum)
	thirst := w.Agent.Vitals.Thirst
	res := Dispatch(w, call(ToolDrink, Args{ObjectID: intp(rum.ID)}))
	wantOK(t, res)
	if !rum.Removed {
		t.Fatal("the bottle is still there")
	}
	if w.Agent.Vitals.Thirst <= thirst {
		t.Fatalf("the rum did not quench: %v", w.Agent.Vitals.Thirst-thirst)
	}
	minutes, ok := w.statusMinutes(StatusDrunk)
	if !ok || minutes != DrunkMinutes-DrinkMinutes {
		t.Fatalf("the agent is not drunk: %d minutes", minutes)
	}
	if !hasReaction(res, ReactionDrunk) {
		t.Fatalf("the world did not report the rum: %+v", res.Facts)
	}
	// The rum is not food.
	other := testWorld(t)
	jar := carried(other, TypeRum)
	wantFail(t, Dispatch(other, call(ToolEat, Args{ObjectID: intp(jar.ID)})), ErrNotEdible)
	// Something else cannot be drunk.
	third := testWorld(t)
	stone := carried(third, TypeStone)
	wantFail(t, Dispatch(third, call(ToolDrink, Args{ObjectID: intp(stone.ID)})), ErrNotDrinkable)
}

// TestTheBandageHeals pins that a bandage heals the agent and is used up.
func TestTheBandageHeals(t *testing.T) {
	w := testWorld(t)
	w.Agent.Vitals.Health = 50
	before := w.Agent.Vitals.Health
	bandage := carried(w, TypeBandage)
	res := Dispatch(w, call(ToolUse, Args{ObjectID: intp(bandage.ID)}))
	wantOK(t, res)
	if !bandage.Removed {
		t.Fatal("the bandage is still there")
	}
	// The health rose by what the bandage heals; the body may recover a little on top of it.
	if w.Agent.Vitals.Health < before+BandageHealth {
		t.Fatalf("health = %v, want at least %v", w.Agent.Vitals.Health, before+BandageHealth)
	}
	if !hasFact(res, FactHealed) {
		t.Fatalf("the step did not report the healing: %+v", res.Facts)
	}
}

// TestTheHutBurnsWhenAFireIsLitNearIt pins that a hut burns down when a fire is lit close to it and
// that a strong wind is needed for that.
func TestTheHutBurnsWhenAFireIsLitNearIt(t *testing.T) {
	// The island whose weather blows the wind that carries the flame.
	w := islandWithWind(t, HutBurnWind)
	hut := w.addStructure(StructureHut, w.Agent.X, w.Agent.Y)
	pile := w.addStructure(StructureWoodPile, w.Agent.X+1, w.Agent.Y)
	res := Dispatch(w, call(ToolLightFire, Args{TargetID: intp(pile.ID)}))
	wantOK(t, res)
	if !hut.Removed {
		t.Fatal("the hut stands although the fire is next to it and the wind is strong")
	}
	if !hasReaction(res, ReactionDestroyed) {
		t.Fatalf("the world did not report the burnt hut: %+v", res.Facts)
	}
	// Without the strong wind the hut stays.
	calm := islandWithWind(t, 0)
	kept := calm.addStructure(StructureHut, calm.Agent.X, calm.Agent.Y)
	stack := calm.addStructure(StructureWoodPile, calm.Agent.X+1, calm.Agent.Y)
	wantOK(t, Dispatch(calm, call(ToolLightFire, Args{TargetID: intp(stack.ID)})))
	if kept.Removed {
		t.Fatal("the hut burnt down although the wind is calm")
	}
}

// islandWithWind returns an island whose weather blows the given wind at the current hour.
func islandWithWind(t *testing.T, wind int) *World {
	t.Helper()
	for seed := uint64(1); seed < 400; seed++ {
		w, err := Generate(seed)
		if err != nil {
			continue
		}
		for slot := 0; slot < 24; slot++ {
			if w.weatherAt(slot).Wind != wind {
				continue
			}
			w.Clock = Clock{Day: 1, Minutes: slot*WeatherSlotMinutes + 10}
			if w.Weather().Wind == wind {
				return w
			}
		}
	}
	t.Fatalf("no island has weather with wind %d", wind)
	return nil
}

// TestEverythingStackableStacks pins that every thing that can be piled on another one can be
// stacked, and that the things of different materials do not mix.
func TestEverythingStackableStacks(t *testing.T) {
	groups := map[string][]string{
		"wood":  {TypeStick, TypeDriftwood},
		"stone": {TypeStone},
		"plant": {TypePalmFrond, TypeVine},
		"shell": {TypeShell},
		"rope":  {TypeRope},
		"cloth": {TypeCloth},
		"plank": {TypePlank},
		"nails": {TypeNails},
	}
	for _, types := range groups {
		for _, typ := range types {
			w := testWorld(t)
			base := place(w, typ, w.Agent.X, w.Agent.Y)
			top := place(w, typ, w.Agent.X, w.Agent.Y)
			top.Carried = true
			res := Dispatch(w, call(ToolStack, Args{ObjectID: intp(top.ID), TargetID: intp(base.ID)}))
			wantOK(t, res)
			if top.Stack != base.ID {
				t.Fatalf("the %s does not lie on the %s: %+v", top.Type, base.Type, top)
			}
		}
	}
	// The things of another material do not stack.
	w := testWorld(t)
	stick := place(w, TypeStick, w.Agent.X, w.Agent.Y)
	stone := place(w, TypeStone, w.Agent.X, w.Agent.Y)
	stone.Carried = true
	wantFail(t, Dispatch(w, call(ToolStack, Args{ObjectID: intp(stone.ID), TargetID: intp(stick.ID)})), ErrNotStackable)
	// A bottle does not stack.
	rum := place(w, TypeRum, w.Agent.X, w.Agent.Y)
	rum.Carried = true
	wantFail(t, Dispatch(w, call(ToolStack, Args{ObjectID: intp(rum.ID), TargetID: intp(stone.ID)})), ErrNotStackable)
}
