package robinson

import "sort"

const (
	ecoSeed = 0x45434F5359535445
)

// initialFreshness returns the starting freshness (100) for perishable foods, 0 for durable items.
func initialFreshness(typ string) int {
	if shelfLifeMinutes(typ) > 0 {
		return 100
	}
	return 0
}

// shelfLifeMinutes returns how many minutes a perishable food stays fresh at mild temperatures.
func shelfLifeMinutes(typ string) int {
	switch typ {
	case TypeFish, TypeCrab:
		return 18 * 60
	case TypeCoconutOpen:
		return 24 * 60
	case TypeRation:
		return 7 * 24 * 60
	case TypeBerries, TypeMushroom, TypeStew:
		return 36 * 60
	case TypeFishCooked, TypeCrabCooked:
		return 45 * 60
	case TypeRoot:
		return 72 * 60
	default:
		return 0
	}
}

// updateEcosystem advances wildlife movement, food spoilage, torch fuel, palm regrowth,
// storm flotsam, seasonal regrowth, shelter storm wear and dug-hole rainwater accumulation.
func (w *World) updateEcosystem(minutes int) {
	w.updateTorches(minutes)
	w.updateSpoilage(minutes)
	w.updateCrabs(minutes)
	w.updatePalmRegrowth(minutes)
	w.updateStormFlotsam(minutes)
	w.updateRegrowth(minutes)
	w.updateShelterWear(minutes)
	w.updateDugHoleWater(minutes)
	w.updateCamp(minutes)
}

func (w *World) updateTorches(minutes int) {
	wx := w.Weather().Kind
	sheltered := w.sheltered()
	for _, o := range w.Objects {
		if o.Removed || o.Type != TypeTorch || !o.Lit {
			continue
		}
		o.Fuel -= minutes
		extinguishedByStorm := wx == WeatherStorm && (o.Carried && !sheltered || !o.Carried && !w.shelteredAt(o.X, o.Y))
		if o.Fuel <= 0 || extinguishedByStorm {
			if o.Fuel < 0 {
				o.Fuel = 0
			}
			o.Lit = false
			w.env.touch(o)
			if o.Carried || w.inReach(o.X, o.Y) {
				w.react(ReactionTorchOut)
			}
		} else {
			w.env.touch(o)
		}
	}
}

func (w *World) shelteredAt(x, y int) bool {
	for _, s := range w.Structures {
		if s.Removed {
			continue
		}
		if s.Kind != StructureShelter && s.Kind != StructureHut {
			continue
		}
		if abs(s.X-x) <= 1 && abs(s.Y-y) <= 1 {
			return true
		}
	}
	return false
}

func (w *World) updateSpoilage(minutes int) {
	if minutes <= 0 {
		return
	}
	temp := airTemperature(w.DerivedSeed, w.Clock)
	factor := 1.0
	if temp >= 32 {
		factor = 2.0
	} else if temp <= 15 {
		factor = 0.5
	}
	for _, o := range w.Objects {
		if o.Removed || o.Spoiled || o.Freshness <= 0 {
			continue
		}
		life := shelfLifeMinutes(o.Type)
		if life <= 0 {
			continue
		}
		o.spoilAcc += (100.0 / float64(life)) * factor * float64(minutes)
		if o.spoilAcc < 1.0 {
			continue
		}
		drop := int(o.spoilAcc)
		o.spoilAcc -= float64(drop)
		o.Freshness -= drop
		if o.Freshness <= 0 {
			o.Freshness = 0
			o.Spoiled = true
			w.env.touch(o)
			if o.Carried || w.inReach(o.X, o.Y) {
				w.react(ReactionSpoiled)
			}
		} else {
			w.env.touch(o)
		}
	}
}

func (w *World) updateCrabs(minutes int) {
	// Stunned uncarried crabs wake up after CrabStunMinutes.
	for _, o := range w.Objects {
		if o.Removed || o.Type != TypeCrab || o.Carried || !o.Stunned {
			continue
		}
		o.StunLeft -= minutes
		if o.StunLeft <= 0 {
			o.Stunned = false
			o.StunLeft = 0
			w.env.touch(o)
		}
	}
	// Live crabs scuttle once per 30-minute boundary crossed.
	before := w.Clock.absolute()
	after := before + minutes
	block := after / 30
	if before/30 == block {
		return
	}
	phase := w.Clock.DayPhase()
	lowTide := w.Tide() == TideLow
	preferSand := lowTide || phase == PhaseDawn || phase == PhaseDusk || phase == PhaseNight
	for _, o := range w.Objects {
		if o.Removed || o.Type != TypeCrab || o.Carried || o.Stack != 0 || o.Stunned || w.hasOnTop(o.ID) {
			continue
		}
		if o.X == w.Agent.X && o.Y == w.Agent.Y {
			continue
		}
		var sandOpts, waterOpts []Point
		for _, n := range neighbours(Point{X: o.X, Y: o.Y}) {
			if !w.InBounds(n.X, n.Y) || (n.X == w.Agent.X && n.Y == w.Agent.Y) || w.burning(n.X, n.Y) {
				continue
			}
			t := w.At(n.X, n.Y)
			if t == Sand {
				sandOpts = append(sandOpts, n)
			} else if t == ShallowWater {
				waterOpts = append(waterOpts, n)
			}
		}
		var pool []Point
		if preferSand && len(sandOpts) > 0 {
			pool = sandOpts
		} else if !preferSand && len(waterOpts) > 0 {
			pool = waterOpts
		} else {
			pool = append(sandOpts, waterOpts...)
		}
		if len(pool) == 0 {
			continue
		}
		pick := pool[int(lattice(w.DerivedSeed^ecoSeed, o.ID, block)*float64(len(pool)))]
		o.X, o.Y = pick.X, pick.Y
		w.env.touch(o)
	}
}

// scatterCrabsAt pushes live unstunned crabs away from tile p when the agent steps or throws nearby.
func (w *World) scatterCrabsAt(p Point) bool {
	fled := false
	for _, o := range w.Objects {
		if o.Removed || o.Type != TypeCrab || o.Carried || o.Stack != 0 || o.Stunned || w.hasOnTop(o.ID) {
			continue
		}
		if o.X != p.X || o.Y != p.Y {
			continue
		}
		for _, n := range neighbours(p) {
			if !w.InBounds(n.X, n.Y) || (n.X == w.Agent.X && n.Y == w.Agent.Y) || w.burning(n.X, n.Y) {
				continue
			}
			if t := w.At(n.X, n.Y); t == Sand || t == ShallowWater {
				o.X, o.Y = n.X, n.Y
				w.env.touch(o)
				fled = true
				break
			}
		}
	}
	if fled {
		w.react(ReactionCrabFled)
	}
	return fled
}

func (w *World) palmCoconuts(p Point) int {
	if w.palmStock == nil {
		return PalmMaxCoconuts
	}
	n, ok := w.palmStock[w.idx(p.X, p.Y)]
	if !ok {
		return PalmMaxCoconuts
	}
	return n
}

func (w *World) takePalmCoconut(p Point) bool {
	n := w.palmCoconuts(p)
	if n <= 0 {
		return false
	}
	if w.palmStock == nil {
		w.palmStock = make(map[int]int)
	}
	w.palmStock[w.idx(p.X, p.Y)] = n - 1
	return true
}

func (w *World) updatePalmRegrowth(minutes int) {
	before := w.Clock.absolute()
	dayBlock := (before + minutes) / (24 * 60)
	if before/(24*60) == dayBlock {
		return
	}
	if w.palmStock == nil {
		return
	}
	for _, p := range w.Palms {
		idx := w.idx(p.X, p.Y)
		if n, ok := w.palmStock[idx]; ok && n < PalmMaxCoconuts {
			w.palmStock[idx] = n + 1
		}
	}
}

func (w *World) countLiveType(typ string) int {
	n := 0
	for _, o := range w.Objects {
		if !o.Removed && o.Type == typ {
			n++
		}
	}
	return n
}

func (w *World) coastalSandTiles() []Point {
	var out []Point
	for y := 1; y < Height-1; y++ {
		for x := 1; x < Width-1; x++ {
			if w.At(x, y) != Sand || (x == w.Agent.X && y == w.Agent.Y) || w.burning(x, y) {
				continue
			}
			for _, n := range neighbours(Point{X: x, Y: y}) {
				if w.At(n.X, n.Y) == ShallowWater {
					out = append(out, Point{X: x, Y: y})
					break
				}
			}
		}
	}
	return out
}

func (w *World) updateStormFlotsam(minutes int) {
	if w.Weather().Kind != WeatherStorm {
		return
	}
	before := w.Clock.absolute()
	slot := (before + minutes) / WeatherSlotMinutes
	if before/WeatherSlotMinutes == slot {
		return
	}
	coast := w.coastalSandTiles()
	if len(coast) == 0 {
		return
	}
	types := []string{TypeDriftwood, TypeShell, TypeFish}
	caps := map[string]int{TypeDriftwood: 12, TypeShell: 10, TypeFish: 8}
	spawned := false
	for i := 0; i < 2; i++ {
		typ := types[int(lattice(w.DerivedSeed^ecoSeed, slot, 10+i)*float64(len(types)))]
		if w.countLiveType(typ) >= caps[typ] {
			continue
		}
		p := coast[int(lattice(w.DerivedSeed^ecoSeed, slot, 20+i)*float64(len(coast)))]
		o := w.addObject(typ, p.X, p.Y)
		w.env.touch(o)
		spawned = true
	}
	if spawned {
		w.react(ReactionFlotsam)
	}
}

func (w *World) updateRegrowth(minutes int) {
	before := w.Clock.absolute()
	block := (before + minutes) / (12 * 60)
	if before/(12*60) == block {
		return
	}
	wx := w.Weather()
	// Mushrooms & berries after cloudy/wet weather.
	if (wx.Kind == WeatherCloudy || isWetWeather(wx.Kind) || wx.Kind == WeatherFog) && w.countLiveType(TypeMushroom) < 5 {
		if p, ok := w.pickTerrainTile(block, 1, Jungle); ok {
			o := w.addObject(TypeMushroom, p.X, p.Y)
			w.env.touch(o)
		}
	}
	if w.countLiveType(TypeBerries) < 6 {
		if p, ok := w.pickTerrainTile(block, 2, Grass, Jungle); ok {
			o := w.addObject(TypeBerries, p.X, p.Y)
			w.env.touch(o)
		}
	}
	// Windblown sticks and palm fronds when wind >= 2.
	if wx.Wind >= 2 {
		if w.countLiveType(TypeStick) < 14 {
			if p, ok := w.pickTerrainTile(block, 3, Jungle, Grass); ok {
				o := w.addObject(TypeStick, p.X, p.Y)
				w.env.touch(o)
			}
		}
		if w.countLiveType(TypePalmFrond) < 10 && len(w.Palms) > 0 {
			palm := w.Palms[int(lattice(w.DerivedSeed^ecoSeed, block, 4)*float64(len(w.Palms)))]
			if spot, ok := w.freeTileNear(palm, TypePalmFrond); ok {
				o := w.addObject(TypePalmFrond, spot.X, spot.Y)
				w.env.touch(o)
			}
		}
	}
	if w.countLiveType(TypeFish) < 4 {
		if p, ok := w.pickTerrainTile(block, 5, ShallowWater); ok && !w.sharkWater(p.X, p.Y) {
			o := w.addObject(TypeFish, p.X, p.Y)
			w.env.touch(o)
		}
	}
}

func (w *World) pickTerrainTile(block, salt int, terrains ...Terrain) (Point, bool) {
	var candidates []Point
	for y := 1; y < Height-1; y++ {
		for x := 1; x < Width-1; x++ {
			if x == w.Agent.X && y == w.Agent.Y || w.burning(x, y) {
				continue
			}
			t := w.At(x, y)
			for _, want := range terrains {
				if t == want {
					candidates = append(candidates, Point{X: x, Y: y})
					break
				}
			}
		}
	}
	if len(candidates) == 0 {
		return Point{}, false
	}
	return candidates[int(lattice(w.DerivedSeed^ecoSeed, block, salt)*float64(len(candidates)))], true
}

func (w *World) updateShelterWear(minutes int) {
	wx := w.Weather()
	if wx.Kind != WeatherStorm || wx.Wind < 3 || minutes <= 0 {
		return
	}
	for _, s := range w.Structures {
		if s.Removed || s.Kind != StructureShelter || s.Reinforced {
			continue
		}
		// Jungle canopy breaks the storm wind around a lean-to.
		if w.At(s.X, s.Y) == Jungle {
			continue
		}
		if s.Durability <= 0 {
			s.Durability = 100
		}
		s.Durability -= minutes
		if s.Durability <= 0 {
			w.removeStructure(s)
			w.env.removeStructure(s)
			stick := w.addObject(TypeStick, s.X, s.Y)
			frond := w.addObject(TypePalmFrond, s.X, s.Y)
			w.env.touch(stick)
			w.env.touch(frond)
			w.react(ReactionShelterCollapsed)
		} else {
			w.env.touchStructure(s)
			w.react(ReactionShelterDamaged)
		}
	}
}

func (w *World) updateDugHoleWater(minutes int) {
	if len(w.dug) == 0 || minutes <= 0 {
		return
	}
	wx := w.Weather().Kind
	phase := w.Clock.DayPhase()
	wet := isWetWeather(wx)
	evap := (wx == WeatherClear || wx == WeatherHeatwave) && phase == PhaseMidday
	if !wet && !evap {
		return
	}
	if w.holeWater == nil {
		w.holeWater = make(map[int]int)
	}
	for idx, dug := range w.dug {
		if !dug {
			continue
		}
		x, y := idx%Width, idx/Width
		t := w.At(x, y)
		if t != Sand && t != Grass && t != Jungle {
			continue
		}
		cur := w.holeWater[idx]
		if wet {
			cur += minutes
			if cur > DugWaterMinutes {
				cur = DugWaterMinutes
			}
			w.holeWater[idx] = cur
		} else if evap && cur > 0 {
			cur -= max(1, minutes/2)
			if cur < 0 {
				cur = 0
			}
			w.holeWater[idx] = cur
		}
	}
}

// waterHolePoints returns sorted coordinates of dug holes holding enough rainwater to drink or fill a shell.
func (w *World) waterHolePoints() []Point {
	if len(w.holeWater) == 0 {
		return nil
	}
	var out []Point
	for idx, mins := range w.holeWater {
		if mins >= DugWaterMinutes && w.dug[idx] {
			out = append(out, Point{X: idx % Width, Y: idx / Width})
		}
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Y != out[j].Y {
			return out[i].Y < out[j].Y
		}
		return out[i].X < out[j].X
	})
	return out
}
