package chibisensei

import (
	"context"
	"testing"
)

// TestRowSearchMatchesEscapedTextAndContentsOnly covers audit L5: quotes, backslashes and newlines in chat
// messages are found, and the JSON keys and quoting are not searchable.
func TestRowSearchMatchesEscapedTextAndContentsOnly(t *testing.T) {
	ctx := context.Background()
	st := newTestStore(t)
	text := "plain paragraph with say \"hi\" inside"
	p := seedRows(t, st,
		chatInput(`say "hi" please`, "an answer long enough"),
		chatInput(`open C:\temp now`, "an answer long enough"),
		chatInput("first line"+string(rune(10))+"second line", "an answer long enough"),
		chatInput("nothing special", "reply without the word"),
		RowInput{Text: &text})
	count := func(q string) int {
		t.Helper()
		page, err := st.ListRows(ctx, p.ID, RowQuery{RowFilter: RowFilter{Q: q}})
		if err != nil {
			t.Fatal(err)
		}
		return page.Total
	}
	for q, want := range map[string]int{
		`say "hi"`:                           2, // chat row and text row
		`C:\temp`:                            1,
		"line" + string(rune(10)) + "second": 1,
		"user":                               0, // the role key is not message text
		"content":                            0,
		"paragraph":                          1,
	} {
		if got := count(q); got != want {
			t.Errorf("search %q = %d rows, want %d", q, got, want)
		}
	}
}
