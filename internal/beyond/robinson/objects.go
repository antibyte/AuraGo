package robinson

import "math"

// Object type identifiers.
const (
	TypeStone       = "stone"
	TypeStick       = "stick"
	TypeDriftwood   = "driftwood"
	TypeCoconut     = "coconut"
	TypeCoconutOpen = "coconut_open"
	TypePalmFrond   = "palm_frond"
	TypeVine        = "vine"
	TypeShell       = "shell"
	TypeCrab        = "crab"
	TypeFish        = "fish"
	TypeBerries     = "berries"
	TypeMushroom    = "mushroom"
	TypeRoot        = "root"
	// What the agent makes of the island (internal/beyond/robinson/craft.go).
	TypeTorch      = "torch"
	TypePoultice   = "poultice"
	TypeBasket     = "basket"
	TypeFishCooked = "fish_cooked"
	TypeRation     = "fruit_ration"
	TypeStew       = "fish_stew"
	TypeCrabCooked = "crab_cooked"
	TypeBandage    = "bandage"
	// What the agent finds in the shipwreck (internal/beyond/robinson/wreck.go).
	TypeAxe    = "axe"
	TypeCloth  = "cloth"
	TypeRope   = "rope"
	TypeRum    = "rum"
	TypeNails  = "nails"
	TypeHammer = "hammer"
	TypePlank  = "plank"
)

// Structure kinds.
const (
	StructureCampfire    = "campfire"
	StructureWoodPile    = "wood_pile"
	StructureShelter     = "shelter"
	StructureCairn       = "cairn"
	StructureRainCatcher = "rain_catcher"
	StructureHut         = "hut"
	StructureFishTrap    = "fish_trap"
	StructureGarden      = "garden"
	StructureStill       = "solar_still"
	StructureHammock     = "hammock"
	StructureWreck       = "wreck"
)

// FireBurnMinutes is how long a campfire burns after it has been lit.
const FireBurnMinutes = 8 * 60

// RainCatcherMinutes is the minutes of rain a rain catcher holds; drinking empties it.
const RainCatcherMinutes = 30

// RainCatcherThirst is the thirst a full rain catcher restores.
const RainCatcherThirst = 45

// Ecosystem, item and structure limits.
const (
	TorchBurnMinutes = 240
	ShellWaterThirst = 30
	CrabStunMinutes  = 60
	PalmMaxCoconuts  = 3
	DugWaterMinutes  = 30
	DugWaterThirst   = 25
	CampfireMaxFuel  = 12 * 60
)

// sightRadius is how far the agent notices objects without looking around.
const sightRadius = 5

// ObjectType describes the properties of an object type.
type ObjectType struct {
	Name   string
	Hunger float64 // hunger restored when eaten
	Thirst float64 // thirst restored when eaten or drunk
}

// ObjectTypes is the table of all object types.
var ObjectTypes = map[string]ObjectType{
	TypeStone:       {Name: TypeStone},
	TypeStick:       {Name: TypeStick},
	TypeDriftwood:   {Name: TypeDriftwood},
	TypeCoconut:     {Name: TypeCoconut},
	TypeCoconutOpen: {Name: TypeCoconutOpen, Hunger: 25, Thirst: 15},
	TypePalmFrond:   {Name: TypePalmFrond},
	TypeVine:        {Name: TypeVine},
	TypeShell:       {Name: TypeShell},
	TypeCrab:        {Name: TypeCrab, Hunger: 30},
	TypeFish:        {Name: TypeFish, Hunger: 35},
	TypeBerries:     {Name: TypeBerries, Hunger: 10},
	TypeMushroom:    {Name: TypeMushroom, Hunger: 12},
	TypeRoot:        {Name: TypeRoot, Hunger: 15},
	TypeTorch:       {Name: TypeTorch},
	TypePoultice:    {Name: TypePoultice},
	TypeBasket:      {Name: TypeBasket},
	// Cooked food is never poisonous and never makes the agent sick (internal/beyond/robinson/poison.go).
	TypeFishCooked: {Name: TypeFishCooked, Hunger: 35},
	TypeRation:     {Name: TypeRation, Hunger: 42, Thirst: 8},
	TypeStew:       {Name: TypeStew, Hunger: 75, Thirst: 25},
	TypeCrabCooked: {Name: TypeCrabCooked, Hunger: 30},
	TypeBandage:    {Name: TypeBandage},
	// The things of the shipwreck.
	TypeAxe:    {Name: TypeAxe},
	TypeCloth:  {Name: TypeCloth},
	TypeRope:   {Name: TypeRope},
	TypeRum:    {Name: TypeRum, Thirst: 15},
	TypeNails:  {Name: TypeNails},
	TypeHammer: {Name: TypeHammer},
	TypePlank:  {Name: TypePlank},
}

// Object is one thing on the island. A carried object is in the agent's hand; a stacked object
// lies on top of the object named by Stack.
type Object struct {
	ID        int    `json:"id"`
	Type      string `json:"type"`
	X         int    `json:"x"`
	Y         int    `json:"y"`
	Carried   bool   `json:"carried,omitempty"`
	Stack     int    `json:"stack,omitempty"`
	Stunned   bool   `json:"stunned,omitempty"`
	Cooked    bool   `json:"cooked,omitempty"`
	Spoiled   bool   `json:"spoiled,omitempty"`
	Freshness int    `json:"freshness,omitempty"`
	Water     int    `json:"water,omitempty"`
	Lit       bool   `json:"lit,omitempty"`
	Fuel      int    `json:"fuel,omitempty"`
	Removed   bool   `json:"-"`
	// Poison is hidden from the agent and from the client: it shows only in what eating does.
	Poison   bool    `json:"-"`
	StunLeft int     `json:"-"`
	spoilAcc float64 `json:"-"`
}

// Structure is something the agent built.
type Structure struct {
	ID      int    `json:"id"`
	Kind    string `json:"kind"`
	X       int    `json:"x"`
	Y       int    `json:"y"`
	Burning bool   `json:"burning,omitempty"`
	Fuel    int    `json:"fuel,omitempty"` // minutes of burn time left
	// Rain counts the minutes of rain a burning campfire has stood in; the fire goes out after
	// FireRainMinutes.
	Rain int `json:"rain,omitempty"`
	// Water counts the minutes of rain a rain catcher has collected; drinking empties it.
	Water int `json:"water,omitempty"`
	// Progress and Goal measure effective production minutes for one harvest.
	Progress int `json:"progress,omitempty"`
	Goal     int `json:"goal,omitempty"`
	// Durability tracks storm wear for shelters and huts (0..100).
	Durability int `json:"durability,omitempty"`
	// Reinforced marks a shelter lashed with rope against heavy storms.
	Reinforced bool `json:"reinforced,omitempty"`
	// Removed marks a structure that burned down or collapsed. It stays in the list so that its
	// identifier is never handed out twice.
	Removed bool `json:"-"`
}

func (w *World) addObject(typ string, x, y int) *Object {
	o := &Object{
		ID:        w.nextID,
		Type:      typ,
		X:         x,
		Y:         y,
		Freshness: initialFreshness(typ),
	}
	if typ == TypeTorch {
		o.Lit = true
		o.Fuel = TorchBurnMinutes
	}
	o.Poison = w.poisonous(o)
	w.nextID++
	w.Objects = append(w.Objects, o)
	return o
}

func (w *World) addStructure(kind string, x, y int) *Structure {
	s := &Structure{ID: w.nextID, Kind: kind, X: x, Y: y}
	switch kind {
	case StructureFishTrap, StructureStill:
		s.Goal = 4 * 60
	case StructureGarden:
		s.Goal = 12 * 60
	}
	if kind == StructureShelter || kind == StructureHut {
		s.Durability = 100
	}
	w.nextID++
	w.Structures = append(w.Structures, s)
	return s
}

// ObjectByID returns the live object with the given identifier.
func (w *World) ObjectByID(id int) (*Object, bool) {
	for _, o := range w.Objects {
		if o.ID == id && !o.Removed {
			return o, true
		}
	}
	return nil, false
}

// StructureByID returns the live structure with the given identifier.
func (w *World) StructureByID(id int) (*Structure, bool) {
	for _, s := range w.Structures {
		if s.ID == id && !s.Removed {
			return s, true
		}
	}
	return nil, false
}

// objectsAt returns the objects lying on a tile, carried and stacked ones excluded.
func (w *World) objectsAt(x, y int) []*Object {
	var out []*Object
	for _, o := range w.Objects {
		if !o.Removed && !o.Carried && o.Stack == 0 && o.X == x && o.Y == y {
			out = append(out, o)
		}
	}
	return out
}

// hand returns the objects the agent carries.
func (w *World) hand() []*Object {
	var out []*Object
	for _, o := range w.Objects {
		if !o.Removed && o.Carried {
			out = append(out, o)
		}
	}
	return out
}

func (w *World) hasPalm(x, y int) bool {
	for _, p := range w.Palms {
		if p.X == x && p.Y == y {
			return true
		}
	}
	return false
}

func (w *World) removeObject(o *Object) {
	o.Removed = true
	o.Carried = false
	o.Stack = 0
}

// removeStructure takes a structure off the island for good: it burned down.
func (w *World) removeStructure(s *Structure) {
	s.Removed = true
	s.Burning = false
	s.Fuel = 0
	s.Rain = 0
}

// spawnWorld places the palms and the objects of a fresh island.
func (w *World) spawnWorld(seed uint64, reach []bool) {
	r := newRNG(seed ^ 0xA5A5A5A5A5A5A5A5)
	w.spawnPalms(r, reach)
	w.spawnObjects(r, reach)
}

func (w *World) spawnPalms(r *rng, reach []bool) {
	land := w.tilesMatching(reach, func(t Terrain) bool { return t == Grass || t == Sand })
	land = w.without(land, func(p Point) bool {
		return (p.X == w.Agent.X && p.Y == w.Agent.Y) || w.At(p.X, p.Y) == Spring
	})
	if len(land) == 0 {
		return
	}
	centre := land[r.intn(len(land))]
	for _, p := range shuffled(land, r) {
		if len(w.Palms) >= 8 {
			break
		}
		if abs(p.X-centre.X) <= 3 && abs(p.Y-centre.Y) <= 3 && !w.hasPalm(p.X, p.Y) {
			w.Palms = append(w.Palms, p)
			if w.palmStock == nil {
				w.palmStock = make(map[int]int)
			}
			w.palmStock[w.idx(p.X, p.Y)] = PalmMaxCoconuts
		}
	}
	for _, p := range shuffled(land, r) {
		if len(w.Palms) >= 14 {
			break
		}
		if !w.hasPalm(p.X, p.Y) {
			w.Palms = append(w.Palms, p)
			if w.palmStock == nil {
				w.palmStock = make(map[int]int)
			}
			w.palmStock[w.idx(p.X, p.Y)] = PalmMaxCoconuts
		}
	}
}

type spawnSpec struct {
	typ   string
	count int
	match func(w *World, p Point) bool
}

func (w *World) spawnObjects(r *rng, reach []bool) {
	nearPalm := func(w *World, p Point) bool {
		if !w.hasPalm(p.X, p.Y) {
			for dy := -1; dy <= 1; dy++ {
				for dx := -1; dx <= 1; dx++ {
					if w.hasPalm(p.X+dx, p.Y+dy) {
						return true
					}
				}
			}
			return false
		}
		return false
	}
	specs := []spawnSpec{
		{TypeStone, 10, func(w *World, p Point) bool { return w.At(p.X, p.Y) == Rock || w.At(p.X, p.Y) == Sand }},
		{TypeStick, 12, func(w *World, p Point) bool { return w.At(p.X, p.Y) == Jungle || w.At(p.X, p.Y) == Grass }},
		{TypeDriftwood, 7, func(w *World, p Point) bool { return w.At(p.X, p.Y) == Sand }},
		{TypeVine, 4, func(w *World, p Point) bool { return w.At(p.X, p.Y) == Jungle }},
		{TypeShell, 5, func(w *World, p Point) bool { return w.At(p.X, p.Y) == Sand || w.At(p.X, p.Y) == ShallowWater }},
		{TypeCrab, 4, func(w *World, p Point) bool { return w.At(p.X, p.Y) == Sand || w.At(p.X, p.Y) == ShallowWater }},
		{TypeFish, 4, func(w *World, p Point) bool { return w.At(p.X, p.Y) == ShallowWater }},
		{TypeBerries, 5, func(w *World, p Point) bool { return w.At(p.X, p.Y) == Grass || w.At(p.X, p.Y) == Jungle }},
		{TypeMushroom, 4, func(w *World, p Point) bool { return w.At(p.X, p.Y) == Jungle }},
		{TypeCoconut, 8, nearPalm},
		{TypePalmFrond, 8, nearPalm},
	}
	for _, spec := range specs {
		candidates := w.without(w.tilesMatching(reach, func(Terrain) bool { return true }), func(p Point) bool {
			return p.X == w.Agent.X && p.Y == w.Agent.Y
		})
		var fitting []Point
		for _, p := range candidates {
			if spec.match(w, p) {
				fitting = append(fitting, p)
			}
		}
		placed := 0
		for _, p := range shuffled(fitting, r) {
			if placed >= spec.count {
				break
			}
			if w.typeAt(p.X, p.Y, spec.typ) {
				continue
			}
			w.addObject(spec.typ, p.X, p.Y)
			placed++
		}
	}
}

func (w *World) typeAt(x, y int, typ string) bool {
	for _, o := range w.Objects {
		if !o.Removed && o.Type == typ && o.X == x && o.Y == y {
			return true
		}
	}
	return false
}

// tilesMatching returns every reachable tile whose terrain matches.
func (w *World) tilesMatching(reach []bool, match func(Terrain) bool) []Point {
	var out []Point
	for y := 0; y < Height; y++ {
		for x := 0; x < Width; x++ {
			if reach[w.idx(x, y)] && match(w.At(x, y)) {
				out = append(out, Point{x, y})
			}
		}
	}
	return out
}

func (w *World) without(points []Point, drop func(Point) bool) []Point {
	out := make([]Point, 0, len(points))
	for _, p := range points {
		if !drop(p) {
			out = append(out, p)
		}
	}
	return out
}

func shuffled(points []Point, r *rng) []Point {
	out := append([]Point(nil), points...)
	for i := len(out) - 1; i > 0; i-- {
		j := r.intn(i + 1)
		out[i], out[j] = out[j], out[i]
	}
	return out
}

// revealAround marks the objects within the radius as known to the agent.
func (w *World) revealAround(radius int) {
	for _, o := range w.Objects {
		if o.Removed || o.Carried {
			continue
		}
		if abs(o.X-w.Agent.X) <= radius && abs(o.Y-w.Agent.Y) <= radius {
			w.known[o.ID] = true
		}
	}
}

// KnownObjects returns the known objects, the nearest first.
func (w *World) KnownObjects() []*Object {
	var out []*Object
	for _, o := range w.Objects {
		if !o.Removed && w.known[o.ID] {
			out = append(out, o)
		}
	}
	sortByDistance(out, w.Agent.X, w.Agent.Y)
	return out
}

func sortByDistance(objects []*Object, x, y int) {
	for i := 1; i < len(objects); i++ {
		for j := i; j > 0 && distance(objects[j], x, y) < distance(objects[j-1], x, y); j-- {
			objects[j], objects[j-1] = objects[j-1], objects[j]
		}
	}
}

func distance(o *Object, x, y int) int {
	dx, dy := o.X-x, o.Y-y
	return dx*dx + dy*dy
}

// rng is a small deterministic generator (splitmix64) so that an island never depends on the Go
// version of math/rand.
type rng struct{ state uint64 }

func newRNG(seed uint64) *rng { return &rng{state: seed} }

func (r *rng) next() uint64 {
	r.state += 0x9E3779B97F4A7C15
	z := r.state
	z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9
	z = (z ^ (z >> 27)) * 0x94D049BB133111EB
	return z ^ (z >> 31)
}

func (r *rng) intn(n int) int {
	if n <= 0 {
		return 0
	}
	return int(r.next() % uint64(n))
}

func (r *rng) float() float64 { return float64(r.next()>>11) / float64(1<<53) }

// lattice returns a pseudo-random value in [0, 1) for a grid point.
func lattice(seed uint64, ix, iy int) float64 {
	h := seed ^ (uint64(ix) * 0x9E3779B97F4A7C15) ^ (uint64(iy) * 0xC2B2AE3D27D4EB4F)
	h = (h ^ (h >> 30)) * 0xBF58476D1CE4E5B9
	h = (h ^ (h >> 27)) * 0x94D049BB133111EB
	h ^= h >> 31
	return float64(h>>11) / float64(1<<53)
}

// valueNoise interpolates the lattice values smoothly.
func valueNoise(seed uint64, x, y float64) float64 {
	x0, y0 := math.Floor(x), math.Floor(y)
	fx, fy := x-x0, y-y0
	sx := fx * fx * (3 - 2*fx)
	sy := fy * fy * (3 - 2*fy)
	ix, iy := int(x0), int(y0)
	v00 := lattice(seed, ix, iy)
	v10 := lattice(seed, ix+1, iy)
	v01 := lattice(seed, ix, iy+1)
	v11 := lattice(seed, ix+1, iy+1)
	top := v00 + (v10-v00)*sx
	bottom := v01 + (v11-v01)*sx
	return top + (bottom-top)*sy
}
