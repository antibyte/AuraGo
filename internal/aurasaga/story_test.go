package aurasaga

import (
	"errors"
	"fmt"
	"os"
	"strings"
	"testing"
	"testing/fstest"
)

// s2Loader opens the repository's ui folder, two levels above this package.
func s2Loader(t *testing.T) *Loader {
	t.Helper()
	return NewLoader(os.DirFS("../../ui"))
}

func s2Probe(t *testing.T) (*Story, *Table) {
	t.Helper()
	l := s2Loader(t)
	s, err := l.Story("probe")
	if err != nil {
		t.Fatal(err)
	}
	tab, err := l.Text("probe", "de")
	if err != nil {
		t.Fatal(err)
	}
	return s, tab
}

func TestStoryLoadsProbe(t *testing.T) {
	s, tab := s2Probe(t)
	if s.ID != "probe" || s.SourceLocale != "de" || s.V != 1 {
		t.Fatalf("header %+v", s)
	}
	w := s.Windows["traum"]
	if w.Trigger != "phase" || w.WhenPhase != "nacht" || w.Instances != 2 || w.MaxWords != 120 {
		t.Fatalf("traum %+v", w)
	}
	b := s.Windows["begegnung"]
	if b.Trigger != "enter" || len(b.At) != 1 || b.At[0] != "steg" || b.WhenPhase != "" || len(b.Bundles) != 1 {
		t.Fatalf("begegnung %+v", b)
	}
	if s.People["faehrmann"].AI != "faehrmann" || s.People["kind"].AI != "" {
		t.Fatalf("people %+v", s.People)
	}
	if len(s.Topics["faehrmann"]) != 4 || len(s.Beats) != 4 || len(s.Grades) != 1 {
		t.Fatalf("lists %v %v %v", s.Topics, s.Beats, s.Grades)
	}
	if got := s.Name(tab, "place", "steg"); got == "steg" {
		t.Fatal("place name not resolved")
	}
	if s.Name(tab, "place", "nirgends") != "nirgends" {
		t.Fatal("name should fall back to the id")
	}
}

func TestLoaderErrorsAreNotCached(t *testing.T) {
	fsys := fstest.MapFS{}
	l := NewLoader(fsys)
	for _, id := range []string{"", "Probe", "../x", "nope", "1abc"} {
		if _, err := l.Story(id); !errors.Is(err, ErrUnknownStory) {
			t.Fatalf("%q: %v", id, err)
		}
	}
	fsys["3d/aura-saga/v1/other/story.json"] = &fstest.MapFile{Data: []byte(`{"v":1,"id":"different","sourceLocale":"de"}`)}
	if _, err := l.Story("other"); !errors.Is(err, ErrUnknownStory) {
		t.Fatalf("id mismatch: %v", err)
	}
	fsys["3d/aura-saga/v1/other/story.json"] = &fstest.MapFile{Data: []byte(`{"v":1,"id":"other","sourceLocale":"de"}`)}
	if _, err := l.Story("other"); err != nil {
		t.Fatalf("a failure must not be cached: %v", err)
	}
	fsys["3d/aura-saga/v1/big/story.json"] = &fstest.MapFile{Data: []byte(`{"id":"big","sourceLocale":"de","x":"` + strings.Repeat("a", 512<<10) + `"}`)}
	if _, err := l.Story("big"); err == nil || errors.Is(err, ErrUnknownStory) {
		t.Fatalf("an oversized file is an error of its own: %v", err)
	}
}

func TestLoaderCaps(t *testing.T) {
	fsys := fstest.MapFS{}
	for i := 0; i < 17; i++ {
		id := fmt.Sprintf("s%d", i)
		fsys["3d/aura-saga/v1/"+id+"/story.json"] = &fstest.MapFile{Data: []byte(`{"id":"` + id + `","sourceLocale":"de"}`)}
	}
	l := NewLoader(fsys)
	for i := 0; i < 17; i++ {
		if _, err := l.Story(fmt.Sprintf("s%d", i)); err != nil {
			t.Fatal(err)
		}
	}
	if len(l.stories) != 16 {
		t.Fatalf("cached stories: %d", len(l.stories))
	}
	if _, ok := l.stories["s0"]; ok {
		t.Fatal("the oldest story should be gone")
	}
}

func TestTextFallsBackKeyByKey(t *testing.T) {
	fsys := fstest.MapFS{
		"3d/aura-saga/v1/p/story.json":   {Data: []byte(`{"id":"p","sourceLocale":"de"}`)},
		"3d/aura-saga/v1/p/text/de.json": {Data: []byte(`{"a":"de-a","b":"de-b"}`)},
		"3d/aura-saga/v1/p/text/en.json": {Data: []byte(`{"a":"en-a","c":7}`)},
	}
	l := NewLoader(fsys)
	en, err := l.Text("p", "en")
	if err != nil {
		t.Fatal(err)
	}
	if v, _ := en.Get("a"); v != "en-a" {
		t.Fatalf("a=%q", v)
	}
	if v, _ := en.Get("b"); v != "de-b" {
		t.Fatalf("b=%q should come from the source locale", v)
	}
	if _, ok := en.Get("c"); ok {
		t.Fatal("a non-string value is no text")
	}
	fr, err := l.Text("p", "fr") // no fr file: the source alone
	if err != nil {
		t.Fatal(err)
	}
	if v, _ := fr.Get("a"); v != "de-a" {
		t.Fatalf("fr a=%q", v)
	}
	if _, err := l.Text("p", "xx"); err == nil {
		t.Fatal("unknown locale must fail")
	}
	if _, err := l.Text("zz", "de"); !errors.Is(err, ErrUnknownStory) {
		t.Fatalf("unknown story: %v", err)
	}
}
