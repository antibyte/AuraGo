package robinson

import "testing"

func TestWeatherIsClearAtTheStart(t *testing.T) {
	for seed := uint64(0); seed < 200; seed++ {
		w := &World{DerivedSeed: seed}
		for slot := 0; slot < calmSlots; slot++ {
			if got := w.weatherAt(slot); got.Kind != WeatherClear || got.Wind != 0 {
				t.Fatalf("seed %d slot %d = %+v, want clear and calm", seed, slot, got)
			}
		}
	}
}

func TestWeatherIsTheSameForTheSameIsland(t *testing.T) {
	for _, seed := range []uint64{1, 42, 1 << 40, ^uint64(0)} {
		a, b := &World{DerivedSeed: seed}, &World{DerivedSeed: seed}
		for slot := 0; slot < 400; slot++ {
			if a.weatherAt(slot) != b.weatherAt(slot) {
				t.Fatalf("seed %d slot %d: %+v and %+v", seed, slot, a.weatherAt(slot), b.weatherAt(slot))
			}
		}
	}
}

func TestWeatherDiffersBetweenIslands(t *testing.T) {
	same := 0
	for slot := calmSlots; slot < 100; slot++ {
		if (&World{DerivedSeed: 1}).weatherAt(slot) == (&World{DerivedSeed: 2}).weatherAt(slot) {
			same++
		}
	}
	if same == 100-calmSlots {
		t.Fatal("two islands have the same weather in every slot")
	}
}

func TestClockSlotAndWeatherUntil(t *testing.T) {
	cases := []struct {
		clock Clock
		slot  int
		until int
	}{
		{Clock{Day: 1, Minutes: 0}, 0, 3 * 60},
		{Clock{Day: 1, Minutes: 179}, 0, 3 * 60},
		{Clock{Day: 1, Minutes: 180}, 1, 6 * 60},
		{Clock{Day: 1, Minutes: StartHour * 60}, 2, 9 * 60},
		{Clock{Day: 2, Minutes: 0}, 8, 3 * 60},
		{Clock{Day: 2, Minutes: 23*60 + 59}, 15, 0},
	}
	w := &World{DerivedSeed: 7}
	for _, c := range cases {
		if got := c.clock.slot(); got != c.slot {
			t.Fatalf("%+v is in slot %d, want %d", c.clock, got, c.slot)
		}
		w.Clock = c.clock
		if got := w.Weather(); got.Until != c.until {
			t.Fatalf("%+v: weather %+v ends at %d, want %d", c.clock, got, got.Until, c.until)
		}
	}
}

func TestEveryKindOfWeatherHappens(t *testing.T) {
	counts := map[string]int{}
	const seeds, slots = 200, 200
	for seed := uint64(1); seed <= seeds; seed++ {
		w := &World{DerivedSeed: seed}
		for slot := calmSlots; slot < slots; slot++ {
			weather := w.weatherAt(slot)
			counts[weather.Kind]++
			if weather.Wind < 0 || weather.Wind > 3 {
				t.Fatalf("seed %d slot %d: wind %d", seed, slot, weather.Wind)
			}
		}
	}
	total := float64(seeds * (slots - calmSlots))
	for _, kind := range WeatherKinds {
		share := float64(counts[kind]) / total
		if share < 0.05 || share > 0.50 {
			t.Fatalf("weather %s covers %.1f%% of the slots", kind, share*100)
		}
	}
}

func TestWeatherChangeIsReportedOnce(t *testing.T) {
	w := testWorld(t)
	w.DerivedSeed = 5
	slot := -1
	for s := calmSlots; s < 200; s++ {
		if w.weatherAt(s).Kind != w.weatherAt(s-1).Kind {
			slot = s
			break
		}
	}
	if slot < 0 {
		t.Fatal("the weather never changes")
	}
	// Five minutes before the new slot begins.
	w.Clock = Clock{Day: 1, Minutes: slot*WeatherSlotMinutes - 5}
	w.lastWeather = w.weatherAt(slot - 1).Kind
	res := Dispatch(w, call(ToolWait, Args{Minutes: intp(WaitMinMinutes)}))
	wantOK(t, res)
	reported := 0
	for _, f := range res.Facts {
		if f.Kind != FactWeather {
			continue
		}
		reported++
		if f.Type != w.weatherAt(slot).Kind || f.N != w.weatherAt(slot).Wind {
			t.Fatalf("weather fact = %+v, want %+v", f, w.weatherAt(slot))
		}
	}
	if reported != 1 {
		t.Fatalf("%d weather facts in one step, want 1", reported)
	}
	// The same weather is not reported again.
	res = Dispatch(w, call(ToolWait, Args{Minutes: intp(WaitMinMinutes)}))
	wantOK(t, res)
	if hasFact(res, FactWeather) {
		t.Fatalf("the unchanged weather is reported again: %+v", res.Facts)
	}
}
