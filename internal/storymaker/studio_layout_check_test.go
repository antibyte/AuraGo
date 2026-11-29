package storymaker

import (
	"context"
	"slices"
	"testing"
)

// A compile that measured the layout of the real run: the check turns the boxes into findings, they are model-fixable and
// the summary counts decide the outcome.
func TestCheckTurnsTheLayoutIntoFindings(t *testing.T) {
	caption := LayoutBox{0.2, 0.794, 0.6, 0.126}
	studio, ps, projectID := newStudioWriteRig(t, func(context.Context, string) (CompileSummary, error) {
		sc := layoutScene("s1", 0)
		sc.Caption = &caption
		sc.Actors = []LayoutActor{{ID: "anna", Box: LayoutBox{0.25, 0.40, 0.12, 0.48}}}
		return CompileSummary{Available: true, DurationMS: 8000, StoryboardScenes: 2, Layout: []LayoutScene{sc, layoutScene("s2", 1)}}, nil
	})
	saveFixture(t, ps, projectID, "agent-varied")
	report, err := studio.Check(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	var codes []string
	for _, is := range report.Issues {
		codes = append(codes, is.Code)
	}
	if report.Compile != "ok" || report.StoryboardScenes != 2 || report.LayoutScenes != 2 {
		t.Fatalf("report counts: %+v", report)
	}
	// agent-varied is a v2-less fixture (no compose), so the caption rule is off; turn it on for the second half.
	if slices.Contains(codes, CodeCaptionOverlap) {
		t.Fatalf("a story without compose is not held to the caption rule: %v", codes)
	}
	var s Story
	raw, _, _ := ps.LoadStory(context.Background(), projectID)
	s = mustDecode(t, string(raw))
	s.Style.Compose = "v2"
	out, err := CanonicalJSON(s)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := ps.SaveStory(context.Background(), projectID, out, ""); err != nil {
		t.Fatal(err)
	}
	report, err = studio.Check(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	codes = nil
	for _, is := range report.Issues {
		codes = append(codes, is.Code)
	}
	if !slices.Contains(codes, CodeCaptionOverlap) {
		t.Fatalf("a v2 story with the feet in the caption band must be flagged: %v", codes)
	}
	outcome, _ := DecideOutcome(OutcomeInput{Progress: StudioProgress{ScenesTotal: 7, ScenesDone: 7}, Check: report})
	if outcome == OutcomeIncomplete {
		t.Fatalf("a layout finding must not block: %s", outcome)
	}
}

// The player does not lift the feet in 9:16, so a caption overlap measured there could never be cleared: the check does not
// raise it. The same story and measurement in 16:9 does.
func TestCheckHoldsNo916FilmToTheCaptionRule(t *testing.T) {
	caption := LayoutBox{0.2, 0.794, 0.6, 0.126}
	studio, ps, projectID := newStudioWriteRig(t, func(context.Context, string) (CompileSummary, error) {
		sc := layoutScene("s1", 0)
		sc.Caption = &caption
		sc.Actors = []LayoutActor{{ID: "anna", Box: LayoutBox{0.25, 0.40, 0.12, 0.48}}}
		return CompileSummary{Available: true, DurationMS: 8000, StoryboardScenes: 2, Layout: []LayoutScene{sc, layoutScene("s2", 1)}}, nil
	})
	saveFixture(t, ps, projectID, "agent-varied")
	compose := "v2"
	codesFor := func(aspect string) []string {
		raw, _, _ := ps.LoadStory(context.Background(), projectID)
		s := mustDecode(t, string(raw))
		s.Style.Compose = compose
		s.Style.Captions = true
		s.Format.Aspect = aspect
		out, err := CanonicalJSON(s)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := ps.SaveStory(context.Background(), projectID, out, ""); err != nil {
			t.Fatal(err)
		}
		report, err := studio.Check(context.Background())
		if err != nil {
			t.Fatal(err)
		}
		var codes []string
		for _, is := range report.Issues {
			codes = append(codes, is.Code)
		}
		return codes
	}
	if codes := codesFor("9:16"); slices.Contains(codes, CodeCaptionOverlap) {
		t.Fatalf("a 9:16 film is not held to the caption rule: %v", codes)
	}
	if codes := codesFor("16:9"); !slices.Contains(codes, CodeCaptionOverlap) {
		t.Fatalf("the same 16:9 film must be flagged: %v", codes)
	}
	compose = "v3"
	if codes := codesFor("16:9"); !slices.Contains(codes, CodeCaptionOverlap) {
		t.Fatalf("a v3 film keeps the v2 caption rule: %v", codes)
	}
}

// The caption rule skips a scene with a close framing, a camera target or a camera beat; a medium scene is held to it, since
// the player lifts its feet. The fixture's s1 has the framing medium and the measured feet stand in the caption band.
func TestCheckCaptionRuleSkipsScenesWithTheirOwnCamera(t *testing.T) {
	caption := LayoutBox{0.2, 0.794, 0.6, 0.126}
	studio, ps, projectID := newStudioWriteRig(t, func(context.Context, string) (CompileSummary, error) {
		sc := layoutScene("s1", 0)
		sc.Caption = &caption
		sc.Actors = []LayoutActor{{ID: "anna", Box: LayoutBox{0.25, 0.40, 0.12, 0.48}}}
		return CompileSummary{Available: true, DurationMS: 8000, StoryboardScenes: 2, Layout: []LayoutScene{sc, layoutScene("s2", 1)}}, nil
	})
	saveFixture(t, ps, projectID, "agent-varied")
	flagged := func(change func(sc *Scene)) bool {
		raw, _, _ := ps.LoadStory(context.Background(), projectID)
		s := mustDecode(t, string(raw))
		s.Style.Compose = "v2"
		s.Style.Captions = true
		s.Format.Aspect = "16:9"
		s.Scenes[0].Camera = &Camera{Framing: "wide"}
		change(&s.Scenes[0])
		out, err := CanonicalJSON(s)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := ps.SaveStory(context.Background(), projectID, out, ""); err != nil {
			t.Fatal(err)
		}
		report, err := studio.Check(context.Background())
		if err != nil {
			t.Fatal(err)
		}
		for _, is := range report.Issues {
			if is.Code == CodeCaptionOverlap && is.SceneID == "s1" {
				return true
			}
		}
		return false
	}
	if !flagged(func(sc *Scene) { sc.Camera = &Camera{Framing: "medium"} }) {
		t.Error("a medium framing is not exempt: the player lifts the feet")
	}
	if !flagged(func(sc *Scene) { sc.Camera = &Camera{Framing: "wide"} }) {
		t.Error("the wide framing is held to the rule")
	}
	if flagged(func(sc *Scene) { sc.Camera = &Camera{Framing: "close"} }) {
		t.Error("a close framing is exempt")
	}
	if flagged(func(sc *Scene) { sc.Camera = &Camera{Framing: "medium", Target: "anna"} }) {
		t.Error("a camera target is exempt")
	}
	if flagged(func(sc *Scene) { sc.Beats = append(sc.Beats, Beat{Do: "camera", Op: "zoom", Amount: 1.25}) }) {
		t.Error("a camera beat is exempt")
	}
}

// A measured low contrast on a still is advice: it is listed for the model, never an issue that blocks, and a masked box
// (a ratio under 1.15) is not reported at all.
func TestCheckReportsTextContrastAsAdvice(t *testing.T) {
	studio, ps, projectID := newStudioWriteRig(t, func(context.Context, string) (CompileSummary, error) {
		return CompileSummary{
			Available: true, DurationMS: 8000, StoryboardScenes: 2,
			Layout: []LayoutScene{layoutScene("s1", 0), layoutScene("s2", 1)},
			Stills: []StillInfo{
				{SceneID: "s1", Index: 0, Hash: 1, Texts: []TextContrast{{ID: "title", Ratio: 1.8}}},
				{SceneID: "s2", Index: 1, Hash: 0xFFFF0000FFFF0000, Texts: []TextContrast{{ID: "note", Ratio: 1.0}}},
			},
		}, nil
	})
	saveFixture(t, ps, projectID, "agent-varied")
	report, err := studio.Check(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	contrast := func(list []Issue) (found []Issue) {
		for _, is := range list {
			if is.Code == CodeTextContrast {
				found = append(found, is)
			}
		}
		return found
	}
	advice := contrast(report.Advice)
	if len(advice) != 1 || advice[0].SceneID != "s1" || advice[0].Path != "/scenes/0" {
		t.Fatalf("advice %+v, want one text_contrast for s1 only", report.Advice)
	}
	if len(contrast(report.Issues)) != 0 || len(contrast(report.Environment)) != 0 {
		t.Fatalf("a contrast finding is advice only: issues %+v, environment %+v", report.Issues, report.Environment)
	}
}
