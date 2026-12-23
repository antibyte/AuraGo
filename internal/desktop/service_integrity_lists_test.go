package desktop

import "testing"

func TestIntegrityListsBothPathSpellings(t *testing.T) {
	data := &IntegrityData{Hashes: map[string]string{"index.html": "x", "css/a.css": "x", `img\sub\b.png`: "x"}}
	for file, want := range map[string]bool{
		"index.html": true, "css/a.css": true, "img/sub/b.png": true,
		"css/b.css": false, "img/b.png": false, "": false, "css": false,
	} {
		if got := data.lists(file); got != want {
			t.Errorf("lists(%q) = %v, want %v", file, got, want)
		}
	}
}
