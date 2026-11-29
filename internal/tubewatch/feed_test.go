package tubewatch

import (
	"fmt"
	"strings"
	"testing"
	"time"
)

type testEntry struct {
	id, title string
	short     bool
	published time.Time
}

func feedXML(channelID, title string, entries ...testEntry) string {
	var b strings.Builder
	fmt.Fprintf(&b, `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/" xmlns="http://www.w3.org/2005/Atom">
 <link rel="self" href="http://www.youtube.com/feeds/videos.xml?channel_id=%[1]s"/>
 <id>yt:channel:%[1]s</id><yt:channelId>%[1]s</yt:channelId><title>%[2]s</title>
 <link rel="alternate" href="https://www.youtube.com/channel/%[1]s"/>
 <author><name>%[2]s</name><uri>https://www.youtube.com/channel/%[1]s</uri></author>
 <published>2015-03-01T10:00:00+00:00</published>
`, channelID, title)
	for _, e := range entries {
		link := "https://www.youtube.com/watch?v=" + e.id
		if e.short {
			link = "https://www.youtube.com/shorts/" + e.id
		}
		fmt.Fprintf(&b, ` <entry>
  <id>yt:video:%[1]s</id><yt:videoId>%[1]s</yt:videoId><yt:channelId>%[2]s</yt:channelId>
  <title>%[3]s</title><link rel="alternate" href="%[4]s"/>
  <author><name>%[5]s</name><uri>https://www.youtube.com/channel/%[2]s</uri></author>
  <published>%[6]s</published><updated>%[7]s</updated>
  <media:group><media:title>%[3]s</media:title>
   <media:content url="https://www.youtube.com/v/%[1]s?version=3" type="application/x-shockwave-flash" width="640" height="390"/>
   <media:thumbnail url="https://i4.ytimg.com/vi/%[1]s/hqdefault.jpg" width="480" height="360"/>
   <media:description>Description of %[3]s</media:description>
   <media:community><media:starRating count="10" average="5.00" min="1" max="5"/><media:statistics views="100"/></media:community>
  </media:group>
 </entry>
`, e.id, channelID, e.title, link, title, e.published.UTC().Format(time.RFC3339), e.published.Add(time.Hour).UTC().Format(time.RFC3339))
	}
	b.WriteString("</feed>\n")
	return b.String()
}

func TestFeedParsesNormalAndShortEntries(t *testing.T) {
	pub := time.Date(2026, 11, 28, 10, 0, 0, 0, time.UTC)
	feed, err := ParseFeed([]byte(feedXML(testChannel, "Example Channel",
		testEntry{id: vid(1), title: "Tom &amp; Jerry", published: pub},
		testEntry{id: vid(2), title: "A short", short: true, published: pub.Add(-time.Hour)},
		testEntry{id: "bad", title: "Invalid id", published: pub})))
	if err != nil || feed.ChannelID != testChannel || feed.Title != "Example Channel" || len(feed.Entries) != 2 {
		t.Fatalf("feed = %+v, %v", feed, err)
	}
	e := feed.Entries[0]
	if e.VideoID != vid(1) || e.Title != "Tom & Jerry" || e.IsShort || !e.Published.Equal(pub) || e.ChannelID != testChannel || e.Description != "Description of Tom & Jerry" || e.Author != "Example Channel" {
		t.Fatalf("entry = %+v", e)
	}
	if !feed.Entries[1].IsShort {
		t.Fatal("shorts link not detected")
	}
	if _, err := ParseFeed([]byte("<html><body>error</body></html>")); err == nil {
		t.Fatal("an HTML page parsed as a feed")
	}
}
