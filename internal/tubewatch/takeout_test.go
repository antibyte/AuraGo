package tubewatch

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"
)

func TestTakeoutGermanHeadersAndDuplicates(t *testing.T) {
	ctx := context.Background()
	st := openTestStore(t)
	now := time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)
	existing := "UC" + strings.Repeat("c", 22)
	if err := st.InsertChannel(ctx, Channel{ID: existing, Title: "Old", Mode: ModeList, Status: ChannelOK, CreatedAt: now}, ""); err != nil {
		t.Fatal(err)
	}
	row := func(id, title string) string {
		return id + ",http://www.youtube.com/channel/" + id + "," + title + "\n"
	}
	csv := "\xef\xbb\xbfKanal-ID,Kanal-URL,Kanaltitel\n" + row(testChannel, "Erster Kanal") + row(testChannel2, `"Zweiter, Kanal"`) +
		row(testChannel, "Erster Kanal") + row(existing, "Old") + "kaputt,http://www.youtube.com/,Kaputt\n\n"
	res, err := importTakeout(ctx, st, strings.NewReader(csv), now, maxChannels)
	if err != nil || res.Added != 2 || res.Duplicates != 2 || res.Failed != 1 || len(res.Errors) != 1 || res.Errors[0].Row != 6 {
		t.Fatalf("result = %+v, %v", res, err)
	}
	first, _ := st.Channel(ctx, testChannel)
	second, _ := st.Channel(ctx, testChannel2)
	if first.Title != "Erster Kanal" || first.Status != ChannelPending || first.Mode != ModeList || second.Title != "Zweiter, Kanal" || !second.NextPollAt.After(first.NextPollAt) {
		t.Fatalf("channels = %+v / %+v", first, second)
	}
	if _, err := importTakeout(ctx, st, strings.NewReader("name,url\nfoo,bar\n"), now, maxChannels); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("no id column: %v", err)
	}
}
