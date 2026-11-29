package tubewatch

import (
	"encoding/xml"
	"fmt"
	"net/url"
	"strings"
	"time"
	"unicode/utf8"
)

type Feed struct {
	ChannelID string
	Title     string
	Entries   []FeedEntry
}

type FeedEntry struct {
	VideoID     string
	ChannelID   string
	Title       string
	Author      string
	Description string
	Published   time.Time
	Updated     time.Time
	IsShort     bool
}

type atomFeed struct {
	XMLName   xml.Name    `xml:"http://www.w3.org/2005/Atom feed"`
	ChannelID string      `xml:"http://www.youtube.com/xml/schemas/2015 channelId"`
	Title     string      `xml:"http://www.w3.org/2005/Atom title"`
	Entries   []atomEntry `xml:"http://www.w3.org/2005/Atom entry"`
}

type atomEntry struct {
	VideoID   string `xml:"http://www.youtube.com/xml/schemas/2015 videoId"`
	ChannelID string `xml:"http://www.youtube.com/xml/schemas/2015 channelId"`
	Title     string `xml:"http://www.w3.org/2005/Atom title"`
	Links     []struct {
		Rel  string `xml:"rel,attr"`
		Href string `xml:"href,attr"`
	} `xml:"http://www.w3.org/2005/Atom link"`
	Author struct {
		Name string `xml:"http://www.w3.org/2005/Atom name"`
	} `xml:"http://www.w3.org/2005/Atom author"`
	Published string `xml:"http://www.w3.org/2005/Atom published"`
	Updated   string `xml:"http://www.w3.org/2005/Atom updated"`
	Group     struct {
		Description string `xml:"http://search.yahoo.com/mrss/ description"`
	} `xml:"http://search.yahoo.com/mrss/ group"`
}

func channelFeedURL(id string) string {
	return "https://www.youtube.com/feeds/videos.xml?channel_id=" + id
}

func uploadsFeedURL(id string) string {
	return "https://www.youtube.com/feeds/videos.xml?playlist_id=UULF" + strings.TrimPrefix(id, "UC")
}

// ParseFeed reads a YouTube channel or playlist Atom feed. Entries without a valid video ID or date are dropped.
func ParseFeed(body []byte) (Feed, error) {
	var doc atomFeed
	if err := xml.Unmarshal(body, &doc); err != nil {
		return Feed{}, fmt.Errorf("parse youtube feed: %w", err)
	}
	feed := Feed{Title: cleanText(doc.Title, 200), Entries: []FeedEntry{}}
	if id := strings.TrimSpace(doc.ChannelID); ValidChannelID(id) {
		feed.ChannelID = id
	}
	for _, e := range doc.Entries {
		id := strings.TrimSpace(e.VideoID)
		published, updated := parseFeedTime(e.Published), parseFeedTime(e.Updated)
		if published.IsZero() {
			published = updated
		}
		if !ValidVideoID(id) || published.IsZero() {
			continue
		}
		entry := FeedEntry{VideoID: id, ChannelID: strings.TrimSpace(e.ChannelID), Title: cleanText(e.Title, 300), Author: cleanText(e.Author.Name, 200),
			Description: cleanText(e.Group.Description, MaxDescriptionRunes), Published: published, Updated: updated}
		if entry.Title == "" {
			entry.Title = id
		}
		for _, l := range e.Links {
			if l.Rel == "" || l.Rel == "alternate" {
				u, err := url.Parse(strings.TrimSpace(l.Href))
				entry.IsShort = err == nil && strings.HasPrefix(u.Path, "/shorts/")
				break
			}
		}
		feed.Entries = append(feed.Entries, entry)
	}
	return feed, nil
}

func parseFeedTime(s string) time.Time {
	t, err := time.Parse(time.RFC3339, strings.TrimSpace(s))
	if err != nil {
		return time.Time{}
	}
	return t.UTC()
}

func cleanText(s string, maxRunes int) string {
	s = strings.Map(func(r rune) rune {
		if r != '\n' && r != '\t' && (r < 0x20 || r == 0x7f) {
			return -1
		}
		return r
	}, strings.ToValidUTF8(s, ""))
	s = strings.TrimSpace(s)
	if utf8.RuneCountInString(s) > maxRunes {
		s = strings.TrimSpace(string([]rune(s)[:maxRunes]))
	}
	return s
}
