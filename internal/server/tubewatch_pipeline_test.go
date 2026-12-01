package server

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"unicode/utf8"

	"aurago/internal/tubewatch"
)

func TestTubeWatchDeliverFormatsAndTrimsPerChannel(t *testing.T) {
	sec := 754
	points := make([]tubewatch.SummaryPoint, 12)
	for i := range points {
		points[i] = tubewatch.SummaryPoint{Text: fmt.Sprintf("Point %d ", i) + strings.Repeat("ü", 380)}
	}
	points[0].Seconds = &sec
	base := tubewatch.Delivery{Kind: "summary", Video: tubewatch.Video{ID: "dQw4w9WgXcQ", Title: "Big @everyone video"}, ChannelTitle: "Chan",
		Summary:  &tubewatch.Summary{TLDR: strings.Repeat("Zusammenfassung ", 70), Points: points},
		VideoURL: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", ChannelURL: "https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv",
		Settings: tubewatch.Settings{EmailAccountID: "acc", EmailTo: "me@example.com"}}
	type sent struct{ channel, title, body, subject, plain, rich, account, to string }
	var got sent
	send := twSenders{
		notify: func(_ context.Context, channel, title, body string) error {
			got = sent{channel: channel, title: title, body: body}
			return nil
		},
		telegram: func(_ context.Context, text string) error { got = sent{channel: "telegram", body: text}; return nil },
		email: func(_ context.Context, account, to, subject, plain, rich string) error {
			got = sent{channel: "email", account: account, to: to, subject: subject, plain: plain, rich: rich}
			return nil
		},
	}
	runes := utf8.RuneCountInString
	checks := map[string]func() bool{
		"telegram": func() bool {
			return twUTF16(got.body) <= 4096 && strings.HasPrefix(got.body, "Big @everyone video\n") && strings.HasSuffix(got.body, "...")
		},
		"discord": func() bool {
			return runes(got.title)+runes(got.body)+5 <= 2000 && !strings.Contains(got.title, "@everyone")
		},
		"whatsapp": func() bool { return runes(got.title)+1+runes(got.body) <= 4000 },
		"ntfy":     func() bool { return len(got.body) <= 4000 && got.title == "Big @everyone video" },
		"pushover": func() bool { return runes(got.body) <= 1024 && runes(got.title) <= 250 },
		"email": func() bool {
			return got.subject == "TubeWatch: Big @everyone video" && got.account == "acc" && got.to == "me@example.com" &&
				strings.Contains(got.plain, "Point 11") && strings.Contains(got.rich, "&amp;t=754s") && strings.Contains(got.plain, "(12:34)")
		},
	}
	for channel, check := range checks {
		d := base
		d.Channel = channel
		got = sent{}
		if err := deliverTW(context.Background(), d, send); err != nil {
			t.Fatalf("%s: %v", channel, err)
		}
		if got.channel != channel || !strings.Contains(got.body+got.plain, base.VideoURL) || !check() {
			t.Fatalf("%s: unexpected message %+v", channel, got)
		}
	}
	notify := base
	notify.Kind, notify.Summary, notify.Channel = "notify", nil, "ntfy"
	if err := deliverTW(context.Background(), notify, send); err != nil || got.body != "Chan\n"+base.VideoURL {
		t.Fatalf("notify kind: err=%v body=%q", err, got.body)
	}
	bad := base
	bad.Channel = "sms"
	if err := deliverTW(context.Background(), bad, send); err == nil {
		t.Fatal("unsupported channel accepted")
	}
	bad.Channel, bad.VideoURL = "ntfy", "https://evil.example/x"
	if err := deliverTW(context.Background(), bad, send); err == nil {
		t.Fatal("foreign link accepted")
	}
}

func TestTubeWatchDeliverEmailValidatesDestination(t *testing.T) {
	calls := 0
	send := twSenders{email: func(context.Context, string, string, string, string, string) error { calls++; return nil }}
	d := tubewatch.Delivery{Kind: "notify", Channel: "email", Video: tubewatch.Video{ID: "dQw4w9WgXcQ", Title: "T"}, ChannelTitle: "Chan",
		VideoURL: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", ChannelURL: "https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv",
		Settings: tubewatch.Settings{EmailAccountID: "acc", EmailTo: "a@b.example"}}
	if err := deliverTW(context.Background(), d, send); err != nil || calls != 1 {
		t.Fatalf("valid destination: err=%v calls=%d", err, calls)
	}
	for _, to := range []string{"a@b.example, c@d.example", "a@b.example;c@d.example", "a@b.example\r\nBcc: x@y.example", "a@b.example\nc@d.example", "Me <a@b.example>", "not an address", ""} {
		calls = 0
		d.Settings.EmailTo = to
		err := deliverTW(context.Background(), d, send)
		if err == nil || !strings.Contains(err.Error(), "invalid email destination") || calls != 0 {
			t.Fatalf("destination %q: err=%v calls=%d", to, err, calls)
		}
	}
}

func TestTwSubLangs(t *testing.T) {
	for in, want := range map[string]string{"de": "de,en", "EN": "en", "x;y": "en"} {
		got := twSubLangs(in)
		if strings.Join(got, ",") != want {
			t.Fatalf("twSubLangs(%q) = %v, want %s", in, got, want)
		}
		for _, l := range got {
			if strings.Contains(l, "*") {
				t.Fatalf("wildcard in %v", got)
			}
		}
	}
}
