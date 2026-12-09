package robinson

import "math"

// The temperature levels the agent feels: -5 is freezing, +5 is burning.
const (
	MinFelt = -5
	MaxFelt = 5
)

// The felt temperature in degrees Celsius at which a level begins.
const (
	coldAt1 = 15.0
	coldAt2 = 12.0
	coldAt3 = 9.0
	coldAt4 = 6.0
	coldAt5 = 3.0
	hotAt1  = 31.0
	hotAt2  = 33.0
	hotAt3  = 35.0
	hotAt4  = 37.0
	hotAt5  = 39.0
)

// What the surroundings add to the temperature of the air, in degrees Celsius.
const (
	comfortTemp             = 22.0 // what a shelter pulls the felt temperature towards
	shelterEffect           = 6.0
	reinforcedShelterEffect = 8.0
	hutShelterEffect        = 10.0
	fireWarmth              = 10.0
	wetChill                = 3.0
	windChill               = 1.0
	cloudChill              = 2.0
	fogChill                = 1.0
	rainChill               = 4.0
	stormChill              = 6.0
	heatwaveHeat            = 5.0
	rumWarmth               = 4.0
)

// The hourly cost of one level of cold (energy, health) and of one level of heat (thirst,
// health). Index 0 is the weakest level, index 4 the strongest.
var coldCost = [...]struct{ energy, health float64 }{
	{-2, 0}, {-3, -2}, {-4, -4}, {-5, -6}, {-6, -9},
}

var hotCost = [...]struct{ thirst, health float64 }{
	{-1, 0}, {-2, 0}, {-4, 0}, {-6, -3}, {-9, -6},
}

// feltLevel is the level of a felt temperature in degrees Celsius: 0 is comfortable, the negative
// levels are cold, the positive ones hot.
func feltLevel(celsius float64) int {
	switch {
	case celsius <= coldAt5:
		return -5
	case celsius <= coldAt4:
		return -4
	case celsius <= coldAt3:
		return -3
	case celsius <= coldAt2:
		return -2
	case celsius <= coldAt1:
		return -1
	case celsius >= hotAt5:
		return 5
	case celsius >= hotAt4:
		return 4
	case celsius >= hotAt3:
		return 3
	case celsius >= hotAt2:
		return 2
	case celsius >= hotAt1:
		return 1
	}
	return 0
}

// nightLow is the temperature of the coldest hour of a night: 8 °C on a mild night, -4 °C on the
// coldest. Every island has its own nights.
func nightLow(seed uint64, day int) float64 {
	return 8 - 12*lattice(seed^0x6E6F74726C6F77, day, 0)
}

// dayHigh is the temperature of the hottest hour of a day: 28 °C on a mild day, 40 °C on the hottest.
func dayHigh(seed uint64, day int) float64 {
	return 28 + 12*lattice(seed^0x64617968696768, day, 0)
}

// airTemperature is the temperature of the air at a clock time: a smooth curve with its highest
// point at 14:00 and its lowest twelve hours later.
func airTemperature(seed uint64, c Clock) float64 {
	low, high := nightLow(seed, c.Day), dayHigh(seed, c.Day)
	hour := float64(c.Minutes) / 60
	return (high+low)/2 + (high-low)/2*math.Cos(2*math.Pi*(hour-14)/24)
}

// toward moves a value towards a target by at most a step.
func toward(v, target, step float64) float64 {
	switch {
	case v < target:
		return min(v+step, target)
	case v > target:
		return max(v-step, target)
	}
	return v
}

// shelterTier returns the best shelter kind within reach and whether a lean-to is reinforced.
func (w *World) shelterTier() (kind string, reinforced bool) {
	for _, s := range w.Structures {
		if s.Removed {
			continue
		}
		if abs(s.X-w.Agent.X) > 1 || abs(s.Y-w.Agent.Y) > 1 {
			continue
		}
		switch s.Kind {
		case StructureHut:
			return StructureHut, true
		case StructureShelter:
			if s.Reinforced {
				kind = StructureShelter
				reinforced = true
			} else if kind == "" {
				kind = StructureShelter
			}
		}
	}
	return kind, reinforced
}

// cairnInReach reports whether a stone cairn stands within one tile to break the wind.
func (w *World) cairnInReach() bool {
	for _, s := range w.Structures {
		if !s.Removed && s.Kind == StructureCairn && w.inReach(s.X, s.Y) {
			return true
		}
	}
	return false
}

// terrainTempDelta returns the biome and palm-shade microclimate offset in degrees Celsius.
func (w *World) terrainTempDelta(weather Weather) float64 {
	sunny := weather.Kind == WeatherClear || weather.Kind == WeatherHeatwave
	daytime := w.Clock.Minutes >= 8*60 && w.Clock.Minutes < 18*60
	middaySun := w.Clock.Minutes >= 10*60 && w.Clock.Minutes < 16*60
	t := w.At(w.Agent.X, w.Agent.Y)
	delta := 0.0
	switch t {
	case Mountain:
		delta -= 4.0
	case Jungle:
		if sunny && daytime {
			delta -= 3.0
		} else if w.Clock.IsNight() {
			delta += 1.0
		}
	case Sand:
		if sunny && middaySun {
			delta += 2.5
		}
	case Rock:
		if sunny && middaySun {
			delta += 1.5
		} else if w.Clock.IsNight() {
			delta -= 1.0
		}
	case ShallowWater:
		delta -= 2.5
	}
	if (t == Sand || t == Grass) && sunny && daytime && w.hasPalm(w.Agent.X, w.Agent.Y) {
		delta -= 2.0
	}
	return delta
}

// effectiveWind returns the wind felt after terrain, cairn windbreaks and shelter protection.
func (w *World) effectiveWind(weather Weather) float64 {
	wind := float64(weather.Wind)
	switch w.At(w.Agent.X, w.Agent.Y) {
	case Mountain:
		wind += 1
	case Jungle:
		wind -= 1
	}
	if w.cairnInReach() {
		wind -= 1
	}
	kind, reinforced := w.shelterTier()
	switch {
	case kind == StructureHut || (kind == StructureShelter && reinforced):
		return 0
	case kind == StructureShelter:
		wind *= 0.5
	}
	if wind < 0 {
		return 0
	}
	return wind
}

// feltTemperature is the temperature the agent feels right now: the air, the weather, the biome
// microclimate and wind, what a shelter and a burning campfire change, wetness and rum.
func (w *World) feltTemperature() float64 {
	t := airTemperature(w.DerivedSeed, w.Clock)
	weather := w.Weather()
	switch weather.Kind {
	case WeatherCloudy:
		t -= cloudChill
	case WeatherFog:
		t -= fogChill
	case WeatherRain:
		t -= rainChill
	case WeatherStorm:
		t -= stormChill
	case WeatherHeatwave:
		t += heatwaveHeat
	}
	t += w.terrainTempDelta(weather)
	t -= windChill * w.effectiveWind(weather)
	if kind, reinforced := w.shelterTier(); kind != "" {
		effect := shelterEffect
		if kind == StructureHut {
			effect = hutShelterEffect
		} else if reinforced {
			effect = reinforcedShelterEffect
		}
		t = toward(t, comfortTemp, effect)
	}
	if w.warm() {
		t += fireWarmth
	}
	if w.torchInReach() {
		t += TorchWarmth
	}
	if w.hasStatus(StatusWet) {
		t -= wetChill
	}
	if w.hasStatus(StatusDrunk) {
		t += rumWarmth
	}
	return t
}

// refreshTemperature stores the temperature the agent feels and its level.
func (w *World) refreshTemperature() {
	t := w.feltTemperature()
	w.Agent.Temp = math.Round(t*10) / 10
	w.Agent.Felt = feltLevel(t)
}
