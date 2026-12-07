package robinson

import (
	"reflect"
	"strings"
	"testing"
)

// dryStretch returns the first slot from which the given number of slots stays dry.
func dryStretch(t *testing.T, w *World, from, slots int) int {
	t.Helper()
	for slot := from; slot < from+400; slot++ {
		dry := true
		for i := 0; i < slots; i++ {
			if isWetWeather(w.weatherAt(slot + i).Kind) {
				dry = false
				break
			}
		}
		if dry {
			return slot
		}
	}
	t.Fatal("no dry stretch among the slots")
	return 0
}

// windyStretch returns the first slot from which the given number of slots stays dry with a wind of
// at least CampfireSparkWind: only there does a campfire set its neighbours alight.
func windyStretch(t *testing.T, w *World, from, slots int) int {
	t.Helper()
	for slot := from; slot < from+400; slot++ {
		ok := true
		for i := 0; i < slots; i++ {
			weather := w.weatherAt(slot + i)
			if isWetWeather(weather.Kind) || weather.Wind < CampfireSparkWind {
				ok = false
				break
			}
		}
		if ok {
			return slot
		}
	}
	t.Fatal("no dry stretch with a strong wind among the slots")
	return 0
}

// atSlot puts the clock at the start of a weather slot.
func atSlot(w *World, slot int) { w.Clock = Clock{Day: 1, Minutes: slot * WeatherSlotMinutes} }

// burningNeighbours makes the four tiles around 11,12 burn readily; the tile 11,13 stays sand.
func burningNeighbours(w *World) {
	w.set(11, 12, Grass)
	w.set(12, 12, Jungle)
	w.set(10, 12, Grass)
	w.set(11, 11, Jungle)
}

func TestCampfireSetsGrassAndJungleAlightButNotSand(t *testing.T) {
	// On sand a campfire lights nothing, however hard the wind blows.
	sand := testWorld(t)
	for chunk := 0; chunk < 60; chunk++ {
		sand.Clock = Clock{Day: 1, Minutes: chunk * advanceChunkMinutes}
		if sand.igniteAround(11, 12, 3, 2) || len(sand.Fires) != 0 {
			t.Fatalf("the campfire set sand alight in chunk %d: %+v", chunk, sand.Fires)
		}
	}

	// Next to grass and jungle it does.
	w := testWorld(t)
	burningNeighbours(w)
	lit := false
	for chunk := 0; chunk < 60 && !lit; chunk++ {
		w.Clock = Clock{Day: 1, Minutes: chunk * advanceChunkMinutes}
		lit = w.igniteAround(11, 12, 3, 2)
	}
	if !lit {
		t.Fatal("the campfire never set its neighbours alight")
	}
	for _, f := range w.Fires {
		if f.X == 11 && f.Y == 13 {
			t.Fatalf("sand caught fire from the campfire: %+v", w.Fires)
		}
		if how := flammable(w.At(f.X, f.Y)); how != 2 {
			t.Fatalf("tile %d,%d burns with %d, want grass or jungle: %+v", f.X, f.Y, how, w.Fires)
		}
	}
}

// TestCampfireSparksOnlyInStrongWind pins the rule of the campfire: in calm air and in a light
// breeze it sets nothing alight, however many chunks it burns; with a wind of CampfireSparkWind or
// more it does.
func TestCampfireSparksOnlyInStrongWind(t *testing.T) {
	calm := testWorld(t)
	burningNeighbours(calm)
	calmFire := calm.addStructure(StructureCampfire, 11, 12)
	calmFire.Burning, calmFire.Fuel = true, FireBurnMinutes
	chunks := 0
	for slot := calmSlots; slot < 400; slot++ {
		weather := calm.weatherAt(slot)
		if isWetWeather(weather.Kind) || weather.Wind >= CampfireSparkWind {
			continue
		}
		for i := 0; i < WeatherSlotMinutes/advanceChunkMinutes; i++ {
			calm.Clock = Clock{Day: 1, Minutes: slot*WeatherSlotMinutes + i*advanceChunkMinutes}
			calm.campfireSparks()
			chunks++
		}
	}
	if len(calm.Fires) != 0 {
		t.Fatalf("a campfire in calm air set %d tiles alight: %+v", len(calm.Fires), calm.Fires)
	}
	if chunks < 300 {
		t.Fatalf("only %d chunks of calm air were tested", chunks)
	}

	windy := testWorld(t)
	burningNeighbours(windy)
	windyFire := windy.addStructure(StructureCampfire, 11, 12)
	windyFire.Burning, windyFire.Fuel = true, FireBurnMinutes
	lit := false
	for slot := calmSlots; slot < 400 && !lit; slot++ {
		weather := windy.weatherAt(slot)
		if isWetWeather(weather.Kind) || weather.Wind < CampfireSparkWind {
			continue
		}
		for i := 0; i < WeatherSlotMinutes/advanceChunkMinutes && !lit; i++ {
			windy.Clock = Clock{Day: 1, Minutes: slot*WeatherSlotMinutes + i*advanceChunkMinutes}
			windy.campfireSparks()
			lit = len(windy.Fires) > 0
		}
	}
	if !lit {
		t.Fatal("a campfire in a strong wind never set its neighbours alight")
	}
}

func TestBurningTileBurnsDownAndSetsSandAlightWeakly(t *testing.T) {
	w := testWorld(t)
	w.set(11, 12, Grass)
	w.Fires = []Fire{{X: 11, Y: 12, Minutes: FireTileMinutes}}
	for i := 0; i < FireTileMinutes/advanceChunkMinutes; i++ {
		w.Clock = Clock{Day: 1, Minutes: (i + 1) * advanceChunkMinutes}
		if !w.burning(11, 12) {
			t.Fatalf("the tile went out after %d minutes", (i+1)*advanceChunkMinutes)
		}
		w.burnTiles(advanceChunkMinutes)
	}
	if w.burning(11, 12) {
		t.Fatalf("the tile still burns after %d minutes: %+v", FireTileMinutes, w.Fires)
	}

	// Sand catches fire from a burning tile, at half the chance of grass.
	weak := 0
	for chunk := 0; chunk < 200; chunk++ {
		w.Clock = Clock{Day: 1, Minutes: chunk * advanceChunkMinutes}
		if w.igniteAround(11, 12, 0, 1) {
			weak++
		}
		w.Fires = nil
	}
	if weak == 0 {
		t.Fatal("sand never caught fire from a burning tile")
	}
}

func TestRainKeepsFireFromSpreadingAndBurnsItDownFast(t *testing.T) {
	w := testWorld(t)
	burningNeighbours(w)
	w.Fires = []Fire{{X: 11, Y: 12, Minutes: FireTileMinutes}}
	atSlot(w, rainySlot(t, w))
	w.burnTiles(advanceChunkMinutes)
	if len(w.Fires) != 0 {
		t.Fatalf("the fire survived ten minutes of rain or spread: %+v", w.Fires)
	}
}

func TestFireDestroysWhatStandsOnIt(t *testing.T) {
	w := testWorld(t)
	burningNeighbours(w)
	stick := place(w, TypeStick, 11, 12)
	carried := place(w, TypeStone, 11, 12)
	carried.Carried = true
	w.Palms = append(w.Palms, Point{X: 11, Y: 12})
	shelter := w.addStructure(StructureShelter, 12, 12)
	pile := w.addStructure(StructureWoodPile, 12, 12)
	cairn := w.addStructure(StructureCairn, 12, 12)
	campfire := w.addStructure(StructureCampfire, 12, 12)
	campfire.Burning = true
	catcher := w.addStructure(StructureRainCatcher, 12, 12)

	cs := newChanges()
	w.env = cs
	if !w.ignite(11, 12) || !w.ignite(12, 12) {
		t.Fatal("the grass did not catch fire")
	}
	w.env = nil

	if !stick.Removed || carried.Removed {
		t.Fatalf("objects: stick removed=%v carried removed=%v", stick.Removed, carried.Removed)
	}
	if w.hasPalm(11, 12) {
		t.Fatal("the palm survived the fire")
	}
	if !shelter.Removed || !pile.Removed || !catcher.Removed || cairn.Removed || campfire.Removed {
		t.Fatalf("structures: shelter=%v pile=%v catcher=%v cairn=%v campfire=%v", shelter.Removed, pile.Removed, catcher.Removed, cairn.Removed, campfire.Removed)
	}
	if _, ok := w.StructureByID(shelter.ID); ok {
		t.Fatal("a structure that burned down is still found by its id")
	}

	delta := cs.delta(w)
	if len(delta.Removed) != 1 || delta.Removed[0] != stick.ID {
		t.Fatalf("delta removed = %v, want [%d]", delta.Removed, stick.ID)
	}
	if want := []int{shelter.ID, pile.ID, catcher.ID}; !reflect.DeepEqual(delta.RemovedStructures, want) {
		t.Fatalf("delta removed structures = %v, want %v", delta.RemovedStructures, want)
	}
	if len(delta.Palms) != 0 || !cs.palms {
		t.Fatalf("delta palms = %v", delta.Palms)
	}
	if len(delta.Fires) != 2 {
		t.Fatalf("delta fires = %+v", delta.Fires)
	}
	if !hasReaction(Result{Facts: w.takePendingFacts()}, ReactionDestroyed) {
		t.Fatal("the destroyed structure is not reported")
	}
}

func TestBurningTileHurtsTheAgent(t *testing.T) {
	w := testWorld(t)
	w.set(10, 12, Grass)
	w.Fires = []Fire{{X: 10, Y: 12, Minutes: FireTileMinutes}}
	before := w.Agent.Vitals.Health
	res := Dispatch(w, call(ToolWait, Args{Minutes: intp(WaitMinMinutes)}))
	wantOK(t, res)
	if !hasReaction(res, ReactionBurned) {
		t.Fatalf("the agent is not told that it burns: %+v", res.Facts)
	}
	if lost := before - w.Agent.Vitals.Health; lost < BurnHealth-1 || lost > BurnHealth {
		t.Fatalf("health lost = %v, want about %d", lost, BurnHealth)
	}
}

func TestRainPutsTheCampfireOutAndTheFuelStays(t *testing.T) {
	w := testWorld(t)
	w.DerivedSeed = 3
	atSlot(w, rainySlot(t, w))
	fire := w.addStructure(StructureCampfire, 11, 12)
	fire.Burning, fire.Fuel = true, FireBurnMinutes

	// Twenty minutes of rain are not enough.
	for i := 0; i < 2; i++ {
		wantOK(t, Dispatch(w, call(ToolWait, Args{Minutes: intp(WaitMinMinutes)})))
		if !fire.Burning {
			t.Fatalf("the fire went out after %d minutes of rain", (i+1)*advanceChunkMinutes)
		}
	}
	res := Dispatch(w, call(ToolWait, Args{Minutes: intp(WaitMinMinutes)}))
	wantOK(t, res)
	if fire.Burning || !hasReaction(res, ReactionFireOut) {
		t.Fatalf("campfire = %+v facts = %+v", fire, res.Facts)
	}
	if fire.Fuel != FireBurnMinutes-FireRainMinutes {
		t.Fatalf("fuel = %d, want the fuel of the fire that burned for %d minutes", fire.Fuel, FireRainMinutes)
	}

	// The fuel stayed: the fire can be lit again.
	res = Dispatch(w, call(ToolLightFire, Args{TargetID: intp(fire.ID)}))
	wantOK(t, res)
	if !fire.Burning {
		t.Fatalf("the fire cannot be lit again: %+v", fire)
	}
}

func TestExtinguishBeatsOutAFire(t *testing.T) {
	w := testWorld(t)
	w.set(11, 12, Grass)
	wantFail(t, Dispatch(w, call(ToolExtinguish, Args{})), ErrBadArgs)
	wantFail(t, Dispatch(w, call(ToolExtinguish, Args{X: intp(11), Y: intp(12)})), ErrNotBurning)

	w.Fires = []Fire{{X: 11, Y: 12, Minutes: FireTileMinutes}}
	wantFail(t, Dispatch(w, call(ToolExtinguish, Args{X: intp(20), Y: intp(12)})), ErrTooFar)
	if !w.burning(11, 12) {
		t.Fatal("a failed call changed the fire")
	}

	res := Dispatch(w, call(ToolExtinguish, Args{X: intp(11), Y: intp(12)}))
	wantOK(t, res)
	if res.Minutes != ExtinguishMinutes || w.burning(11, 12) {
		t.Fatalf("minutes = %d fires = %+v", res.Minutes, w.Fires)
	}
	if !hasFact(res, FactExtinguished) {
		t.Fatalf("facts = %+v", res.Facts)
	}
	if len(res.FX) != 1 || res.FX[0].Kind != FXExtinguish || res.FX[0].To == nil || *res.FX[0].To != (Point{X: 11, Y: 12}) {
		t.Fatalf("fx = %+v", res.FX)
	}
	if len(res.World.Fires) != 0 {
		t.Fatalf("delta fires = %+v", res.World.Fires)
	}

	// A palm frond within reach makes it three times as fast.
	w.Fires = []Fire{{X: 11, Y: 12, Minutes: FireTileMinutes}}
	place(w, TypePalmFrond, 11, 13)
	res = Dispatch(w, call(ToolExtinguish, Args{X: intp(11), Y: intp(12)}))
	wantOK(t, res)
	if res.Minutes != ExtinguishFrondMinutes || w.burning(11, 12) {
		t.Fatalf("minutes = %d fires = %+v", res.Minutes, w.Fires)
	}
}

func TestOncePerChunk(t *testing.T) {
	w := testWorld(t)
	if !w.oncePerChunk("a") || w.oncePerChunk("a") || !w.oncePerChunk("b") {
		t.Fatal("a roll is made twice in the same chunk")
	}
	atSlot(w, 1)
	if !w.oncePerChunk("a") || !w.oncePerChunk("b") {
		t.Fatal("the roll of another chunk is refused")
	}
}

// TestShortStepsRollAChunkOnce pins that the rolls of the world belong to a chunk of ten minutes:
// five steps of two minutes in one chunk strike lightning once, not once per step.
func TestShortStepsRollAChunkOnce(t *testing.T) {
	// A chunk of a storm whose roll says that lightning strikes.
	newWorld := func(t *testing.T) (*World, int) {
		w := testWorld(t)
		w.DerivedSeed = 7
		for chunk := 0; chunk < 20000; chunk++ {
			if w.weatherAt(chunk*advanceChunkMinutes/WeatherSlotMinutes).Kind != WeatherStorm {
				continue
			}
			if int(lattice(w.DerivedSeed^lightningSeed, chunk, 0)*100) >= LightningChance {
				continue
			}
			w.Clock = Clock{Day: 1, Minutes: chunk * advanceChunkMinutes}
			return w, chunk
		}
		t.Fatal("no storm with a lightning strike among the chunks")
		return nil, 0
	}

	// One step of ten minutes.
	long, chunk := newWorld(t)
	res := Dispatch(long, call(ToolWait, Args{Minutes: intp(WaitMinMinutes)}))
	wantOK(t, res)
	if !hasReaction(res, ReactionLightning) || len(long.Fires) != 1 {
		t.Fatalf("chunk %d: facts = %+v fires = %+v", chunk, res.Facts, long.Fires)
	}

	// Five steps of two minutes in the same chunk: the same single strike, no second tile.
	short, _ := newWorld(t)
	strikes := 0
	burned := map[Point]bool{}
	for i := 0; i < 5; i++ {
		if got := short.Clock.absolute() / advanceChunkMinutes; got != chunk {
			t.Fatalf("step %d starts in chunk %d, want %d", i, got, chunk)
		}
		res := Dispatch(short, call(ToolLook, Args{}))
		wantOK(t, res)
		if hasReaction(res, ReactionLightning) {
			strikes++
		}
		for _, f := range short.Fires {
			burned[Point{f.X, f.Y}] = true
		}
	}
	if strikes != 1 {
		t.Fatalf("five short steps struck %d times, want the single strike of the chunk", strikes)
	}
	// The storm burns a tile down fast, so only the tiles that ever burned are compared.
	if len(burned) != 1 || !burned[Point{long.Fires[0].X, long.Fires[0].Y}] {
		t.Fatalf("five short steps burned %v, want only the tile of the one step at %+v", burned, long.Fires[0])
	}
}

func TestLightningSetsATileAlightInAStorm(t *testing.T) {
	w := testWorld(t)
	var res Result
	found := false
	for chunk := 0; chunk < 20000 && !found; chunk++ {
		if w.weatherAt(chunk*advanceChunkMinutes/WeatherSlotMinutes).Kind != WeatherStorm {
			continue
		}
		if int(lattice(w.DerivedSeed^lightningSeed, chunk, 0)*100) >= LightningChance {
			continue
		}
		found = true
		w.Clock = Clock{Day: 1, Minutes: chunk * advanceChunkMinutes}
		res = Dispatch(w, call(ToolWait, Args{Minutes: intp(WaitMinMinutes)}))
	}
	if !found {
		t.Fatal("no storm with a lightning strike among the chunks")
	}
	wantOK(t, res)
	if !hasReaction(res, ReactionLightning) || len(w.Fires) != 1 {
		t.Fatalf("facts = %+v fires = %+v", res.Facts, w.Fires)
	}
}

func TestFiresAreDeterministicAndReachTheClient(t *testing.T) {
	run := func() (*World, Result) {
		w := testWorld(t)
		w.DerivedSeed = 7
		burningNeighbours(w)
		atSlot(w, windyStretch(t, w, calmSlots, 1))
		fire := w.addStructure(StructureCampfire, 11, 12)
		fire.Burning, fire.Fuel = true, FireBurnMinutes
		return w, Dispatch(w, call(ToolWait, Args{Minutes: intp(WaitMaxMinutes)}))
	}
	a, ra := run()
	b, rb := run()
	if len(a.Fires) == 0 {
		t.Fatalf("the campfire set nothing alight: %+v", ra.Facts)
	}
	if !reflect.DeepEqual(a.Fires, b.Fires) {
		t.Fatalf("the same island burned differently: %+v / %+v", a.Fires, b.Fires)
	}
	if !reflect.DeepEqual(ra.World.Fires, a.Fires) || !reflect.DeepEqual(rb.World.Fires, b.Fires) {
		t.Fatalf("delta fires = %+v, world = %+v", ra.World.Fires, a.Fires)
	}
	if snap := a.Snapshot(); !reflect.DeepEqual(snap.Fires, a.Fires) {
		t.Fatalf("snapshot fires = %+v, world = %+v", snap.Fires, a.Fires)
	}
	if !hasReaction(ra, ReactionFireSpread) {
		t.Fatalf("the spreading fire is not reported: %+v", ra.Facts)
	}
}

func TestTheMapAndThePromptShowTheFires(t *testing.T) {
	w := testWorld(t)
	w.set(11, 12, Grass)
	w.Fires = []Fire{{X: 11, Y: 12, Minutes: FireTileMinutes}}
	lines := strings.Split(w.Map(), "\n")
	if got := lines[2+12][5+11]; got != SymFire {
		t.Fatalf("the burning tile shows %q, want %q", got, SymFire)
	}
	if !strings.ContainsRune(Legend(), SymFire) {
		t.Fatal("the legend does not explain the burning tile")
	}
	system, user := Build(PromptInput{Locale: "en", World: w})
	for _, want := range []string{"fires: 1 burning tiles", "nearest at 11,12"} {
		if !strings.Contains(user, want) {
			t.Fatalf("the prompt does not contain %q", want)
		}
	}
	if !strings.Contains(system, "extinguish") {
		t.Fatal("the rules do not mention the tool that beats out a fire")
	}
}
