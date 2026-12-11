package robinson

import (
	"encoding/json"
	"reflect"
	"strings"
	"testing"
)

func TestWorkshopDispatchesEveryRecipe(t *testing.T) {
	for _, r := range recipes {
		t.Run(r.Name, func(t *testing.T) {
			w := testWorld(t)
			p := w.agentPoint()
			w.Tiles[w.idx(p.X, p.Y)] = Grass
			if r.Name == StructureFishTrap {
				w.Tiles[w.idx(p.X, p.Y)] = Sand
				w.Tiles[w.idx(p.X+1, p.Y)] = ShallowWater
			}
			for _, typ := range sortedTypes(r.Needs) {
				for range r.Needs[typ] {
					o := place(w, typ, p.X, p.Y)
					o.Stunned = typ == TypeCrab
					w.known[o.ID] = true
				}
			}
			if r.Fire {
				s := w.addStructure(StructureCampfire, p.X+1, p.Y)
				s.Burning, s.Fuel = true, FireBurnMinutes
			}
			if r.Tool != "" {
				carried(w, r.Tool)
			}
			before := w.Snapshot()
			ids := before.Workshop.Ready[r.Name]
			if len(ids) == 0 {
				t.Fatalf("no ready recipe: %+v", before.Workshop)
			}
			_, prompt := Build(PromptInput{World: w})
			encoded, _ := json.Marshal(ids)
			if !strings.Contains(prompt, r.Name+" object_ids="+string(encoded)) {
				t.Fatalf("missing exact ids for %s", r.Name)
			}
			result := Dispatch(w, call(ToolCraft, Args{ObjectIDs: ids}))
			wantType(t, result, r.Name)
			if !reflect.DeepEqual(result.World.Workshop, w.Snapshot().Workshop) || len(result.World.Removed) != len(ids) {
				t.Fatal("craft delta differs from a rebuilt workshop")
			}
			for _, s := range result.World.Structures {
				if s.Kind == r.Name && s.Progress != 0 {
					t.Fatal("construction time counted towards the first harvest")
				}
			}
			if !r.Structure && result.World.Workshop.Stock[r.Name] != 1 {
				t.Fatal("crafted object missing from stock")
			}
		})
	}
}

func TestWorkshopExcludesUnusableItemsAndRejectsBadSitesAtomically(t *testing.T) {
	w := testWorld(t)
	root := carried(w, TypeRoot)
	frond := carried(w, TypePalmFrond)
	a := place(w, TypeStick, 10, 12)
	b := place(w, TypeStick, 11, 12)
	w.known[a.ID] = true
	if w.workshop().Stock[TypeStick] != 1 {
		t.Fatal("workshop leaked an undiscovered stick")
	}
	w.known[b.ID] = true
	b.Stack = a.ID
	if w.workshop().Stock[TypeStick] != 1 {
		t.Fatal("workshop counted a buried stick")
	}
	b.Stack = 0
	before := w.Clock
	makeGarden := craftCall(root, a, b, frond)
	wantFail(t, Dispatch(w, makeGarden), ErrBadTerrain)
	w.Tiles[w.idx(10, 12)] = Grass
	root.Spoiled = true
	wantFail(t, Dispatch(w, makeGarden), ErrNoRecipe)
	if w.workshop().Stock[TypeRoot] != 0 {
		t.Fatal("spoiled ingredient suggested")
	}
	root.Spoiled = false
	w.addStructure(StructureHammock, 10, 12)
	res := Dispatch(w, makeGarden)
	wantFail(t, res, ErrBadTarget)
	if before != w.Clock || res.World.Workshop.Blocked[StructureGarden] != ErrBadTarget || len(res.World.Removed) != 0 || root.Removed || a.Removed || b.Removed || frond.Removed {
		t.Fatal("rejected recipe changed materials or time")
	}
}

func TestWorkshopSuggestsKnownMaterialRoundTrip(t *testing.T) {
	w := testWorld(t)
	for range 2 {
		o := place(w, TypeStick, 10, 12)
		w.known[o.ID] = true
	}
	place(w, TypeStick, 12, 12) // Closer, but not discovered.
	stick := place(w, TypeStick, 14, 12)
	_, user := Build(PromptInput{World: w})
	if strings.Contains(user, "stick (carry_to") {
		t.Fatal("an undiscovered ingredient was suggested")
	}
	w.known[stick.ID] = true
	farther := place(w, TypeStick, 15, 12)
	w.known[farther.ID] = true
	_, user = Build(PromptInput{World: w})
	if !strings.Contains(user, "wood_pile needs one more stick (carry_to object_id=4 x=10 y=12)") {
		t.Fatal("missing round trip to the closest known ingredient")
	}
	wantOK(t, Dispatch(w, call(ToolCarryTo, Args{ObjectID: intp(stick.ID), X: intp(10), Y: intp(12)})))
	ids := w.workshop().Ready[StructureWoodPile]
	wantType(t, Dispatch(w, call(ToolCraft, Args{ObjectIDs: ids})), StructureWoodPile)
	carried(w, TypeStone)
	carried(w, TypeStone)
	if carryHint(w, w.KnownObjects(), TypeStick) != "" {
		t.Fatal("a full hand cannot carry another object")
	}
}

func TestFruitRationKeepsPoisonOnlyFromRawBerries(t *testing.T) {
	for _, roast := range []bool{false, true} {
		w := testWorld(t)
		berries := carried(w, TypeBerries)
		berries.Poison = true
		if roast {
			fire := w.addStructure(StructureCampfire, 11, 12)
			fire.Burning, fire.Fuel = true, FireBurnMinutes
			wantOK(t, Dispatch(w, call(ToolUse, Args{ObjectID: intp(berries.ID), TargetID: intp(fire.ID)})))
		}
		coconut := place(w, TypeCoconutOpen, 10, 12)
		leaf := place(w, TypePalmFrond, 10, 12)
		wantType(t, Dispatch(w, craftCall(berries, coconut, leaf)), TypeRation)
		ration := w.hand()[0]
		if ration.Freshness <= 0 || ration.Poison == roast {
			t.Fatalf("unexpected freshness or poison after roasting=%v", roast)
		}
		wantOK(t, Dispatch(w, call(ToolEat, Args{ObjectID: intp(ration.ID)})))
		if w.hasStatus(StatusPoisoned) == roast {
			t.Fatalf("unexpected effect from ration after roasting=%v", roast)
		}
	}
}

func TestCampProductionAndHarvest(t *testing.T) {
	for _, tc := range []struct{ station, food string }{{StructureFishTrap, TypeFish}, {StructureGarden, TypeRoot}} {
		t.Run(tc.station, func(t *testing.T) {
			w := testWorld(t)
			s := w.addStructure(tc.station, 11, 12)
			w.foraged = map[int]int{w.idx(11, 12): w.Clock.absolute()}
			w.updateCamp(24 * 60)
			w.updateCamp(24 * 60)
			if facts := w.takePendingFacts(); len(facts) != 1 || facts[0].Kind != FactReady || s.Progress != s.Goal {
				t.Fatalf("expected one ready notification, got %+v", facts)
			}
			harvest := call(ToolForage, Args{X: intp(11), Y: intp(12)})
			res := Dispatch(w, harvest)
			wantOK(t, res)
			if res.World.Workshop.Stock[tc.food] != 1 || s.Progress >= s.Goal || len(res.World.Structures) != 1 {
				t.Fatal("harvest did not reset the station or reveal the food")
			}
			wantFail(t, Dispatch(w, harvest), ErrAlreadyForaged)
		})
	}
}

func TestSolarStillRefillsAndHammockBoostsRest(t *testing.T) {
	w := testWorld(t)
	s := w.addStructure(StructureStill, 11, 12)
	if w.productionRate(s.Kind, Clock{Day: 1, Minutes: 60}) != 0 || w.productionRate(s.Kind, w.Clock) != 1 {
		t.Fatal("still should operate only in sunlight")
	}
	s.Progress = s.Goal - 1
	res := Dispatch(w, call(ToolWait, Args{Minutes: intp(10)}))
	wantOK(t, res)
	if len(res.World.Structures) != 1 || res.World.Structures[0].Progress != s.Goal {
		t.Fatal("ready state missing from live delta")
	}
	wantOK(t, Dispatch(w, call(ToolDrink, Args{})))
	wantFail(t, Dispatch(w, call(ToolDrink, Args{})), ErrNoWater)
	s.Progress = s.Goal
	shell := carried(w, TypeShell)
	wantOK(t, Dispatch(w, call(ToolUse, Args{ObjectID: intp(shell.ID)})))
	if shell.Water == 0 || s.Progress == s.Goal {
		t.Fatal("shell did not drain the still")
	}
	plain, comfy := testWorld(t), testWorld(t)
	comfy.addStructure(StructureHammock, 10, 12)
	plain.advance(30, true)
	comfy.advance(30, true)
	if delta := comfy.Agent.Vitals.Energy - plain.Agent.Vitals.Energy; delta < 3.99 || delta > 4.01 {
		t.Fatalf("extra energy for 30 minutes on the hammock = %g, want 4", delta)
	}
}

func TestCampRatesAcrossTidesAndWeather(t *testing.T) {
	w := testWorld(t)
	seen := map[string]bool{}
	for i := 0; i < 24*60*20; i += 15 {
		c := w.Clock.Advance(i)
		tide := w.tideAt(c)
		wx, _ := w.weatherSlot(c.slot())
		seen[tide], seen[wx] = true, true
		if w.productionRate(StructureFishTrap, c) != map[string]int{TideLow: 0, TideMid: 1, TideHigh: 2}[tide] {
			t.Fatal("trap rate out of sync with tide")
		}
		if isWetWeather(wx) && w.productionRate(StructureGarden, c) != 2 || wx == WeatherHeatwave && w.productionRate(StructureGarden, c) != 0 {
			t.Fatal("garden rate out of sync with weather")
		}
	}
	for _, key := range []string{TideLow, TideHigh, WeatherRain, WeatherHeatwave} {
		if !seen[key] {
			t.Fatalf("fixture missed %s", key)
		}
	}
}
