package desktop

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
	"time"
)

func TestLeafyPestClock(t *testing.T) {
	now := time.Date(2026, 9, 9, 12, 0, 0, 0, time.UTC)
	onset := map[int64]bool{}
	for seed := uint32(0); seed < 32; seed++ {
		p := newPlant(seed, now)
		p.Revision = 1
		late := plantSnapshot(&p, now.Add(54*time.Hour))
		hour := late.Plant.InfestedHour
		if hour < 6 || hour > 48 || late.Pests == nil || late.Pests.Spots != 6 || late.Pests.Count != 96 {
			t.Fatalf("unattended infestation: hour %d pests %+v", hour, late.Pests)
		}
		onset[hour] = true
		start := now.Add(time.Duration(hour) * time.Hour)
		if plantSnapshot(&p, start.Add(-time.Nanosecond)).Pests != nil {
			t.Fatal("premature infestation")
		}
		for i, count := range []int{3, 6, 12, 24, 48, 96, 96} {
			at := start.Add(time.Duration(i) * 10 * time.Minute)
			snap := plantSnapshot(&p, at)
			if snap.Pests == nil || snap.Pests.Count != count || snap.Pests.Spots != int64(i/6) || snap.Pests.Seed != late.Pests.Seed {
				t.Fatalf("step %d: %+v", i, snap.Pests)
			}
			if i < 6 && !snap.NextUpdate.Equal(at.Add(10*time.Minute)) {
				t.Fatalf("hatch not scheduled: %v", snap.NextUpdate)
			}
			if p.InfestedHour != 0 || p.AgeHours != 0 {
				t.Fatal("GET mutated the original")
			}
		}
		if plantSnapshot(&p, now.AddDate(2, 0, 0)).Pests != nil {
			t.Fatal("dead plant still has live pests")
		}
	}
	if len(onset) < 2 {
		t.Fatal("different seeds shared one fixed onset")
	}
}

func TestLeafySprayAndVacation(t *testing.T) {
	svc := testService(t)
	ctx := context.Background()
	now := time.Date(2026, 9, 9, 12, 0, 0, 0, time.UTC)
	p := newPlant(123, now)
	p.AgeHours, p.Revision, p.InfestedHour = 8, 1, 8
	raw, _ := json.Marshal(p)
	if _, err := svc.getDB().Exec("INSERT INTO desktop_meta(key,value) VALUES(?,?)", plantStateKey, string(raw)); err != nil {
		t.Fatal(err)
	}
	paused := true
	pause := PlantAction{Action: "vacation", ID: "pause_mites", Revision: 1, Paused: &paused}
	if _, err := svc.ApplyPlantAction(ctx, pause, now.Add(19*time.Minute)); err != nil {
		t.Fatal(err)
	}
	later := now.AddDate(0, 1, 0)
	away, err := svc.Plant(ctx, later)
	if err != nil || away.Pests == nil || away.Pests.Count != 6 || away.Pests.Spots != 0 {
		t.Fatalf("vacation advanced: %+v %v", away.Pests, err)
	}
	spray := PlantAction{Action: "spray", ID: "spray_mites", Revision: 2}
	if _, err = svc.ApplyPlantAction(ctx, spray, later); !errors.Is(err, ErrPlantAction) {
		t.Fatal("sprayed during vacation")
	}
	paused = false
	pause.ID, pause.Revision = "resume_mites", 2
	resumed, err := svc.ApplyPlantAction(ctx, pause, later)
	if err != nil || !resumed.NextUpdate.Equal(later.Add(time.Minute)) {
		t.Fatal("lost partial hatch interval", err)
	}
	at := later.Add(4 * time.Hour)
	if _, err = svc.ApplyPlantAction(ctx, spray, at); !errors.Is(err, ErrPlantConflict) {
		t.Fatal("stale spray accepted")
	}
	spray.Revision = 3
	for range 2 {
		out, err := svc.ApplyPlantAction(ctx, spray, at)
		if err != nil || out.Plant.Revision != 4 || out.Pests == nil || out.Pests.Count != 0 || out.Pests.Spots != 4 {
			t.Fatalf("spray/retry %+v %v", out.Pests, err)
		}
	}
	spray.ID, spray.Revision = "empty_spray", 4
	if _, err = svc.ApplyPlantAction(ctx, spray, at); !errors.Is(err, ErrPlantAction) {
		t.Fatal("healthy plant treated")
	}
	faded, err := svc.Plant(ctx, at.Add(3*time.Hour))
	if err != nil || faded.Pests == nil || faded.Pests.Spots != 1 {
		t.Fatalf("missing recovery: %+v %v", faded.Pests, err)
	}
	clear, err := svc.Plant(ctx, at.Add(47*time.Hour))
	if err != nil || clear.Pests != nil {
		t.Fatal("spots or pests returned too soon", err)
	}
	next := *clear.Plant
	next.Moisture = 100
	next = advancePlant(next, next.LastSimulated.Add(40*time.Hour))
	next.Moisture = 100
	next = advancePlant(next, next.LastSimulated.Add(40*time.Hour))
	if next.InfestedHour <= p.InfestedHour || next.SprayedHour != 0 {
		t.Fatal("no subsequent outbreak")
	}
	next.SprayedHour = next.AgeHours + 1
	if validatePlant(&next) == nil {
		t.Fatal("accepted a treatment from the future")
	}
}
