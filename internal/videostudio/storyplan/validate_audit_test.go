package storyplan

import (
	"math"
	"testing"
)

func TestValidateCheckBlendAndNonFiniteFloats(t *testing.T) {
	env := validEnv()

	// Non-finite float fields must be flagged cleanly without panicking.
	nanPlan := validPlan()
	nanPlan.Scenes[0].UseSeconds = math.NaN()
	nanPlan.Scenes[2].TransitionIn.Seconds = math.Inf(1)
	issues := Validate(nanPlan, env)
	var sawUseInvalid, sawBlendInvalid bool
	for _, issue := range issues {
		if issue.Code == CodeUseSecondsInvalid && issue.SceneID == "s1" {
			sawUseInvalid = true
		}
		if issue.Code == CodeBlendOverlapInvalid && issue.SceneID == "s3" {
			sawBlendInvalid = true
		}
	}
	if !sawUseInvalid || !sawBlendInvalid {
		t.Fatalf("expected non-finite use_seconds and transition.seconds to report issues, got: %+v", issues)
	}

	// Blend overlap >= previous or current scene duration must trigger CodeBlendOverlapInvalid.
	overlapPlan := validPlan()
	overlapPlan.Scenes[2].UseSeconds = 1.0
	overlapPlan.Scenes[2].TransitionIn.Seconds = 1.0
	issues = Validate(overlapPlan, env)
	var sawOverlap bool
	for _, issue := range issues {
		if issue.Code == CodeBlendOverlapInvalid && issue.SceneID == "s3" {
			sawOverlap = true
		}
	}
	if !sawOverlap {
		t.Fatalf("expected blend overlap equal to scene duration to fail with %s, got: %+v", CodeBlendOverlapInvalid, issues)
	}
}
