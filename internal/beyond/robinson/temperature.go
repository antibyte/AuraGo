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
	comfortTemp   = 22.0 // what a shelter pulls the felt temperature towards
	shelterEffect = 6.0
	fireWarmth    = 10.0
	wetChill      = 3.0
	windChill     = 1.0
	cloudChill    = 2.0
	rainChill     = 4.0
	stormChill    = 6.0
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

// feltTemperature is the temperature the agent feels right now: the air, the weather and the
// wind, what a shelter and a burning campfire change, and being wet.
func (w *World) feltTemperature() float64 {
	t := airTemperature(w.DerivedSeed, w.Clock)
	weather := w.Weather()
	switch weather.Kind {
	case WeatherCloudy:
		t -= cloudChill
	case WeatherRain:
		t -= rainChill
	case WeatherStorm:
		t -= stormChill
	}
	t -= windChill * float64(weather.Wind)
	if w.sheltered() {
		t = toward(t, comfortTemp, shelterEffect)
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
	return t
}

// refreshTemperature stores the temperature the agent feels and its level.
func (w *World) refreshTemperature() {
	t := w.feltTemperature()
	w.Agent.Temp = math.Round(t*10) / 10
	w.Agent.Felt = feltLevel(t)
}
