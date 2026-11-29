package tubewatch

import (
	"strings"
	"testing"
)

func TestTypesIDHelpersAndSettings(t *testing.T) {
	id := "UC" + strings.Repeat("x", 22)
	if !ValidChannelID(id) || ValidChannelID("UC123") || !ValidVideoID("abcDEF12345") || ValidVideoID("abc!EF12345") {
		t.Fatal("id validation")
	}
	if VideoURL("abcDEF12345") != "https://www.youtube.com/watch?v=abcDEF12345" || ChannelURL(id) != "https://www.youtube.com/channel/"+id {
		t.Fatal("link builders")
	}
	def := defaultSettings("DE")
	if def.SummaryLanguage != "de" || def.PollMinutes != 30 || def.DailyCap != 20 || def.Model != "main" || def.SummaryLength != "medium" || def.STTMaxMinutes != 60 || defaultSettings("xx").SummaryLanguage != "en" {
		t.Fatalf("defaults = %+v", def)
	}
	got := clampSettings(Settings{PollMinutes: 3, SummaryLanguage: "xx", SummaryLength: "epic", Model: "big", STTMaxMinutes: 999, DailyCap: -4, DeliveryChannel: "telegram", EmailTo: "a@example.org"}, def)
	if got.PollMinutes != 10 || got.SummaryLanguage != "de" || got.SummaryLength != "medium" || got.Model != "main" || got.STTMaxMinutes != 240 || got.DailyCap != 0 || got.DeliveryChannel != "telegram" || got.EmailTo != "" {
		t.Fatalf("clamped = %+v", got)
	}
}
