package tubewatch

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"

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
	thirteen := `{"tldr":"ok","points":[` + strings.Repeat(`{"text":"a"},`, 12) + `{"text":"a"}]}`
	cases := []struct {
		name, raw string
		duration  int
		ok        bool
		check     func(Summary) bool
	}{
		{"minimal", `{"tldr":"ok","points":[{"text":"a"}]}`, 0, true, nil},
		{"fenced with seconds", "```json\n{\"tldr\":\"ok\",\"points\":[{\"text\":\"a\",\"seconds\":30}]}\n```", 120, true, func(s Summary) bool { return s.Points[0].Seconds != nil && *s.Points[0].Seconds == 30 }},
		{"seconds dropped without timing", `{"tldr":"ok","points":[{"text":"a","seconds":30}]}`, 0, true, func(s Summary) bool { return s.Points[0].Seconds == nil }},
		{"url stripped", `{"tldr":"see https://evil.example/x now","points":[{"text":"a"}]}`, 0, true, func(s Summary) bool { return s.TLDR == "see now" }},
		{"not json", `sorry, no`, 0, false, nil},
		{"tldr missing", `{"points":[{"text":"a"}]}`, 0, false, nil},
		{"tldr blank", `{"tldr":"  ","points":[{"text":"a"}]}`, 0, false, nil},
		{"tldr number", `{"tldr":5,"points":[{"text":"a"}]}`, 0, false, nil},
		{"tldr too long", `{"tldr":"` + strings.Repeat("a", promptTLDRRunes+1) + `","points":[{"text":"a"}]}`, 0, false, nil},
		{"no points", `{"tldr":"ok","points":[]}`, 0, false, nil},
		{"points not array", `{"tldr":"ok","points":"a"}`, 0, false, nil},
		{"13 points", thirteen, 0, false, nil},
		{"empty point", `{"tldr":"ok","points":[{"text":""}]}`, 0, false, nil},
		{"point too long", `{"tldr":"ok","points":[{"text":"` + strings.Repeat("b", promptPointRunes+1) + `"}]}`, 0, false, nil},
		{"negative seconds", `{"tldr":"ok","points":[{"text":"a","seconds":-1}]}`, 120, false, nil},
		{"seconds past end", `{"tldr":"ok","points":[{"text":"a","seconds":121}]}`, 120, false, nil},
		{"float seconds", `{"tldr":"ok","points":[{"text":"a","seconds":1.5}]}`, 120, false, nil},
		{"string seconds", `{"tldr":"ok","points":[{"text":"a","seconds":"3"}]}`, 120, false, nil},
	}
	for _, c := range cases {
		got, err := parseSummary(c.raw, c.duration)
		if c.ok != (err == nil) {
			t.Fatalf("%s: err = %v, want ok=%v", c.name, err, c.ok)
		}
		if !c.ok && !errors.Is(err, errInvalidSummary) {
			t.Fatalf("%s: error %v does not wrap errInvalidSummary", c.name, err)
		}
		if c.ok && c.check != nil && !c.check(got) {
			t.Fatalf("%s: summary = %+v", c.name, got)
		}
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
			return `{"tldr":"merged","points":[{"text":"one","seconds":60},{"text":"two"}]}`, nil
		}
		parts++
		return fmt.Sprintf(`{"tldr":"part %d","points":[{"text":"p","seconds":%d}]}`, parts, parts*30), nil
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
}
