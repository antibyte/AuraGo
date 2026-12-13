package incognito

import (
	"strings"
	"testing"
)

func TestEveryMission(t *testing.T) {
	for _, m := range Missions {
		t.Run(m.ID, func(t *testing.T) {
			s := New(m.ID, 42)
			for _, b := range m.Beats {
				var moves [3]Decision
				for i, move := range b.Need {
					if cues[move] == "" || !strings.Contains(s.View(i), cues[move]) {
						t.Fatalf("no observation for %q", move)
					}
					moves[i] = Decision{Move: move, Signal: "tap"}
				}
				moves[0].Text = "Good morning!"
				if !s.Resolve(moves) {
					t.Fatalf("invalid beat %s", b.Name)
				}
			}
			if s.Outcome != "won" || s.Progress != 5 || s.Mishap == 0 || s.Narrow == 0 {
				t.Fatalf("bad finale %+v", s)
			}
			s = New(m.ID, 42)
			for i := 0; i < Rounds && s.Outcome == ""; i++ {
				s.Resolve([3]Decision{{"thank", "whisper", "Fish!"}, {"hold", "whisper", "Faster!"}, {"bow", "whisper", "Oops!"}})
			}
			if s.Outcome != "exposed" {
				t.Fatal("no collapse")
			}
		})
	}
}
func TestPrivateSenses(t *testing.T) {
	s := New("restaurant", 0)
	if s.Resolve([3]Decision{}) || s.Round != 0 {
		t.Fatal("invalid round accepted")
	}
	s.Resolve([3]Decision{{"greet", "tap", "top secret"}, {"wave", "none", ""}, {"walk", "none", ""}})
	s.React("probe", "host secret")
	if !strings.Contains(s.View(0), "top secret") || strings.Contains(s.View(1), "secret") || strings.Contains(s.View(2), "secret") {
		t.Fatal("private context escaped")
	}
	if !strings.Contains(s.View(1), "head tap") || strings.Contains(s.View(2), "head tap") {
		t.Fatal("tap went through two seats")
	}
}
