package robinson

import "fmt"

// Fire is one burning tile and the minutes it still burns.
type Fire struct {
	X       int `json:"x"`
	Y       int `json:"y"`
	Minutes int `json:"minutes"`
}

// What the fire does.
const (
	FireTileMinutes = 30 // how long a burning tile burns
	FireSpreadBase  = 10 // percent chance to ignite a neighbour in one chunk of time
	FireSpreadWind  = 8  // percent more per wind level
	// CampfireSparkWind is the wind a campfire needs to set grass or jungle next to it alight: in
	// calm air and in a light breeze it stays harmless, however long it burns.
	CampfireSparkWind = 2
	FireRainFactor    = 6  // rain burns the tile fires down this much faster
	FireRainMinutes   = 30 // minutes of rain that put a campfire out; the fuel stays
	BurnHealth        = 10 // health the agent loses in a chunk of time on a burning tile
	LightningChance   = 4  // percent chance of a lightning strike in a chunk of storm

	ExtinguishMinutes      = 15 // minutes to beat out a fire without a palm frond
	ExtinguishFrondMinutes = 5  // minutes to beat out a fire with a palm frond

	fireSeed      = 0x46495245
	lightningSeed = 0x4C494748
)

// flammable returns how readily a tile burns: 0 never, 1 weakly, 2 readily. Rock, cliffs, water
// and the spring do not burn.
func flammable(t Terrain) int {
	switch t {
	case Grass, Jungle:
		return 2
	case Sand:
		return 1
	default:
		return 0
	}
}

// burning reports whether the tile burns.
func (w *World) burning(x, y int) bool {
	for _, f := range w.Fires {
		if f.X == x && f.Y == y {
			return true
		}
	}
	return false
}

// oncePerChunk reports whether the named roll has not been made yet in the chunk of ten minutes the
// clock is in, and marks it. The rolls of the fire and the lightning belong to a chunk of time, not
// to a step: an agent that takes many short steps must not roll the same chunk again and again.
func (w *World) oncePerChunk(key string) bool {
	chunk := w.Clock.absolute() / advanceChunkMinutes
	if w.rolled == nil || w.rollChunk != chunk {
		w.rollChunk = chunk
		w.rolled = make(map[string]bool, 8)
	}
	if w.rolled[key] {
		return false
	}
	w.rolled[key] = true
	return true
}

// ignite sets a tile alight and reports whether it caught fire. What stands on the tile burns.
// Dug holes act as firebreaks and do not catch fire.
func (w *World) ignite(x, y int) bool {
	if !w.InBounds(x, y) || flammable(w.At(x, y)) == 0 || w.burning(x, y) || w.dug[w.idx(x, y)] {
		return false
	}
	w.Fires = append(w.Fires, Fire{X: x, Y: y, Minutes: FireTileMinutes})
	w.destroyOn(x, y)
	return true
}

// cairnNear reports whether a stone cairn stands within one tile to contain sparks and shield from rain.
func (w *World) cairnNear(x, y int) bool {
	for _, s := range w.Structures {
		if !s.Removed && s.Kind == StructureCairn && abs(s.X-x) <= 1 && abs(s.Y-y) <= 1 {
			return true
		}
	}
	return false
}

// putOut ends the fire on a tile.
func (w *World) putOut(x, y int) {
	for i, f := range w.Fires {
		if f.X == x && f.Y == y {
			w.Fires = append(w.Fires[:i], w.Fires[i+1:]...)
			return
		}
	}
}

// destroyOn burns what stands on a tile: the objects, a palm and a shelter, a wood pile, a rain
// catcher or a hut. A campfire and a cairn of stones stay.
func (w *World) destroyOn(x, y int) {
	for _, o := range w.Objects {
		if o.Removed || o.Carried || o.X != x || o.Y != y {
			continue
		}
		w.removeObject(o)
		w.env.remove(o)
	}
	for i, p := range w.Palms {
		if p.X == x && p.Y == y {
			w.Palms = append(w.Palms[:i], w.Palms[i+1:]...)
			w.env.touchPalms()
			break
		}
	}
	for _, s := range w.Structures {
		if s.Removed || s.X != x || s.Y != y {
			continue
		}
		switch s.Kind {
		case StructureShelter, StructureWoodPile, StructureRainCatcher, StructureHut,
			StructureFishTrap, StructureStill, StructureGarden, StructureHammock:
			w.removeStructure(s)
			w.env.removeStructure(s)
			w.react(ReactionDestroyed)
		}
	}
}

// burnTiles lets every burning tile run for a number of minutes: it burns down, hurts the agent
// who stands in it and tries to ignite its neighbours. The fires that burn out are dropped.
func (w *World) burnTiles(minutes int) {
	if len(w.Fires) == 0 {
		return
	}
	weather := w.Weather()
	rain := isWetWeather(weather.Kind)
	burn := FireRainFactor
	if !rain {
		burn = 1
	}
	// The tiles that burn now; the ones they ignite burn from the next chunk on.
	current := append([]Fire(nil), w.Fires...)
	for i := range w.Fires {
		w.Fires[i].Minutes -= minutes * burn
	}
	for _, f := range current {
		if w.Agent.X == f.X && w.Agent.Y == f.Y {
			w.harm(BurnHealth, DeathFire)
			w.react(ReactionBurned)
		}
		if !rain && w.igniteAround(f.X, f.Y, weather.Wind, 1) {
			w.react(ReactionFireSpread)
		}
	}
	kept := w.Fires[:0]
	for _, f := range w.Fires {
		if f.Minutes > 0 {
			kept = append(kept, f)
		}
	}
	w.Fires = kept
}

// burnHutsNear burns down the wooden huts that stand too close to a fire that was just lit. Only a
// strong wind carries the flame from the fire to the hut, unless a cairn shields the fire.
func (w *World) burnHutsNear(x, y int) {
	if w.Weather().Wind < HutBurnWind || w.cairnNear(x, y) {
		return
	}
	for _, s := range w.Structures {
		if s.Removed || s.Kind != StructureHut {
			continue
		}
		if abs(s.X-x) > HutFireRange || abs(s.Y-y) > HutFireRange {
			continue
		}
		w.removeStructure(s)
		w.env.removeStructure(s)
		w.react(ReactionDestroyed)
	}
}

// igniteAround tries to set the four neighbours of a tile alight and reports whether one caught
// fire. least is how readily a tile must burn to be set alight at all: a campfire only sets grass
// and jungle alight, a burning tile also sand, which burns weakly. Every neighbour is rolled once
// per chunk of ten minutes, however many steps fall into it.
func (w *World) igniteAround(x, y, wind, least int) bool {
	chunk := w.Clock.absolute() / advanceChunkMinutes
	chance := FireSpreadBase + FireSpreadWind*wind
	switch w.Weather().Kind {
	case WeatherFog:
		chance /= 2
	case WeatherHeatwave:
		chance += 10
	}
	lit := false
	for i, n := range neighbours(Point{X: x, Y: y}) {
		how := flammable(w.At(n.X, n.Y))
		if how < least || w.burning(n.X, n.Y) {
			continue
		}
		if !w.oncePerChunk(fmt.Sprintf("spread:%d:%d:%d", w.idx(x, y), i, least)) {
			continue
		}
		own := chance
		if how == 1 {
			own /= 2
		}
		if int(lattice(w.DerivedSeed^fireSeed, w.idx(n.X, n.Y)*4+i, chunk)*100) >= own {
			continue
		}
		if w.ignite(n.X, n.Y) {
			lit = true
		}
	}
	return lit
}

// campfireSparks lets every burning campfire set the grass and the jungle next to it alight. The
// wind has to blow with CampfireSparkWind or more: in calm air and in a light breeze a campfire
// stays harmless, however long it burns.
func (w *World) campfireSparks() {
	weather := w.Weather()
	if isWetWeather(weather.Kind) || weather.Wind < CampfireSparkWind {
		return
	}
	for _, s := range w.Structures {
		if s.Removed || s.Kind != StructureCampfire || !s.Burning || w.cairnNear(s.X, s.Y) {
			continue
		}
		if w.igniteAround(s.X, s.Y, weather.Wind, 2) {
			w.react(ReactionFireSpread)
		}
	}
}

// douseCampfires lets the rain put burning campfires out. A stone cairn next to the fire shields
// it twice as long. The fuel stays, so that the fire can be lit again.
func (w *World) douseCampfires(minutes int) {
	wet := isWetWeather(w.Weather().Kind)
	for _, s := range w.Structures {
		if s.Removed || s.Kind != StructureCampfire {
			continue
		}
		if !wet || !s.Burning {
			s.Rain = 0
			continue
		}
		s.Rain += minutes
		limit := FireRainMinutes
		if w.cairnNear(s.X, s.Y) {
			limit *= 2
		}
		if s.Rain < limit {
			continue
		}
		s.Rain = 0
		s.Burning = false
		w.env.touchStructure(s)
		w.react(ReactionFireOut)
	}
}

// fillRainCatchers lets the rain (and morning fog dew, slowly) run into the rain catchers the agent built.
func (w *World) fillRainCatchers(minutes int) {
	kind := w.Weather().Kind
	add := 0
	switch {
	case isWetWeather(kind):
		add = minutes
	case kind == WeatherFog:
		add = max(1, minutes/5)
	default:
		return
	}
	for _, s := range w.Structures {
		if s.Removed || s.Kind != StructureRainCatcher || s.Water >= RainCatcherMinutes {
			continue
		}
		s.Water += add
		if s.Water > RainCatcherMinutes {
			s.Water = RainCatcherMinutes
		}
		w.env.touchStructure(s)
	}
}

// strikeLightning lets a storm set a tile alight now and then. The storm is rolled once per chunk
// of ten minutes.
func (w *World) strikeLightning() {
	if w.Weather().Kind != WeatherStorm {
		return
	}
	chunk := w.Clock.absolute() / advanceChunkMinutes
	if !w.oncePerChunk("lightning") {
		return
	}
	if int(lattice(w.DerivedSeed^lightningSeed, chunk, 0)*100) >= LightningChance {
		return
	}
	for try := 0; try < 8; try++ {
		x := int(lattice(w.DerivedSeed^lightningSeed, chunk, 1+try*2) * float64(Width))
		y := int(lattice(w.DerivedSeed^lightningSeed, chunk, 2+try*2) * float64(Height))
		if w.ignite(x, y) {
			w.react(ReactionLightning)
			return
		}
	}
}

// extinguish beats out the fire on a tile within reach. A palm frond in the hand or within reach
// makes it three times as fast.
func extinguish(w *World, call Call, cs *changes) Result {
	p, ok := call.Args.point()
	if !ok {
		return fail(ErrBadArgs)
	}
	if !w.inReach(p.X, p.Y) {
		return fail(ErrTooFar)
	}
	if !w.burning(p.X, p.Y) {
		return fail(ErrNotBurning)
	}
	minutes := ExtinguishMinutes
	if len(w.materials(func(typ string) bool { return typ == TypePalmFrond })) > 0 {
		minutes = ExtinguishFrondMinutes
	}
	w.putOut(p.X, p.Y)
	w.advance(minutes, false)
	facts := []Fact{at(Fact{Kind: FactExtinguished}, p)}
	return okResult(minutes, facts, []Effect{{Kind: FXExtinguish, To: &p}})
}
