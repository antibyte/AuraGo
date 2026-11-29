package tubewatch

import (
	"errors"
	"html"
	"regexp"
	"sort"
	"strconv"
	"strings"
)

// Cue is one timed caption block: its start in seconds and its raw text lines.
type Cue struct {
	Start float64
	Text  string
}

// vttSegmentSeconds is the coarse timestamp spacing of a Transcript.
const vttSegmentSeconds = 30

var (
	vttTagRe   = regexp.MustCompile(`<[^>]*>`)
	vttNoiseRe = regexp.MustCompile(`^\[[^\]]{1,40}\]$`)
)

// ParseVTT converts a WebVTT caption file into a Transcript with segments of about 30 s. Cue settings,
// voice and timing tags, NOTE/STYLE/REGION blocks, sound labels such as [Music] and the lines that
// rolling auto-captions repeat are dropped. Language and Source are left to the caller.
func ParseVTT(data []byte) (Transcript, error) {
	text := strings.TrimPrefix(string(data), "\xef\xbb\xbf")
	text = strings.ReplaceAll(strings.ReplaceAll(text, "\r\n", "\n"), "\r", "\n")
	if !strings.HasPrefix(text, "WEBVTT") {
		return Transcript{}, errors.New("not a WebVTT file")
	}
	var cues []Cue
	for _, block := range strings.Split(text, "\n\n")[1:] {
		lines := strings.Split(strings.Trim(block, "\n"), "\n")
		for i, line := range lines {
			if !strings.Contains(line, "-->") {
				continue
			}
			if start, ok := vttTimestamp(strings.SplitN(line, "-->", 2)[0]); ok {
				cues = append(cues, Cue{Start: start, Text: strings.Join(lines[i+1:], "\n")})
			}
			break
		}
	}
	return TranscriptFromCues(cues), nil
}

// TranscriptFromCues removes rolling duplicates (a line seen among the last three emitted lines, or a
// longer copy of the line just emitted) and merges the lines into segments that start at most every
// vttSegmentSeconds. Text joins the segments with newlines.
func TranscriptFromCues(cues []Cue) Transcript {
	sorted := append([]Cue(nil), cues...)
	sort.SliceStable(sorted, func(i, j int) bool { return sorted[i].Start < sorted[j].Start })
	var segs []Segment
	var cur, recent []string
	segStart := -1
	flush := func() {
		if len(cur) > 0 {
			segs = append(segs, Segment{Start: segStart, Text: strings.Join(cur, " ")})
		}
		cur = nil
	}
	for _, c := range sorted {
		for _, raw := range strings.Split(c.Text, "\n") {
			line := vttClean(raw)
			if line == "" || vttNoiseRe.MatchString(line) || vttSeen(recent, line) {
				continue
			}
			if n := len(recent); n > 0 && len(cur) > 0 && cur[len(cur)-1] == recent[n-1] && strings.HasPrefix(line, recent[n-1]) {
				cur[len(cur)-1], recent[n-1] = line, line
				continue
			}
			at := int(c.Start)
			if at < 0 {
				at = 0
			}
			if segStart < 0 || at >= segStart+vttSegmentSeconds {
				flush()
				segStart = at
			}
			cur = append(cur, line)
			if recent = append(recent, line); len(recent) > 3 {
				recent = recent[1:]
			}
		}
	}
	flush()
	texts := make([]string, len(segs))
	for i, s := range segs {
		texts[i] = s.Text
	}
	return Transcript{Text: strings.Join(texts, "\n"), Segments: segs}
}

func vttClean(line string) string {
	line = html.UnescapeString(vttTagRe.ReplaceAllString(line, ""))
	return strings.Join(strings.Fields(line), " ")
}

func vttSeen(recent []string, line string) bool {
	for _, r := range recent {
		if r == line {
			return true
		}
	}
	return false
}

// vttTimestamp parses "hh:mm:ss.mmm" or "mm:ss.mmm" (a comma is accepted as decimal mark).
func vttTimestamp(s string) (float64, bool) {
	parts := strings.Split(strings.TrimSpace(strings.ReplaceAll(s, ",", ".")), ":")
	if len(parts) < 2 || len(parts) > 3 {
		return 0, false
	}
	total := 0.0
	for i, p := range parts {
		v, err := strconv.ParseFloat(p, 64)
		if err != nil || v < 0 {
			return 0, false
		}
		if i < len(parts)-1 {
			total = (total + v) * 60
		} else {
			total += v
		}
	}
	return total, true
}
