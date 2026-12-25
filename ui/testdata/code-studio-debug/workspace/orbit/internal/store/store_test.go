package store

import (
	"os"
	"testing"
)

func TestPutGet(t *testing.T) {
	s, _ := Open("test.db")
	s.Put(Satellite{ID: "iss", Name: "ISS", Altitude: 418})
	got, err := s.Get("iss")
	if err != nil || got.Name != "ISS" { // stop here
		t.Fatalf("got %+v, %v", got, err)
	}
}

func TestOpen(t *testing.T) {
	for _, c := range []struct{ name, path string }{{"empty path", ""}, {"good path", "a.db"}} {
		t.Run(c.name, func(t *testing.T) {
			_, err := Open(c.path)
			if (err != nil) != (c.path == "") { // stop in a subtest
				t.Fatal(err)
			}
		})
	}
}

func TestFails(t *testing.T) {
	folder, _ := os.Getwd()
	t.Errorf("fails on purpose in %s", folder)
}
