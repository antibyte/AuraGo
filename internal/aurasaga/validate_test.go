package aurasaga

import (
	"errors"
	"strings"
	"testing"
)

// s2WithWindow returns a copy of the story whose window `begegnung` is changed by edit.
func s2WithWindow(s *Story, edit func(w *Window)) *Story {
	c := *s
	c.Windows = map[string]Window{}
	for k, v := range s.Windows {
		c.Windows[k] = v
	}
	w := c.Windows["begegnung"]
	edit(&w)
	c.Windows["begegnung"] = w
	return &c
}

func TestCheckWindow(t *testing.T) {
	base, tab := s2Probe(t)
	rich := s2WithWindow(base, func(w *Window) {
		w.Images = []string{"steg-nacht"}
		w.Sprites = []string{"heron"}
	})
	tiny := s2WithWindow(base, func(w *Window) { w.MaxWords = 3 })
	good := `{"paragraphs":["Das Wasser steigt.","Er reicht dir das Tau."],"image":null,"sprites":[],"grade":"nacht",
"options":[{"label":"Mit anpacken","bundle":"mut"},{"label":"Zusehen","bundle":null}],"fact":"Er hat das Tau gereicht."}`
	ok, err := CheckWindow(base, tab, "begegnung", "de", []byte(good))
	if err != nil {
		t.Fatal(err)
	}
	if len(ok.Paragraphs) != 2 || ok.Grade != "nacht" || len(ok.Options) != 2 || ok.Options[0].Bundle != "mut" || ok.Options[1].Bundle != "" || ok.Image != "" {
		t.Fatalf("%+v", ok)
	}
	long := strings.Repeat("a", 61)
	longFact := strings.Repeat("b", 141)
	for _, c := range []struct {
		name   string
		story  *Story
		locale string
		raw    string
		want   bool // accepted
	}{
		{"minimal", base, "de", `{"paragraphs":["Es ist still."]}`, true},
		{"empty optionals are absent", base, "de", `{"paragraphs":["Es ist still."],"image":"","grade":"","options":[],"sprites":[],"fact":""}`, true},
		{"image and sprite accepted", rich, "de", `{"paragraphs":["Es ist still."],"image":"steg-nacht","sprites":[{"sheet":"heron","clip":"idle","slot":1},{"sheet":"heron","slot":"links"}]}`, true},
		{"japanese text for ja", base, "ja", `{"paragraphs":["水が静かに上がる。"]}`, true},
		{"no paragraphs", base, "de", `{"paragraphs":[]}`, false},
		{"missing paragraphs", base, "de", `{}`, false},
		{"five paragraphs", base, "de", `{"paragraphs":["a b","a b","a b","a b","a b"]}`, false},
		{"empty paragraph", base, "de", `{"paragraphs":["  "]}`, false},
		{"non-string paragraph", base, "de", `{"paragraphs":[5]}`, false},
		{"line break", base, "de", `{"paragraphs":["eins\nzwei"]}`, false},
		{"control character", base, "de", `{"paragraphs":["eins\u0007zwei"]}`, false},
		{"marker", base, "de", `{"paragraphs":["Pegel {meter:tide}."]}`, false},
		{"double bracket", base, "de", `{"paragraphs":["Wort [[word:a.b]]."]}`, false},
		{"too many words", tiny, "de", `{"paragraphs":["eins zwei drei vier"]}`, false},
		{"script: Latin text for ja", base, "ja", `{"paragraphs":["The water rises."]}`, false},
		{"script: Greek text for de", base, "de", `{"paragraphs":["Το νερό ανεβαίνει."]}`, false},
		{"no letters", base, "de", `{"paragraphs":["1234 !!!"]}`, false},
		{"image outside list", base, "de", `{"paragraphs":["Es ist still."],"image":"x"}`, false},
		{"sheet outside list", rich, "de", `{"paragraphs":["Es ist still."],"sprites":[{"sheet":"wolf"}]}`, false},
		{"too many sprites", rich, "de", `{"paragraphs":["Es ist still."],"sprites":[` + strings.Repeat(`{"sheet":"heron"},`, 4) + `{"sheet":"heron"}]}`, false},
		{"bad clip", rich, "de", `{"paragraphs":["Es ist still."],"sprites":[{"sheet":"heron","clip":"Not An Id"}]}`, false},
		{"bad slot number", rich, "de", `{"paragraphs":["Es ist still."],"sprites":[{"sheet":"heron","slot":12}]}`, false},
		{"unknown grade", base, "de", `{"paragraphs":["Es ist still."],"grade":"rot"}`, false},
		{"three options", base, "de", `{"paragraphs":["Es ist still."],"options":[{"label":"a"},{"label":"b"},{"label":"c"}]}`, false},
		{"long label", base, "de", `{"paragraphs":["Es ist still."],"options":[{"label":"` + long + `"}]}`, false},
		{"empty label", base, "de", `{"paragraphs":["Es ist still."],"options":[{"label":" "}]}`, false},
		{"unknown bundle", base, "de", `{"paragraphs":["Es ist still."],"options":[{"label":"Los","bundle":"gift"}]}`, false},
		{"label with marker", base, "de", `{"paragraphs":["Es ist still."],"options":[{"label":"{x}"}]}`, false},
		{"long fact", base, "de", `{"paragraphs":["Es ist still."],"fact":"` + longFact + `"}`, false},
		{"fact with marker", base, "de", `{"paragraphs":["Es ist still."],"fact":"Er sagt {name:x.y}."}`, false},
		{"not an object", base, "de", `[]`, false},
		{"null", base, "de", `null`, false},
		{"cut off", base, "de", `{"paragraphs":["Es ist`, false},
	} {
		_, err := CheckWindow(c.story, tab, "begegnung", c.locale, []byte(c.raw))
		if c.want && err != nil {
			t.Errorf("%s: %v", c.name, err)
		}
		if !c.want && !errors.Is(err, ErrInvalidAnswer) {
			t.Errorf("%s: want ErrInvalidAnswer, got %v", c.name, err)
		}
	}
	if _, err := CheckWindow(base, tab, "nirgends", "de", []byte(good)); !errors.Is(err, ErrUnknownRef) {
		t.Errorf("unknown window: %v", err)
	}
	cue, _ := CheckWindow(rich, tab, "begegnung", "de", []byte(`{"paragraphs":["Es ist still."],"sprites":[{"sheet":"heron","clip":"idle","slot":3}]}`))
	if cue.Sprites[0].Slot != 3 || cue.Sprites[0].Clip != "idle" {
		t.Errorf("sprite cue %+v", cue.Sprites)
	}
}

func TestCheckTalk(t *testing.T) {
	s, _ := s2Probe(t)
	ok, err := CheckTalk(s, "faehrmann", "de", []byte(`{"reply":"Kommt drauf an.","mood":"warm","topic":"brief","bundle":"vertrauen","end":true}`))
	if err != nil || ok.Reply != "Kommt drauf an." || ok.Mood != "warm" || ok.Topic != "brief" || ok.Bundle != "vertrauen" || !ok.End {
		t.Fatalf("%+v %v", ok, err)
	}
	if r, err := CheckTalk(s, "faehrmann", "de", []byte(`{"reply":"Mhm.","mood":null,"topic":"","bundle":null,"end":null}`)); err != nil || r.Topic != "" || r.End {
		t.Fatalf("absent optionals: %+v %v", r, err)
	}
	words80 := strings.TrimSpace(strings.Repeat("wort ", 80))
	words81 := words80 + " wort"
	if _, err := CheckTalk(s, "faehrmann", "de", []byte(`{"reply":"`+words80+`"}`)); err != nil {
		t.Errorf("80 words: %v", err)
	}
	for name, raw := range map[string]string{
		"no reply":       `{"mood":"warm"}`,
		"empty reply":    `{"reply":" "}`,
		"81 words":       `{"reply":"` + words81 + `"}`,
		"too many chars": `{"reply":"` + strings.Repeat("x", 1281) + `"}`,
		"marker":         `{"reply":"Hör {meter:tide}."}`,
		"line break":     `{"reply":"a\nb"}`,
		"script":         `{"reply":"Το νερό ανεβαίνει."}`,
		"mood":           `{"reply":"Hm.","mood":"happy"}`,
		"topic":          `{"reply":"Hm.","topic":"wetter"}`,
		"bundle":         `{"reply":"Hm.","bundle":"gift"}`,
		"not an object":  `"Hm."`,
	} {
		if _, err := CheckTalk(s, "faehrmann", "de", []byte(raw)); !errors.Is(err, ErrInvalidAnswer) {
			t.Errorf("%s: %v", name, err)
		}
	}
	for _, person := range []string{"kind", "niemand"} {
		if _, err := CheckTalk(s, person, "de", []byte(`{"reply":"Hm."}`)); !errors.Is(err, ErrUnknownRef) {
			t.Errorf("%s: %v", person, err)
		}
	}
}

func TestCheckIntent(t *testing.T) {
	for _, c := range []struct {
		raw  string
		n    int
		want int
		ok   bool
	}{
		{`{"choice":0}`, 3, 0, true}, {`{"choice":3}`, 3, 3, true}, {`{"choice":2.0}`, 3, 2, true},
		{`{"choice":4}`, 3, 0, false}, {`{"choice":-1}`, 3, 0, false}, {`{"choice":1.5}`, 3, 0, false},
		{`{"choice":"2"}`, 3, 0, false}, {`{"choice":null}`, 3, 0, false}, {`{}`, 3, 0, false}, {`2`, 3, 0, false},
		{`{"choice":1`, 3, 0, false},
	} {
		got, err := CheckIntent([]byte(c.raw), c.n)
		if c.ok != (err == nil) || got != c.want || (!c.ok && !errors.Is(err, ErrInvalidAnswer)) {
			t.Errorf("%s: %d %v", c.raw, got, err)
		}
	}
}

func TestWordCount(t *testing.T) {
	for in, want := range map[string]int{"": 0, "  ": 0, "eins zwei  drei": 3, "水が静かに上がる。": 5, "a 水水水": 3} {
		if got := WordCount(in); got != want {
			t.Errorf("%q: %d, want %d", in, got, want)
		}
	}
}
