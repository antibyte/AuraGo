package server

import (
	"strings"
	"testing"

	"aurago/internal/agent"
	"aurago/internal/storymaker"
)

// The film-feel lines: the outline asks for logline and intents (catalog and free), only the catalog fill teaches cuts,
// and the cast phase says walks get footsteps.
func TestStorymakerProfilesTeachFilmFeel(t *testing.T) {
	names := agent.StorymakerNames{Environments: []string{"env.office"}, Characters: []string{"char.office-woman-1"}}
	const outlineAsk = "Add logline: the film in one sentence. Give each scene an intent: the feeling and the camera (wide, medium or close)."
	const cut = `Cut inside a scene with {"do":"camera","op":"medium","target":"<actor>","cue_phrase":"..."}: start wide in a new place, keep shots at least 0.5 s apart, mix short and long shots.`
	for _, mode := range []string{storymaker.ModeCatalog, storymaker.ModeFree} {
		for _, compact := range []bool{false, true} {
			outline, err := storymakerAgentProfileFor(mode, storymaker.PhaseOutline, compact, false, false, names)
			if err != nil {
				t.Fatal(err)
			}
			prompt := outline.SystemPrompt()
			if !strings.Contains(prompt, outlineAsk) {
				t.Errorf("%s outline compact=%v lacks the logline and intent ask", mode, compact)
			}
			if !strings.Contains(strings.Join(storymakerToolExamples[storymaker.PhaseOutline], "\n"), `"logline"`) || !strings.Contains(strings.Join(storymakerToolExamples[storymaker.PhaseOutline], "\n"), `"intent"`) {
				t.Error("the outline example must show logline and intent")
			}
			fill, err := storymakerAgentProfileFor(mode, storymaker.PhaseFill, compact, false, false, names)
			if err != nil {
				t.Fatal(err)
			}
			if has := strings.Contains(fill.SystemPrompt(), cut); has != (mode == storymaker.ModeCatalog) {
				t.Errorf("%s fill compact=%v cut line present = %v", mode, compact, has)
			}
		}
	}
	cast, err := storymakerAgentProfile(storymaker.PhaseCast, false, false, names)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(cast.SystemPrompt(), "walks then get footsteps on floors") {
		t.Error("the cast phase must say that auto_sfx gives walks footsteps")
	}
}
