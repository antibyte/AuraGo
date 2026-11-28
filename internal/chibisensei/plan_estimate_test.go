package chibisensei

import "testing"

func estimateRows(n, tokens int) ([]SplitRow, SplitResult) {
	return estimateRowsEval(n, tokens, 20)
}

func estimateRowsEval(n, tokens, eval int) ([]SplitRow, SplitResult) {
	rows := make([]SplitRow, n)
	assign := map[int64]string{}
	for i := range rows {
		rows[i] = SplitRow{ID: int64(i + 1), Split: "auto", EstTokens: tokens}
		assign[rows[i].ID] = "train"
	}
	return rows, SplitResult{Counts: SplitCounts{Train: n, Eval: eval}, Assign: assign}
}

// The estimate follows the profile and the preset: the presets differ for the same data, and the quick preset of the
// proof data (200 rows) lands near the whole-run times measured on Kaggle (proof-log.md: Gemma 5, Qwen 7, LFM 11 min).
func TestPlanEstimateFollowsProfileAndPreset(t *testing.T) {
	c := mustCatalog(t)
	// Train tokens of the proof runs: 8179 (Gemma, rows of about 45 tokens), 11838 (Qwen, LFM; rows of about 66).
	cases := []struct {
		profile  string
		rows     int
		tokens   int
		needBase bool
		measured int
	}{
		{"gemma3-270m", 182, 45, false, 5},
		{"qwen35-0p8b", 179, 66, true, 7},
		{"lfm25-1p2b", 179, 66, true, 11},
	}
	for _, tc := range cases {
		t.Run(tc.profile, func(t *testing.T) {
			prof, _ := c.Get(tc.profile)
			rows, split := estimateRowsEval(tc.rows, tc.tokens, 10) // the proof data: 10 evaluation rows
			recipe := RecipeAssistant
			if tc.profile == "gemma3-270m" {
				recipe = RecipeSpecialist // the Gemma proof run was a classifier
			}
			proj := Project{ProjectSummary: ProjectSummary{ID: "p", Recipe: recipe, DataRev: 1}}
			plan := func(preset string) Plan {
				proj.Preset = preset
				pl, err := ComputePlan(PlanInput{Project: proj, Profile: prof, Rows: rows, Split: split, RemoteTimeoutMinutes: 720, NeedBaseGGUF: tc.needBase})
				if err != nil {
					t.Fatal(err)
				}
				return pl
			}
			quick := plan("quick")
			lo, hi := float64(tc.measured)/1.5, float64(tc.measured)*1.5
			if e := float64(quick.EstimateMinutes); e < lo || e > hi {
				t.Errorf("quick estimate %d min, measured %d min (allowed %.1f to %.1f)", quick.EstimateMinutes, tc.measured, lo, hi)
			}
		})
	}
	// Presets with different epochs differ for the same data (a dataset that takes minutes, not seconds, to train).
	for _, id := range []string{"gemma3-270m", "qwen35-0p8b", "lfm25-1p2b"} {
		prof, _ := c.Get(id)
		rows, split := estimateRows(1500, 120)
		proj := Project{ProjectSummary: ProjectSummary{ID: "p", Recipe: RecipeAssistant, DataRev: 1}}
		est := map[string]int{}
		for _, preset := range []string{"quick", "balanced", "thorough"} {
			proj.Preset = preset
			pl, err := ComputePlan(PlanInput{Project: proj, Profile: prof, Rows: rows, Split: split, RemoteTimeoutMinutes: 720})
			if err != nil {
				t.Fatal(err)
			}
			est[preset] = pl.EstimateMinutes
		}
		if est["quick"] >= est["balanced"] || est["balanced"] >= est["thorough"] {
			t.Errorf("%s: estimates %v do not grow with the epochs", id, est)
		}
	}
	// The three profiles no longer share one overhead.
	seen := map[int]bool{}
	for _, id := range []string{"gemma3-270m", "qwen35-0p8b", "lfm25-1p2b"} {
		prof, _ := c.Get(id)
		if prof.Training.OverheadMinutes < 3 {
			t.Errorf("%s overhead_minutes = %d", id, prof.Training.OverheadMinutes)
		}
		seen[prof.Training.OverheadMinutes] = true
	}
	if len(seen) != 3 {
		t.Errorf("overheads = %v, want three different values", seen)
	}
}

// The thorough preset evaluates 200 samples: its estimate holds at least the evaluation time alone.
func TestPlanEstimateIncludesEvaluation(t *testing.T) {
	prof, _ := mustCatalog(t).Get("qwen35-0p8b")
	rows, split := estimateRowsEval(300, 60, 200)
	proj := Project{ProjectSummary: ProjectSummary{ID: "p", Recipe: RecipeAssistant, DataRev: 1}}
	proj.Preset = "thorough"
	pl, err := ComputePlan(PlanInput{Project: proj, Profile: prof, Rows: rows, Split: split, RemoteTimeoutMinutes: 720})
	if err != nil {
		t.Fatal(err)
	}
	evalOnly := float64(pl.EvalSamples) * float64(prof.Eval.AvgAnswerTokensAssistant) / prof.Training.T4GenTokensPerSecond / 60
	if pl.EvalSamples != 200 || prof.Eval.AvgAnswerTokensAssistant < 1 || float64(pl.EstimateMinutes) < evalOnly {
		t.Fatalf("samples %d, estimate %d min, evaluation alone %.1f min", pl.EvalSamples, pl.EstimateMinutes, evalOnly)
	}
}
