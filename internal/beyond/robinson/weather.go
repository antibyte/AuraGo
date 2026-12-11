package robinson

import "math"

// Kinds of weather.
const (
	WeatherClear    = "clear"
	WeatherCloudy   = "cloudy"
	WeatherFog      = "fog"
	WeatherRain     = "rain"
	WeatherStorm    = "storm"
	WeatherHeatwave = "heatwave"
)

// WeatherKinds lists the kinds of weather from the calmest to the roughest.
var WeatherKinds = []string{WeatherClear, WeatherCloudy, WeatherFog, WeatherRain, WeatherStorm, WeatherHeatwave}

// Tidal states of the island coast.
const (
	TideLow  = "low"
	TideMid  = "mid"
	TideHigh = "high"
)

// TideKinds lists the three states of the tidal cycle.
var TideKinds = []string{TideLow, TideMid, TideHigh}

// TidePeriodMinutes is the length of one full tidal cycle (12 hours).
const (
	TidePeriodMinutes = 12 * 60
	tideSeed          = 0x54494445
)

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

// Weather is the weather of the island during one slot: what it is, how hard the wind blows,
// when the next slot begins, and the forecast for the upcoming slot.
type Weather struct {
	Kind     string `json:"kind"`
	Wind     int    `json:"wind"`                // 0 calm, 1 light, 2 strong, 3 stormy
	Until    int    `json:"until"`               // minutes since midnight when the next slot begins
	NextKind string `json:"next_kind,omitempty"` // forecasted kind of the next slot
	NextWind int    `json:"next_wind,omitempty"` // forecasted wind of the next slot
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

// Tide returns the current tidal state of the island's coast (low, mid or high).
// It follows a deterministic 12-hour sine cycle with an island-specific phase offset.
func (w *World) Tide() string { return w.tideAt(w.Clock) }

func (w *World) tideAt(clock Clock) string {
	offset := 0.0
	if w.DerivedSeed != 0 {
		offset = lattice(w.DerivedSeed^tideSeed, 0, 0) * 2 * math.Pi
	}
	v := math.Sin(2*math.Pi*float64(clock.absolute()-StartHour*60)/float64(TidePeriodMinutes) + offset)
	switch {
	case v < -0.5:
		return TideLow
	case v > 0.5:
		return TideHigh
	default:
		return TideMid
	}
}

// Weather returns the weather of the slot the clock is in. It is a pure function of the island's
// seed and the slot, so the same island always has the same weather at the same time.
func (w *World) Weather() Weather { return w.weatherAt(w.Clock.slot()) }

func (w *World) weatherSlot(slot int) (string, int) {
	if slot < calmSlots {
		return WeatherClear, 0
	}
	// Two smooth/deterministic channels plus time-of-day slot so fog favors night/dawn and
	// heatwaves favor midday/afternoon while drifting naturally across slots.
	v := valueNoise(w.DerivedSeed^0x5745415448455201, float64(slot)/2, 0)
	m := lattice(w.DerivedSeed^0x6D6F697374757265, slot, 3)
	gust := int(lattice(w.DerivedSeed^0x77696E645F3031, slot, 7) * 4) // 0 to 3
	tod := slot % 8
	switch {
	case tod <= 2 && v < 0.65 && m < 0.52:
		return WeatherFog, 0
	case tod >= 3 && tod <= 5 && v < 0.46 && m > 0.32:
		return WeatherHeatwave, min(gust, 1)
	case v < cloudyAt:
		return WeatherClear, min(gust, 1)
	case v < rainAt:
		return WeatherCloudy, min(gust, 2)
	case v < stormAt:
		return WeatherRain, 1 + gust%2
	default:
		return WeatherStorm, 2 + gust%2
	}
}

func (w *World) weatherAt(slot int) Weather {
	if slot < 0 {
		slot = 0
	}
	until := ((slot + 1) * WeatherSlotMinutes) % (24 * 60)
	kind, wind := w.weatherSlot(slot)
	nextKind, nextWind := w.weatherSlot(slot + 1)
	return Weather{
		Kind:     kind,
		Wind:     wind,
		Until:    until,
		NextKind: nextKind,
		NextWind: nextWind,
	}
}

// isWetWeather reports whether the weather soaks the agent.
func isWetWeather(kind string) bool { return kind == WeatherRain || kind == WeatherStorm }
