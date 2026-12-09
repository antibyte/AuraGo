package aurasaga

import (
	"errors"
	"testing"
	"testing/fstest"
)

func TestResolveTextMarkers(t *testing.T) {
	fsys := fstest.MapFS{
		"3d/aura-saga/v1/p/story.json": {Data: []byte(`{"id":"p","sourceLocale":"de","meters":{"tide":{}},"sets":{"words":["wasser","licht"]},"records":{"fahrt":["wahr","schonend"]}}`)},
		"3d/aura-saga/v1/p/text/de.json": {Data: []byte(`{
"saga.p.a": "Pegel {meter:tide}, Eintrag: {record:fahrt}. Ort {name:place.steg}, {name:place.leer}. Zeichen [[word:words.wasser]] und [[word:words.licht]].",
"saga.p.b": "Zu  viel {meter:ghost}  Platz {meter:tide}",
"saga.p.record.fahrt.wahr": "Es ist wahr.",
"saga.p.place.steg.name": "der Steg",
"saga.p.set.words.wasser.gloss": "Wasser, das wiederkommt"}`)},
	}
	l := NewLoader(fsys)
	s, _ := l.Story("p")
	tab, _ := l.Text("p", "de")
	v := Vars{Meters: map[string]int{"tide": 2}, Records: map[string]string{"fahrt": "wahr"}, Known: []string{"words.wasser"}}
	got, err := ResolveText(s, tab, "saga.p.a", v)
	want := "Pegel 2, Eintrag: Es ist wahr.. Ort der Steg, leer. Zeichen Wasser, das wiederkommt und ."
	if err != nil || got != want {
		t.Fatalf("got %q, %v", got, err)
	}
	got, _ = ResolveText(s, tab, "saga.p.a", Vars{})
	if got != "Pegel , Eintrag: . Ort der Steg, leer. Zeichen und ." {
		t.Fatalf("absent vars: %q", got)
	}
	if got, _ = ResolveText(s, tab, "saga.p.b", v); got != "Zu viel Platz 2" {
		t.Fatalf("spaces: %q", got)
	}
}

func TestResolveTextRefusals(t *testing.T) {
	s, tab := s2Probe(t)
	for _, key := range []string{"", "saga.other.x", "saga.probe.", "saga.probe.Nope", "saga.probe.beat.nirgends.1", "../x"} {
		if _, err := ResolveText(s, tab, key, Vars{}); !errors.Is(err, ErrUnknownKey) {
			t.Errorf("%q: %v", key, err)
		}
	}
	if got, err := ResolveText(s, tab, "saga.probe.beat.prolog.1", Vars{}); err != nil || got == "" {
		t.Fatalf("a shipped key: %q %v", got, err)
	}
	many := map[string]int{}
	for i := 0; i < 65; i++ {
		many["m"+string(rune('a'+i%26))+string(rune('a'+i/26))] = 1
	}
	for name, v := range map[string]Vars{
		"too many meters": {Meters: many},
		"bad meter value": {Meters: map[string]int{"tide": 2000000}},
		"bad variant":     {Records: map[string]string{"fahrt": "erfunden"}},
		"bad known":       {Known: []string{"Words.A"}},
	} {
		if _, err := ResolveText(s, tab, "saga.probe.beat.prolog.1", v); !errors.Is(err, ErrBadVars) {
			t.Errorf("%s: %v", name, err)
		}
	}
}
