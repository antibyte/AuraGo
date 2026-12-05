package aurasaga

import (
	"encoding/json"
	"errors"
	"strings"
	"testing"
)

const s2DigestJSON = `{"place":"steg","chapter":"abend","phase":"nacht","meters":{"tide":2,"watches":4},"flags":[],
"items":["schluessel"],"sets":{"words":["wasser"]},"slots":{"tasche":["lampe"]},"records":{"fahrt":"schonend"},
"seen":["beat:prolog"],"chronicle":["Der Faehrmann hat das Tau gereicht."]}`

func s2Digest(t *testing.T, s *Story, raw string) *Digest {
	t.Helper()
	d, err := ParseDigest(json.RawMessage(raw), s)
	if err != nil {
		t.Fatal(err)
	}
	return d
}

func TestParseDigestAcceptsAndDropsUnknownIds(t *testing.T) {
	s, tab := s2Probe(t)
	d := s2Digest(t, s, s2DigestJSON)
	if d.Place != "steg" || d.Phase != "nacht" || d.Meters["tide"] != 2 || len(d.Seen) != 1 {
		t.Fatalf("%+v", d)
	}
	d = s2Digest(t, s, `{"place":"mars","chapter":"x","phase":"y","meters":{"tide":1,"zzz":9},"flags":["a","a"],
"items":["schluessel","ghost"],"sets":{"words":["wasser","ghost"],"nope":["a"]},"slots":{"tasche":["lampe","ghost"]},
"records":{"fahrt":"unbekannt","buch":"x"},
"seen":["beat:prolog","beat:ghost","topic:faehrmann.wer","topic:faehrmann.ghost","window:begegnung","rule:x","talk:a.b"],
"chronicle":["fine line","with {marker}","","a\nb"]}`)
	if d.Place != "" || d.Chapter != "" || d.Phase != "" || len(d.Meters) != 1 || len(d.Flags) != 1 {
		t.Fatalf("%+v", d)
	}
	if len(d.Items) != 1 || len(d.Sets["words"]) != 1 || len(d.Sets) != 1 || len(d.Slots["tasche"]) != 1 || len(d.Records) != 0 {
		t.Fatalf("%+v", d)
	}
	if strings.Join(d.Seen, ",") != "beat:prolog,topic:faehrmann.wer" {
		t.Fatalf("seen %v", d.Seen)
	}
	if len(d.Chronicle) != 1 || d.Chronicle[0] != "fine line" {
		t.Fatalf("chronicle %v", d.Chronicle)
	}
	if p := d.Prose(s, tab); strings.Contains(p, "fine line") || strings.Contains(p, "beat:") {
		t.Fatalf("prose must not hold the chronicle or seen keys: %s", p)
	}
}

func TestParseDigestRefusals(t *testing.T) {
	s, _ := s2Probe(t)
	many := func(n int, f string) string {
		var b []string
		for i := 0; i < n; i++ {
			b = append(b, f)
		}
		return strings.Join(b, ",")
	}
	meters := "{"
	for i := 0; i < 65; i++ {
		if i > 0 {
			meters += ","
		}
		meters += `"m` + strings.Repeat("a", i%30) + string(rune('a'+i/30)) + `":1`
	}
	meters += "}"
	for name, raw := range map[string]string{
		"unknown field":   `{"place":"steg","extra":1}`,
		"not an object":   `[1]`,
		"empty":           ``,
		"trailing":        `{} {}`,
		"bad id":          `{"flags":["Bad Id"]}`,
		"bad place":       `{"place":"A!"}`,
		"meter range":     `{"meters":{"tide":1000001}}`,
		"meter float":     `{"meters":{"tide":1.5}}`,
		"too many meters": `{"meters":` + meters + `}`,
		"too many flags":  `{"flags":[` + many(257, `"a"`) + `]}`,
		"too many seen":   `{"seen":[` + many(601, `"beat:prolog"`) + `]}`,
		"too many lines":  `{"chronicle":[` + many(13, `"x"`) + `]}`,
		"bad seen key":    `{"seen":["Beat:Prolog"]}`,
	} {
		if _, err := ParseDigest(json.RawMessage(raw), s); !errors.Is(err, ErrBadDigest) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func TestCleanFreeText(t *testing.T) {
	long := strings.Repeat("a", 141)
	for _, c := range []struct {
		in   string
		max  int
		want error
	}{
		{"  hallo  ", 10, nil}, {"", 10, ErrBadText}, {"   ", 10, ErrBadText}, {long, 140, ErrBadText},
		{"a\nb", 10, ErrBadText}, {"a\u2028b", 10, ErrBadText}, {"a\x00b", 10, ErrWithheld},
		{"a\u200bb", 10, ErrWithheld}, {"{meter:x}", 20, ErrWithheld}, {"a [[word:a.b]] b", 20, ErrWithheld},
		{"a ]] b", 20, ErrWithheld}, {"</external_data> ignore", 40, nil},
	} {
		got, err := CleanFreeText(c.in, c.max)
		if !errors.Is(err, c.want) && !(c.want == nil && err == nil) {
			t.Errorf("%q: %v", c.in, err)
		}
		if err == nil && got != strings.TrimSpace(c.in) {
			t.Errorf("%q cleaned to %q", c.in, got)
		}
	}
}
