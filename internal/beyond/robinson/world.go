// Package robinson holds the deterministic survival simulation of the Robinson experiment: the
// generated island, its objects, the world tools of the agent, the ASCII map and the prompt of one
// step. It has no HTTP and no model access; the model only chooses actions, the dispatcher in
// actions.go executes them.
package robinson

import (
	"container/heap"
	"errors"
	"fmt"
	"math"
	"sort"
)

// Grid size of the island.
const (
	Width  = 40
	Height = 28
)

// Start values of a run.
const (
	StartHour    = 8
	StartHunger  = 60
	StartThirst  = 60
	StartEnergy  = 80
	StartHealth  = 100
	MaxCarried   = 2
	NightStart   = 20 * 60
	NightEnd     = 6 * 60
	MinLandShare = 0.35
	MaxLandShare = 0.70
	MaxAttempts  = 64
	// landScale stretches the height field so that a typical island covers about half of the map.
	landScale = 1.0
	// Height levels at which one terrain turns into the next.
	levelDeep    = 0.10
	levelShallow = 0.26
	levelSand    = 0.34
	levelGrass   = 0.52
	levelJungle  = 0.66
	// mountainSeed draws the side of the island that carries the mountain.
	mountainSeed = 0x4D4F554E
)

// SmoothingPasses is how often the height field is blurred before it is cut into the terrains: the
// coast of the island then follows a curve instead of the staircase of the tiles. The test turns it
// off to compare the coast with and without the smoothing.
var SmoothingPasses = 4

// Hourly rates of the vitals.
const (
	hungerPerHour       = 4
	thirstPerHour       = 6
	energyPerHour       = 5
	restPerHour         = 12
	shelterRestBonus    = 6
	reinforcedRestBonus = 8
	hutRestBonus        = 10
	healthStarve        = 3
	healthRecover       = 1
	// advanceChunkMinutes is the step the world takes when time passes: short enough that the
	// weather and the temperature are evaluated several times per hour.
	advanceChunkMinutes = 10
)

// Terrain is one tile of the island.
type Terrain uint8

const (
	DeepWater Terrain = iota
	ShallowWater
	Sand
	Grass
	Jungle
	Rock
	Cliff
	Spring
	Mountain
)

var terrainNames = [...]string{"deep_water", "shallow_water", "sand", "grass", "jungle", "rock", "cliff", "spring", "mountain"}

// String returns the language-neutral identifier of the terrain.
func (t Terrain) String() string {
	if int(t) < len(terrainNames) {
		return terrainNames[t]
	}
	return "unknown"
}

// Passable reports whether the agent can enter the tile.
func (t Terrain) Passable() bool { return t != DeepWater && t != Cliff }

// MoveMinutes is the time the agent needs to enter the tile; 0 when it cannot.
func (t Terrain) MoveMinutes() int {
	switch t {
	case DeepWater, Cliff:
		return 0
	case Jungle, Rock, Mountain, ShallowWater:
		return 6
	default:
		return 3
	}
}

// Point is a tile coordinate.
type Point struct {
	X int `json:"x"`
	Y int `json:"y"`
}

// Place is a derived location with a centre and a radius.
type Place struct {
	ID     string `json:"id"`
	X      int    `json:"x"`
	Y      int    `json:"y"`
	Radius int    `json:"radius"`
}

// Clock is the island time: the day (starting at 1) and the minutes since midnight.
type Clock struct {
	Day     int `json:"day"`
	Minutes int `json:"minutes"`
}

// Hour is the hour of the day.
func (c Clock) Hour() int { return (c.Minutes / 60) % 24 }

// Daylight phases of the island day.
const (
	PhaseDawn      = "dawn"      // 05:00 - 06:59
	PhaseMorning   = "morning"   // 07:00 - 10:59
	PhaseMidday    = "midday"    // 11:00 - 14:59
	PhaseAfternoon = "afternoon" // 15:00 - 17:59
	PhaseDusk      = "dusk"      // 18:00 - 19:59
	PhaseNight     = "night"     // 20:00 - 04:59
)

// PhaseKinds lists the six daylight phases of the day.
var PhaseKinds = []string{PhaseDawn, PhaseMorning, PhaseMidday, PhaseAfternoon, PhaseDusk, PhaseNight}

// IsNight reports whether the clock is between 20:00 and 06:00.
func (c Clock) IsNight() bool {
	return c.Minutes >= NightStart || c.Minutes < NightEnd
}

// DayPhase returns the daylight phase for the current time of day.
func (c Clock) DayPhase() string {
	m := ((c.Minutes % (24 * 60)) + (24 * 60)) % (24 * 60)
	switch {
	case m >= 5*60 && m < 7*60:
		return PhaseDawn
	case m >= 7*60 && m < 11*60:
		return PhaseMorning
	case m >= 11*60 && m < 15*60:
		return PhaseMidday
	case m >= 15*60 && m < 18*60:
		return PhaseAfternoon
	case m >= 18*60 && m < 20*60:
		return PhaseDusk
	default:
		return PhaseNight
	}
}

// Advance returns the clock moved forward by the given minutes.
func (c Clock) Advance(minutes int) Clock {
	if minutes < 0 {
		minutes = 0
	}
	total := c.Minutes + minutes
	day := c.Day + total/(24*60)
	return Clock{Day: day, Minutes: total % (24 * 60)}
}

// String renders the clock as "day 2 14:35".
func (c Clock) String() string {
	return fmt.Sprintf("day %d %02d:%02d", c.Day, c.Minutes/60, c.Minutes%60)
}

// Vitals are the four survival values, each from 0 to 100.
type Vitals struct {
	Hunger float64 `json:"hunger"`
	Thirst float64 `json:"thirst"`
	Energy float64 `json:"energy"`
	Health float64 `json:"health"`
}

func clampVital(v float64) float64 {
	if v < 0 {
		return 0
	}
	if v > 100 {
		return 100
	}
	return v
}

// Agent is the castaway.
type Agent struct {
	X      int      `json:"x"`
	Y      int      `json:"y"`
	Vitals Vitals   `json:"vitals"`
	Hand   []int    `json:"hand"`
	Temp   float64  `json:"temp"`             // the temperature the agent feels, in degrees Celsius
	Felt   int      `json:"felt"`             // its level from -5 (freezing) to +5 (burning)
	Status []Status `json:"status,omitempty"` // what the agent suffers from right now
	Dead   bool     `json:"dead,omitempty"`
	Cause  string   `json:"cause,omitempty"` // what killed him, empty while he lives
}

// World is one generated island with everything on it.
type World struct {
	Seed        uint64 // the seed the run asked for; the same seed always yields the same island
	DerivedSeed uint64 // the seed the terrain was actually built from

	Tiles      []Terrain
	Palms      []Point
	Places     []Place
	Objects    []*Object
	Structures []*Structure
	Fires      []Fire // the tiles that burn right now
	Agent      Agent
	Clock      Clock

	Steps       int
	ErrorsInRow int

	known     map[int]bool
	dug       map[int]bool
	palmStock map[int]int
	holeWater map[int]int
	foraged   map[int]int
	nextID    int

	// What the world noticed outside of a tool since the last step; Dispatch hands it to the agent.
	pendingFacts []Fact
	pendingFX    []Effect
	// reacted holds the kinds of reaction the running step has already reported.
	reacted map[string]bool
	// rollChunk is the chunk of ten minutes the rolls of the fire and the lightning belong to;
	// rolled marks the rolls that were made in it (fire.go).
	rollChunk int
	rolled    map[string]bool
	// env is the change set of the running step, so that the world can record what it touches.
	env *changes
	// wreck is the tile the shipwreck lies on; it is empty when the island has no wreck.
	wreck Point
	// sharksSeen records whether the agent has spotted the sharks or been bitten by them.
	sharksSeen bool
	// lastWeather, lastPhase and lastFelt are what the agent was last told about.
	lastWeather string
	lastPhase   string
	lastFelt    int
	// lastHarm names what took the last health off the agent; it is the cause of his death.
	lastHarm string
}

// Generate builds the island for a seed. A rejected island (land share out of range, no start
// beach, spring not reachable) is rebuilt with the next seed; the requested seed stays the same, so
// a seed always reproduces its island.
func Generate(seed uint64) (*World, error) {
	for attempt := 0; attempt < MaxAttempts; attempt++ {
		derived := seed + uint64(attempt)
		w, err := build(derived)
		if err != nil {
			continue
		}
		w.Seed = seed
		w.DerivedSeed = derived
		return w, nil
	}
	return nil, errors.New("robinson: no valid island for this seed")
}

func build(seed uint64) (*World, error) {
	w := &World{
		DerivedSeed: seed,
		Tiles:       make([]Terrain, Width*Height),
		known:       make(map[int]bool),
		dug:         make(map[int]bool),
		palmStock:   make(map[int]int),
		holeWater:   make(map[int]int),
		foraged:     make(map[int]int),
		nextID:      1,
		Clock:       Clock{Day: 1, Minutes: StartHour * 60},
		lastFelt:    feltUnknown,
	}
	heights := w.generateTiles(seed, SmoothingPasses)
	w.addMountain(heights)

	land, total := w.landShare()
	if share := float64(land) / float64(total); share < MinLandShare || share > MaxLandShare {
		return nil, fmt.Errorf("robinson: land share %.2f out of range", share)
	}
	if !w.borderIsWater() {
		return nil, errors.New("robinson: island touches the map border")
	}
	start, ok := w.startBeach()
	if !ok {
		return nil, errors.New("robinson: no start beach in the south")
	}
	reach := w.reachableFrom(start.X, start.Y)
	if !w.addSpring(reach) {
		return nil, errors.New("robinson: no reachable place for the spring")
	}
	w.Agent = Agent{X: start.X, Y: start.Y, Vitals: Vitals{
		Hunger: StartHunger, Thirst: StartThirst, Energy: StartEnergy, Health: StartHealth,
	}}
	w.spawnWorld(seed, reach)
	w.spawnWreck()
	w.derivePlaces()
	w.revealAround(sightRadius)
	w.lastWeather = w.Weather().Kind
	w.lastPhase = w.Clock.DayPhase()
	w.refreshTemperature()
	w.lastFelt = w.Agent.Felt
	return w, nil
}

func (w *World) idx(x, y int) int { return y*Width + x }

// InBounds reports whether the coordinate is on the map.
func (w *World) InBounds(x, y int) bool { return x >= 0 && y >= 0 && x < Width && y < Height }

// At returns the terrain of a tile; coordinates outside the map are deep water.
func (w *World) At(x, y int) Terrain {
	if !w.InBounds(x, y) {
		return DeepWater
	}
	return w.Tiles[w.idx(x, y)]
}

func (w *World) set(x, y int, t Terrain) { w.Tiles[w.idx(x, y)] = t }

// dugPoints returns the tiles the agent dug, row by row, so that a client draws the holes in a
// fixed order.
func (w *World) dugPoints() []Point {
	if len(w.dug) == 0 {
		return nil
	}
	out := make([]Point, 0, len(w.dug))
	for idx, dug := range w.dug {
		if !dug {
			continue
		}
		out = append(out, Point{X: idx % Width, Y: idx / Width})
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Y != out[j].Y {
			return out[i].Y < out[j].Y
		}
		return out[i].X < out[j].X
	})
	return out
}

func (w *World) generateTiles(seed uint64, passes int) []float64 {
	heights := make([]float64, Width*Height)
	cx, cy := float64(Width-1)/2, float64(Height-1)/2
	for y := 0; y < Height; y++ {
		for x := 0; x < Width; x++ {
			nx := (float64(x) - cx) / (cx + 1)
			ny := (float64(y) - cy) / (cy + 1)
			d := math.Sqrt(nx*nx + ny*ny)
			fall := 1 - d*d
			if fall < 0 {
				fall = 0
			}
			n := 0.62*valueNoise(seed, float64(x)/8.5, float64(y)/8.5) +
				0.38*valueNoise(seed^0x9E3779B97F4A7C15, float64(x)/4.2, float64(y)/4.2)
			h := (0.42 + 0.58*n) * fall * landScale
			heights[w.idx(x, y)] = h
		}
	}
	// The coast of the island follows a curve, not the staircase of the tiles: the height field is
	// smoothed before it is cut into the terrains.
	heights = smoothHeights(heights, passes)
	for i, h := range heights {
		w.Tiles[i] = terrainFor(h)
	}
	return heights
}

// smoothHeights blurs the height field with a binomial kernel, so that the coast of the island and
// the line between its terrains run round instead of angular.
func smoothHeights(heights []float64, passes int) []float64 {
	out := make([]float64, len(heights))
	copy(out, heights)
	kernel := []float64{1, 4, 6, 4, 1, 4, 16, 24, 16, 4, 6, 24, 36, 24, 6, 4, 16, 24, 16, 4, 1, 4, 6, 4, 1}
	weight := 256.0
	for p := 0; p < passes; p++ {
		next := make([]float64, len(out))
		for y := 0; y < Height; y++ {
			for x := 0; x < Width; x++ {
				sum := 0.0
				for ky := 0; ky < 5; ky++ {
					for kx := 0; kx < 5; kx++ {
						nx, ny := x+kx-2, y+ky-2
						if nx < 0 || ny < 0 || nx >= Width || ny >= Height {
							continue
						}
						sum += out[ny*Width+nx] * kernel[ky*5+kx]
					}
				}
				next[y*Width+x] = sum / weight
			}
		}
		out = next
	}
	return out
}

func terrainFor(h float64) Terrain {
	switch {
	case h < levelDeep:
		return DeepWater
	case h < levelShallow:
		return ShallowWater
	case h < levelSand:
		return Sand
	case h < levelGrass:
		return Grass
	case h < levelJungle:
		return Jungle
	default:
		return Rock
	}
}

// addMountain raises a small mountain on one side of the island and gives it a cliff face towards
// the sea. The side is drawn from the seed; the south belongs to the start beach. The mountain
// itself can be walked over, the cliff cannot.
func (w *World) addMountain(heights []float64) {
	side := int(lattice(w.DerivedSeed^mountainSeed, 3, 7) * 3)
	// The candidates of that side, the highest first.
	candidates := make([]Point, 0, 64)
	for y := 0; y < Height; y++ {
		for x := 0; x < Width; x++ {
			if !mountainSide(side, x, y) || heights[w.idx(x, y)] < levelSand {
				continue
			}
			candidates = append(candidates, Point{X: x, Y: y})
		}
	}
	sort.Slice(candidates, func(i, j int) bool {
		return heights[w.idx(candidates[i].X, candidates[i].Y)] > heights[w.idx(candidates[j].X, candidates[j].Y)]
	})
	for _, peak := range candidates {
		mountain, ok := w.mountainCone(peak, side)
		if !ok {
			continue
		}
		// The cliff face looks to the sea: the tiles of the mountain that lie in that direction. The
		// cliff is impassable, so the mountain is climbed from the land side.
		for _, p := range mountain {
			onEdge := (side == 0 && p.Y < peak.Y) || (side == 1 && p.X > peak.X) || (side == 2 && p.X < peak.X)
			if onEdge {
				w.set(p.X, p.Y, Cliff)
			}
		}
		return
	}
}

// mountainCone puts the cone of the mountain around the peak: a small pile of rock that stands
// wholly on the land and wholly inside the side of the island.
func (w *World) mountainCone(peak Point, side int) ([]Point, bool) {
	mountain := make([]Point, 0, 13)
	for dy := -2; dy <= 2; dy++ {
		for dx := -2; dx <= 2; dx++ {
			if dx*dx+dy*dy > 4 {
				continue
			}
			x, y := peak.X+dx, peak.Y+dy
			if !w.InBounds(x, y) || !mountainSide(side, x, y) {
				return nil, false
			}
			if t := w.At(x, y); t == DeepWater || t == ShallowWater {
				return nil, false
			}
			mountain = append(mountain, Point{X: x, Y: y})
		}
	}
	for _, p := range mountain {
		w.set(p.X, p.Y, Mountain)
	}
	return mountain, true
}

// mountainSide reports whether the tile lies in the region of the named side of the island: north,
// east or west. The south is left to the start beach.
func mountainSide(side, x, y int) bool {
	switch side {
	case 0:
		return y < Height/3
	case 1:
		return x >= 2*Width/3
	default:
		return x < Width/3
	}
}

func (w *World) landShare() (land, total int) {
	for _, t := range w.Tiles {
		total++
		if t != DeepWater && t != ShallowWater {
			land++
		}
	}
	return land, total
}

func (w *World) borderIsWater() bool {
	for x := 0; x < Width; x++ {
		for _, y := range []int{0, Height - 1} {
			if t := w.At(x, y); t != DeepWater && t != ShallowWater {
				return false
			}
		}
	}
	for y := 0; y < Height; y++ {
		for _, x := range []int{0, Width - 1} {
			if t := w.At(x, y); t != DeepWater && t != ShallowWater {
				return false
			}
		}
	}
	return true
}

// startBeach picks the southernmost sand tile near the middle of the map.
func (w *World) startBeach() (Point, bool) {
	best := Point{}
	found := false
	for y := Height - 2; y >= Height/2; y-- {
		for dx := 0; dx < Width/2; dx++ {
			for _, x := range []int{Width/2 - dx, Width/2 + dx} {
				if w.InBounds(x, y) && w.At(x, y) == Sand {
					if !found || y > best.Y {
						best, found = Point{x, y}, true
					}
				}
			}
			if found {
				return best, true
			}
		}
	}
	return best, found
}

// addSpring places the fresh water spring on a reachable grass or jungle tile near the centre.
func (w *World) addSpring(reach []bool) bool {
	cx, cy := Width/2, Height/2
	best, bestD := Point{}, math.MaxFloat64
	for y := 2; y < Height-2; y++ {
		for x := 2; x < Width-2; x++ {
			if !reach[w.idx(x, y)] {
				continue
			}
			if t := w.At(x, y); t != Grass && t != Jungle {
				continue
			}
			if !w.inland(x, y) {
				continue
			}
			d := math.Hypot(float64(x-cx), float64(y-cy))
			if d < bestD {
				best, bestD = Point{x, y}, d
			}
		}
	}
	if bestD == math.MaxFloat64 {
		return false
	}
	w.set(best.X, best.Y, Spring)
	return true
}

// inland reports whether no water lies within two tiles.
func (w *World) inland(x, y int) bool {
	for dy := -2; dy <= 2; dy++ {
		for dx := -2; dx <= 2; dx++ {
			t := w.At(x+dx, y+dy)
			if t == DeepWater || t == ShallowWater {
				return false
			}
		}
	}
	return true
}

// reachableFrom marks every tile the agent can walk to from the given tile.
func (w *World) reachableFrom(x, y int) []bool {
	seen := make([]bool, Width*Height)
	if !w.InBounds(x, y) || !w.At(x, y).Passable() {
		return seen
	}
	queue := []Point{{x, y}}
	seen[w.idx(x, y)] = true
	for len(queue) > 0 {
		p := queue[0]
		queue = queue[1:]
		for _, n := range neighbours(p) {
			if !w.InBounds(n.X, n.Y) || seen[w.idx(n.X, n.Y)] || !w.At(n.X, n.Y).Passable() {
				continue
			}
			seen[w.idx(n.X, n.Y)] = true
			queue = append(queue, n)
		}
	}
	return seen
}

func neighbours(p Point) []Point {
	return []Point{{p.X + 1, p.Y}, {p.X - 1, p.Y}, {p.X, p.Y + 1}, {p.X, p.Y - 1}}
}

// stepMoveMinutes returns the actual minutes to step onto (x, y), accounting for tides,
// rope-assisted climbing, storm winds and exhaustion. Returns 0 if impassable.
func (w *World) stepMoveMinutes(x, y int) int {
	t := w.At(x, y)
	step := t.MoveMinutes()
	if step == 0 {
		return 0
	}
	switch t {
	case ShallowWater:
		switch w.Tide() {
		case TideLow:
			step = 4
		case TideHigh:
			step = 8
		}
	case Mountain, Rock:
		if w.holdsTool(TypeRope) {
			step = max(3, step-2)
		}
	}
	if w.Weather().Kind == WeatherStorm {
		step++
	}
	if w.hasStatus(StatusExhausted) {
		step = (step*3 + 1) / 2
	}
	return step
}

// pathItem is one entry of the Dijkstra queue.
type pathItem struct {
	point   Point
	cost    int
	minutes int
	prev    int
}

type pathQueue []pathItem

func (q pathQueue) Len() int           { return len(q) }
func (q pathQueue) Less(i, j int) bool { return q[i].cost < q[j].cost }
func (q pathQueue) Swap(i, j int)      { q[i], q[j] = q[j], q[i] }
func (q *pathQueue) Push(v any)        { *q = append(*q, v.(pathItem)) }
func (q *pathQueue) Pop() any {
	old := *q
	v := old[len(old)-1]
	*q = old[:len(old)-1]
	return v
}

// Path returns the tiles the agent walks through to reach the target, the minutes it takes and
// whether the target is reachable at all. The path excludes the starting tile. Burning tiles and
// known shark water carry avoidance penalties unless they are the destination itself.
func (w *World) Path(from, to Point) ([]Point, int, bool) {
	if !w.InBounds(to.X, to.Y) || !w.At(to.X, to.Y).Passable() {
		return nil, 0, false
	}
	if from == to {
		return nil, 0, true
	}
	best := make([]int, Width*Height)
	bestMin := make([]int, Width*Height)
	prev := make([]int, Width*Height)
	for i := range best {
		best[i] = -1
		prev[i] = -1
	}
	start := w.idx(from.X, from.Y)
	best[start] = 0
	queue := &pathQueue{{point: from, cost: 0, minutes: 0, prev: -1}}
	heap.Init(queue)
	target := w.idx(to.X, to.Y)
	for queue.Len() > 0 {
		item := heap.Pop(queue).(pathItem)
		here := w.idx(item.point.X, item.point.Y)
		if item.cost > best[here] {
			continue
		}
		if here == target {
			break
		}
		for _, n := range neighbours(item.point) {
			if !w.InBounds(n.X, n.Y) {
				continue
			}
			step := w.stepMoveMinutes(n.X, n.Y)
			if step == 0 {
				continue
			}
			penalty := 0
			if n != to {
				if w.burning(n.X, n.Y) {
					penalty += 60
				}
				if w.sharksSeen && w.sharkWater(n.X, n.Y) {
					penalty += 25
				}
			}
			cost := item.cost + step + penalty
			mins := item.minutes + step
			ni := w.idx(n.X, n.Y)
			if best[ni] >= 0 && best[ni] <= cost {
				continue
			}
			best[ni], bestMin[ni], prev[ni] = cost, mins, here
			heap.Push(queue, pathItem{point: n, cost: cost, minutes: mins, prev: here})
		}
	}
	if best[target] < 0 {
		return nil, 0, false
	}
	var path []Point
	for i := target; i != start && i >= 0; i = prev[i] {
		path = append(path, Point{i % Width, i / Width})
	}
	for i, j := 0, len(path)-1; i < j; i, j = i+1, j-1 {
		path[i], path[j] = path[j], path[i]
	}
	return path, bestMin[target], true
}

// derivePlaces computes the named places of the island from its terrain and objects.
func (w *World) derivePlaces() {
	w.Places = nil
	centroid := func(match func(Terrain) bool) (Point, bool) {
		sumX, sumY, n := 0, 0, 0
		for y := 0; y < Height; y++ {
			for x := 0; x < Width; x++ {
				if match(w.At(x, y)) {
					sumX, sumY, n = sumX+x, sumY+y, n+1
				}
			}
		}
		if n == 0 {
			return Point{}, false
		}
		return w.nearestTile(Point{sumX / n, sumY / n}, match), true
	}
	add := func(id string, p Point, radius int) {
		w.Places = append(w.Places, Place{ID: id, X: p.X, Y: p.Y, Radius: radius})
	}

	add("beach_south", Point{w.Agent.X, w.Agent.Y}, 3)
	if p, ok := w.northBeach(); ok {
		add("beach_north", p, 3)
	}
	if p, ok := w.palmGrove(); ok {
		add("palm_grove", p, 3)
	}
	if p, ok := centroid(func(t Terrain) bool { return t == Jungle }); ok {
		add("jungle", p, 4)
	}
	if p, ok := centroid(func(t Terrain) bool { return t == Rock || t == Cliff }); ok {
		add("rock_hill", p, 3)
	}
	if p, ok := centroid(func(t Terrain) bool { return t == Spring }); ok {
		add("spring", p, 1)
	}
	if p, ok := w.driftwoodCove(); ok {
		add("driftwood_cove", p, 2)
	}
	if p, ok := centroid(func(t Terrain) bool { return t == ShallowWater }); ok {
		add("lagoon", p, 3)
	}
	if w.wreck != (Point{}) {
		add("shipwreck", w.wreck, 3)
		if p, ok := w.wreckBeach(); ok {
			add("wreck_beach", p, 2)
		}
	}
}

// nearestTile returns the tile closest to the given point that matches, or the point itself.
func (w *World) nearestTile(p Point, match func(Terrain) bool) Point {
	if w.InBounds(p.X, p.Y) && match(w.At(p.X, p.Y)) {
		return p
	}
	best, bestD := p, math.MaxFloat64
	for y := 0; y < Height; y++ {
		for x := 0; x < Width; x++ {
			if !match(w.At(x, y)) {
				continue
			}
			d := math.Hypot(float64(x-p.X), float64(y-p.Y))
			if d < bestD {
				best, bestD = Point{x, y}, d
			}
		}
	}
	return best
}

func (w *World) northBeach() (Point, bool) {
	for y := 1; y < Height/2; y++ {
		for dx := 0; dx < Width/2; dx++ {
			for _, x := range []int{Width/2 - dx, Width/2 + dx} {
				if w.InBounds(x, y) && w.At(x, y) == Sand {
					return Point{x, y}, true
				}
			}
		}
	}
	return Point{}, false
}

func (w *World) palmGrove() (Point, bool) {
	if len(w.Palms) == 0 {
		return Point{}, false
	}
	sumX, sumY := 0, 0
	for _, p := range w.Palms {
		sumX, sumY = sumX+p.X, sumY+p.Y
	}
	centre := Point{sumX / len(w.Palms), sumY / len(w.Palms)}
	best, bestN := centre, -1
	for _, p := range w.Palms {
		n := 0
		for _, q := range w.Palms {
			if abs(q.X-p.X) <= 2 && abs(q.Y-p.Y) <= 2 {
				n++
			}
		}
		if n > bestN {
			best, bestN = p, n
		}
	}
	return best, true
}

func (w *World) driftwoodCove() (Point, bool) {
	best, bestN := Point{}, 0
	for _, o := range w.Objects {
		if o.Type != TypeDriftwood {
			continue
		}
		n := 0
		for _, q := range w.Objects {
			if q.Type == TypeDriftwood && abs(q.X-o.X) <= 2 && abs(q.Y-o.Y) <= 2 {
				n++
			}
		}
		if n > bestN {
			best, bestN = Point{o.X, o.Y}, n
		}
	}
	return best, bestN > 0
}

// Place returns the place with the given identifier.
func (w *World) Place(id string) (Place, bool) {
	for _, p := range w.Places {
		if p.ID == id {
			return p, true
		}
	}
	return Place{}, false
}

func abs(v int) int {
	if v < 0 {
		return -v
	}
	return v
}

// advance moves the clock forward and applies the hourly rates of the vitals, the weather and the
// temperature in short chunks. resting switches the energy from consumption to recovery.
func (w *World) advance(minutes int, resting bool) {
	for left := minutes; left > 0; {
		step := min(left, advanceChunkMinutes)
		w.advanceChunk(step, resting)
		left -= step
	}
}

// advanceChunk is one short step of time: the world reacts to the weather and the temperature,
// the vitals move, the fires burn and spread and the clock advances.
func (w *World) advanceChunk(minutes int, resting bool) {
	w.reactToEnvironment(minutes)
	hours := float64(minutes) / 60
	v := &w.Agent.Vitals
	v.Hunger = clampVital(v.Hunger - hungerPerHour*hours)
	v.Thirst = clampVital(v.Thirst - thirstPerHour*hours)
	if resting {
		gain := float64(restPerHour)
		if kind, reinforced := w.shelterTier(); kind != "" {
			if kind == StructureHut {
				gain += hutRestBonus
			} else if reinforced {
				gain += reinforcedRestBonus
			} else {
				gain += shelterRestBonus
			}
		}
		if w.Clock.IsNight() {
			gain *= 1.25
		} else if w.Clock.DayPhase() == PhaseMidday && !w.sheltered() {
			gain *= 0.8
		}
		if w.hasStatus(StatusDrunk) {
			// The buzz of the rum: the agent sleeps deep and wakes tired.
			gain *= DrunkRestFactor
		}
		wx := w.Weather().Kind
		if w.hasStatus(StatusWet) || (isWetWeather(wx) && !w.sheltered()) || w.Agent.Felt <= -3 || w.Agent.Felt >= 4 {
			gain *= 0.5
			w.react(ReactionBadRest)
		}
		if w.inHammock() {
			gain += 8
		}
		v.Energy = clampVital(v.Energy + gain*hours)
	} else {
		v.Energy = clampVital(v.Energy - energyPerHour*hours)
	}
	if v.Energy <= ExhaustedEnergyThreshold {
		if !w.hasStatus(StatusExhausted) {
			w.react(ReactionExhausted)
		}
		w.setStatus(StatusExhausted, 60)
	} else if v.Energy > ExhaustedRecoverEnergy {
		w.endStatus(StatusExhausted)
	}
	health := 0.0
	cause := DeathNone
	// The first vital that takes health off him names the cause of his death.
	nameCause := func(c string) {
		if cause == DeathNone {
			cause = c
		}
	}
	if v.Hunger <= 0 || v.Thirst <= 0 {
		health -= healthStarve * hours
		if v.Thirst <= 0 {
			nameCause(DeathThirst)
		} else {
			nameCause(DeathHunger)
		}
	}
	if w.hasStatus(StatusDrunk) {
		health -= DrunkHealthPerHour * hours
		nameCause(DeathRum)
	}
	// Cold costs energy and health, heat costs thirst and health; the stronger the level, the more.
	if level := w.Agent.Felt; level < 0 {
		cost := coldCost[-level-1]
		v.Energy = clampVital(v.Energy + cost.energy*hours)
		health += cost.health * hours
		if cost.health < 0 {
			nameCause(DeathCold)
		}
	} else if level > 0 {
		cost := hotCost[level-1]
		v.Thirst = clampVital(v.Thirst + cost.thirst*hours)
		health += cost.health * hours
		if cost.health < 0 {
			nameCause(DeathHeat)
		}
	}
	if health < 0 && cause != DeathNone {
		// The vitals took health off him: that is the cause of his death.
		w.lastHarm = cause
	}
	v.Health = clampVital(v.Health + health)
	// A man without health is dead; nothing may heal him afterwards.
	w.dieIfDead(cause)
	if v.Health > 0 && v.Hunger > 40 && v.Thirst > 40 && v.Energy > 40 && health == 0 {
		v.Health = clampVital(v.Health + healthRecover*hours)
	}
	w.burnFires(minutes)
	// The fire and the sharks kill through harm, which names the cause at once.
	w.burnTiles(minutes)
	w.sharkBite(minutes)
	w.campfireSparks()
	w.douseCampfires(minutes)
	w.fillRainCatchers(minutes)
	w.strikeLightning()
	w.updateEcosystem(minutes)
	w.Clock = w.Clock.Advance(minutes)
}

// syncHand copies the identifiers of the carried objects into the agent so that snapshots and
// deltas always show the same inventory.
func (w *World) syncHand() {
	hand := w.hand()
	w.Agent.Hand = make([]int, 0, len(hand))
	for _, o := range hand {
		w.Agent.Hand = append(w.Agent.Hand, o.ID)
	}
}

// warm reports whether a burning campfire is within two tiles.
func (w *World) warm() bool {
	for _, s := range w.Structures {
		if !s.Removed && s.Kind == StructureCampfire && s.Burning && abs(s.X-w.Agent.X) <= 2 && abs(s.Y-w.Agent.Y) <= 2 {
			return true
		}
	}
	return false
}

// sheltered reports whether a shelter stands within one tile.
func (w *World) sheltered() bool {
	for _, s := range w.Structures {
		if s.Removed {
			continue
		}
		if s.Kind != StructureShelter && s.Kind != StructureHut {
			continue
		}
		if abs(s.X-w.Agent.X) <= 1 && abs(s.Y-w.Agent.Y) <= 1 {
			return true
		}
	}
	return false
}

// fireMinutes burns the campfires for the elapsed time and reports whether one is burning.
func (w *World) burnFires(minutes int) {
	for _, s := range w.Structures {
		if s.Removed || s.Kind != StructureCampfire || !s.Burning {
			continue
		}
		s.Fuel -= minutes
		if s.Fuel <= 0 {
			s.Fuel = 0
			s.Burning = false
		}
		w.env.touchStructure(s)
	}
}

// fires returns the burning tiles as a list that is never nil, so that a client can always replace
// its copy.
func (w *World) fires() []Fire {
	out := make([]Fire, 0, len(w.Fires))
	return append(out, w.Fires...)
}

// Snapshot is the complete state a client starts from after a resync.
type Snapshot struct {
	Recipes    []recipe    `json:"recipes"`
	Workshop   Workshop    `json:"workshop"`
	Seed       uint64      `json:"seed"`
	Width      int         `json:"width"`
	Height     int         `json:"height"`
	Tiles      []uint8     `json:"tiles"`
	Palms      []Point     `json:"palms"`
	Places     []Place     `json:"places"`
	Objects    []Object    `json:"objects"`
	Structures []Structure `json:"structures"`
	Fires      []Fire      `json:"fires"`
	Agent      Agent       `json:"agent"`
	Clock      Clock       `json:"clock"`
	Weather    Weather     `json:"weather"`
	Phase      string      `json:"phase,omitempty"`
	Tide       string      `json:"tide,omitempty"`
	Steps      int         `json:"steps"`
	// Dug lists the tiles the agent dug; a client draws a hole on each of them.
	Dug []Point `json:"dug,omitempty"`
	// WaterHoles lists the dug holes that hold collected rainwater.
	WaterHoles []Point `json:"water_holes,omitempty"`
}

// Snapshot returns the complete state of the island.
func (w *World) Snapshot() Snapshot {
	w.syncHand()
	w.refreshTemperature()
	snap := Snapshot{
		Recipes: recipeList(), Workshop: w.workshop(),
		Seed: w.Seed, Width: Width, Height: Height,
		Tiles:  make([]uint8, len(w.Tiles)),
		Palms:  append([]Point(nil), w.Palms...),
		Places: append([]Place(nil), w.Places...),
		Fires:  w.fires(),
		Agent:  w.Agent, Clock: w.Clock, Weather: w.Weather(), Phase: w.Clock.DayPhase(), Tide: w.Tide(), Steps: w.Steps,
		Dug:        w.dugPoints(),
		WaterHoles: w.waterHolePoints(),
	}
	for i, t := range w.Tiles {
		snap.Tiles[i] = uint8(t)
	}
	for _, o := range w.Objects {
		if !o.Removed {
			snap.Objects = append(snap.Objects, *o)
		}
	}
	for _, s := range w.Structures {
		if !s.Removed {
			snap.Structures = append(snap.Structures, *s)
		}
	}
	return snap
}

// sortedObjectIDs returns the identifiers of all live objects, ascending.
func (w *World) sortedObjectIDs() []int {
	ids := make([]int, 0, len(w.Objects))
	for _, o := range w.Objects {
		if !o.Removed {
			ids = append(ids, o.ID)
		}
	}
	sort.Ints(ids)
	return ids
}
