package aurasaga

import (
	"strconv"
	"testing"
	"time"
)

func TestTextStore(t *testing.T) {
	now := time.Date(2026, 12, 5, 10, 0, 0, 0, time.UTC)
	s := NewTextStore(func() time.Time { return now })
	src := []string{"eins", "zwei"}
	id := s.Put("probe", "de", src)
	if len(id) != 32 {
		t.Fatalf("id %q", id)
	}
	src[0] = "changed"
	story, locale, paras, ok := s.Get(id)
	if !ok || story != "probe" || locale != "de" || len(paras) != 2 || paras[0] != "eins" {
		t.Fatalf("get: %v %q %q %q", ok, story, locale, paras)
	}
	paras[1] = "changed"
	if _, _, again, _ := s.Get(id); again[1] != "zwei" {
		t.Fatal("Get leaks the stored slice")
	}
	if _, _, _, ok := s.Get("nope"); ok {
		t.Fatal("unknown id found")
	}
	now = now.Add(2*time.Hour - time.Second)
	if _, _, _, ok := s.Get(id); !ok {
		t.Fatal("expired too early")
	}
	now = now.Add(time.Second)
	if _, _, _, ok := s.Get(id); ok {
		t.Fatal("not expired after two hours")
	}
}

func TestTextStoreCap(t *testing.T) {
	s := NewTextStore(func() time.Time { return time.Unix(0, 0) })
	first := s.Put("probe", "en", []string{"first"})
	var last string
	for i := 0; i < 256; i++ {
		last = s.Put("probe", "en", []string{strconv.Itoa(i)})
	}
	if _, _, _, ok := s.Get(first); ok {
		t.Fatal("oldest entry survived the cap")
	}
	if _, _, _, ok := s.Get(last); !ok {
		t.Fatal("newest entry missing")
	}
	if len(s.entries) != 256 {
		t.Fatalf("%d entries", len(s.entries))
	}
}
