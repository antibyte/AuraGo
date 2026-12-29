package tubewatch

import (
	"context"
	"strings"
	"testing"
	"time"
)

func promptFixProtect(_ context.Context, _, text string) string {
	return "<external_data>\n" + text + "\n</external_data>"
}

func TestTubeWatchPromptEachCallHasOwnTimeout(t *testing.T) {
	old := promptCallTimeout
	promptCallTimeout = 30 * time.Second
	defer func() { promptCallTimeout = old }()
	var segs []Segment
	for i := 0; i < 120; i++ {
		segs = append(segs, Segment{Start: i, Text: strings.Repeat("word ", 40)})
	}
	req := SummaryRequest{Video: Video{Title: "t"}, Transcript: Transcript{Segments: segs, Source: "captions", Language: "en"}}
	var deadlines []time.Time
	complete := func(ctx context.Context, _, _ string) (string, error) {
		d, ok := ctx.Deadline()
		if !ok || time.Until(d) > promptCallTimeout {
			t.Errorf("call %d: deadline=%v ok=%v", len(deadlines), d, ok)
		}
		deadlines = append(deadlines, d)
		time.Sleep(2 * time.Millisecond)
		return `{"tldr":"ok","points":[{"text":"p"}]}`, nil
	}
	if _, err := SummarizeTranscript(context.Background(), req, complete, promptFixProtect, 800); err != nil {
		t.Fatal(err)
	}
	if len(deadlines) < 3 {
		t.Fatalf("only %d calls", len(deadlines))
	}
	for i := 1; i < len(deadlines); i++ {
		if !deadlines[i].After(deadlines[i-1]) {
			t.Fatalf("call %d reused the previous deadline", i)
		}
	}
}

func TestTubeWatchPromptHierarchicalMergeAndDescriptionCap(t *testing.T) {
	const budget = 3000
	var segs []Segment
	for i := 0; i < 336; i++ {
		segs = append(segs, Segment{Start: i, Text: strings.Repeat("lorem ipsum ", 34)})
	}
	req := SummaryRequest{Video: Video{Title: "t", Description: strings.Repeat("zq ", 4000)}, ChannelTitle: "c",
		Transcript: Transcript{Segments: segs, Source: "captions", Language: "en"}}
	point := `{"text":"` + strings.Repeat("x", 100) + `"}`
	answer := `{"tldr":"` + strings.Repeat("y", 1000) + `","points":[` + strings.Repeat(point+",", 7) + point + `]}`
	merges, parts := 0, 0
	complete := func(_ context.Context, system, user string) (string, error) {
		if n := strings.Count(user, "zq"); n > 667 {
			t.Errorf("description not clipped: %d repeats", n)
		}
		switch {
		case strings.HasPrefix(system, "Task: MERGE"):
			merges++
			if n := promptTokens(system) + promptTokens(user); n > budget {
				t.Errorf("merge prompt of %d tokens exceeds the budget %d (system %d)", n, budget, promptTokens(system))
			}
		case strings.HasPrefix(system, "Task: SUMMARIZE PART"):
			parts++
		}
		return answer, nil
	}
	if _, err := SummarizeTranscript(context.Background(), req, complete, promptFixProtect, budget); err != nil {
		t.Fatal(err)
	}
	if parts < 8 || merges < 2 {
		t.Fatalf("parts=%d merges=%d: want a multi-round merge", parts, merges)
	}
}

// TestTubeWatchPromptDurationPrefersReported pins a reported video length over the guess from the last
// subtitle, which can exceed the real video.
func TestTubeWatchPromptDurationPrefersReported(t *testing.T) {
	segs := []Segment{{Start: 10}, {Start: 900}}
	if got := transcriptDuration(Transcript{Segments: segs, Duration: 600}); got != 600 {
		t.Fatalf("reported duration lost to the estimate: %d", got)
	}
	if got := transcriptDuration(Transcript{Segments: segs}); got != 900+vttSegmentSeconds+promptDurationBuffer {
		t.Fatalf("estimate without a reported duration: %d", got)
	}
	if got := transcriptDuration(Transcript{}); got != 0 {
		t.Fatalf("duration without both: %d", got)
	}
}

// TestTubeWatchPromptClipWordsCountsRunes pins the word boundary in runes: the byte index of a multi-byte
// text compared against the rune limit cut the text far too early.
func TestTubeWatchPromptClipWordsCountsRunes(t *testing.T) {
	if got := promptClipWords("一二三 四五六七八九十", 10); got != "一二三 四五六七八九" {
		t.Fatalf("multi-byte clip = %q, want the whole first ten runes", got)
	}
	if got := promptClipWords("aaaa bbbb cccc dddd", 12); got != "aaaa bbbb" {
		t.Fatalf("ascii clip = %q", got)
	}
	if got := promptClipWords("short text", 20); got != "short text" {
		t.Fatalf("text within the limit = %q", got)
	}
}
