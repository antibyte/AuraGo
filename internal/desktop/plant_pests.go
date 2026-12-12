package desktop

import "time"

// PlantPests describes one infestation. Only biological hours are persisted.
// Positions and gait are presentation details, independent of the care clock.
type PlantPests struct {
	Seed  uint32 `json:"seed"`
	Count int    `json:"count"`
	Spots int64  `json:"spots"` // 0..6, also used during recovery
}

func (p *PlantState) checkInfestation() {
	if p.InfestedHour != 0 && p.SprayedHour == 0 {
		return
	}
	// Each planting and each treatment gets one stable random interval. GETs
	// never roll the dice again. Old saves and bare stems get another window
	// every two days, rather than all older plants breaking out on upgrade.
	roll := plantRandom(p.Seed, 51001+p.SprayedHour)
	wait := 6 + int64(roll%43)
	if p.SprayedHour != 0 {
		wait = 48 + int64(roll%73)
	}
	if elapsed := p.AgeHours - p.SprayedHour - wait; elapsed < 0 || elapsed%48 != 0 {
		return
	}
	for _, branch := range p.Branches {
		if len(branch.Nodes) > 1 {
			p.InfestedHour, p.SprayedHour = p.AgeHours, 0
			return
		}
	}
}

func (p *PlantState) pestSnapshot(now time.Time, next *time.Time) *PlantPests {
	if p.Dead || p.InfestedHour == 0 {
		return nil
	}
	const maxSpots = 6
	pests := &PlantPests{Seed: plantRandom(p.Seed, 71001+p.InfestedHour)}
	if p.SprayedHour != 0 {
		pests.Spots = min(maxSpots, p.SprayedHour-p.InfestedHour) - (p.AgeHours - p.SprayedHour)
		if pests.Spots <= 0 {
			return nil
		}
		return pests
	}
	pests.Spots = min(maxSpots, p.AgeHours-p.InfestedHour)
	pests.Count = 96
	if p.AgeHours == p.InfestedHour {
		// First hour only. Preserve fractional hours through vacation and
		// schedule the next hatch without persisting or polling each minute.
		if p.VacationAt != nil {
			now = *p.VacationAt
		}
		const interval = 10 * time.Minute
		step := min(5, max(0, int(now.Sub(p.LastSimulated)/interval)))
		pests.Count = 3 << step
		if step < 5 && p.VacationAt == nil {
			*next = p.LastSimulated.Add(time.Duration(step+1) * interval)
		}
	}
	return pests
}
