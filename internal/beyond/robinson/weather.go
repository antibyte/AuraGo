package robinson

// Kinds of weather.
const (
	WeatherClear  = "clear"
	WeatherCloudy = "cloudy"
	WeatherRain   = "rain"
	WeatherStorm  = "storm"
)

// WeatherKinds lists the kinds of weather from the calmest to the roughest.
var WeatherKinds = []string{WeatherClear, WeatherCloudy, WeatherRain, WeatherStorm}

// WeatherSlotMinutes is how long the weather stays the same: three hours.
const WeatherSlotMinutes = 3 * 60

// calmSlots are the slots at the start of a run that are always clear, so that every run begins in fair weather.
const calmSlots = 3

// Where the weather noise changes from one kind to the next.
const (
	cloudyAt = 0.42
	rainAt   = 0.62
	stormAt  = 0.84
)

// Weather is the weather of the island during one slot: what it is, how hard the wind blows and
// when the next slot begins.
type Weather struct {
	Kind  string `json:"kind"`
	Wind  int    `json:"wind"`  // 0 calm, 1 light, 2 strong, 3 stormy
	Until int    `json:"until"` // minutes since midnight when the next slot begins
}

// absolute is the number of minutes since day 1, 00:00.
func (c Clock) absolute() int {
	if c.Day < 1 {
		return c.Minutes
	}
	return (c.Day-1)*24*60 + c.Minutes
}

// slot is the index of the weather slot the clock is in.
func (c Clock) slot() int { return c.absolute() / WeatherSlotMinutes }

// Weather returns the weather of the slot the clock is in. It is a pure function of the island's
// seed and the slot, so the same island always has the same weather at the same time.
func (w *World) Weather() Weather { return w.weatherAt(w.Clock.slot()) }

func (w *World) weatherAt(slot int) Weather {
	if slot < 0 {
		slot = 0
	}
	until := ((slot + 1) * WeatherSlotMinutes) % (24 * 60)
	if slot < calmSlots {
		return Weather{Kind: WeatherClear, Until: until}
	}
	// The noise moves half a lattice step per slot: the weather drifts instead of jumping.
	v := valueNoise(w.DerivedSeed^0x5745415448455201, float64(slot)/2, 0)
	gust := int(lattice(w.DerivedSeed^0x77696E645F3031, slot, 7) * 4) // 0 to 3
	switch {
	case v < cloudyAt:
		return Weather{Kind: WeatherClear, Wind: min(gust, 1), Until: until}
	case v < rainAt:
		return Weather{Kind: WeatherCloudy, Wind: min(gust, 2), Until: until}
	case v < stormAt:
		return Weather{Kind: WeatherRain, Wind: 1 + gust%2, Until: until}
	default:
		return Weather{Kind: WeatherStorm, Wind: 2 + gust%2, Until: until}
	}
}

// isWetWeather reports whether the weather soaks the agent.
func isWetWeather(kind string) bool { return kind == WeatherRain || kind == WeatherStorm }
