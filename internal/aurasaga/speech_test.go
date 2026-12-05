package aurasaga

import (
	"reflect"
	"strings"
	"testing"
)

func TestSpeechChunks(t *testing.T) {
	tests := []struct {
		name  string
		text  string
		limit int
		want  []string
	}{
		{"empty", "", 50, nil},
		{"blank", " \n\t ", 50, nil},
		{"joins short sentences", "Eins. Zwei! Drei?", 50, []string{"Eins. Zwei! Drei?"}},
		{"splits at the limit", "Eins. Zwei! Drei?", 11, []string{"Eins. Zwei!", "Drei?"}},
		{"ellipsis and abbreviation dots", "Er wartete... dann ging er. Ende", 20, []string{"Er wartete...", "dann ging er. Ende"}},
		{"long sentence at the last space", "aaa bbb ccc ddd", 8, []string{"aaa bbb", "ccc ddd"}},
		{"no space cuts hard", "abcdefghij", 4, []string{"abcd", "efgh", "ij"}},
		{"cjk ends need no space", "你好。再见！好", 4, []string{"你好。", "再见！", "好"}},
		{"cjk joined", "你好。再见！", 20, []string{"你好。 再见！"}},
		{"counts runes", "ääää ööö", 4, []string{"ääää", "ööö"}},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got := SpeechChunks(tc.text, tc.limit)
			if !reflect.DeepEqual(got, tc.want) {
				t.Fatalf("SpeechChunks(%q, %d) = %q, want %q", tc.text, tc.limit, got, tc.want)
			}
			if !reflect.DeepEqual(got, SpeechChunks(tc.text, tc.limit)) {
				t.Fatal("not deterministic")
			}
			for _, c := range got {
				if n := len([]rune(c)); n > tc.limit && !strings.Contains(c, " ") {
					t.Fatalf("chunk %q longer than the limit", c)
				}
			}
		})
	}
}
