package robinson

import (
	"math"
	"testing"
)

func TestDaylightPhasesAndPhaseTransitionFact(t *testing.T) {
	cases := []struct {
		minutes int
		want    string
	}{
		{0, PhaseNight},
		{4*60 + 59, PhaseNight},
		{5 * 60, PhaseDawn},
		{7 * 60, PhaseMorning},
		{11 * 60, PhaseMidday},
		{15 * 60, PhaseAfternoon},
		{18 * 60, PhaseDusk},
		{20 * 60, PhaseNight},
	}
	for _, c := range cases {
		got := (Clock{Day: 1, Minutes: c.minutes}).DayPhase()
		if got != c.want {
			t.Fatalf("minutes %d: DayPhase = %q, want %q", c.minutes, got, c.want)
		}
	}

	w := testWorld(t)
	w.Clock = Clock{Day: 1, Minutes: 10*60 + 55}
	w.lastPhase = PhaseMorning
	res := Dispatch(w, call(ToolWait, Args{Minutes: intp(10)}))
	wantOK(t, res)
	found := false
	for _, f := range res.Facts {
		if f.Kind == FactPhase && f.Type == PhaseMidday {
			found = true
		}
	}
	if !found {
		t.Fatalf("expected phase transition fact to midday, got %+v", res.Facts)
	}
}

func TestTideCycleAndEffects(t *testing.T) {
	w := testWorld(t)
	w.DerivedSeed = 42
	seen := map[string]bool{}
	var lowClock, highClock Clock
	for m := 0; m < TidePeriodMinutes; m += 10 {
		w.Clock = Clock{Day: 1, Minutes: StartHour*60 + m}
		tide := w.Tide()
		seen[tide] = true
		if tide == TideLow && lowClock.Day == 0 {
			lowClock = w.Clock
		}
		if tide == TideHigh && highClock.Day == 0 {
			highClock = w.Clock
		}
	}
	for _, kind := range TideKinds {
		if !seen[kind] {
			t.Fatalf("tide %q never occurred", kind)
		}
	}

	// Shallow water speed is faster at low tide (4m) than high tide (8m).
	w.set(11, 12, ShallowWater)
	w.Clock = lowClock
	if got := w.stepMoveMinutes(11, 12); got != 4 {
		t.Fatalf("low-tide shallow water step = %d, want 4", got)
	}
	w.Clock = highClock
	if got := w.stepMoveMinutes(11, 12); got != 8 {
		t.Fatalf("high-tide shallow water step = %d, want 8", got)
	}

	// At low tide, sharks retreat one tile closer to the wreck.
	w.wreck = Point{X: 20, Y: 12}
	w.set(20-SharkRange, 12, ShallowWater)
	w.Clock = highClock
	if !w.sharkWater(20-SharkRange, 12) {
		t.Fatal("expected shark water at edge during high tide")
	}
	w.Clock = lowClock
	if w.sharkWater(20-SharkRange, 12) {
		t.Fatal("expected edge tile to be free of sharks at low tide")
	}
}

func TestWeatherForecastMatchesNextSlot(t *testing.T) {
	w := &World{DerivedSeed: 19}
	for slot := 0; slot < 40; slot++ {
		cur := w.weatherAt(slot)
		nxt := w.weatherAt(slot + 1)
		if cur.NextKind != nxt.Kind || cur.NextWind != nxt.Wind {
			t.Fatalf("slot %d forecast = (%s, %d), next slot = (%s, %d)", slot, cur.NextKind, cur.NextWind, nxt.Kind, nxt.Wind)
		}
	}
}

func TestBiomeMicroclimateAndWindbreaks(t *testing.T) {
	w := testWorld(t)
	// Find a clear midday slot (12:00) so sun/shade microclimates are active.
	for seed := uint64(1); seed < 100; seed++ {
		cand := &World{DerivedSeed: seed}
		if cand.weatherAt(4).Kind == WeatherClear {
			w.DerivedSeed = seed
			break
		}
	}
	w.Clock = Clock{Day: 1, Minutes: 12 * 60}
	w.set(10, 12, Grass)
	grassTemp := w.feltTemperature()
	w.Palms = append(w.Palms, Point{X: 10, Y: 12})
	palmTemp := w.feltTemperature()
	if palmTemp >= grassTemp {
		t.Fatalf("palm shade did not cool: grass=%.1f palm=%.1f", grassTemp, palmTemp)
	}
	w.Palms = nil
	w.set(10, 12, Sand)
	sandTemp := w.feltTemperature()
	if sandTemp <= grassTemp {
		t.Fatalf("midday sand should be hotter than grass: sand=%.1f grass=%.1f", sandTemp, grassTemp)
	}
	w.set(10, 12, Jungle)
	jungleTemp := w.feltTemperature()
	if jungleTemp >= grassTemp {
		t.Fatalf("daytime jungle should be cooler than open grass: jungle=%.1f grass=%.1f", jungleTemp, grassTemp)
	}
	w.set(10, 12, Mountain)
	mountainTemp := w.feltTemperature()
	if mountainTemp >= grassTemp-2 {
		t.Fatalf("mountain should be significantly colder: mountain=%.1f grass=%.1f", mountainTemp, grassTemp)
	}

	// Cairn breaks wind by 1 level.
	windy := islandWithWind(t, 2)
	windy.set(windy.Agent.X, windy.Agent.Y, Grass)
	baseWind := windy.effectiveWind(windy.Weather())
	windy.addStructure(StructureCairn, windy.Agent.X+1, windy.Agent.Y)
	brokenWind := windy.effectiveWind(windy.Weather())
	if brokenWind >= baseWind {
		t.Fatalf("cairn did not reduce wind: base=%.1f broken=%.1f", baseWind, brokenWind)
	}
}

func TestDynamicVisibilityAndLookClamp(t *testing.T) {
	w := testWorld(t)
	w.Clock = Clock{Day: 1, Minutes: 12 * 60}
	daySight := w.sight()
	w.Clock = Clock{Day: 1, Minutes: 22 * 60}
	nightSight := w.sight()
	if nightSight >= daySight {
		t.Fatalf("night sight (%d) should be lower than day sight (%d)", nightSight, daySight)
	}
	res := Dispatch(w, call(ToolLook, Args{Radius: intp(LookMaxRadius)}))
	wantOK(t, res)
	if res.FX[0].N != sightRadius {
		t.Fatalf("dark night look radius = %d, want clamped to %d", res.FX[0].N, sightRadius)
	}

	// Lighting a torch restores night sight and adds TorchSight.
	carried(w, TypeTorch)
	if got := w.sight(); got != sightRadius+TorchSight {
		t.Fatalf("night sight with lit torch = %d, want %d", got, sightRadius+TorchSight)
	}

	// Mountain vantage expands daytime clear sight.
	w.Clock = Clock{Day: 1, Minutes: 12 * 60}
	w.set(w.Agent.X, w.Agent.Y, Mountain)
	if got := w.sight(); got <= daySight {
		t.Fatalf("mountain sight = %d, want > %d", got, daySight)
	}
}

func TestWalkAlongHitsTransitHazardsAndAvoidsFires(t *testing.T) {
	// Path routes around a burning tile when a detour exists.
	w := testWorld(t)
	w.Fires = []Fire{{X: 11, Y: 12, Minutes: 30}}
	path, _, ok := w.Path(Point{X: 10, Y: 12}, Point{X: 12, Y: 12})
	if !ok {
		t.Fatal("expected detour path around burning tile")
	}
	for _, p := range path {
		if p.X == 11 && p.Y == 12 {
			t.Fatalf("path walked straight through burning tile: %+v", path)
		}
	}

	// Walking through an unavoidable burning tile in a closed corridor stops at the fire.
	corridor := testWorld(t)
	for y := 0; y < Height; y++ {
		if y != 12 {
			corridor.set(11, y, DeepWater)
		}
	}
	corridor.Fires = []Fire{{X: 11, Y: 12, Minutes: 30}}
	res := Dispatch(corridor, call(ToolWalkTo, Args{X: intp(12), Y: intp(12)}))
	wantOK(t, res)
	if !hasReaction(res, ReactionInterrupted) || !hasReaction(res, ReactionBurned) {
		t.Fatalf("expected interrupted and burned reactions, got %+v", res.Facts)
	}
	if corridor.Agent.X != 11 || corridor.Agent.Y != 12 {
		t.Fatalf("agent stopped at %d,%d, want 11,12", corridor.Agent.X, corridor.Agent.Y)
	}
}

func TestExhaustionAndCircadianRestQuality(t *testing.T) {
	w := testWorld(t)
	w.Agent.Vitals.Energy = 12
	res := Dispatch(w, call(ToolWait, Args{Minutes: intp(30)}))
	wantOK(t, res)
	if !w.hasStatus(StatusExhausted) || !hasReaction(res, ReactionExhausted) {
		t.Fatalf("expected exhaustion status and reaction, status=%+v facts=%+v", w.Agent.Status, res.Facts)
	}
	// Exhaustion slows walking.
	if got := w.stepMoveMinutes(11, 12); got <= 3 {
		t.Fatalf("exhausted step minutes = %d, want > 3", got)
	}

	// Sleeping while wet triggers bad_rest and halves recovery compared to dry rest.
	dry := testWorld(t)
	dry.Clock = Clock{Day: 1, Minutes: 22 * 60}
	dry.Agent.Vitals.Energy = 30
	wantOK(t, Dispatch(dry, call(ToolRest, Args{Minutes: intp(60)})))

	wet := testWorld(t)
	wet.Clock = Clock{Day: 1, Minutes: 22 * 60}
	wet.Agent.Vitals.Energy = 30
	wet.setStatus(StatusWet, 120)
	wetRes := Dispatch(wet, call(ToolRest, Args{Minutes: intp(60)}))
	wantOK(t, wetRes)
	if !hasReaction(wetRes, ReactionBadRest) {
		t.Fatalf("expected bad_rest reaction while sleeping wet: %+v", wetRes.Facts)
	}
	if wet.Agent.Vitals.Energy >= dry.Agent.Vitals.Energy {
		t.Fatalf("wet sleep energy (%.1f) should be less than dry sleep energy (%.1f)", wet.Agent.Vitals.Energy, dry.Agent.Vitals.Energy)
	}
}

func TestSpoilageAndRoastingPreservesFood(t *testing.T) {
	w := testWorld(t)
	fish := carried(w, TypeFish)
	if fish.Freshness != 100 {
		t.Fatalf("freshness = %d, want 100", fish.Freshness)
	}
	w.advance(30*60, false)
	if !fish.Spoiled || fish.Freshness != 0 {
		t.Fatalf("expected fish to spoil after 30h, got %+v", fish)
	}
	res := Dispatch(w, call(ToolEat, Args{ObjectID: intp(fish.ID)}))
	wantOK(t, res)
	if !w.hasStatus(StatusSick) || !hasReaction(res, ReactionSpoiled) {
		t.Fatalf("expected spoiled sickness after eating spoiled fish: status=%+v facts=%+v", w.Agent.Status, res.Facts)
	}

	// Roasting a poisonous mushroom at a burning campfire removes poison and restores freshness.
	w2 := testWorld(t)
	fire := w2.addStructure(StructureCampfire, 11, 12)
	fire.Burning = true
	fire.Fuel = 120
	mush := foodWith(t, w2, TypeMushroom, func(o *Object) bool { return o.Poison })
	mush.Freshness = 20
	res = Dispatch(w2, call(ToolUse, Args{ObjectID: intp(mush.ID), TargetID: intp(fire.ID)}))
	wantOK(t, res)
	if !mush.Cooked || mush.Poison || mush.Freshness != 100 || !hasFact(res, FactRoasted) {
		t.Fatalf("roasted mushroom state invalid: %+v facts=%+v", mush, res.Facts)
	}
	res = Dispatch(w2, call(ToolEat, Args{ObjectID: intp(mush.ID)}))
	wantOK(t, res)
	if w2.hasStatus(StatusPoisoned) {
		t.Fatal("eating roasted mushroom still poisoned the agent")
	}
}

func TestForageBiomesAndCooldown(t *testing.T) {
	w := testWorld(t)
	w.DerivedSeed = 13
	w.set(10, 12, Jungle)
	res := Dispatch(w, call(ToolForage, Args{}))
	wantOK(t, res)
	if !hasFact(res, FactForaged) {
		t.Fatalf("expected foraged fact, got %+v", res.Facts)
	}
	wantFail(t, Dispatch(w, call(ToolForage, Args{})), ErrAlreadyForaged)

	// After 12h cooldown, foraging the same tile is allowed again.
	w.Clock = w.Clock.Advance(ForageCooldownMinutes)
	wantOK(t, Dispatch(w, call(ToolForage, Args{})))

	w.set(11, 12, DeepWater)
	wantFail(t, Dispatch(w, call(ToolForage, Args{X: intp(11), Y: intp(12)})), ErrBadTerrain)
}

func TestExpandedItemAndStructureInteractions(t *testing.T) {
	w := testWorld(t)
	// Refueling campfire.
	fire := w.addStructure(StructureCampfire, 11, 12)
	fire.Burning = true
	fire.Fuel = 60
	plank := carried(w, TypePlank)
	res := Dispatch(w, call(ToolUse, Args{ObjectID: intp(plank.ID), TargetID: intp(fire.ID)}))
	wantOK(t, res)
	if fire.Fuel < 250 || !hasFact(res, FactFueled) {
		t.Fatalf("campfire not refueled: %+v facts=%+v", fire, res.Facts)
	}

	// Shell canteen fill at spring and drink later.
	w.set(11, 12, Spring)
	shell := carried(w, TypeShell)
	res = Dispatch(w, call(ToolUse, Args{ObjectID: intp(shell.ID)}))
	wantOK(t, res)
	if shell.Water != ShellWaterThirst || !hasFact(res, FactWaterFilled) {
		t.Fatalf("shell not filled: %+v facts=%+v", shell, res.Facts)
	}
	w.Agent.Vitals.Thirst = 40
	res = Dispatch(w, call(ToolDrink, Args{ObjectID: intp(shell.ID)}))
	wantOK(t, res)
	if shell.Water != 0 || shell.Removed || w.Agent.Vitals.Thirst < 65 {
		t.Fatalf("drinking from shell failed: shell=%+v thirst=%.1f", shell, w.Agent.Vitals.Thirst)
	}

	// Cloth dries wet agent without being consumed.
	w.setStatus(StatusWet, 100)
	cloth := carried(w, TypeCloth)
	res = Dispatch(w, call(ToolUse, Args{ObjectID: intp(cloth.ID)}))
	wantOK(t, res)
	if w.hasStatus(StatusWet) || cloth.Removed || !hasReaction(res, ReactionDried) {
		t.Fatalf("cloth failed to dry agent: wet=%v cloth=%+v facts=%+v", w.hasStatus(StatusWet), cloth, res.Facts)
	}

	// Rope reinforces shelter; hammer repairs damaged shelter.
	shelter := w.addStructure(StructureShelter, 10, 12)
	shelter.Durability = 40
	rope := carried(w, TypeRope)
	res = Dispatch(w, call(ToolUse, Args{ObjectID: intp(rope.ID), TargetID: intp(shelter.ID)}))
	wantOK(t, res)
	if !shelter.Reinforced || shelter.Durability != 100 || !hasFact(res, FactReinforced) {
		t.Fatalf("shelter not reinforced: %+v facts=%+v", shelter, res.Facts)
	}

	// Dug hole blocks fire spread and collects rainwater.
	w2 := testWorld(t)
	w2.dug[w2.idx(11, 12)] = true
	if w2.ignite(11, 12) {
		t.Fatal("dug hole should act as a firebreak and refuse ignition")
	}
	w2.DerivedSeed = 3
	atSlot(w2, rainySlot(t, w2))
	w2.advance(DugWaterMinutes, false)
	if len(w2.waterHolePoints()) != 1 {
		t.Fatalf("expected dug hole to fill with rainwater, got %+v", w2.waterHolePoints())
	}
	w2.Agent.Vitals.Thirst = 40
	res = Dispatch(w2, call(ToolDrink, Args{}))
	wantOK(t, res)
	if w2.Agent.Vitals.Thirst <= 60 || len(w2.waterHolePoints()) != 0 {
		t.Fatalf("drinking from rainwater hole failed: thirst=%.1f holes=%+v", w2.Agent.Vitals.Thirst, w2.waterHolePoints())
	}

	// Torch fuel burns down and can be relit with the lighter.
	w3 := testWorld(t)
	torch := carried(w3, TypeTorch)
	w3.advance(TorchBurnMinutes, false)
	if torch.Lit || torch.Fuel != 0 {
		t.Fatalf("expected torch to burn out, got %+v", torch)
	}
	res = Dispatch(w3, call(ToolUse, Args{ObjectID: intp(LighterID), TargetID: intp(torch.ID)}))
	wantOK(t, res)
	if !torch.Lit || torch.Fuel != TorchBurnMinutes-LightFireMinutes {
		t.Fatalf("expected lighter to relight torch, got %+v", torch)
	}
	if math.Abs(w3.feltTemperature()-w3.feltTemperature()) > 1e-9 {
		t.Fatal("temperature sanity check")
	}
}
