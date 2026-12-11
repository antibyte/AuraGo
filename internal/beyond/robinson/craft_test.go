package robinson

import (
	"errors"
	"fmt"
	"reflect"
	"strings"
	"testing"
)

// craftCall builds a craft call from the identifiers of the given objects.
func craftCall(objects ...*Object) Call {
	ids := make([]int, 0, len(objects))
	for _, o := range objects {
		ids = append(ids, o.ID)
	}
	return Call{Tool: ToolCraft, Args: Args{ObjectIDs: ids}}
}

// carried places an object in the agent's hand.
func carried(w *World, typ string) *Object {
	o := place(w, typ, w.Agent.X, w.Agent.Y)
	o.Carried = true
	return o
}

// wantType fails unless the result made exactly one new thing of the given type.
func wantType(t *testing.T, res Result, typ string) {
	t.Helper()
	wantOK(t, res)
	found := false
	for _, f := range res.Facts {
		if f.Kind == FactCrafted && f.Type == typ {
			found = true
		}
	}
	if !found {
		t.Fatalf("the result has no crafted %s: %+v", typ, res.Facts)
	}
}

func TestEveryRecipeMakesItsThing(t *testing.T) {
	cases := []struct {
		name   string
		makes  string
		object bool
		needs  []string
		fire   bool
		tool   string
	}{
		{name: "torch", makes: TypeTorch, object: true, needs: []string{TypeStick, TypePalmFrond, TypeVine}},
		{name: "poultice", makes: TypePoultice, object: true, needs: []string{TypePalmFrond, TypeVine}},
		{name: "basket", makes: TypeBasket, object: true, needs: []string{TypeVine, TypePalmFrond, TypePalmFrond}},
		{name: "fish", makes: TypeFishCooked, object: true, needs: []string{TypeFish}, fire: true},
		{name: "crab", makes: TypeCrabCooked, object: true, needs: []string{TypeCrab}, fire: true},
		{name: "rain catcher", makes: StructureRainCatcher, object: false, needs: []string{TypePalmFrond, TypePalmFrond, TypePalmFrond, TypeStick, TypeStick}},
		{name: "bandage", makes: TypeBandage, object: true, needs: []string{TypeCloth}},
		{name: "plank", makes: TypePlank, object: true, needs: []string{TypeDriftwood}},
		{name: "rope", makes: TypeRope, object: true, needs: []string{TypeVine, TypeVine, TypeVine}},
		{name: "hut", makes: StructureHut, object: false, needs: []string{TypePlank, TypePlank, TypePlank, TypeNails, TypeNails, TypeRope}, tool: TypeHammer},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			w := testWorld(t)
			if c.fire {
				s := w.addStructure(StructureCampfire, w.Agent.X, w.Agent.Y)
				s.Burning, s.Fuel = true, FireBurnMinutes
			}
			objects := make([]*Object, 0, len(c.needs))
			for _, typ := range c.needs {
				o := carried(w, typ)
				if typ == TypeCrab {
					o.Stunned = true
				}
				objects = append(objects, o)
			}
			if c.tool != "" {
				carried(w, c.tool)
			}
			before := len(w.hand())
			res := Dispatch(w, craftCall(objects...))
			wantType(t, res, c.makes)
			for _, o := range objects {
				if !o.Removed {
					t.Fatalf("the ingredient %s is still on the island", o.Type)
				}
			}
			if c.object {
				made, ok := w.ObjectByID(res.Facts[0].Object)
				if !ok || made.Type != c.makes {
					t.Fatalf("the island has no new %s: %v", c.makes, ok)
				}
				// The ingredients are used up and what they made is in the hand.
				if len(w.hand()) != 1 || w.hand()[0].ID != made.ID {
					t.Fatalf("the hand holds %d objects after the craft, want the new %s", len(w.hand()), c.makes)
				}
			} else {
				s, ok := w.StructureByID(res.Facts[0].Object)
				if !ok || s.Kind != c.makes || s.X != w.Agent.X || s.Y != w.Agent.Y {
					t.Fatalf("the island has no new %s at the agent: %v", c.makes, ok)
				}
				if len(w.hand()) != before-len(objects) {
					t.Fatalf("the hand holds %d objects after the craft, want %d", len(w.hand()), before-len(objects))
				}
			}
		})
	}
}

// TestTheHutNeedsTheHammerInTheHand pins that the hut of the wreck is only built when the agent
// holds the hammer.
func TestTheHutNeedsTheHammerInTheHand(t *testing.T) {
	w := testWorld(t)
	planks := []*Object{carried(w, TypePlank), carried(w, TypePlank), carried(w, TypePlank)}
	nails := []*Object{carried(w, TypeNails), carried(w, TypeNails)}
	rope := carried(w, TypeRope)
	wantFail(t, Dispatch(w, craftCall(append(planks, append(nails, rope)...)...)), ErrNoTool)
	if countStructures(w, StructureHut) != 0 {
		t.Fatal("the hut stands although the agent has no hammer")
	}
	// With the hammer in the hand the hut is built.
	hammer := carried(w, TypeHammer)
	res := Dispatch(w, craftCall(append(planks, append(nails, rope)...)...))
	wantType(t, res, StructureHut)
	if !hammer.Carried {
		t.Fatal("the hammer was used up")
	}
}

// craftedObject returns the thing a craft made; the facts of the world can stand in front of it.
func craftedObject(t *testing.T, w *World, res Result) *Object {
	t.Helper()
	for _, f := range res.Facts {
		if f.Kind != FactCrafted {
			continue
		}
		made, ok := w.ObjectByID(f.Object)
		if !ok {
			t.Fatalf("the island has no new %s: %+v", f.Type, res.Facts)
		}
		return made
	}
	t.Fatalf("the result has no crafted fact: %+v", res.Facts)
	return nil
}

// TestTheHutIsBuiltFromTheIslandAndTheWreck pins that the hut does not need the planks and the rope
// of the wreck: a plank is sawn from a driftwood and a rope is twisted from three vines, only the
// nails and the hammer come from the wreck.
func TestTheHutIsBuiltFromTheIslandAndTheWreck(t *testing.T) {
	w := testWorld(t)
	// Three planks, sawn from three driftwood.
	planks := make([]*Object, 0, 3)
	for i := 0; i < 3; i++ {
		drift := carried(w, TypeDriftwood)
		res := Dispatch(w, craftCall(drift))
		wantType(t, res, TypePlank)
		planks = append(planks, craftedObject(t, w, res))
	}
	// A rope, twisted from three vines.
	vines := []*Object{carried(w, TypeVine), carried(w, TypeVine), carried(w, TypeVine)}
	res := Dispatch(w, craftCall(vines...))
	wantType(t, res, TypeRope)
	rope := craftedObject(t, w, res)
	// The nails and the hammer come from the wreck.
	nails := []*Object{carried(w, TypeNails), carried(w, TypeNails)}
	hammer := carried(w, TypeHammer)
	res = Dispatch(w, craftCall(append(append(planks, nails...), rope)...))
	wantType(t, res, StructureHut)
	if !hammer.Carried {
		t.Fatal("the hammer was used up")
	}
	if countStructures(w, StructureHut) != 1 {
		t.Fatalf("the island has %d huts, want one", countStructures(w, StructureHut))
	}
}

func TestCraftRefusesWhatDoesNotFit(t *testing.T) {
	w := testWorld(t)
	stick, frond := carried(w, TypeStick), carried(w, TypePalmFrond)

	// No call, an unknown object, the same object twice and an object out of reach.
	wantFail(t, Dispatch(w, Call{Tool: ToolCraft}), ErrBadArgs)
	wantFail(t, Dispatch(w, Call{Tool: ToolCraft, Args: Args{ObjectIDs: []int{9999}}}), ErrUnknownObject)
	wantFail(t, Dispatch(w, craftCall(stick, stick)), ErrSameObject)
	far := place(w, TypeVine, w.Agent.X+3, w.Agent.Y)
	wantFail(t, Dispatch(w, craftCall(stick, frond, far)), ErrTooFar)

	// A combination that fits no recipe.
	wantFail(t, Dispatch(w, craftCall(stick, frond)), ErrNoRecipe)

	// A living crab cannot be cooked.
	crab := place(w, TypeCrab, w.Agent.X, w.Agent.Y)
	s := w.addStructure(StructureCampfire, w.Agent.X, w.Agent.Y)
	s.Burning, s.Fuel = true, FireBurnMinutes
	wantFail(t, Dispatch(w, craftCall(crab)), ErrCrabAlive)
	crab.Stunned = true
	wantOK(t, Dispatch(w, craftCall(crab)))

	// Without a burning campfire there is no cooked food.
	other := testWorld(t)
	fish := carried(other, TypeFish)
	wantFail(t, Dispatch(other, craftCall(fish)), ErrNoFire)
	if !fish.Carried {
		t.Fatal("a failed craft took the fish out of the hand")
	}
}

func TestCraftKeepsTheFailedCallFree(t *testing.T) {
	w := testWorld(t)
	stick := carried(w, TypeStick)
	steps, errors := w.Steps, w.ErrorsInRow
	res := Dispatch(w, craftCall(stick))
	wantFail(t, res, ErrNoRecipe)
	if w.Steps != steps+1 || w.ErrorsInRow != errors+1 {
		t.Fatalf("a failed craft took %d steps and left %d errors in a row", w.Steps-steps, w.ErrorsInRow-errors)
	}
	if w.Clock.Minutes != StartHour*60 {
		t.Fatalf("a failed craft cost time: %d", w.Clock.Minutes)
	}
}

func TestBasketRaisesTheCarryLimit(t *testing.T) {
	w := testWorld(t)
	carried(w, TypeStone)
	carried(w, TypeShell)
	if got := w.carryLimit(); got != MaxCarried {
		t.Fatalf("the limit is %d without a basket, want %d", got, MaxCarried)
	}
	wantFail(t, Dispatch(w, call(ToolPickUp, Args{ObjectID: intp(place(w, TypeVine, w.Agent.X, w.Agent.Y).ID)})), ErrHandFull)

	// A basket in the hand makes room for one more object; without it the limit is two again.
	w = testWorld(t)
	basket := carried(w, TypeBasket)
	if got := w.carryLimit(); got != MaxCarried+BasketBonus {
		t.Fatalf("the limit is %d with a basket, want %d", got, MaxCarried+BasketBonus)
	}
	vine := place(w, TypeVine, w.Agent.X, w.Agent.Y)
	wantOK(t, Dispatch(w, call(ToolPickUp, Args{ObjectID: intp(vine.ID)})))
	basket.Carried = false
	if got := w.carryLimit(); got != MaxCarried {
		t.Fatalf("the limit is %d after putting the basket down, want %d", got, MaxCarried)
	}
}

func TestPoulticeEndsPoisonAndSickness(t *testing.T) {
	w := testWorld(t)
	w.setStatus(StatusPoisoned, PoisonMinutes)
	w.setStatus(StatusSick, SickMinutes)
	w.Agent.Vitals.Health = 50
	poultice := carried(w, TypePoultice)
	res := Dispatch(w, call(ToolUse, Args{ObjectID: intp(poultice.ID)}))
	wantOK(t, res)
	if !hasFact(res, FactHealed) {
		t.Fatalf("the poultice healed nothing: %+v", res.Facts)
	}
	if w.hasStatus(StatusPoisoned) || w.hasStatus(StatusSick) {
		t.Fatalf("the conditions are still there: %+v", w.Agent.Status)
	}
	if w.Agent.Vitals.Health < 50+PoulticeHealth {
		t.Fatalf("health is %.1f, want at least %d", w.Agent.Vitals.Health, 50+PoulticeHealth)
	}
	if _, ok := w.ObjectByID(poultice.ID); ok {
		t.Fatal("the poultice is still on the island")
	}
}

func TestCookedFoodIsSafe(t *testing.T) {
	// Every cooked fish and crab is safe, whatever the island's seed says about the raw one.
	for seed := uint64(1); seed <= 40; seed++ {
		w := testWorld(t)
		w.DerivedSeed = seed
		for _, typ := range []string{TypeFish, TypeCrab} {
			raw := place(w, typ, w.Agent.X, w.Agent.Y)
			raw.Stunned = true
			cooked := place(w, map[string]string{TypeFish: TypeFishCooked, TypeCrab: TypeCrabCooked}[typ], w.Agent.X, w.Agent.Y)
			if cooked.Poison || w.makesSick(cooked) {
				t.Fatalf("seed %d: the cooked %s is poisonous or makes sick", seed, typ)
			}
			if !raw.Poison && !w.makesSick(raw) {
				// The raw one is safe too; nothing to learn from this seed.
				continue
			}
		}
	}
}

func TestRainCatcherCollectsRainAndIsDrunkFrom(t *testing.T) {
	w := testWorld(t)
	s := w.addStructure(StructureRainCatcher, w.Agent.X, w.Agent.Y)
	// The weather is a function of the slot: put the clock into a wet one.
	slot := 0
	for i := 0; i < 400 && !isWetWeather(w.weatherAt(i).Kind); i++ {
		slot = i
	}
	atSlot(w, slot+1)
	for i := 0; i < 3; i++ {
		w.fillRainCatchers(advanceChunkMinutes)
	}
	if s.Water != RainCatcherMinutes {
		t.Fatalf("the catcher holds %d minutes of rain after %d, want %d", s.Water, 3*advanceChunkMinutes, RainCatcherMinutes)
	}
	// An empty catcher cannot be drunk from.
	w.Agent.Vitals.Thirst = 20
	before := w.Agent.Vitals.Thirst
	res := Dispatch(w, call(ToolDrink, Args{}))
	wantOK(t, res)
	// Drinking takes five minutes, in which the thirst keeps falling a little.
	if w.Agent.Vitals.Thirst < before+RainCatcherThirst-2 {
		t.Fatalf("thirst is %.1f, want at least %.1f", w.Agent.Vitals.Thirst, before+RainCatcherThirst-2)
	}
	// Drinking empties the catcher; the rain of the five minutes of drinking has already run back in.
	if s.Water >= RainCatcherMinutes {
		t.Fatalf("the catcher is still full after drinking: %d minutes of rain", s.Water)
	}
	wantFail(t, Dispatch(w, call(ToolDrink, Args{})), ErrNoWater)
}

func TestTorchWarmsAndWidensTheSight(t *testing.T) {
	w := testWorld(t)
	// The coldest slot of the island: without a torch the agent freezes.
	cold := 0
	for i := 0; i < 400; i++ {
		if w.weatherAt(i).Kind == WeatherClear && !w.Clock.IsNight() {
			cold = i
		}
	}
	atSlot(w, cold)
	w.Clock.Minutes = NightStart
	w.refreshTemperature()
	without := w.Agent.Temp
	if !w.torchInReach() && w.sight() >= sightRadius {
		t.Fatalf("the night sight without a torch is %d, want < %d", w.sight(), sightRadius)
	}
	carried(w, TypeTorch)
	if !w.torchInReach() {
		t.Fatal("a lit torch in the hand is not within reach")
	}
	if got := w.sight(); got != sightRadius+TorchSight {
		t.Fatalf("the sight is %d with a torch, want %d", got, sightRadius+TorchSight)
	}
	w.refreshTemperature()
	if w.Agent.Temp <= without {
		t.Fatalf("the torch does not warm: %.1f with, %.1f without", w.Agent.Temp, without)
	}
}

func TestCraftReachesTheClientAndThePrompt(t *testing.T) {
	w := testWorld(t)
	stick, frond, vine := carried(w, TypeStick), carried(w, TypePalmFrond), carried(w, TypeVine)
	res := Dispatch(w, craftCall(stick, frond, vine))
	wantType(t, res, TypeTorch)
	// The delta carries the new object and the three that are gone.
	if len(res.World.Objects) != 1 || res.World.Objects[0].Type != TypeTorch {
		t.Fatalf("the delta has %+v, want the torch", res.World.Objects)
	}
	if len(res.World.Removed) != 3 {
		t.Fatalf("the delta removed %v, want three ingredients", res.World.Removed)
	}
	if res.World.Agent.Hand == nil || len(res.World.Agent.Hand) != 1 {
		t.Fatalf("the hand of the delta is %v, want the torch", res.World.Agent.Hand)
	}
	system, _ := Build(PromptInput{World: w})
	for _, want := range []string{"craft", TypeTorch, TypePoultice, TypeBasket, StructureRainCatcher, TypeFishCooked, TypeCrabCooked, TypePlank, TypeRope} {
		if !strings.Contains(system, want) {
			t.Fatalf("the prompt does not name %s: %s", want, system)
		}
	}
}

func TestCraftIsDeterministic(t *testing.T) {
	run := func() (int, string, int) {
		w := testWorld(t)
		a, b, c := carried(w, TypeVine), carried(w, TypePalmFrond), carried(w, TypePalmFrond)
		res := Dispatch(w, craftCall(a, b, c))
		wantType(t, res, TypeBasket)
		return res.Facts[0].Object, res.Facts[0].Type, w.Clock.Minutes
	}
	id, typ, minutes := run()
	id2, typ2, minutes2 := run()
	if id != id2 || typ != typ2 || minutes != minutes2 {
		t.Fatalf("two runs differ: %d %s %d and %d %s %d", id, typ, minutes, id2, typ2, minutes2)
	}
}

func TestRecipeTableAndNamesAreComplete(t *testing.T) {
	if len(recipes) != 18 {
		t.Fatalf("the table has %d recipes, want 18", len(recipes))
	}
	names := map[string]bool{}
	for _, r := range recipes {
		if r.Name == "" || len(r.Needs) == 0 || r.Minutes <= 0 {
			t.Fatalf("the recipe %+v is incomplete", r)
		}
		if names[r.Name] {
			t.Fatalf("the recipe %s is in the table twice", r.Name)
		}
		names[r.Name] = true
		total := 0
		for _, n := range r.Needs {
			total += n
		}
		if total > MaxCraftObjects {
			t.Fatalf("the recipe %s needs %d objects, a call takes at most %d", r.Name, total, MaxCraftObjects)
		}
		if r.Structure {
			continue
		}
		if _, ok := ObjectTypes[r.Name]; !ok {
			t.Fatalf("the recipe %s makes an unknown object type", r.Name)
		}
	}
	// A recipe with a tool names a type the island knows.
	for _, r := range recipes {
		if r.Tool == "" {
			continue
		}
		if _, ok := ObjectTypes[r.Tool]; !ok {
			t.Fatalf("the recipe %s needs the unknown tool %s", r.Name, r.Tool)
		}
	}
	// The prompt lists every recipe in full, so that the model knows what to combine.
	system, _ := Build(PromptInput{World: testWorld(t)})
	for _, r := range recipes {
		if !strings.Contains(system, recipeText(r)) {
			t.Fatalf("the prompt does not list the recipe %s: %s", r.Name, system)
		}
	}
	// A recipe only uses types the island knows, and a structure recipe only builds a structure.
	structures := map[string]bool{
		StructureCampfire: true, StructureWoodPile: true, StructureShelter: true,
		StructureCairn: true, StructureRainCatcher: true, StructureHut: true,
		StructureFishTrap: true, StructureGarden: true, StructureStill: true, StructureHammock: true,
	}
	for _, r := range recipes {
		for typ := range r.Needs {
			if _, ok := ObjectTypes[typ]; !ok {
				t.Fatalf("the recipe %s uses the unknown type %s", r.Name, typ)
			}
		}
		if r.Structure && !structures[r.Name] {
			t.Fatalf("the recipe %s builds an unknown structure", r.Name)
		}
		if !r.Structure && structures[r.Name] {
			t.Fatalf("the recipe %s is marked as an object but names a structure", r.Name)
		}
	}
}

// TestCraftOverJSON walks the way the server takes: the model sends the arguments of its call as a
// JSON string, and what cannot be decoded never reaches the dispatcher.
func TestCraftOverJSON(t *testing.T) {
	w := testWorld(t)
	stick, frond, vine := carried(w, TypeStick), carried(w, TypePalmFrond), carried(w, TypeVine)
	raw := fmt.Sprintf(`{"object_ids":[%d,%d,%d]}`, stick.ID, frond.ID, vine.ID)
	parsed, err := ParseCall(ToolCraft, []byte(raw))
	if err != nil {
		t.Fatalf("ParseCall(%s) = %v", raw, err)
	}
	if parsed.Tool != ToolCraft || !reflect.DeepEqual(parsed.Args.ObjectIDs, []int{stick.ID, frond.ID, vine.ID}) {
		t.Fatalf("the parsed call is %+v", parsed)
	}
	wantType(t, Dispatch(w, parsed), TypeTorch)

	// What is not a list of whole numbers costs a step and an error and leaves the island as it was.
	for _, bad := range []string{
		`{"object_ids":"1,2,3"}`, `{"object_ids":[1.5]}`, `{"object_ids":{"ids":[1]}}`, `[1,2,3]`, `{"object_ids":[1,`,
	} {
		other := testWorld(t)
		keep := carried(other, TypeStick)
		if _, err := ParseCall(ToolCraft, []byte(bad)); !errors.Is(err, ErrInvalidCall) {
			t.Fatalf("ParseCall(%s) error = %v, want an invalid call", bad, err)
		}
		wantFail(t, RejectCall(other), ErrBadArgs)
		if keep.Removed || other.Steps != 1 || other.ErrorsInRow != 1 || other.Clock.Minutes != StartHour*60 {
			t.Fatalf("a rejected call changed the island: steps %d, errors %d, clock %s", other.Steps, other.ErrorsInRow, other.Clock)
		}
	}

	// An empty list is a call the dispatcher refuses, and the objects stay.
	empty, err := ParseCall(ToolCraft, []byte(`{"object_ids":[]}`))
	if err != nil {
		t.Fatalf("ParseCall of an empty list = %v", err)
	}
	fish := carried(w, TypeFish)
	wantFail(t, Dispatch(w, empty), ErrBadArgs)
	if fish.Removed {
		t.Fatal("a refused craft took the fish")
	}
}

// TestCraftBuildsOnTheTileOfTheAgent pins where a new structure stands: on the tile of the agent,
// next to what is already there. Nothing that stands on the tile is used up or replaced.
func TestCraftBuildsOnTheTileOfTheAgent(t *testing.T) {
	w := testWorld(t)
	shelter := w.addStructure(StructureShelter, w.Agent.X, w.Agent.Y)
	stone := place(w, TypeStone, w.Agent.X, w.Agent.Y)
	var objects []*Object
	for _, typ := range []string{TypePalmFrond, TypePalmFrond, TypePalmFrond, TypeStick, TypeStick} {
		objects = append(objects, carried(w, typ))
	}
	res := Dispatch(w, craftCall(objects...))
	wantType(t, res, StructureRainCatcher)
	var made int
	for _, f := range res.Facts {
		if f.Kind == FactCrafted {
			made = f.Object
		}
	}
	catcher, ok := w.StructureByID(made)
	if !ok || catcher.Kind != StructureRainCatcher || catcher.X != w.Agent.X || catcher.Y != w.Agent.Y {
		t.Fatalf("the island has no new rain catcher at the agent: %+v", catcher)
	}
	if shelter.Removed {
		t.Fatal("the shelter on the tile is gone")
	}
	if _, ok := w.StructureByID(shelter.ID); !ok {
		t.Fatal("the shelter is no longer found by its id")
	}
	if stone.Removed {
		t.Fatal("the stone on the tile is gone")
	}
	if len(w.Structures) != 2 {
		t.Fatalf("the island has %d structures, want the shelter and the catcher", len(w.Structures))
	}
}

// TestRainCatcherBurnsWithItsTile keeps the fire honest: a catcher of fronds and sticks burns down
// like a shelter, and the agent is told.
func TestRainCatcherBurnsWithItsTile(t *testing.T) {
	w := testWorld(t)
	// The agent stands two tiles west of the tile that burns, out of its reach.
	w.set(12, 12, Grass)
	catcher := w.addStructure(StructureRainCatcher, 12, 12)
	catcher.Water = RainCatcherMinutes

	cs := newChanges()
	w.env = cs
	if !w.ignite(12, 12) {
		t.Fatal("the grass did not catch fire")
	}
	w.env = nil
	if !catcher.Removed {
		t.Fatal("the rain catcher survived the fire")
	}
	if _, ok := w.StructureByID(catcher.ID); ok {
		t.Fatal("a burned catcher is still found by its id")
	}
	if want := []int{catcher.ID}; !reflect.DeepEqual(cs.delta(w).RemovedStructures, want) {
		t.Fatalf("the delta removed %v, want %v", cs.delta(w).RemovedStructures, want)
	}

	// The fact the fire left behind is handed to the agent with the next step.
	res := Dispatch(w, call(ToolWait, Args{Minutes: intp(WaitMinMinutes)}))
	wantOK(t, res)
	if !hasReaction(res, ReactionDestroyed) {
		t.Fatalf("the agent is not told that the catcher burned: %+v", res.Facts)
	}
}
