package storymaker

import (
	"context"
	"math"
)

// audioNotes exposes measurements, never paths, cache hashes or raw sound.
func (s *Studio) audioNotes(ctx context.Context, story *Story) map[string]any {
	result := map[string]any{"auto_sfx": story.Style.AutoSFX, "duck_db": 6, "music": "none"}
	if m := story.Music; m != nil && m.Mode != "none" {
		result["music"] = m.Mode
		result["music_volume"] = MusicVolume(m)
	}
	if s.phase != PhaseCheck && s.phase != PhaseRevise {
		return result
	}
	answer, err := s.deps.Projects.AudioAnswerExact(ctx, s.job.ProjectID, story, s.deps.MusicKey)
	if err != nil {
		result["measured"] = false
		return result
	}
	if answer.Music != nil {
		result["track_ms"] = answer.Music.DurationMS
		if answer.Music.LoudnessI != nil {
			result["music_lufs"] = *answer.Music.LoudnessI
		}
	}
	result["missing_blocks"] = len(answer.Missing)
	type sample struct {
		Scene    string   `json:"scene_id"`
		Speaker  string   `json:"speaker"`
		Duration int      `json:"duration_ms"`
		MaxDB    *float64 `json:"max_10ms_db,omitempty"`
		Gaps     []int    `json:"pauses_ms,omitempty"`
		Faults   []string `json:"faults,omitempty"`
	}
	var measured []sample
	for _, sc := range story.Scenes {
		for _, block := range answer.Narration[sc.ID].Blocks {
			if len(measured) == 32 {
				result["truncated"] = true
				break
			}
			row := sample{Scene: sc.ID, Speaker: block.Speaker, Duration: block.DurationMS, Faults: block.Faults}
			if len(block.Levels) > 0 {
				var peak uint8
				for _, level := range block.Levels {
					peak = max(peak, level)
				}
				db := math.Round((float64(peak)*60/255-60)*10) / 10
				row.MaxDB = &db
			}
			for i := 1; i < len(block.Spans) && len(row.Gaps) < 6; i++ {
				if gap := block.Spans[i][0] - block.Spans[i-1][1]; gap > 0 {
					row.Gaps = append(row.Gaps, gap)
				}
			}
			measured = append(measured, row)
		}
	}
	if len(measured) > 0 {
		result["measured_blocks"] = measured
	}
	return result
}
