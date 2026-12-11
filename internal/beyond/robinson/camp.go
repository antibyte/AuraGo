package robinson

// A station stores one harvest. Integrate over game minutes so splitting a wait
// at a tide, weather or daylight boundary cannot change its yield.
func (w *World) updateCamp(minutes int) {
	for _, s := range w.Structures {
		if s.Removed || s.Goal == 0 || s.Progress >= s.Goal {
			continue
		}
		before := s.Progress
		for i := 0; i < minutes && s.Progress < s.Goal; i++ {
			s.Progress = min(s.Goal, s.Progress+w.productionRate(s.Kind, w.Clock.Advance(i)))
		}
		if s.Progress != before {
			w.env.touchStructure(s)
		}
		if s.Progress == s.Goal {
			w.note(at(Fact{Kind: FactReady, Type: s.Kind, Object: s.ID}, Point{s.X, s.Y}))
		}
	}
}

func (w *World) productionRate(kind string, clock Clock) int {
	if kind == StructureFishTrap {
		switch w.tideAt(clock) {
		case TideHigh:
			return 2
		case TideLow:
			return 0
		default:
			return 1
		}
	}
	weather, _ := w.weatherSlot(clock.slot())
	switch kind {
	case StructureGarden:
		if isWetWeather(weather) {
			return 2
		}
		if weather != WeatherHeatwave {
			return 1
		}
	case StructureStill:
		if clock.Hour() >= 7 && clock.Hour() < 18 {
			switch weather {
			case WeatherHeatwave:
				return 2
			case WeatherClear:
				return 1
			}
		}
	}
	return 0
}

func (w *World) harvest(p Point, cs *changes) string {
	for _, s := range w.Structures {
		if s.Removed || s.X != p.X || s.Y != p.Y || s.Goal == 0 || s.Progress < s.Goal {
			continue
		}
		if s.Kind == StructureFishTrap || s.Kind == StructureGarden {
			s.Progress = 0
			cs.touchStructure(s)
			if s.Kind == StructureFishTrap {
				return TypeFish
			}
			return TypeRoot
		}
	}
	return ""
}

func (w *World) inHammock() bool {
	for _, s := range w.Structures {
		if !s.Removed && s.Kind == StructureHammock && s.X == w.Agent.X && s.Y == w.Agent.Y {
			return true
		}
	}
	return false
}
