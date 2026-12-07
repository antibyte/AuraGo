package robinson

import (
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
	}{
		{name: "torch", makes: TypeTorch, object: true, needs: []string{TypeStick, TypePalmFrond, TypeVine}},
		{name: "poultice", makes: TypePoultice, object: true, needs: []string{TypePalmFrond, TypeVine}},
		{name: "basket", makes: TypeBasket, object: true, needs: []string{TypeVine, TypePalmFrond, TypePalmFrond}},
		{name: "fish", makes: TypeFishCooked, object: true, needs: []string{TypeFish}, fire: true},
		{name: "crab", makes: TypeCrabCooked, object: true, needs: []string{TypeCrab}, fire: true},
		{name: "rain catcher", makes: StructureRainCatcher, object: false, needs: []string{TypePalmFrond, TypePalmFrond, TypePalmFrond, TypeStick, TypeStick}},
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
	if !w.torchInReach() && w.sight() != sightRadius {
		t.Fatalf("the sight is %d without a torch, want %d", w.sight(), sightRadius)
	}
	carried(w, TypeTorch)
	if !w.torchInReach() {
		t.Fatal("a torch in the hand is not within reach")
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
	for _, want := range []string{"craft", TypeTorch, TypePoultice, TypeBasket, StructureRainCatcher, TypeFishCooked, TypeCrabCooked} {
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
	if len(recipes) != 6 {
		t.Fatalf("the table has %d recipes, want 6", len(recipes))
	}
	for _, r := range recipes {
		if r.Name == "" || len(r.Needs) == 0 || r.Minutes <= 0 {
			t.Fatalf("the recipe %+v is incomplete", r)
		}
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
	if len(RecipeNames()) != len(recipes) {
		t.Fatalf("RecipeNames has %d names, the table has %d", len(RecipeNames()), len(recipes))
	}
	// A recipe only uses types the island knows, and a structure recipe only builds a structure.
	structures := map[string]bool{
		StructureCampfire: true, StructureWoodPile: true, StructureShelter: true,
		StructureCairn: true, StructureRainCatcher: true,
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
