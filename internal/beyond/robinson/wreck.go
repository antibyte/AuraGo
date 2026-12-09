package robinson

// The shipwreck on one side of the island and the sharks that live in the water around it.

// What the fire does to a wooden hut.
const (
	HutFireRange  = 2  // how close a fire may be lit to a hut, in tiles
	HutBurnWind   = 3  // the wind that carries the flame from the fire to the hut
	BandageHealth = 10 // health a bandage restores
)

// What the sharks do.
const (
	SharkRange         = 3  // how far the sharks reach from the wreck, in tiles
	SharkDamage        = 10 // health the sharks take from the agent in ten minutes of swimming
	SharkDamageMinutes = 10 // the minutes the damage of SharkDamage is counted for
	PalmFrondsFromFall = 3  // the palm fronds a felled palm gives
	wreckSeed          = 0x575245434B
)

// spawnWreck puts a shipwreck into the water on one side of the island. Its hold holds the things
// the castaway needs for the hut, and the water around it is where the sharks are.
func (w *World) spawnWreck() {
	// The wreck lies on the east or on the west side of the island; the seed decides which.
	side := 0
	if lattice(w.DerivedSeed^wreckSeed, 0, 0) >= 0.5 {
		side = 1
	}
	best, bestD := Point{}, -1
	for y := 0; y < Height; y++ {
		for x := 0; x < Width; x++ {
			if w.At(x, y) != ShallowWater {
				continue
			}
			if side == 0 && x > Width/2 {
				continue
			}
			if side == 1 && x <= Width/2 {
				continue
			}
			d := abs(x-w.Agent.X) + abs(y-w.Agent.Y)
			if d <= bestD || d < 8 {
				continue
			}
			if _, _, ok := w.Path(w.agentPoint(), Point{x, y}); !ok {
				continue
			}
			best, bestD = Point{x, y}, d
		}
	}
	if bestD < 0 {
		// The island has no water on that side: no wreck, no sharks.
		return
	}
	w.wreck = best
	s := w.addStructure(StructureWreck, best.X, best.Y)
	w.env.touchStructure(s)
	// The hold and the deck: the things the wreck holds, spread over the wreck and the water
	// around it, so that the agent has to swim for them. The hut needs three planks, two nails
	// and a rope, so the hold holds them.
	hold := []string{TypeAxe, TypeHammer, TypePlank, TypePlank, TypePlank, TypeNails, TypeNails, TypeRope, TypeCloth, TypeRum}
	for i, typ := range hold {
		p := w.wreckTile(i)
		o := w.addObject(typ, p.X, p.Y)
		w.known[o.ID] = true
		w.env.touch(o)
	}
}

// wreckTile returns the tile of the wreck for the given thing of the hold: the wreck itself, then
// the tiles around it, so that the things lie in the water and not all in one place.
func (w *World) wreckTile(index int) Point {
	if index == 0 {
		return w.wreck
	}
	for i, d := range landingOffsets {
		if i+1 != index {
			continue
		}
		q := Point{w.wreck.X + d.X, w.wreck.Y + d.Y}
		if w.InBounds(q.X, q.Y) && w.At(q.X, q.Y).Passable() {
			return q
		}
	}
	return w.wreck
}

// sharkWater reports whether the tile lies in the water the sharks of the wreck live in.
// At low tide the sharks retreat one tile closer to the wreck.
func (w *World) sharkWater(x, y int) bool {
	if w.wreck == (Point{}) || w.At(x, y) != ShallowWater {
		return false
	}
	r := SharkRange
	if w.Tide() == TideLow {
		r = SharkRange - 1
	}
	return abs(x-w.wreck.X) <= r && abs(y-w.wreck.Y) <= r
}

// sharkBite lets the sharks of the wreck take their share from the agent who swims in their water.
// Carrying an axe reduces the bite damage by 30%. It reports whether they bit.
func (w *World) sharkBite(minutes int) bool {
	if !w.sharkWater(w.Agent.X, w.Agent.Y) {
		return false
	}
	w.sharksSeen = true
	damage := float64(SharkDamage) * float64(minutes) / float64(SharkDamageMinutes)
	if w.holdsTool(TypeAxe) {
		damage *= 0.7
	}
	w.harm(damage, DeathSharks)
	w.react(ReactionSharks)
	return true
}

// sharksInSight reports the water of the sharks the agent sees from where he stands: the wreck is the
// middle of it, and the fins show themselves when he comes to the water around it.
func (w *World) sharksInSight() (Point, bool) {
	if w.wreck == (Point{}) {
		return Point{}, false
	}
	if abs(w.Agent.X-w.wreck.X) > SharkRange || abs(w.Agent.Y-w.wreck.Y) > SharkRange {
		return Point{}, false
	}
	w.sharksSeen = true
	return w.wreck, true
}

// wreckBeach returns the beach that lies closest to the wreck and that the agent can walk to over
// the land: his first stop at the water of the sharks.
func (w *World) wreckBeach() (Point, bool) {
	if w.wreck == (Point{}) {
		return Point{}, false
	}
	best, bestD := Point{}, -1
	for p := range w.dryShore() {
		d := abs(p.X-w.wreck.X) + abs(p.Y-w.wreck.Y)
		if bestD < 0 || d < bestD {
			best, bestD = p, d
		}
	}
	if bestD < 0 {
		return Point{}, false
	}
	return best, true
}

// dryShore returns the tiles of sand that the agent can walk to from where he stands without
// swimming.
func (w *World) dryShore() map[Point]bool {
	land := map[Point]bool{}
	queue := []Point{w.agentPoint()}
	for len(queue) > 0 {
		p := queue[0]
		queue = queue[1:]
		if land[p] {
			continue
		}
		land[p] = true
		for _, n := range neighbours(p) {
			if !w.InBounds(n.X, n.Y) || land[n] {
				continue
			}
			if t := w.At(n.X, n.Y); t == DeepWater || t == ShallowWater {
				continue
			}
			queue = append(queue, n)
		}
	}
	shore := map[Point]bool{}
	for p := range land {
		if w.At(p.X, p.Y) == Sand {
			shore[p] = true
		}
	}
	return shore
}
