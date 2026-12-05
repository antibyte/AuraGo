package aurasaga

import (
	"reflect"
	"testing"
)

func TestUnlocked(t *testing.T) {
	d := &Digest{Flags: []string{"gehoert"}, Seen: []string{"beat:prolog", "topic:faehrmann.brief"}}
	for _, c := range []struct {
		by   string
		want bool
	}{
		{"", true}, {"beat:prolog", true}, {"beat:eintrag", false}, {"topic:faehrmann.brief", true},
		{"topic:faehrmann.wer", false}, {"flag:gehoert", true}, {"flag:other", false},
		{"window:begegnung", false}, {"nonsense", false}, {"beat:", false},
	} {
		if got := Unlocked(c.by, d); got != c.want {
			t.Errorf("Unlocked(%q) = %v", c.by, got)
		}
	}
	if Unlocked("beat:prolog", nil) || !Unlocked("", nil) {
		t.Error("nil digest")
	}
}

func TestFragmentsChooseByCarriedItem(t *testing.T) {
	frags := map[string]Fragment{
		"brief":   {Has: "has brief", Lacks: "no brief"},
		"lampe":   {Has: "has lampe", Lacks: "no lampe"},
		"muschel": {Has: "has muschel", Lacks: "no muschel"},
	}
	d := &Digest{Items: []string{"brief"}, Slots: map[string][]string{"tasche": {"lampe"}}}
	want := []string{"has brief", "has lampe", "no muschel"}
	if got := Fragments(frags, d); !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v", got)
	}
}
