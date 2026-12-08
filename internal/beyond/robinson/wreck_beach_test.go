package robinson

import (
	"strconv"
	"strings"
	"testing"
)

// TestTheBeachAtTheWreckIsAPlaceOfItsOwn pins that the island has a beach near the shipwreck that
// the agent can walk to over the land: his first stop at the water of the sharks.
func TestTheBeachAtTheWreckIsAPlaceOfItsOwn(t *testing.T) {
	for seed := uint64(1); seed <= 8; seed++ {
		w, err := Generate(seed)
		if err != nil {
			t.Fatalf("generate an island: %v", err)
		}
		var beach *Place
		for i := range w.Places {
			if w.Places[i].ID == "wreck_beach" {
				beach = &w.Places[i]
			}
		}
		if beach == nil {
			t.Fatalf("seed %d: the island has no beach at the shipwreck", seed)
		}
		if w.At(beach.X, beach.Y) != Sand {
			t.Fatalf("seed %d: the beach at the shipwreck is on %s", seed, w.At(beach.X, beach.Y))
		}
		// It lies close to the wreck, so that the agent sees the sharks when he stands there.
		d := abs(beach.X-w.wreck.X) + abs(beach.Y-w.wreck.Y)
		if d > 2*SharkRange {
			t.Fatalf("seed %d: the beach at the shipwreck is %d tiles away from the wreck", seed, d)
		}
		// He gets there over the land: the way there does not cross the water.
		path, _, ok := w.Path(w.agentPoint(), Point{beach.X, beach.Y})
		if !ok {
			t.Fatalf("seed %d: the beach at the shipwreck is not reachable", seed)
		}
		for _, p := range path {
			if w.At(p.X, p.Y) == ShallowWater {
				t.Fatalf("seed %d: the way to the beach at the shipwreck crosses the water", seed)
			}
		}
	}
}

// TestTheAgentSeesTheSharksWhenHeComesToTheWater pins that the agent learns where the sharks are
// only when he comes to the water around the wreck, and not before.
func TestTheAgentSeesTheSharksWhenHeComesToTheWater(t *testing.T) {
	w, err := Generate(2)
	if err != nil {
		t.Fatalf("generate an island: %v", err)
	}
	// On the beach of the start he knows nothing about the sharks.
	if _, ok := w.sharksInSight(); ok {
		t.Fatal("the agent sees the sharks on the start beach")
	}
	_, user := Build(PromptInput{Locale: "en", World: w})
	if strings.Contains(user, "sharks:") {
		t.Fatalf("the prompt names the sharks on the start beach: %q", user)
	}
	// At the beach of the wreck he sees them.
	beach, ok := w.wreckBeach()
	if !ok {
		t.Fatal("the island has no beach at the shipwreck")
	}
	w.Agent.X, w.Agent.Y = beach.X, beach.Y
	seen, ok := w.sharksInSight()
	if !ok {
		t.Fatalf("the agent does not see the sharks at the beach of the wreck %d,%d", beach.X, beach.Y)
	}
	if seen != w.wreck {
		t.Fatalf("the sharks are seen at %v, want the wreck at %v", seen, w.wreck)
	}
	_, user = Build(PromptInput{Locale: "en", World: w})
	if !strings.Contains(user, "sharks:") {
		t.Fatalf("the prompt does not name the sharks at the beach of the wreck: %q", user)
	}
	want := "shipwreck at " + strconv.Itoa(w.wreck.X) + "," + strconv.Itoa(w.wreck.Y)
	if !strings.Contains(user, want) {
		t.Fatalf("the prompt does not name the place of the sharks: %q", user)
	}
}
