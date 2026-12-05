package reference

import (
	"encoding/json"
	"strings"
	"testing"
)

// hitNames renders hits as "kind:name".
func hitNames(hits []Hit) []string {
	out := make([]string, len(hits))
	for i, h := range hits {
		out[i] = h.Kind + ":" + h.Name
	}
	return out
}

func TestSearchRanking(t *testing.T) {
	cases := []struct {
		query string
		limit int
		want  []string
	}{
		{"mid", 1, []string{"builtin:Mid"}},
		{"  MID$ ", 1, []string{"builtin:Mid"}},
		{"line input", 1, []string{"builtin:LineInput"}},
		{"?", 1, []string{"builtin:Print"}},
		{"str", 3, []string{"builtin:Str", "builtin:String", "topic:strings"}},
		{"data", 2, []string{"builtin:Data", "topic:data"}},
		{"trim", 3, []string{"builtin:Trim", "topic:strings", "builtin:LTrim"}}, // the topic keyword Trim outranks substrings
		{"elseif", 1, []string{"topic:if"}},
		{"wend", 1, []string{"topic:while"}},
		{"goto", 1, []string{"topic:goto"}},
	}
	for _, c := range cases {
		got := hitNames(Search(c.query, c.limit))
		if strings.Join(got, " ") != strings.Join(c.want, " ") {
			t.Errorf("Search(%q, %d) = %v, want %v", c.query, c.limit, got, c.want)
		}
	}
	found := false
	for _, h := range Search("mid", 25) {
		found = found || h.Kind == "topic" && h.Name == "strings"
	}
	if !found {
		t.Error(`Search("mid") must also find the strings topic by substring`)
	}
}

func TestSearchLimit(t *testing.T) {
	cases := []struct{ limit, want int }{{0, 10}, {3, 3}, {-4, 1}, {100, 25}}
	for _, c := range cases {
		if got := len(Search("e", c.limit)); got != c.want {
			t.Errorf("Search(\"e\", %d) gave %d hits, want %d", c.limit, got, c.want)
		}
	}
	if got := Search("zzzqqq", 5); got == nil || len(got) != 0 {
		t.Errorf("no match = %#v, want an empty list", got)
	}
}

func TestSearchEmptyQueryListsTopics(t *testing.T) {
	for _, q := range []string{"", "   "} {
		hits := Search(q, 2)
		if len(hits) != len(topics) {
			t.Fatalf("Search(%q) gave %d hits, want all %d topics", q, len(hits), len(topics))
		}
		for i, h := range hits {
			tp := topics[i]
			if h.Kind != "topic" || h.Name != tp.ID || h.Title != tp.Title || h.Doc != tp.Body || h.Example != tp.Example || h.Signature != "" {
				t.Errorf("hit %d = %+v", i, h)
			}
		}
	}
}

func TestHitJSON(t *testing.T) {
	b, err := json.Marshal(Search("mid", 1)[0])
	if err != nil {
		t.Fatal(err)
	}
	want := `{"kind":"builtin","name":"Mid","signature":"Mid(s As String, start As Integer) As String","doc":"Returns the part of s that starts at start (1-based), optionally length units long."}`
	if string(b) != want {
		t.Errorf("builtin hit JSON = %s\nwant %s", b, want)
	}
	b, err = json.Marshal(Search("goto", 1)[0])
	if err != nil {
		t.Fatal(err)
	}
	s := string(b)
	if !strings.HasPrefix(s, `{"kind":"topic","name":"goto","title":"GoTo and labels","doc":"A label marks`) || strings.Contains(s, `"signature"`) || !strings.Contains(s, `"example":"Dim n As Integer`) {
		t.Errorf("topic hit JSON = %s", s)
	}
}
