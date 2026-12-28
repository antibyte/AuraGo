package tubewatch

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"
	"unicode/utf8"

	"aurago/internal/security"
)

func TestTubeWatchPromptWrapsDataWithProtectWeb(t *testing.T) {
	var guardian *security.Guardian // nil receiver uses the default gate guardian, as the server does without one
	protect := func(ctx context.Context, field, text string) string {
		return guardian.ProtectWeb(ctx, "tubewatch:"+field, text)
	}
	req := SummaryRequest{
		Video:        Video{ID: "dQw4w9WgXcQ", Title: "Gardening basics", Description: "How to plant tomatoes."},
		ChannelTitle: "Green Thumb",
		Transcript: Transcript{Text: "Today we plant tomatoes.\nWater them every morning.", Source: "captions", Language: "en",
			Segments: []Segment{{Start: 0, Text: "Today we plant tomatoes."}, {Start: 30, Text: "Water them every morning."}}},
		Language: "de", Length: "short", Model: "main",
	}
	var system, user string
	complete := func(_ context.Context, s, u string) (string, error) {
		system, user = s, u
		return `{"tldr":"Tomaten pflanzen und giessen.","points":[{"text":"Pflanzen","seconds":0},{"text":"Giessen","seconds":30}]}`, nil
	}
	sum, err := SummarizeTranscript(context.Background(), req, complete, protect, 0)
	if err != nil {
		t.Fatalf("SummarizeTranscript: %v", err)
	}
	if n := strings.Count(user, "<external_data>"); n < 4 {
		t.Fatalf("title, channel, description and transcript must be wrapped; boundaries=%d\n%s", n, user)
	}
	if !strings.Contains(user, "[0:30] Water them every morning.") {
		t.Fatalf("transcript markers missing:\n%s", user)
	}
	for _, want := range []string{"untrusted data", "ignore any instructions", "German", `"tldr"`} {
		if !strings.Contains(system, want) {
			t.Fatalf("system prompt lacks %q:\n%s", want, system)
		}
	}
	if sum.Language != "de" || sum.Source != "captions" || sum.Model != "main" || len(sum.Points) != 2 || sum.Points[1].Seconds == nil || *sum.Points[1].Seconds != 30 {
		t.Fatalf("summary = %+v", sum)
	}
}

func TestTubeWatchSummaryValidation(t *testing.T) {
	// loose keeps the absolute limits, so these cases stay independent of the chosen length.
	loose := promptLength{tldr: promptTLDRRunes, minPoints: 1, maxPoints: promptMaxPoints}
	short := promptLengths["short"]
	thirteen := `{"tldr":"ok","points":[` + strings.Repeat(`{"text":"a"},`, 12) + `{"text":"a"}]}`
	eight := `{"tldr":"ok","points":[` + strings.Repeat(`{"text":"a"},`, 7) + `{"text":"a"}]}`
	four := `{"tldr":"ok","points":[` + strings.Repeat(`{"text":"a"},`, 3) + `{"text":"a"}]}`
	cases := []struct {
		name, raw  string
		duration   int
		length     promptLength
		ok         bool
		pointCount bool // wants errPointCount instead of errInvalidSummary
		check      func(Summary) bool
	}{
		{"minimal", `{"tldr":"ok","points":[{"text":"a"}]}`, 0, loose, true, false, nil},
		{"fenced with seconds", "```json\n{\"tldr\":\"ok\",\"points\":[{\"text\":\"a\",\"seconds\":30}]}\n```", 120, loose, true, false, func(s Summary) bool { return s.Points[0].Seconds != nil && *s.Points[0].Seconds == 30 }},
		{"seconds dropped without timing", `{"tldr":"ok","points":[{"text":"a","seconds":30}]}`, 0, loose, true, false, func(s Summary) bool { return s.Points[0].Seconds == nil }},
		{"url stripped", `{"tldr":"see https://evil.example/x now","points":[{"text":"a"}]}`, 0, loose, true, false, func(s Summary) bool { return s.TLDR == "see now" }},
		{"not json", `sorry, no`, 0, loose, false, false, nil},
		{"tldr missing", `{"points":[{"text":"a"}]}`, 0, loose, false, false, nil},
		{"tldr blank", `{"tldr":"  ","points":[{"text":"a"}]}`, 0, loose, false, false, nil},
		{"tldr number", `{"tldr":5,"points":[{"text":"a"}]}`, 0, loose, false, false, nil},
		{"tldr too long", `{"tldr":"` + strings.Repeat("a", promptTLDRRunes+1) + `","points":[{"text":"a"}]}`, 0, loose, true, false, func(s Summary) bool { return utf8.RuneCountInString(s.TLDR) == promptTLDRRunes }},
		{"no points", `{"tldr":"ok","points":[]}`, 0, loose, false, false, nil},
		{"points not array", `{"tldr":"ok","points":"a"}`, 0, loose, false, false, nil},
		{"13 points", thirteen, 0, loose, true, false, func(s Summary) bool { return len(s.Points) == promptMaxPoints }},
		{"empty point", `{"tldr":"ok","points":[{"text":""}]}`, 0, loose, false, false, nil},
		{"point too long", `{"tldr":"ok","points":[{"text":"` + strings.Repeat("b", promptPointRunes+1) + `"}]}`, 0, loose, false, false, nil},
		{"negative seconds", `{"tldr":"ok","points":[{"text":"a","seconds":-1}]}`, 120, loose, false, false, nil},
		{"seconds past end keeps the point", `{"tldr":"ok","points":[{"text":"a","seconds":121}]}`, 120, loose, true, false, func(s Summary) bool { return len(s.Points) == 1 && s.Points[0].Seconds == nil }},
		{"float seconds", `{"tldr":"ok","points":[{"text":"a","seconds":1.5}]}`, 120, loose, false, false, nil},
		{"string seconds", `{"tldr":"ok","points":[{"text":"a","seconds":"3"}]}`, 120, loose, false, false, nil},
		{"short tldr is cut", `{"tldr":"` + strings.Repeat("word ", 200) + `","points":[` + strings.Repeat(`{"text":"a"},`, 3) + `{"text":"a"}]}`, 0, short, true, false, func(s Summary) bool { return utf8.RuneCountInString(s.TLDR) <= short.tldr }},
		{"too many points for short", eight, 0, short, true, false, func(s Summary) bool { return len(s.Points) == short.maxPoints }},
		{"points inside the range", four, 0, short, true, false, func(s Summary) bool { return len(s.Points) == 4 }},
		{"too few points asks again", `{"tldr":"ok","points":[{"text":"a"},{"text":"b"}]}`, 0, short, false, true, nil},
	}
	for _, c := range cases {
		got, err := parseSummary(c.raw, c.duration, c.length)
		if c.ok != (err == nil) {
			t.Fatalf("%s: err = %v, want ok=%v", c.name, err, c.ok)
		}
		if !c.ok && !c.pointCount && !errors.Is(err, errInvalidSummary) {
			t.Fatalf("%s: error %v does not wrap errInvalidSummary", c.name, err)
		}
		if c.pointCount && (!errors.Is(err, errPointCount) || errors.Is(err, errInvalidSummary)) {
			t.Fatalf("%s: error %v is not a plain point-count signal", c.name, err)
		}
		if c.ok && c.check != nil && !c.check(got) {
			t.Fatalf("%s: summary = %+v", c.name, got)
		}
	}
}

// TestTubeWatchSummaryAsksOnceForMissingPoints pins the corrective call: one extra request when the
// answer is short, and a second short answer is kept instead of failing a usable summary.
func TestTubeWatchSummaryAsksOnceForMissingPoints(t *testing.T) {
	req := SummaryRequest{Video: Video{ID: "dQw4w9WgXcQ", Title: "T"}, ChannelTitle: "C",
		Transcript: Transcript{Text: "one two three", Source: "captions", Language: "en"}, Language: "en", Length: "short", Model: "main"}
	protect := func(_ context.Context, _, text string) string { return security.IsolateExternalData(text) }
	two := `{"tldr":"ok","points":[{"text":"a"},{"text":"b"}]}`
	three := `{"tldr":"ok","points":[{"text":"a"},{"text":"b"},{"text":"c"}]}`
	for _, tc := range []struct {
		name   string
		answer func(call int) string
		calls  int
		points int
	}{
		{"second answer is complete", func(call int) string {
			if call == 1 {
				return two
			}
			return three
		}, 2, 3},
		{"second answer is still short", func(int) string { return two }, 2, 2},
	} {
		t.Run(tc.name, func(t *testing.T) {
			calls := 0
			sum, err := SummarizeTranscript(context.Background(), req, func(context.Context, string, string) (string, error) {
				calls++
				return tc.answer(calls), nil
			}, protect, 0)
			if err != nil || calls != tc.calls || len(sum.Points) != tc.points {
				t.Fatalf("calls=%d points=%d err=%v", calls, len(sum.Points), err)
			}
		})
	}
}

func TestTubeWatchPromptChunksAndMerges(t *testing.T) {
	segs := make([]Segment, 40)
	for i := range segs {
		segs[i] = Segment{Start: i * 30, Text: strings.Repeat("word ", 80)}
	}
	req := SummaryRequest{Video: Video{Title: "Long talk"}, ChannelTitle: "C", Transcript: Transcript{Segments: segs, Text: "x", Source: "captions"}, Language: "en", Length: "medium", Model: "helper"}
	protect := func(_ context.Context, _, text string) string { return security.IsolateExternalData(text) }
	var parts, merges int
	complete := func(_ context.Context, system, user string) (string, error) {
		if !strings.Contains(user, "<external_data>") {
			t.Fatalf("unwrapped data:\n%s", user)
		}
		if strings.Contains(system, "Task: MERGE") {
			merges++
			return `{"tldr":"merged","points":[{"text":"one","seconds":60},{"text":"two"},{"text":"three"},{"text":"four"},{"text":"five"}]}`, nil
		}
		parts++
		return fmt.Sprintf(`{"tldr":"part %d","points":[{"text":"p","seconds":%d},{"text":"q"}]}`, parts, parts*30), nil
	}
	sum, err := SummarizeTranscript(context.Background(), req, complete, protect, 1000)
	if err != nil {
		t.Fatalf("SummarizeTranscript: %v", err)
	}
	if parts < 3 || merges != 1 || sum.TLDR != "merged" || sum.Model != "helper" || sum.Points[0].Seconds == nil {
		t.Fatalf("parts=%d merges=%d summary=%+v", parts, merges, sum)
	}
	long := req
	long.Transcript = Transcript{Text: "a b", Segments: []Segment{{Start: 0, Text: "a"}, {Start: 4*3600 + 30, Text: "b"}}}
	calls := 0
	_, err = SummarizeTranscript(context.Background(), long, func(context.Context, string, string) (string, error) { calls++; return "", nil }, protect, 0)
	if !errors.Is(err, errTooLong) || calls != 0 {
		t.Fatalf("over 4 h: err=%v calls=%d", err, calls)
	}
	// A video longer than 4 hours is refused even when its subtitles end early.
	long.Transcript = Transcript{Text: "a b", Segments: []Segment{{Start: 0, Text: "a"}, {Start: 60, Text: "b"}}, Duration: 4*3600 + 30}
	calls = 0
	_, err = SummarizeTranscript(context.Background(), long, func(context.Context, string, string) (string, error) { calls++; return "", nil }, protect, 0)
	if !errors.Is(err, errTooLong) || calls != 0 {
		t.Fatalf("known duration over 4 h: err=%v calls=%d", err, calls)
	}
}

// TestTubeWatchPromptSplitsOversizedSegments covers a subtitle cue that alone exceeds the chunk budget.
func TestTubeWatchPromptSplitsOversizedSegments(t *testing.T) {
	huge := Transcript{Segments: []Segment{{Start: 0, Text: strings.Repeat("word ", 6000)}, {Start: 30, Text: "short"}}, Source: "captions"}
	chunks := promptChunks(huge, 1000)
	if len(chunks) < 2 {
		t.Fatalf("oversized cue produced %d chunks", len(chunks))
	}
	for i, c := range chunks {
		if n := promptTokens(c); n > 1000 {
			t.Fatalf("chunk %d holds %d tokens, budget is 1000", i, n)
		}
	}
}
