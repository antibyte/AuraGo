package robinson

import (
	"math"
	"testing"
)

func TestFeltLevelThresholds(t *testing.T) {
	cases := []struct {
		celsius float64
		want    int
	}{
		{22, 0}, {15.1, 0}, {15, -1}, {12.1, -1}, {12, -2}, {9, -3}, {6, -4}, {3, -5}, {-20, -5},
		{30.9, 0}, {31, 1}, {33, 2}, {35, 3}, {37, 4}, {39, 5}, {60, 5},
	}
	for _, c := range cases {
		if got := feltLevel(c.celsius); got != c.want {
			t.Fatalf("feltLevel(%.1f) = %d, want %d", c.celsius, got, c.want)
		}
	}
}

func TestAirTemperaturePeaksAtFourteenAndBottomsAtTwo(t *testing.T) {
	for seed := uint64(1); seed <= 50; seed++ {
		high, low := dayHigh(seed, 1), nightLow(seed, 1)
		if got := airTemperature(seed, Clock{Day: 1, Minutes: 14 * 60}); math.Abs(got-high) > 1e-6 {
			t.Fatalf("seed %d: 14:00 is %.2f, want %.2f", seed, got, high)
		}
		if got := airTemperature(seed, Clock{Day: 1, Minutes: 2 * 60}); math.Abs(got-low) > 1e-6 {
			t.Fatalf("seed %d: 02:00 is %.2f, want %.2f", seed, got, low)
		}
		for m := 0; m < 1440; m += 10 {
			v := airTemperature(seed, Clock{Day: 1, Minutes: m})
			if v > high+1e-6 || v < low-1e-6 {
				t.Fatalf("seed %d: %02d:%02d is %.2f, outside %.2f..%.2f", seed, m/60, m%60, v, low, high)
			}
		}
	}
}

func TestEveryLevelOfColdAndHeatHappens(t *testing.T) {
	seen := map[int]bool{}
	for seed := uint64(1); seed <= 400; seed++ {
		for day := 1; day <= 10; day++ {
			for m := 0; m < 1440; m += 10 {
				seen[feltLevel(airTemperature(seed, Clock{Day: day, Minutes: m}))] = true
			}
		}
	}
	for level := MinFelt; level <= MaxFelt; level++ {
		if !seen[level] {
			t.Fatalf("the air never reaches level %+d", level)
		}
	}
}

func TestShelterFireAndWetnessChangeTheFeltTemperature(t *testing.T) {
	w := testWorld(t)
	w.DerivedSeed = 1
	w.Clock = Clock{Day: 1, Minutes: 2 * 60} // the coldest hour, in the calm slots of the first morning
	bare := w.feltTemperature()
	if math.Abs(bare-nightLow(1, 1)) > 1e-6 {
		t.Fatalf("the felt temperature is %.2f, the air is %.2f", bare, nightLow(1, 1))
	}
	w.addStructure(StructureShelter, 10, 12)
	sheltered := w.feltTemperature()
	if want := toward(bare, comfortTemp, shelterEffect); math.Abs(sheltered-want) > 1e-6 {
		t.Fatalf("in the shelter %.2f, want %.2f", sheltered, want)
	}
	fire := w.addStructure(StructureCampfire, 11, 12)
	fire.Burning = true
	fire.Fuel = 60
	if got := w.feltTemperature(); math.Abs(got-(sheltered+fireWarmth)) > 1e-6 {
		t.Fatalf("at the fire %.2f, want %.2f", got, sheltered+fireWarmth)
	}
	w.setStatus(StatusWet, WetMinutes)
	if got := w.feltTemperature(); math.Abs(got-(sheltered+fireWarmth-wetChill)) > 1e-6 {
		t.Fatalf("wet at the fire %.2f, want %.2f", got, sheltered+fireWarmth-wetChill)
	}
	// A fire that has burned out warms nobody.
	fire.Burning = false
	if got := w.feltTemperature(); math.Abs(got-(sheltered-wetChill)) > 1e-6 {
		t.Fatalf("wet without a fire %.2f, want %.2f", got, sheltered-wetChill)
	}
}

// dryNight returns the seed and the day of a night without rain or storm: the coldest when coldest
// is set, the mildest otherwise.
func dryNight(t *testing.T, coldest bool) (uint64, int) {
	t.Helper()
	var bestSeed uint64
	bestDay, bestLow := 0, 0.0
	for seed := uint64(1); seed <= 300; seed++ {
		w := &World{DerivedSeed: seed}
		for day := 1; day <= 10; day++ {
			dry := true
			for slot := (day-1)*8 + 6; slot <= (day-1)*8+9; slot++ {
				if isWetWeather(w.weatherAt(slot).Kind) {
					dry = false
					break
				}
			}
			if !dry {
				continue
			}
			low := nightLow(seed, day)
			if bestDay == 0 || (coldest && low < bestLow) || (!coldest && low > bestLow) {
				bestSeed, bestDay, bestLow = seed, day, low
			}
		}
	}
	if bestDay == 0 {
		t.Fatal("no dry night among the islands")
	}
	return bestSeed, bestDay
}

// nightCost returns the health the agent loses between 20:00 and 06:00 with food, water and
// energy kept full, so that only the temperature counts.
func nightCost(t *testing.T, seed uint64, day int, prepare func(w *World)) float64 {
	t.Helper()
	w := testWorld(t)
	w.DerivedSeed = seed
	w.Clock = Clock{Day: day, Minutes: 20 * 60}
	prepare(w)
	w.refreshTemperature()
	w.lastFelt = w.Agent.Felt
	before := w.Agent.Vitals.Health
	for hour := 0; hour < 10; hour++ {
		w.Agent.Vitals = Vitals{Hunger: 100, Thirst: 100, Energy: 100, Health: w.Agent.Vitals.Health}
		w.advance(60, true)
	}
	return before - w.Agent.Vitals.Health
}

func TestTheColdestNightNeedsFireAndShelter(t *testing.T) {
	seed, day := dryNight(t, true)
	withFire := func(w *World) {
		s := w.addStructure(StructureCampfire, 11, 12)
		s.Burning = true
		s.Fuel = 10 * 60
	}
	bare := nightCost(t, seed, day, func(w *World) {})
	fire := nightCost(t, seed, day, withFire)
	shelter := nightCost(t, seed, day, func(w *World) { w.addStructure(StructureShelter, 10, 12) })
	both := nightCost(t, seed, day, func(w *World) {
		withFire(w)
		w.addStructure(StructureShelter, 10, 12)
	})
	if bare < 60 {
		t.Fatalf("the coldest night costs only %.0f health without protection", bare)
	}
	if fire >= bare || shelter >= bare {
		t.Fatalf("fire (%.0f) and shelter (%.0f) must help against %.0f", fire, shelter, bare)
	}
	if both > 5 {
		t.Fatalf("fire and shelter still cost %.0f health", both)
	}
}

func TestAMildNightStillCostsHealthWithoutProtection(t *testing.T) {
	seed, day := dryNight(t, false)
	bare := nightCost(t, seed, day, func(w *World) {})
	if bare <= 0 {
		t.Fatal("a mild night without protection costs no health")
	}
	if bare > 40 {
		t.Fatalf("a mild night costs %.0f health", bare)
	}
	sheltered := nightCost(t, seed, day, func(w *World) { w.addStructure(StructureShelter, 10, 12) })
	if sheltered >= bare {
		t.Fatalf("a shelter does not help on a mild night: %.0f against %.0f", sheltered, bare)
	}
}

func TestTemperatureChangeIsReported(t *testing.T) {
	seed, day := dryNight(t, true)
	w := testWorld(t)
	w.DerivedSeed = seed
	w.Clock = Clock{Day: day, Minutes: 18 * 60}
	var levels []int
	for i := 0; i < 6; i++ {
		res := Dispatch(w, call(ToolWait, Args{Minutes: intp(WaitMaxMinutes)}))
		wantOK(t, res)
		for _, f := range res.Facts {
			if f.Kind == FactTemperature {
				levels = append(levels, f.N)
			}
		}
	}
	if len(levels) < 2 {
		t.Fatalf("only %d temperature facts in twelve hours: %v", len(levels), levels)
	}
	for _, level := range levels {
		if level < MinFelt || level > MaxFelt {
			t.Fatalf("reported level %+d is outside the scale", level)
		}
	}
	if last := levels[len(levels)-1]; last != w.Agent.Felt {
		t.Fatalf("the last reported level is %+d, the agent feels %+d", last, w.Agent.Felt)
	}
	if w.Agent.Felt > -3 {
		t.Fatalf("the coldest night ends at level %+d", w.Agent.Felt)
	}
}

func TestHeatCostsThirstAndColdCostsEnergy(t *testing.T) {
	// The hottest hour of the hottest day, next to a campfire: the agent overheats.
	w := testWorld(t)
	w.DerivedSeed = 2
	hottest := 0.0
	for day := 1; day <= 30; day++ {
		if high := dayHigh(2, day); high > hottest {
			hottest = high
			w.Clock = Clock{Day: day, Minutes: 14 * 60}
		}
	}
	fire := w.addStructure(StructureCampfire, 11, 12)
	fire.Burning = true
	fire.Fuel = 600
	w.refreshTemperature()
	if w.Agent.Felt < 4 {
		t.Fatalf("at the fire at noon the agent feels level %+d (%.1f degrees)", w.Agent.Felt, w.Agent.Temp)
	}
	thirst := w.Agent.Vitals.Thirst
	w.advance(30, false)
	if w.Agent.Vitals.Thirst > thirst-4 {
		t.Fatalf("heat did not cost thirst: %v -> %v", thirst, w.Agent.Vitals.Thirst)
	}

	// The coldest hour of the coldest night without protection: the agent freezes.
	seed, day := dryNight(t, true)
	w = testWorld(t)
	w.DerivedSeed = seed
	w.Clock = Clock{Day: day, Minutes: 2 * 60}
	w.refreshTemperature()
	if w.Agent.Felt > -4 {
		t.Fatalf("the coldest hour is only level %+d (%.1f degrees)", w.Agent.Felt, w.Agent.Temp)
	}
	w.Agent.Vitals = Vitals{Hunger: 100, Thirst: 100, Energy: 100, Health: 100}
	w.advance(30, false)
	if w.Agent.Vitals.Energy > 100-5 {
		t.Fatalf("cold did not cost energy: %v", w.Agent.Vitals.Energy)
	}
	if w.Agent.Vitals.Health >= 100 {
		t.Fatalf("the strongest cold did not cost health: %v", w.Agent.Vitals.Health)
	}
}
