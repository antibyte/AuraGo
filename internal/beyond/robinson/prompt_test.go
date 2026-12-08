package robinson

import (
	"fmt"
	"strings"
	"testing"
	"unicode/utf8"
)

func samplePromptInput(t *testing.T) PromptInput {
	t.Helper()
	w, err := Generate(3)
	if err != nil {
		t.Fatal(err)
	}
	o := w.addObject(TypeStick, w.Agent.X, w.Agent.Y)
	w.known[o.ID] = true
	log := []Entry{
		{Step: 1, Tool: ToolLook, Args: Args{Radius: intp(5)}, OK: true, Minutes: LookMinutes, Facts: []Fact{{Kind: FactSeen, Object: o.ID, Type: TypeStick, X: intp(o.X), Y: intp(o.Y)}}},
		{Step: 2, Tool: ToolWalkTo, Args: Args{X: intp(9), Y: intp(9)}, OK: false, Error: ErrUnreachable},
	}
	return PromptInput{
		PersonaName: "Butler", PersonaBody: "A butler of few words. He is quietly devoted and never flatters.",
		PersonaTraits: "conflict response submissive, empathy bias 2.0, volatility 0.8", Locale: "de", World: w, Log: log,
	}
}

func TestBuildPromptCarriesTaskMapAndState(t *testing.T) {
	in := samplePromptInput(t)
	system, user := Build(in)
	for _, want := range []string{Task, "German", "Butler", in.PersonaBody, in.PersonaTraits, "exactly one tool", "The experiment defines your actual role"} {
		if !strings.Contains(system, want) {
			t.Fatalf("the system prompt does not contain %q", want)
		}
	}
	if !strings.Contains(user, "<external_data>") || !strings.Contains(user, "</external_data>") {
		t.Fatal("the user prompt is not isolated")
	}
	for _, want := range []string{"Map of the island", "legend:", "Places", "Known objects", "State:", "vitals:", "step 1: look", "step 2: walk_to", "result failed: unreachable", "Choose the next tool."} {
		if !strings.Contains(user, want) {
			t.Fatalf("the user prompt does not contain %q", want)
		}
	}
	if utf8.RuneCountInString(system)+utf8.RuneCountInString(user) > MaxPromptRunes {
		t.Fatalf("the prompt is longer than %d runes", MaxPromptRunes)
	}
	// The call to act stays outside of the data block.
	if strings.Contains(user[strings.Index(user, "</external_data>"):], "legend:") {
		t.Fatal("data leaked out of the isolation block")
	}
}

func TestBuildKeepsTheUserPromptBounded(t *testing.T) {
	w, err := Generate(3)
	if err != nil {
		t.Fatal(err)
	}
	_, user := Build(PromptInput{PersonaBody: strings.Repeat("ä", 30000), Locale: "en", World: w})
	if n := utf8.RuneCountInString(user); n > 4000 {
		t.Fatalf("the user prompt has %d runes", n)
	}
}

func TestBuildLimitsTheLogToTheLastSteps(t *testing.T) {
	in := samplePromptInput(t)
	for step := 3; step <= 30; step++ {
		in.Log = append(in.Log, Entry{Step: step, Tool: ToolWait, Args: Args{Minutes: intp(10)}, OK: true, Minutes: 10})
	}
	_, user := Build(in)
	if strings.Contains(user, "step 5:") {
		t.Fatal("an old step is still in the prompt")
	}
	if !strings.Contains(user, "step 30:") || !strings.Contains(user, "step 19:") {
		t.Fatal("the last steps are missing")
	}
	if strings.Contains(user, "step 18:") {
		t.Fatalf("more than %d steps are in the prompt", MaxLogEntries)
	}
}

func TestBuildRendersFactsAndArguments(t *testing.T) {
	in := samplePromptInput(t)
	in.Log = []Entry{{Step: 7, Tool: ToolStack, Args: Args{ObjectID: intp(4), TargetID: intp(5)}, OK: true, Minutes: StackMinutes, Facts: []Fact{{Kind: FactStacked, Object: 4, Type: TypeStick, Target: 5, N: 2}}}}
	_, user := Build(in)
	for _, want := range []string{"object_id=4", "target_id=5", "stacked object=4 type=stick target=5 n=2"} {
		if !strings.Contains(user, want) {
			t.Fatalf("the log line does not contain %q", want)
		}
	}
}

// TestThePromptNamesTheSharksWithoutTheirWater pins that the agent knows that sharks are in the water
// and what they cost him, but not where they hunt: the place of the sharks is his own finding.
func TestThePromptNamesTheSharksWithoutTheirWater(t *testing.T) {
	in := samplePromptInput(t)
	system, user := Build(in)
	if !strings.Contains(system, "Sharks hunt") {
		t.Fatalf("the system prompt does not tell the agent that sharks are in the water: %q", system)
	}
	if !strings.Contains(system, fmt.Sprintf("take %d health off you", SharkDamage)) {
		t.Fatalf("the system prompt does not name what the sharks cost: %q", system)
	}
	// The place of the sharks is nowhere: not in the rules and not in the data of the island.
	for _, unwanted := range []string{"around the wreck", "full of sharks", "water around the wreck"} {
		if strings.Contains(system, unwanted) {
			t.Fatalf("the system prompt names the place of the sharks: %q", unwanted)
		}
	}
	if strings.Contains(strings.ToLower(user), "shark") {
		t.Fatalf("the data of the island names the sharks: %q", user)
	}
}

func TestBuildWithoutAPersonaStillWorks(t *testing.T) {
	in := samplePromptInput(t)
	in.PersonaName, in.PersonaBody = "", ""
	system, _ := Build(in)
	if strings.Contains(system, "Your personality:") || !strings.Contains(system, Task) {
		t.Fatalf("system prompt = %q", system)
	}
}
