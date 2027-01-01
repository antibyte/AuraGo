package server

import (
	"slices"
	"strings"
	"testing"

	"aurago/internal/agent"
	"aurago/internal/storymaker"
)

func TestStorymakerProfilesNamesToolsAndTextGuide(t *testing.T) {
	names := agent.StorymakerNames{
		Poses:        []string{"stand", "wave"},
		Gestures:     []string{"point"},
		Expressions:  []string{"neutral"},
		Environments: []string{"env.office"},
		Characters:   []string{"char.office-woman-1"},
	}
	headings := map[string]string{
		storymaker.PhaseOutline: "## Outline",
		storymaker.PhaseCast:    "## Cast",
		storymaker.PhaseFill:    "## Fill one scene",
		storymaker.PhaseCheck:   "## Check and fix",
		storymaker.PhaseRevise:  "## Revise",
	}
	for phase, heading := range headings {
		for _, compact := range []bool{false, true} {
			for _, text := range []bool{false, true} {
				profile, err := storymakerAgentProfile(phase, compact, text, names)
				if err != nil {
					t.Fatalf("%s compact=%v text=%v: %v", phase, compact, text, err)
				}
				wantName, house, otherHouse := "storymaker/v11/"+phase+"/normal", "## House style", "## House rules"
				if compact {
					wantName, house, otherHouse = "storymaker/v11/"+phase+"/compact", "## House rules", "## House style"
				}
				if text {
					wantName += "/text"
				}
				if profile.Name() != wantName {
					t.Fatalf("profile name = %q, want %q", profile.Name(), wantName)
				}

				var gotTools []string
				for _, tool := range profile.Tools() {
					gotTools = append(gotTools, tool.Function.Name)
				}
				phaseTools := storymaker.PhaseTools(phase)
				wantTools := slices.Clone(phaseTools)
				slices.Sort(gotTools)
				slices.Sort(wantTools)
				if !slices.Equal(gotTools, wantTools) {
					t.Fatalf("%s tools = %v, want %v", wantName, gotTools, wantTools)
				}

				system := profile.SystemPrompt()
				if phase == storymaker.PhaseFill || phase == storymaker.PhaseCheck || phase == storymaker.PhaseRevise {
					for _, instruction := range []string{"zoom amount", "1.1", "Fades overlap", "operation reference", "topic animation", "topic code", "get_code", "put_code", "expected_rev", "onFrame", "g.path", "SVG path data", "off-screen narration", "Keep labels as real text"} {
						if !strings.Contains(system, instruction) {
							t.Errorf("%s lacks animation instruction %q", wantName, instruction)
						}
					}
					if !strings.Contains(system, "cue_phrase") || strings.Contains(system, `"cue":1`) || strings.Contains(system, "write {1}") {
						t.Errorf("%s must teach cue_phrase and never the numbered marker", wantName)
					}
					for _, block := range []string{"## Choosing the picture", `"diagram"`, "flow", "cycle", "compare", "headline", "counter", "three scenes in a row", "at the board"} {
						if !strings.Contains(system, block) {
							t.Errorf("%s lacks the block guidance %q", wantName, block)
						}
					}
					if strings.Contains(system, "helpers are unsupported") {
						t.Errorf("%s still says that chart and diagram helpers are unsupported", wantName)
					}
				}
				if !strings.Contains(system, "Plan a meaningful visual for each idea") || strings.Contains(system, "use the nearest alternative, or a show beat") {
					t.Errorf("%s lacks catalog-first visual planning or retains the text-only fallback", wantName)
				}
				if phase == storymaker.PhaseFill && !strings.Contains(system, "concrete English concepts or synonyms") {
					t.Errorf("%s lacks focused asset discovery", wantName)
				}
				if strings.Contains(system, otherHouse) {
					t.Fatalf("%s holds %s", wantName, otherHouse)
				}
				ground, houseAt, workflowAt := strings.Index(system, "## Ground rules"), strings.Index(system, house), strings.Index(system, heading)
				if ground < 0 || houseAt <= ground || workflowAt <= houseAt {
					t.Fatalf("%s has its sections out of order: %d, %d, %d", wantName, ground, houseAt, workflowAt)
				}

				guideAt := strings.Index(system, "## Calling tools")
				if !text {
					if guideAt >= 0 {
						t.Fatalf("%s holds the text-mode guide", wantName)
					}
					continue
				}
				if guideAt <= workflowAt {
					t.Fatalf("%s must end with the text-mode guide", wantName)
				}
				for _, line := range []string{"Poses: stand, wave", "Gestures: point", "Expressions: neutral", "Transitions: cut, fade, slide-left, wipe"} {
					if !strings.Contains(system, line) {
						t.Fatalf("%s lacks %q", wantName, line)
					}
				}
				for _, example := range storymakerToolExamples[phase] {
					if !strings.Contains(system, example) {
						t.Fatalf("%s lacks the example %s", wantName, example)
					}
					allowed := slices.ContainsFunc(phaseTools, func(tool string) bool {
						return strings.Contains(example, `"action":"`+tool+`"`)
					})
					if !allowed {
						t.Fatalf("%s shows a tool outside the phase: %s", wantName, example)
					}
				}
			}
		}
	}
	for _, rule := range []struct{ phase, text string }{
		{storymaker.PhaseOutline, "- Write the narration of the last scene first, so that the first scenes set up the ending."},
		{storymaker.PhaseCast, "Choose people who clearly differ from each other in build or hair, not only in colour."},
		{storymaker.PhaseRevise, "4. Answer with one short line for each thing the instruction asks"},
	} {
		for _, compact := range []bool{false, true} {
			profile, err := storymakerAgentProfile(rule.phase, compact, false, names)
			if err != nil {
				t.Fatal(err)
			}
			if !strings.Contains(profile.SystemPrompt(), rule.text) {
				t.Fatalf("%s compact=%v lacks %q", rule.phase, compact, rule.text)
			}
		}
	}
	if _, err := storymakerAgentProfile("unknown", false, false, names); err == nil {
		t.Fatal("an unknown phase must be refused")
	}
}

// The prompt names only entry styles the validator accepts (pop, fade, slide, none) and mentions the direction.
func TestStorymakerProfilesNameOnlyValidEntriesAndTheDirection(t *testing.T) {
	names := agent.StorymakerNames{Poses: []string{"stand"}, Gestures: []string{"point"}, Expressions: []string{"neutral"}}
	for _, phase := range []string{storymaker.PhaseOutline, storymaker.PhaseCast, storymaker.PhaseFill, storymaker.PhaseCheck, storymaker.PhaseRevise} {
		for _, compact := range []bool{false, true} {
			profile, err := storymakerAgentProfile(phase, compact, false, names)
			if err != nil {
				t.Fatal(err)
			}
			system := profile.SystemPrompt()
			for _, banned := range []string{"slide-up", "draw, stamp", "stageable environments", "maintain visual continuity"} {
				if strings.Contains(system, banned) {
					t.Errorf("%s compact=%v still says %q", phase, compact, banned)
				}
			}
			if phase == storymaker.PhaseFill && !strings.Contains(system, "direction") {
				t.Errorf("the fill prompt must mention the direction")
			}
			if phase == storymaker.PhaseCheck && !strings.Contains(system, "cast_unused") {
				t.Errorf("the check prompt must mention the film items")
			}
			if phase == storymaker.PhaseCheck {
				for _, code := range []string{"block_repeat", "no_blocks", "label_long"} {
					if !strings.Contains(system, code) {
						t.Errorf("the check prompt must name %s", code)
					}
				}
				if !strings.Contains(system, "no_blocks names no scene") {
					t.Errorf("the check prompt must say that no_blocks has no scene")
				}
			}
		}
	}
}

// The text-mode fill examples show a diagram scene, and every example is a call the phase allows.
func TestStorymakerFillExamplesShowADiagram(t *testing.T) {
	var diagram bool
	for _, example := range storymakerToolExamples[storymaker.PhaseFill] {
		diagram = diagram || (strings.Contains(example, `"diagram":{"layout":"flow"`) && strings.Contains(example, `"gesture":"point","target":"board"`))
	}
	if !diagram {
		t.Errorf("the fill examples have no diagram show beat with a pointing actor: %v", storymakerToolExamples[storymaker.PhaseFill])
	}
}
