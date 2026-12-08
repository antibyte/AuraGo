package robinson

import (
	"testing"
)

func TestGenerateIsDeterministicPerSeed(t *testing.T) {
	for _, seed := range []uint64{0, 1, 42, 1 << 40, ^uint64(0)} {
		first, err := Generate(seed)
		if err != nil {
			t.Fatalf("seed %d: %v", seed, err)
		}
		second, err := Generate(seed)
		if err != nil {
			t.Fatalf("seed %d: %v", seed, err)
		}
		if first.DerivedSeed != second.DerivedSeed {
			t.Fatalf("seed %d: derived seeds differ", seed)
		}
		if len(first.Tiles) != len(second.Tiles) {
			t.Fatalf("seed %d: tile counts differ", seed)
		}
		for i := range first.Tiles {
			if first.Tiles[i] != second.Tiles[i] {
				t.Fatalf("seed %d: tile %d differs", seed, i)
			}
		}
		if len(first.Objects) != len(second.Objects) {
			t.Fatalf("seed %d: object counts differ (%d vs %d)", seed, len(first.Objects), len(second.Objects))
		}
		for i := range first.Objects {
			a, b := first.Objects[i], second.Objects[i]
			if a.ID != b.ID || a.Type != b.Type || a.X != b.X || a.Y != b.Y {
				t.Fatalf("seed %d: object %d differs: %+v vs %+v", seed, i, a, b)
			}
		}
		if len(first.Palms) != len(second.Palms) {
			t.Fatalf("seed %d: palm counts differ", seed)
		}
		if first.Agent.X != second.Agent.X || first.Agent.Y != second.Agent.Y {
			t.Fatalf("seed %d: start differs", seed)
		}
	}
}

func TestGenerateSucceedsForManySeeds(t *testing.T) {
	worst := uint64(0)
	for seed := uint64(1000); seed < 1300; seed++ {
		w, err := Generate(seed)
		if err != nil {
			t.Fatalf("seed %d: %v", seed, err)
		}
		if w.DerivedSeed < seed || w.DerivedSeed-seed >= MaxAttempts {
			t.Fatalf("seed %d was derived from %d", seed, w.DerivedSeed)
		}
		if d := w.DerivedSeed - seed; d > worst {
			worst = d
		}
	}
	t.Logf("the worst seed needed %d extra attempts", worst)
	if worst > 8 {
		t.Fatalf("a seed needed %d extra attempts", worst)
	}
}

func TestGenerateDiffersBetweenSeeds(t *testing.T) {
	a, err := Generate(1)
	if err != nil {
		t.Fatal(err)
	}
	b, err := Generate(2)
	if err != nil {
		t.Fatal(err)
	}
	same := true
	for i := range a.Tiles {
		if a.Tiles[i] != b.Tiles[i] {
			same = false
			break
		}
	}
	if same {
		t.Fatal("two seeds produced the same island")
	}
}

func TestIslandIsSurroundedByWaterAndReachable(t *testing.T) {
	for seed := uint64(0); seed < 60; seed++ {
		w, err := Generate(seed)
		if err != nil {
			t.Fatalf("seed %d: %v", seed, err)
		}
		if !w.borderIsWater() {
			t.Fatalf("seed %d: island touches the border", seed)
		}
		land, total := w.landShare()
		share := float64(land) / float64(total)
		if share < MinLandShare || share > MaxLandShare {
			t.Fatalf("seed %d: land share %.3f", seed, share)
		}
		// The start is a beach in the south.
		if w.At(w.Agent.X, w.Agent.Y) != Sand {
			t.Fatalf("seed %d: start tile is %s", seed, w.At(w.Agent.X, w.Agent.Y))
		}
		if w.Agent.Y < Height/2 {
			t.Fatalf("seed %d: start is not in the south (y=%d)", seed, w.Agent.Y)
		}
		reach := w.reachableFrom(w.Agent.X, w.Agent.Y)
		// A spring exists and can be reached.
		springs := 0
		for y := 0; y < Height; y++ {
			for x := 0; x < Width; x++ {
				if w.At(x, y) == Spring {
					springs++
					if !reach[w.idx(x, y)] {
						t.Fatalf("seed %d: spring at %d,%d is unreachable", seed, x, y)
					}
				}
			}
		}
		if springs != 1 {
			t.Fatalf("seed %d: %d springs", seed, springs)
		}
		// Every object lies on a reachable tile.
		if len(w.Objects) == 0 {
			t.Fatalf("seed %d: no objects", seed)
		}
		for _, o := range w.Objects {
			if !reach[w.idx(o.X, o.Y)] {
				t.Fatalf("seed %d: object %d (%s) at %d,%d is unreachable", seed, o.ID, o.Type, o.X, o.Y)
			}
		}
		// The places are complete.
		for _, id := range []string{"beach_south", "beach_north", "palm_grove", "jungle", "rock_hill", "spring", "driftwood_cove", "lagoon"} {
			if _, ok := w.Place(id); !ok {
				t.Fatalf("seed %d: place %s is missing", seed, id)
			}
		}
		if len(w.Palms) == 0 {
			t.Fatalf("seed %d: no palms", seed)
		}
	}
}

func TestPathFindsTheWayAndCostsTerrainTime(t *testing.T) {
	w, err := Generate(7)
	if err != nil {
		t.Fatal(err)
	}
	spring, ok := w.Place("spring")
	if !ok {
		t.Fatal("no spring place")
	}
	path, minutes, ok := w.Path(Point{w.Agent.X, w.Agent.Y}, Point{spring.X, spring.Y})
	if !ok || len(path) == 0 {
		t.Fatalf("no path to the spring (ok=%v)", ok)
	}
	if path[len(path)-1] != (Point{spring.X, spring.Y}) {
		t.Fatalf("path does not end at the spring: %+v", path)
	}
	// Every step is a neighbouring, passable tile and the minutes add up.
	prev := Point{w.Agent.X, w.Agent.Y}
	total := 0
	for _, p := range path {
		if abs(p.X-prev.X)+abs(p.Y-prev.Y) != 1 {
			t.Fatalf("path jumps from %+v to %+v", prev, p)
		}
		step := w.At(p.X, p.Y).MoveMinutes()
		if step == 0 {
			t.Fatalf("path enters impassable %s at %+v", w.At(p.X, p.Y), p)
		}
		total += step
		prev = p
	}
	if total != minutes {
		t.Fatalf("minutes %d, path sums to %d", minutes, total)
	}
	// Deep water and cliffs cannot be entered.
	for y := 0; y < Height; y++ {
		for x := 0; x < Width; x++ {
			if w.At(x, y) == DeepWater {
				if _, _, ok := w.Path(Point{w.Agent.X, w.Agent.Y}, Point{x, y}); ok {
					t.Fatalf("path leads into deep water at %d,%d", x, y)
				}
				return
			}
		}
	}
}

func TestPathIsEmptyForTheOwnTile(t *testing.T) {
	w, err := Generate(3)
	if err != nil {
		t.Fatal(err)
	}
	path, minutes, ok := w.Path(Point{w.Agent.X, w.Agent.Y}, Point{w.Agent.X, w.Agent.Y})
	if !ok || len(path) != 0 || minutes != 0 {
		t.Fatalf("path to the own tile = %+v, %d min, ok=%v", path, minutes, ok)
	}
	if _, _, ok := w.Path(Point{w.Agent.X, w.Agent.Y}, Point{-1, 0}); ok {
		t.Fatal("path to a tile outside the map")
	}
}

func TestClockAndNight(t *testing.T) {
	c := Clock{Day: 1, Minutes: 19*60 + 30}
	if c.IsNight() {
		t.Fatal("19:30 is not night")
	}
	c = c.Advance(60)
	if !c.IsNight() || c.Hour() != 20 {
		t.Fatalf("20:30 = %+v", c)
	}
	if c.IsNight() != (Clock{Day: 1, Minutes: 5*60 + 30}).IsNight() {
		t.Fatal("05:30 must be night like 20:30")
	}
	if (Clock{Day: 1, Minutes: 6 * 60}).IsNight() {
		t.Fatal("06:00 is day")
	}
	c = Clock{Day: 1, Minutes: 5*60 + 30}
	c = c.Advance(24 * 60)
	if c.Day != 2 || c.Minutes != 5*60+30 {
		t.Fatalf("next day = %+v", c)
	}
	if got := c.String(); got != "day 2 05:30" {
		t.Fatalf("String = %q", got)
	}
}

func TestVitalsDropAndThirstKills(t *testing.T) {
	w, err := Generate(11)
	if err != nil {
		t.Fatal(err)
	}
	// One awake hour costs hunger, thirst and energy.
	before := w.Agent.Vitals
	w.advance(60, false)
	after := w.Agent.Vitals
	if after.Hunger >= before.Hunger || after.Thirst >= before.Thirst || after.Energy >= before.Energy {
		t.Fatalf("vitals did not drop: %+v -> %+v", before, after)
	}
	if w.Agent.Dead {
		t.Fatal("the agent died in the first hour")
	}
	// Resting restores energy instead of spending it.
	energy := w.Agent.Vitals.Energy
	w.advance(60, true)
	if w.Agent.Vitals.Energy <= energy {
		t.Fatalf("rest did not restore energy: %v -> %v", energy, w.Agent.Vitals.Energy)
	}
	// Without water the agent dies; it must not survive a week.
	hours := 0
	for !w.Agent.Dead && hours < 24*10 {
		w.advance(60, false)
		hours++
	}
	if !w.Agent.Dead {
		t.Fatalf("the agent survived %d hours without water: %+v", hours, w.Agent.Vitals)
	}
	if hours < 20 {
		t.Fatalf("the agent died after %d hours, far too early", hours)
	}
}

func TestVitalsNeverLeaveTheRange(t *testing.T) {
	w, err := Generate(5)
	if err != nil {
		t.Fatal(err)
	}
	w.advance(60*24*30, false)
	for _, v := range []float64{w.Agent.Vitals.Hunger, w.Agent.Vitals.Thirst, w.Agent.Vitals.Energy, w.Agent.Vitals.Health} {
		if v < 0 || v > 100 {
			t.Fatalf("vital %v is out of range", v)
		}
	}
	if !w.Agent.Dead {
		t.Fatal("the agent survived a month without food or water")
	}
}

func TestSnapshotCarriesTheWholeIsland(t *testing.T) {
	w, err := Generate(9)
	if err != nil {
		t.Fatal(err)
	}
	snap := w.Snapshot()
	if snap.Seed != 9 || snap.Width != Width || snap.Height != Height || len(snap.Tiles) != Width*Height {
		t.Fatalf("snapshot header = %+v", snap)
	}
	if len(snap.Objects) != len(w.Objects) || len(snap.Structures) != len(w.Structures) {
		t.Fatalf("snapshot objects = %d/%d", len(snap.Objects), len(w.Objects))
	}
	if snap.Agent.X != w.Agent.X || snap.Clock != w.Clock {
		t.Fatalf("snapshot agent = %+v", snap.Agent)
	}
}

// TestTheIslandHasAMountainWithACliff pins that every island carries a small mountain on one of its
// sides, with a cliff face towards the sea: the mountain can be walked over, the cliff cannot.
func TestTheIslandHasAMountainWithACliff(t *testing.T) {
	for seed := uint64(1); seed <= 40; seed++ {
		w, err := Generate(seed)
		if err != nil {
			t.Fatalf("seed %d: %v", seed, err)
		}
		mountains, cliffs := 0, 0
		for y := 0; y < Height; y++ {
			for x := 0; x < Width; x++ {
				switch w.At(x, y) {
				case Mountain:
					mountains++
				case Cliff:
					cliffs++
				}
			}
		}
		if mountains == 0 {
			t.Fatalf("seed %d: the island has no mountain", seed)
		}
		if cliffs == 0 {
			t.Fatalf("seed %d: the mountain has no cliff", seed)
		}
		// The mountain stands wholly on one side of the island: north, east or west.
		peaks := make([]Point, 0, 16)
		for y := 0; y < Height; y++ {
			for x := 0; x < Width; x++ {
				if w.At(x, y) == Mountain {
					peaks = append(peaks, Point{X: x, Y: y})
				}
			}
		}
		whole := 0
		for s := 0; s < 3; s++ {
			all := true
			for _, p := range peaks {
				if !mountainSide(s, p.X, p.Y) {
					all = false
					break
				}
			}
			if all {
				whole++
			}
		}
		if whole == 0 {
			t.Fatalf("seed %d: the mountain stands in the middle of the island", seed)
		}
		// The cliff stands next to the mountain.
		near := false
		for y := 0; y < Height && !near; y++ {
			for x := 0; x < Width && !near; x++ {
				if w.At(x, y) != Cliff {
					continue
				}
				for _, d := range []Point{{X: 1}, {X: -1}, {Y: 1}, {Y: -1}} {
					if w.At(x+d.X, y+d.Y) == Mountain {
						near = true
						break
					}
				}
			}
		}
		if !near {
			t.Fatalf("seed %d: the cliff does not stand next to the mountain", seed)
		}
		// The start beach and the spring lie outside the mountain.
		if w.At(w.Agent.X, w.Agent.Y) == Mountain {
			t.Fatalf("seed %d: the mountain stands on the start beach", seed)
		}
	}
	if Cliff.Passable() {
		t.Fatal("the cliff must not be passable")
	}
	if !Mountain.Passable() || Mountain.MoveMinutes() <= 3 {
		t.Fatal("the mountain must be passable and slow")
	}
}

// TestTheCoastOfTheIslandIsRound pins that the shore follows a curve: the smoothed island has fewer
// corners along its coast than the island of the same heights without the smoothing.
func TestTheCoastOfTheIslandIsRound(t *testing.T) {
	before, after := 0, 0
	for seed := uint64(1); seed <= 20; seed++ {
		raw := newTestWorld()
		raw.generateTiles(seed, 0)
		smooth := newTestWorld()
		smooth.generateTiles(seed, SmoothingPasses)
		before += coastCorners(raw)
		after += coastCorners(smooth)
	}
	if after >= before {
		t.Fatalf("the coasts of twenty islands have %d corners after the smoothing, want fewer than %d", after, before)
	}
}

// newTestWorld returns an island without a world around it: only the tiles of the terrain.
func newTestWorld() *World {
	return &World{Tiles: make([]Terrain, Width*Height), known: make(map[int]bool), dug: make(map[int]bool), nextID: 1}
}

// coastCorners counts the corners of the shore: every corner of a land tile whose two neighbours are
// water and whose diagonal is water as well. The staircase of the tiles has many of them.
func coastCorners(w *World) int {
	water := func(x, y int) bool {
		t := w.At(x, y)
		return t == DeepWater || t == ShallowWater
	}
	count := 0
	for y := 0; y < Height; y++ {
		for x := 0; x < Width; x++ {
			if water(x, y) {
				continue
			}
			for _, c := range [][2]int{{-1, -1}, {1, -1}, {1, 1}, {-1, 1}} {
				if water(x+c[0], y) && water(x, y+c[1]) && water(x+c[0], y+c[1]) {
					count++
				}
			}
		}
	}
	return count
}
