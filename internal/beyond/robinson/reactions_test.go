package robinson

import "testing"

// rainySlot returns the first slot with rain or storm after the calm slots.
func rainySlot(t *testing.T, w *World) int {
	t.Helper()
	for slot := calmSlots; slot < 400; slot++ {
		if isWetWeather(w.weatherAt(slot).Kind) {
			return slot
		}
	}
	t.Fatal("no rain among the slots")
	return 0
}

// drySlotAfter returns the first slot from the given one on that is neither rain nor storm.
func drySlotAfter(t *testing.T, w *World, from int) int {
	t.Helper()
	for slot := from; slot < from+400; slot++ {
		if !isWetWeather(w.weatherAt(slot).Kind) {
			return slot
		}
	}
	t.Fatal("no dry slot after the rain")
	return 0
}

func TestRainSoaksTheAgentAndItDries(t *testing.T) {
	w := testWorld(t)
	w.DerivedSeed = 3
	slot := rainySlot(t, w)
	w.Clock = Clock{Day: 1, Minutes: slot*WeatherSlotMinutes + 5}

	res := Dispatch(w, call(ToolWait, Args{Minutes: intp(WaitMinMinutes)}))
	wantOK(t, res)
	if !hasReaction(res, ReactionWet) || !w.hasStatus(StatusWet) {
		t.Fatalf("the agent is not wet in the rain: %+v", res.Facts)
	}
	if got := w.Agent.Status[0]; got.Kind != StatusWet || got.Minutes != WetMinutes {
		t.Fatalf("status = %+v, want wet for %d minutes", got, WetMinutes)
	}
	if hasReaction(res, ReactionDried) {
		t.Fatalf("the agent dried in the rain: %+v", res.Facts)
	}

	// A shelter keeps the rain off.
	sheltered := testWorld(t)
	sheltered.DerivedSeed = 3
	sheltered.Clock = w.Clock
	sheltered.addStructure(StructureShelter, 10, 12)
	res = Dispatch(sheltered, call(ToolWait, Args{Minutes: intp(WaitMinMinutes)}))
	wantOK(t, res)
	if hasReaction(res, ReactionWet) || sheltered.hasStatus(StatusWet) {
		t.Fatalf("the shelter does not keep the rain off: %+v", res.Facts)
	}

	// When the rain stops the agent dries after WetMinutes.
	dry := drySlotAfter(t, w, slot+1)
	w.Clock = Clock{Day: 1, Minutes: dry*WeatherSlotMinutes + 5}
	w.setStatus(StatusWet, WetMinutes)
	res = Dispatch(w, call(ToolWait, Args{Minutes: intp(WaitMaxMinutes)}))
	wantOK(t, res)
	if !hasReaction(res, ReactionDried) || w.hasStatus(StatusWet) {
		t.Fatalf("the agent did not dry after %d minutes: %+v", WaitMaxMinutes, res.Facts)
	}
	// The same rain is not reported twice.
	w.setStatus(StatusWet, WetMinutes)
	res = Dispatch(w, call(ToolWait, Args{Minutes: intp(WaitMinMinutes)}))
	wantOK(t, res)
	if hasReaction(res, ReactionWet) || hasReaction(res, ReactionDried) {
		t.Fatalf("a status that did not change is reported: %+v", res.Facts)
	}

	// A burning campfire dries the agent three times as fast.
	w.setStatus(StatusWet, WetMinutes)
	fire := w.addStructure(StructureCampfire, 11, 12)
	fire.Burning = true
	fire.Fuel = WaitMaxMinutes
	res = Dispatch(w, call(ToolWait, Args{Minutes: intp(WetMinutes / WetFireFactor)}))
	wantOK(t, res)
	if !hasReaction(res, ReactionDried) || w.hasStatus(StatusWet) {
		t.Fatalf("the fire did not dry the agent: %+v", res.Facts)
	}
}

func TestStatusRunsOutAndIsRenewed(t *testing.T) {
	w := testWorld(t)
	if w.hasStatus(StatusWet) {
		t.Fatal("a fresh world has a status")
	}
	w.setStatus(StatusWet, 30)
	w.setStatus(StatusWet, 60)
	if len(w.Agent.Status) != 1 || w.Agent.Status[0].Minutes != 60 {
		t.Fatalf("status = %+v, want one wet status for 60 minutes", w.Agent.Status)
	}
	if w.tickStatus(StatusWet, 30) {
		t.Fatal("the status ran out too early")
	}
	if !w.tickStatus(StatusWet, 30) || w.hasStatus(StatusWet) || len(w.Agent.Status) != 0 {
		t.Fatalf("the status did not run out: %+v", w.Agent.Status)
	}
	if w.tickStatus(StatusWet, 30) {
		t.Fatal("a status that is gone ran out again")
	}
}

func TestSnapshotAndDeltaCarryWeatherTemperatureAndStatus(t *testing.T) {
	w, err := Generate(9)
	if err != nil {
		t.Fatal(err)
	}
	w.setStatus(StatusWet, WetMinutes)
	snap := w.Snapshot()
	if snap.Weather.Kind != WeatherClear || snap.Weather.Until != 9*60 {
		t.Fatalf("snapshot weather = %+v", snap.Weather)
	}
	if snap.Agent.Temp != w.Agent.Temp || snap.Agent.Felt != w.Agent.Felt {
		t.Fatalf("snapshot agent = %+v", snap.Agent)
	}
	if len(snap.Agent.Status) != 1 || snap.Agent.Status[0].Kind != StatusWet {
		t.Fatalf("snapshot status = %+v", snap.Agent.Status)
	}

	res := Dispatch(w, call(ToolWait, Args{Minutes: intp(WaitMinMinutes)}))
	wantOK(t, res)
	if res.World.Weather.Kind == "" || res.World.Agent.Temp == 0 && w.Agent.Temp != 0 {
		t.Fatalf("delta = %+v", res.World)
	}
	if len(res.World.Agent.Status) != 1 {
		t.Fatalf("delta status = %+v", res.World.Agent.Status)
	}
}
