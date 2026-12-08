package robinson

import (
	"sort"
	"testing"
)

func intp(v int) *int { return &v }

// testWorld returns a flat sand island with the agent at 10,12 and nothing else on it.
func testWorld(t *testing.T) *World {
	t.Helper()
	w := &World{
		Tiles:    make([]Terrain, Width*Height),
		known:    make(map[int]bool),
		dug:      make(map[int]bool),
		nextID:   1,
		Clock:    Clock{Day: 1, Minutes: StartHour * 60},
		lastFelt: feltUnknown,
	}
	for i := range w.Tiles {
		w.Tiles[i] = Sand
	}
	w.Agent = Agent{X: 10, Y: 12, Vitals: Vitals{Hunger: 60, Thirst: 60, Energy: 80, Health: 100}}
	return w
}

func place(w *World, typ string, x, y int) *Object {
	return w.addObject(typ, x, y)
}

func call(tool string, args Args) Call { return Call{Tool: tool, Args: args} }

func wantFail(t *testing.T, res Result, code string) {
	t.Helper()
	if res.OK || res.Error != code {
		t.Fatalf("result = ok:%v error:%q, want error %q", res.OK, res.Error, code)
	}
}

func wantOK(t *testing.T, res Result) {
	t.Helper()
	if !res.OK {
		t.Fatalf("tool failed with %q", res.Error)
	}
}

func hasFact(res Result, kind string) bool {
	for _, f := range res.Facts {
		if f.Kind == kind {
			return true
		}
	}
	return false
}

// hasReaction reports whether the world reacted with the given kind during the step.
func hasReaction(res Result, kind string) bool {
	for _, f := range res.Facts {
		if f.Kind == FactReaction && f.Type == kind {
			return true
		}
	}
	return false
}

func countStructures(w *World, kind string) int {
	n := 0
	for _, s := range w.Structures {
		if s.Kind == kind {
			n++
		}
	}
	return n
}

func TestDispatchRejectsUnknownTool(t *testing.T) {
	w := testWorld(t)
	res := Dispatch(w, call("fly", Args{}))
	wantFail(t, res, ErrUnknownTool)
	if w.Steps != 1 || w.ErrorsInRow != 1 {
		t.Fatalf("steps=%d errors=%d", w.Steps, w.ErrorsInRow)
	}
	if res.Minutes != 0 || w.Clock.Minutes != StartHour*60 {
		t.Fatal("a failed call must not cost time")
	}
}

func TestLookShowsObjectsAndTerrain(t *testing.T) {
	w := testWorld(t)
	w.set(10, 10, Spring)
	near := place(w, TypeStick, 12, 12)
	far := place(w, TypeStone, 30, 20)
	res := Dispatch(w, call(ToolLook, Args{Radius: intp(3)}))
	wantOK(t, res)
	if !w.known[near.ID] || w.known[far.ID] {
		t.Fatalf("known: near=%v far=%v", w.known[near.ID], w.known[far.ID])
	}
	if !hasFact(res, FactSeen) {
		t.Fatal("the object in sight is missing from the facts")
	}
	sand := 0
	for _, f := range res.Facts {
		if f.Kind == FactTerrain && f.Type == Sand.String() {
			sand = f.N
		}
	}
	if sand != 7*7-1 {
		t.Fatalf("sand tiles in sight = %d, want %d", sand, 7*7-1)
	}
	if w.Clock.Minutes != StartHour*60+LookMinutes {
		t.Fatalf("clock = %+v", w.Clock)
	}
	wantFail(t, Dispatch(w, call(ToolLook, Args{Radius: intp(0)})), ErrBadArgs)
	wantFail(t, Dispatch(w, call(ToolLook, Args{Radius: intp(LookMaxRadius + 1)})), ErrBadArgs)
	// Without a radius the agent looks as far as it sees anyway.
	wantOK(t, Dispatch(w, call(ToolLook, Args{})))
}

func TestWalkToCostsTimeAndFailsOnDeepWater(t *testing.T) {
	w := testWorld(t)
	w.set(15, 12, DeepWater)
	res := Dispatch(w, call(ToolWalkTo, Args{X: intp(13), Y: intp(12)}))
	wantOK(t, res)
	if res.Minutes != 9 || w.Agent.X != 13 || w.Agent.Y != 12 {
		t.Fatalf("minutes=%d agent=%+v", res.Minutes, w.Agent)
	}
	if len(res.FX) != 1 || res.FX[0].Kind != FXWalk || len(res.FX[0].Path) != 3 {
		t.Fatalf("fx = %+v", res.FX)
	}
	wantFail(t, Dispatch(w, call(ToolWalkTo, Args{X: intp(15), Y: intp(12)})), ErrUnreachable)
	wantFail(t, Dispatch(w, call(ToolWalkTo, Args{X: intp(-1), Y: intp(0)})), ErrBadArgs)
	wantFail(t, Dispatch(w, call(ToolWalkTo, Args{})), ErrBadArgs)
}

func TestWalkToIsSlowerOnJungleAndShallowWater(t *testing.T) {
	w := testWorld(t)
	w.set(11, 12, Jungle)
	w.set(12, 12, ShallowWater)
	res := Dispatch(w, call(ToolWalkTo, Args{X: intp(12), Y: intp(12)}))
	wantOK(t, res)
	if res.Minutes != 12 {
		t.Fatalf("minutes = %d, want 12", res.Minutes)
	}
}

func TestPickUpDropAndHandLimit(t *testing.T) {
	w := testWorld(t)
	a := place(w, TypeStick, 10, 12)
	b := place(w, TypeStone, 11, 12)
	c := place(w, TypeShell, 9, 12)
	far := place(w, TypeStick, 20, 20)

	res := Dispatch(w, call(ToolPickUp, Args{ObjectID: intp(a.ID)}))
	wantOK(t, res)
	if !a.Carried || len(w.hand()) != 1 || res.Minutes != PickUpMinutes {
		t.Fatalf("pick up: carried=%v hand=%d minutes=%d", a.Carried, len(w.hand()), res.Minutes)
	}
	wantOK(t, Dispatch(w, call(ToolPickUp, Args{ObjectID: intp(b.ID)})))
	wantFail(t, Dispatch(w, call(ToolPickUp, Args{ObjectID: intp(c.ID)})), ErrHandFull)
	wantFail(t, Dispatch(w, call(ToolPickUp, Args{ObjectID: intp(far.ID)})), ErrTooFar)
	wantFail(t, Dispatch(w, call(ToolPickUp, Args{ObjectID: intp(a.ID)})), ErrAlreadyCarried)
	wantFail(t, Dispatch(w, call(ToolPickUp, Args{ObjectID: intp(9999)})), ErrUnknownObject)
	wantFail(t, Dispatch(w, call(ToolPickUp, Args{})), ErrBadArgs)

	res = Dispatch(w, call(ToolDrop, Args{ObjectID: intp(a.ID)}))
	wantOK(t, res)
	if a.Carried || a.X != 10 || a.Y != 12 || len(w.hand()) != 1 {
		t.Fatalf("drop: %+v hand=%d", a, len(w.hand()))
	}
	wantFail(t, Dispatch(w, call(ToolDrop, Args{ObjectID: intp(c.ID)})), ErrNotCarried)
	wantFail(t, Dispatch(w, call(ToolDrop, Args{ObjectID: intp(9999)})), ErrUnknownObject)
}

func TestCarryToFetchesAndDrops(t *testing.T) {
	w := testWorld(t)
	o := place(w, TypeDriftwood, 5, 5)
	res := Dispatch(w, call(ToolCarryTo, Args{ObjectID: intp(o.ID), X: intp(6), Y: intp(5)}))
	wantOK(t, res)
	if w.Agent.X != 6 || w.Agent.Y != 5 || o.X != 6 || o.Y != 5 || o.Carried {
		t.Fatalf("agent=%+v object=%+v", w.Agent, o)
	}
	if res.Minutes != 12*3+PickUpMinutes+3+DropMinutes {
		t.Fatalf("minutes = %d", res.Minutes)
	}
	wantFail(t, Dispatch(w, call(ToolCarryTo, Args{ObjectID: intp(999), X: intp(6), Y: intp(5)})), ErrUnknownObject)
	wantFail(t, Dispatch(w, call(ToolCarryTo, Args{ObjectID: intp(o.ID)})), ErrBadArgs)
	w.set(6, 6, DeepWater)
	wantFail(t, Dispatch(w, call(ToolCarryTo, Args{ObjectID: intp(o.ID), X: intp(6), Y: intp(6)})), ErrUnreachable)
}

func TestUseOpensCoconut(t *testing.T) {
	w := testWorld(t)
	c := place(w, TypeCoconut, 10, 12)
	wantFail(t, Dispatch(w, call(ToolUse, Args{ObjectID: intp(c.ID)})), ErrNoTarget)

	stone := place(w, TypeStone, 11, 12)
	res := Dispatch(w, call(ToolUse, Args{ObjectID: intp(c.ID), TargetID: intp(stone.ID)}))
	wantOK(t, res)
	if c.Type != TypeCoconutOpen || res.Minutes != UseMinutes {
		t.Fatalf("coconut = %+v minutes = %d", c, res.Minutes)
	}

	c2 := place(w, TypeCoconut, 10, 13)
	wantOK(t, Dispatch(w, call(ToolUse, Args{ObjectID: intp(stone.ID), TargetID: intp(c2.ID)})))
	if c2.Type != TypeCoconutOpen {
		t.Fatalf("coconut 2 = %+v", c2)
	}

	// A rock tile next to the agent works as the stone.
	w.set(10, 11, Rock)
	c3 := place(w, TypeCoconut, 10, 12)
	wantOK(t, Dispatch(w, call(ToolUse, Args{ObjectID: intp(c3.ID)})))
	if c3.Type != TypeCoconutOpen {
		t.Fatalf("coconut 3 = %+v", c3)
	}

	wantFail(t, Dispatch(w, call(ToolUse, Args{ObjectID: intp(9999)})), ErrUnknownObject)
	wantFail(t, Dispatch(w, call(ToolUse, Args{})), ErrBadArgs)
	wantFail(t, Dispatch(w, call(ToolUse, Args{ObjectID: intp(stone.ID), TargetID: intp(stone.ID)})), ErrNoRecipe)
}

func TestUseBuildsShelter(t *testing.T) {
	few := testWorld(t)
	place(few, TypePalmFrond, 10, 12)
	place(few, TypePalmFrond, 11, 12)
	place(few, TypeStick, 10, 13)
	wantFail(t, few.use(1, 3), ErrNoMaterials)

	w := testWorld(t)
	for _, p := range []Point{{10, 12}, {11, 12}, {10, 11}}[:ShelterFronds] {
		place(w, TypePalmFrond, p.X, p.Y)
	}
	for _, p := range []Point{{10, 13}, {11, 13}}[:ShelterSticks] {
		place(w, TypeStick, p.X, p.Y)
	}
	res := w.use(ShelterFronds+1, 1)
	wantOK(t, res)
	if countStructures(w, StructureShelter) != 1 || !hasFact(res, FactBuilt) {
		t.Fatalf("structures = %+v facts = %+v", w.Structures, res.Facts)
	}
	live := 0
	for _, o := range w.Objects {
		if !o.Removed {
			live++
		}
	}
	if live != 0 {
		t.Fatalf("%d objects are left", live)
	}
}

// use is a small shortcut for a "use" call with an object and a target.
func (w *World) use(objectID, targetID int) Result {
	return Dispatch(w, call(ToolUse, Args{ObjectID: intp(objectID), TargetID: intp(targetID)}))
}

func TestUseLighterAndLightFire(t *testing.T) {
	w := testWorld(t)
	pile := w.addStructure(StructureWoodPile, 11, 12)
	wantFail(t, Dispatch(w, call(ToolLightFire, Args{})), ErrBadArgs)
	wantFail(t, Dispatch(w, call(ToolLightFire, Args{TargetID: intp(99)})), ErrUnknownTarget)
	far := w.addStructure(StructureWoodPile, 20, 20)
	wantFail(t, Dispatch(w, call(ToolLightFire, Args{TargetID: intp(far.ID)})), ErrTooFar)
	cairn := w.addStructure(StructureCairn, 11, 13)
	wantFail(t, Dispatch(w, call(ToolLightFire, Args{TargetID: intp(cairn.ID)})), ErrNotWoodPile)

	res := Dispatch(w, call(ToolLightFire, Args{TargetID: intp(pile.ID)}))
	wantOK(t, res)
	if pile.Kind != StructureCampfire || !pile.Burning || pile.Fuel != FireBurnMinutes-LightFireMinutes || res.Minutes != LightFireMinutes {
		t.Fatalf("pile = %+v minutes = %d", pile, res.Minutes)
	}
	// Eight dry hours: the campfire burns down to its last minute of fuel.
	atSlot(w, dryStretch(t, w, calmSlots, 3))
	for i := 0; i < 4; i++ {
		wantOK(t, Dispatch(w, call(ToolWait, Args{Minutes: intp(WaitMaxMinutes)})))
	}
	if pile.Burning || pile.Fuel != 0 {
		t.Fatalf("the fire still burns after eight hours: %+v", pile)
	}

	// The same recipe through "use" with the lighter.
	w2 := testWorld(t)
	pile2 := w2.addStructure(StructureWoodPile, 11, 12)
	wantOK(t, Dispatch(w2, call(ToolUse, Args{ObjectID: intp(LighterID), TargetID: intp(pile2.ID)})))
	if pile2.Kind != StructureCampfire || !pile2.Burning {
		t.Fatalf("pile 2 = %+v", pile2)
	}
}

func TestThrowHitsCrabAndPalmAndLosesInDeepWater(t *testing.T) {
	w := testWorld(t)
	w.Palms = append(w.Palms, Point{X: 12, Y: 12})
	crab := place(w, TypeCrab, 11, 12)
	stone := place(w, TypeStone, 10, 12)
	wantFail(t, Dispatch(w, call(ToolThrow, Args{ObjectID: intp(stone.ID), X: intp(11), Y: intp(12)})), ErrNotCarried)
	wantOK(t, Dispatch(w, call(ToolPickUp, Args{ObjectID: intp(stone.ID)})))
	wantFail(t, Dispatch(w, call(ToolThrow, Args{ObjectID: intp(stone.ID), X: intp(20), Y: intp(12)})), ErrTooFar)
	wantFail(t, Dispatch(w, call(ToolThrow, Args{ObjectID: intp(9999), X: intp(11), Y: intp(12)})), ErrUnknownObject)

	res := Dispatch(w, call(ToolThrow, Args{ObjectID: intp(stone.ID), X: intp(11), Y: intp(12)}))
	wantOK(t, res)
	if !crab.Stunned || stone.Carried || stone.X != 11 || stone.Y != 12 || !hasFact(res, FactCrabStunned) {
		t.Fatalf("crab=%+v stone=%+v facts=%+v", crab, stone, res.Facts)
	}

	shell := place(w, TypeShell, 10, 12)
	wantOK(t, Dispatch(w, call(ToolPickUp, Args{ObjectID: intp(shell.ID)})))
	res = Dispatch(w, call(ToolThrow, Args{ObjectID: intp(shell.ID), X: intp(12), Y: intp(12)}))
	wantOK(t, res)
	coconuts := 0
	for _, o := range w.Objects {
		if o.Type == TypeCoconut {
			coconuts++
		}
	}
	if coconuts != 1 || !hasFact(res, FactCoconutFell) {
		t.Fatalf("coconuts = %d facts = %+v", coconuts, res.Facts)
	}

	w.set(10, 13, DeepWater)
	stick := place(w, TypeStick, 10, 12)
	wantOK(t, Dispatch(w, call(ToolPickUp, Args{ObjectID: intp(stick.ID)})))
	res = Dispatch(w, call(ToolThrow, Args{ObjectID: intp(stick.ID), X: intp(10), Y: intp(13)}))
	wantOK(t, res)
	if !stick.Removed || !hasFact(res, FactLost) {
		t.Fatalf("stick = %+v facts = %+v", stick, res.Facts)
	}
}

func TestStackBuildsWoodPileAndCairn(t *testing.T) {
	w := testWorld(t)
	a := place(w, TypeStick, 10, 12)
	b := place(w, TypeStick, 11, 12)
	c := place(w, TypeStick, 9, 12)
	wantFail(t, Dispatch(w, call(ToolStack, Args{ObjectID: intp(a.ID), TargetID: intp(a.ID)})), ErrSameObject)
	wantFail(t, Dispatch(w, call(ToolStack, Args{ObjectID: intp(a.ID), TargetID: intp(99)})), ErrUnknownTarget)
	wantFail(t, Dispatch(w, call(ToolStack, Args{ObjectID: intp(a.ID)})), ErrBadArgs)

	res := Dispatch(w, call(ToolStack, Args{ObjectID: intp(b.ID), TargetID: intp(a.ID)}))
	wantOK(t, res)
	if b.Stack != a.ID || b.X != a.X || b.Y != a.Y || res.Minutes != StackMinutes {
		t.Fatalf("b = %+v minutes = %d", b, res.Minutes)
	}
	// The base cannot be taken while something lies on it.
	wantFail(t, Dispatch(w, call(ToolPickUp, Args{ObjectID: intp(a.ID)})), ErrStacked)

	res = Dispatch(w, call(ToolStack, Args{ObjectID: intp(c.ID), TargetID: intp(a.ID)}))
	wantOK(t, res)
	if countStructures(w, StructureWoodPile) != 1 || !hasFact(res, FactBuilt) {
		t.Fatalf("structures = %+v facts = %+v", w.Structures, res.Facts)
	}
	if !a.Removed || !b.Removed || !c.Removed {
		t.Fatal("the stacked sticks must be gone")
	}

	w2 := testWorld(t)
	s1 := place(w2, TypeStone, 10, 12)
	s2 := place(w2, TypeStone, 11, 12)
	s3 := place(w2, TypeStone, 9, 12)
	wantOK(t, Dispatch(w2, call(ToolStack, Args{ObjectID: intp(s2.ID), TargetID: intp(s1.ID)})))
	wantOK(t, Dispatch(w2, call(ToolStack, Args{ObjectID: intp(s3.ID), TargetID: intp(s1.ID)})))
	if countStructures(w2, StructureCairn) != 1 {
		t.Fatalf("structures = %+v", w2.Structures)
	}
}

func TestDigFindsWhatTheSeedSays(t *testing.T) {
	w := testWorld(t)
	want := digOutcome(w.DerivedSeed, 10, 12)
	energy := w.Agent.Vitals.Energy
	res := Dispatch(w, call(ToolDig, Args{X: intp(10), Y: intp(12)}))
	wantOK(t, res)
	if res.Minutes != DigMinutes || energy-w.Agent.Vitals.Energy < DigEnergyCost {
		t.Fatalf("minutes = %d, energy %v -> %v", res.Minutes, energy, w.Agent.Vitals.Energy)
	}
	switch want {
	case digRoot:
		if !hasFact(res, FactFound) {
			t.Fatalf("facts = %+v", res.Facts)
		}
		found := false
		for _, o := range w.Objects {
			if o.Type == TypeRoot && o.X == 10 && o.Y == 12 {
				found = true
			}
		}
		if !found {
			t.Fatal("no root on the tile")
		}
	case digWater:
		if !hasFact(res, FactWater) || w.Agent.Vitals.Thirst < 60 {
			t.Fatalf("facts = %+v thirst = %v", res.Facts, w.Agent.Vitals.Thirst)
		}
	default:
		if !hasFact(res, FactNothing) {
			t.Fatalf("facts = %+v", res.Facts)
		}
	}
	wantFail(t, Dispatch(w, call(ToolDig, Args{X: intp(10), Y: intp(12)})), ErrAlreadyDug)
	w.set(10, 13, DeepWater)
	wantFail(t, Dispatch(w, call(ToolDig, Args{X: intp(10), Y: intp(13)})), ErrBadTerrain)
	wantFail(t, Dispatch(w, call(ToolDig, Args{X: intp(20), Y: intp(20)})), ErrTooFar)
	wantFail(t, Dispatch(w, call(ToolDig, Args{})), ErrBadArgs)
}

func TestEatAndDrink(t *testing.T) {
	w := testWorld(t)
	c := place(w, TypeCoconutOpen, 10, 12)
	wantOK(t, Dispatch(w, call(ToolPickUp, Args{ObjectID: intp(c.ID)})))
	hunger := w.Agent.Vitals.Hunger
	res := Dispatch(w, call(ToolEat, Args{ObjectID: intp(c.ID)}))
	wantOK(t, res)
	if !c.Removed || w.Agent.Vitals.Hunger <= hunger || res.Minutes != EatMinutes {
		t.Fatalf("coconut = %+v hunger %v -> %v", c, hunger, w.Agent.Vitals.Hunger)
	}

	stone := place(w, TypeStone, 10, 12)
	wantFail(t, Dispatch(w, call(ToolEat, Args{ObjectID: intp(stone.ID)})), ErrNotEdible)
	crab := place(w, TypeCrab, 11, 12)
	wantFail(t, Dispatch(w, call(ToolEat, Args{ObjectID: intp(crab.ID)})), ErrCrabAlive)
	crab.Stunned = true
	wantOK(t, Dispatch(w, call(ToolEat, Args{ObjectID: intp(crab.ID)})))
	far := place(w, TypeBerries, 30, 20)
	wantFail(t, Dispatch(w, call(ToolEat, Args{ObjectID: intp(far.ID)})), ErrTooFar)
	wantFail(t, Dispatch(w, call(ToolEat, Args{ObjectID: intp(9999)})), ErrUnknownObject)

	// Drinking at the spring.
	w = testWorld(t)
	w.set(10, 11, Spring)
	thirst := w.Agent.Vitals.Thirst
	res = Dispatch(w, call(ToolDrink, Args{}))
	wantOK(t, res)
	if w.Agent.Vitals.Thirst <= thirst || res.Minutes != DrinkMinutes {
		t.Fatalf("thirst %v -> %v", thirst, w.Agent.Vitals.Thirst)
	}

	// Drinking from an open coconut, and no water at all.
	w = testWorld(t)
	wantFail(t, Dispatch(w, call(ToolDrink, Args{})), ErrNoWater)
	c = place(w, TypeCoconutOpen, 10, 12)
	wantOK(t, Dispatch(w, call(ToolDrink, Args{})))
	if !c.Removed {
		t.Fatalf("coconut = %+v", c)
	}
}

func TestRestAndWaitLimits(t *testing.T) {
	w := testWorld(t)
	wantFail(t, Dispatch(w, call(ToolRest, Args{Minutes: intp(RestMinMinutes - 1)})), ErrBadArgs)
	wantFail(t, Dispatch(w, call(ToolRest, Args{Minutes: intp(RestMaxMinutes + 1)})), ErrBadArgs)
	wantFail(t, Dispatch(w, call(ToolRest, Args{})), ErrBadArgs)
	w.Agent.Vitals.Energy = 10
	wantOK(t, Dispatch(w, call(ToolRest, Args{Minutes: intp(60)})))
	if w.Agent.Vitals.Energy <= 10 {
		t.Fatalf("energy = %v", w.Agent.Vitals.Energy)
	}

	// A shelter makes the sleep better.
	w2 := testWorld(t)
	w2.Agent.Vitals.Energy = 10
	w2.addStructure(StructureShelter, 10, 12)
	wantOK(t, Dispatch(w2, call(ToolRest, Args{Minutes: intp(60)})))
	if w2.Agent.Vitals.Energy <= w.Agent.Vitals.Energy {
		t.Fatalf("energy with shelter %v, without %v", w2.Agent.Vitals.Energy, w.Agent.Vitals.Energy)
	}

	wantFail(t, Dispatch(w, call(ToolWait, Args{Minutes: intp(WaitMinMinutes - 1)})), ErrBadArgs)
	wantFail(t, Dispatch(w, call(ToolWait, Args{Minutes: intp(WaitMaxMinutes + 1)})), ErrBadArgs)
	before := w.Clock.Minutes
	wantOK(t, Dispatch(w, call(ToolWait, Args{Minutes: intp(WaitMinMinutes)})))
	if w.Clock.Minutes != before+WaitMinMinutes {
		t.Fatalf("clock = %+v", w.Clock)
	}
}

func TestThreeErrorsInRowEndTheRun(t *testing.T) {
	w := testWorld(t)
	for i := 0; i < MaxErrorsInRow; i++ {
		Dispatch(w, call("fly", Args{}))
	}
	if !w.Failed() {
		t.Fatal("three errors in a row must end the run")
	}
	wantOK(t, Dispatch(w, call(ToolWait, Args{Minutes: intp(WaitMinMinutes)})))
	if w.Failed() || w.ErrorsInRow != 0 {
		t.Fatalf("a success resets the counter: %d", w.ErrorsInRow)
	}
}

func TestDeltaShowsWhatChanged(t *testing.T) {
	w := testWorld(t)
	o := place(w, TypeStick, 10, 12)
	res := Dispatch(w, call(ToolPickUp, Args{ObjectID: intp(o.ID)}))
	wantOK(t, res)
	if len(res.World.Objects) != 1 || !res.World.Objects[0].Carried {
		t.Fatalf("objects = %+v", res.World.Objects)
	}
	if len(res.World.Agent.Hand) != 1 || res.World.Agent.Hand[0] != o.ID {
		t.Fatalf("hand = %+v", res.World.Agent.Hand)
	}
	if res.World.Clock.Minutes != StartHour*60+PickUpMinutes {
		t.Fatalf("clock = %+v", res.World.Clock)
	}

	c := place(w, TypeCoconutOpen, 10, 12)
	wantOK(t, Dispatch(w, call(ToolPickUp, Args{ObjectID: intp(c.ID)})))
	res = Dispatch(w, call(ToolEat, Args{ObjectID: intp(c.ID)}))
	wantOK(t, res)
	if len(res.World.Removed) != 1 || res.World.Removed[0] != c.ID || len(res.World.Objects) != 0 {
		t.Fatalf("removed = %+v objects = %+v", res.World.Removed, res.World.Objects)
	}

	pile := w.addStructure(StructureWoodPile, 11, 12)
	res = Dispatch(w, call(ToolLightFire, Args{TargetID: intp(pile.ID)}))
	wantOK(t, res)
	if len(res.World.Structures) != 1 || res.World.Structures[0].Kind != StructureCampfire || !res.World.Structures[0].Burning {
		t.Fatalf("structures = %+v", res.World.Structures)
	}
}

func TestSnapshotAfterActionsCarriesTheHand(t *testing.T) {
	w := testWorld(t)
	o := place(w, TypeStick, 10, 12)
	wantOK(t, Dispatch(w, call(ToolPickUp, Args{ObjectID: intp(o.ID)})))
	snap := w.Snapshot()
	if len(snap.Agent.Hand) != 1 || snap.Agent.Hand[0] != o.ID || snap.Clock != w.Clock {
		t.Fatalf("snapshot = %+v", snap.Agent)
	}
}

// TestEverythingStacksOnEverything pins that any thing can be piled on any other thing: a stone on
// a frond, a frond on a stone, a tool on a plank. The material of the two no longer limits it.
func TestEverythingStacksOnEverything(t *testing.T) {
	types := make([]string, 0, len(ObjectTypes))
	for typ := range ObjectTypes {
		types = append(types, typ)
	}
	sort.Strings(types)
	for _, baseType := range types {
		for _, topType := range types {
			w := testWorld(t)
			base := place(w, baseType, w.Agent.X, w.Agent.Y)
			top := place(w, topType, w.Agent.X, w.Agent.Y)
			top.Carried = true
			res := Dispatch(w, call(ToolStack, Args{ObjectID: intp(top.ID), TargetID: intp(base.ID)}))
			wantOK(t, res)
			if top.Stack != base.ID || top.X != base.X || top.Y != base.Y {
				t.Fatalf("the %s does not lie on the %s: %+v", top.Type, base.Type, top)
			}
			if top.Removed {
				t.Fatalf("the %s was used up by the stack", top.Type)
			}
		}
	}
}

// TestAMixedStackStaysAPile pins that a pile of different things stays a pile: only three pieces of
// wood become a wood pile and three stones a cairn.
func TestAMixedStackStaysAPile(t *testing.T) {
	w := testWorld(t)
	base := place(w, TypeStick, w.Agent.X, w.Agent.Y)
	frond := place(w, TypePalmFrond, w.Agent.X, w.Agent.Y)
	frond.Carried = true
	wantOK(t, Dispatch(w, call(ToolStack, Args{ObjectID: intp(frond.ID), TargetID: intp(base.ID)})))
	stone := place(w, TypeStone, w.Agent.X, w.Agent.Y)
	stone.Carried = true
	wantOK(t, Dispatch(w, call(ToolStack, Args{ObjectID: intp(stone.ID), TargetID: intp(base.ID)})))
	if countStructures(w, StructureWoodPile) != 0 || countStructures(w, StructureCairn) != 0 {
		t.Fatalf("a pile of mixed things became a structure: %+v", w.Structures)
	}
}

// TestDigLeavesAHole pins that a dug tile travels to the client: the delta of the step lists it and
// the snapshot of the island keeps it.
func TestDigLeavesAHole(t *testing.T) {
	w := testWorld(t)
	res := Dispatch(w, call(ToolDig, Args{X: intp(10), Y: intp(12)}))
	wantOK(t, res)
	if len(res.World.Dug) != 1 || res.World.Dug[0] != (Point{X: 10, Y: 12}) {
		t.Fatalf("the delta has the tiles %+v, want the dug one", res.World.Dug)
	}
	snap := w.Snapshot()
	if len(snap.Dug) != 1 || snap.Dug[0] != (Point{X: 10, Y: 12}) {
		t.Fatalf("the snapshot has the tiles %+v, want the dug one", snap.Dug)
	}
	// A second dig on the same tile fails and leaves the island as it was.
	wantFail(t, Dispatch(w, call(ToolDig, Args{X: intp(10), Y: intp(12)})), ErrAlreadyDug)
	if len(w.Snapshot().Dug) != 1 {
		t.Fatal("the island has more holes than dug tiles")
	}
	// A second tile is a second hole, and the snapshot lists them row by row.
	wantOK(t, Dispatch(w, call(ToolDig, Args{X: intp(9), Y: intp(12)})))
	snap = w.Snapshot()
	if len(snap.Dug) != 2 || snap.Dug[0] != (Point{X: 9, Y: 12}) || snap.Dug[1] != (Point{X: 10, Y: 12}) {
		t.Fatalf("the snapshot has the tiles %+v, want both holes", snap.Dug)
	}
}

// TestActionTypesNamesTheThingsTheCallActsOn pins that the types of the things a call acts on are read
// before the world changes them: the diary of the agent names its actions in plain text.
func TestActionTypesNamesTheThingsTheCallActsOn(t *testing.T) {
	w := testWorld(t)
	stone := place(w, TypeStone, 11, 12)
	pile := w.addStructure(StructureWoodPile, 11, 13)

	subject, target := w.ActionTypes(Args{ObjectID: intp(stone.ID), TargetID: intp(pile.ID)})
	if subject != TypeStone || target != StructureWoodPile {
		t.Fatalf("the types of the call = %q and %q, want %q and %q", subject, target, TypeStone, StructureWoodPile)
	}

	// A call that names nothing has no types.
	subject, target = w.ActionTypes(Args{})
	if subject != "" || target != "" {
		t.Fatalf("the types of the empty call = %q and %q, want nothing", subject, target)
	}

	// The types are read before the world changes: the bandage is used up by the call, but its name
	// is known before.
	bandage := place(w, TypeBandage, 11, 12)
	subject, target = w.ActionTypes(Args{ObjectID: intp(bandage.ID)})
	if subject != TypeBandage || target != "" {
		t.Fatalf("the types of the bandage = %q and %q, want %q and nothing", subject, target, TypeBandage)
	}
	wantOK(t, Dispatch(w, call(ToolUse, Args{ObjectID: intp(bandage.ID)})))
	subject, _ = w.ActionTypes(Args{ObjectID: intp(bandage.ID)})
	if subject != "" {
		t.Fatalf("the types of the used bandage = %q, want nothing", subject)
	}
}
