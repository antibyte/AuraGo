package aurasaga

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"
)

var (
	// ErrWithheld means a free text holds a marker or a control character; the handler answers `withheld`.
	ErrWithheld = errors.New("aurasaga: text withheld")
	// ErrBadText means a free text is empty, too long or spans more than one line.
	ErrBadText = errors.New("aurasaga: bad text")
	// ErrBadDigest means the digest of a request is malformed or over a cap.
	ErrBadDigest = errors.New("aurasaga: bad digest")
)

const (
	digestMaxMeters    = 64
	digestMaxFlags     = 256
	digestMaxItems     = 128
	digestMaxSets      = 32
	digestMaxSetItems  = 128
	digestMaxSlots     = 16
	digestMaxSlotItems = 64
	digestMaxRecords   = 64
	digestMaxSeen      = 600
	digestMaxChronicle = 12
	digestChronicleLen = 140
	digestMeterLimit   = 1000000
)

var (
	digestIDRe   = regexp.MustCompile(`^[a-z0-9_]{1,40}$`)
	digestSeenRe = regexp.MustCompile(`^(beat|topic):[a-z0-9_.]{1,80}$`)

	digestOtherSeenRe = regexp.MustCompile(`^[a-z]{1,20}:[a-z0-9_.]{1,80}$`)
)

// Digest is the validated state summary a client sends with an AI request.
type Digest struct {
	Place, Chapter, Phase string
	Meters                map[string]int
	Flags, Items          []string
	Sets                  map[string][]string
	Slots                 map[string][]string
	Records               map[string]string
	Seen                  []string // only beat: and topic: keys
	Chronicle             []string
}

type digestWire struct {
	Place     string              `json:"place"`
	Chapter   string              `json:"chapter"`
	Phase     string              `json:"phase"`
	Meters    map[string]int      `json:"meters"`
	Flags     []string            `json:"flags"`
	Items     []string            `json:"items"`
	Sets      map[string][]string `json:"sets"`
	Slots     map[string][]string `json:"slots"`
	Records   map[string]string   `json:"records"`
	Seen      []string            `json:"seen"`
	Chronicle []string            `json:"chronicle"`
}

func isJSSpace(r rune) bool { return unicode.IsSpace(r) || r == 0xFEFF }

func isLineBreak(r rune) bool {
	return r == '\r' || r == '\n' || r == 0x85 || r == 0x2028 || r == 0x2029
}

func isControl(r rune) bool {
	return unicode.In(r, unicode.Cc, unicode.Cf, unicode.Co, unicode.Cs, unicode.Zl, unicode.Zp)
}

func hasMarker(s string) bool {
	return strings.ContainsAny(s, "{}") || strings.Contains(s, "[[") || strings.Contains(s, "]]")
}

// CleanFreeText is the gate of every free text of a request: trimmed, 1 to max characters, one line, no control
// character and no marker character.
func CleanFreeText(s string, max int) (string, error) {
	s = strings.TrimFunc(s, isJSSpace)
	n := utf8.RuneCountInString(s)
	if n < 1 || n > max {
		return "", ErrBadText
	}
	if strings.IndexFunc(s, isLineBreak) >= 0 {
		return "", ErrBadText
	}
	if strings.IndexFunc(s, isControl) >= 0 || hasMarker(s) || !utf8.ValidString(s) {
		return "", ErrWithheld
	}
	return s, nil
}

func digestIDs(list []string, max int, what string) ([]string, error) {
	if len(list) > max {
		return nil, fmt.Errorf("%w: %s over its cap", ErrBadDigest, what)
	}
	for _, id := range list {
		if !digestIDRe.MatchString(id) {
			return nil, fmt.Errorf("%w: %s holds a bad id", ErrBadDigest, what)
		}
	}
	return list, nil
}

func digestID(id, what string) error {
	if id != "" && !digestIDRe.MatchString(id) {
		return fmt.Errorf("%w: bad %s", ErrBadDigest, what)
	}
	return nil
}

func uniqueSorted(list []string, keep func(string) bool) []string {
	seen := map[string]bool{}
	out := []string{}
	for _, x := range list {
		if !seen[x] && (keep == nil || keep(x)) {
			seen[x] = true
			out = append(out, x)
		}
	}
	sort.Strings(out)
	return out
}

// ParseDigest decodes and checks the digest of a request. Ids the story does not know are dropped.
func ParseDigest(raw json.RawMessage, s *Story) (*Digest, error) {
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	var w digestWire
	if err := dec.Decode(&w); err != nil {
		return nil, fmt.Errorf("%w: %v", ErrBadDigest, err)
	}
	if dec.More() {
		return nil, fmt.Errorf("%w: trailing data", ErrBadDigest)
	}
	for _, p := range []struct{ v, what string }{{w.Place, "place"}, {w.Chapter, "chapter"}, {w.Phase, "phase"}} {
		if err := digestID(p.v, p.what); err != nil {
			return nil, err
		}
	}
	if len(w.Meters) > digestMaxMeters || len(w.Sets) > digestMaxSets || len(w.Slots) > digestMaxSlots || len(w.Records) > digestMaxRecords {
		return nil, fmt.Errorf("%w: a map is over its cap", ErrBadDigest)
	}
	if len(w.Seen) > digestMaxSeen || len(w.Chronicle) > digestMaxChronicle {
		return nil, fmt.Errorf("%w: a list is over its cap", ErrBadDigest)
	}
	d := &Digest{
		Meters: map[string]int{}, Sets: map[string][]string{}, Slots: map[string][]string{}, Records: map[string]string{},
	}
	if contains(s.Places, w.Place) {
		d.Place = w.Place
	}
	for _, c := range s.Chapters {
		if c.ID == w.Chapter {
			d.Chapter = w.Chapter
		}
		if contains(c.Phases, w.Phase) {
			d.Phase = w.Phase
		}
	}
	for id, v := range w.Meters {
		if !digestIDRe.MatchString(id) || v < -digestMeterLimit || v > digestMeterLimit {
			return nil, fmt.Errorf("%w: bad meter", ErrBadDigest)
		}
		if contains(s.Meters, id) {
			d.Meters[id] = v
		}
	}
	flags, err := digestIDs(w.Flags, digestMaxFlags, "flags")
	if err != nil {
		return nil, err
	}
	d.Flags = uniqueSorted(flags, nil)
	items, err := digestIDs(w.Items, digestMaxItems, "items")
	if err != nil {
		return nil, err
	}
	known := func(x string) bool {
		if contains(s.Items, x) {
			return true
		}
		for _, pool := range s.Slots {
			if contains(pool, x) {
				return true
			}
		}
		return false
	}
	d.Items = uniqueSorted(items, known)
	for id, members := range w.Sets {
		list, err := digestIDs(members, digestMaxSetItems, "set")
		if err != nil {
			return nil, err
		}
		if err := digestID(id, "set"); err != nil {
			return nil, err
		}
		if all, ok := s.Sets[id]; ok {
			d.Sets[id] = uniqueSorted(list, func(x string) bool { return contains(all, x) })
		}
	}
	for id, members := range w.Slots {
		list, err := digestIDs(members, digestMaxSlotItems, "slot")
		if err != nil {
			return nil, err
		}
		if err := digestID(id, "slot"); err != nil {
			return nil, err
		}
		if pool, ok := s.Slots[id]; ok {
			d.Slots[id] = uniqueSorted(list, func(x string) bool { return contains(pool, x) })
		}
	}
	for entry, variant := range w.Records {
		if !digestIDRe.MatchString(entry) || !digestIDRe.MatchString(variant) {
			return nil, fmt.Errorf("%w: bad record", ErrBadDigest)
		}
		if contains(s.Records[entry], variant) {
			d.Records[entry] = variant
		}
	}
	seen := map[string]bool{}
	for _, key := range w.Seen {
		if !digestSeenRe.MatchString(key) {
			if digestOtherSeenRe.MatchString(key) {
				continue // a well-formed key of another kind
			}
			return nil, fmt.Errorf("%w: bad seen key", ErrBadDigest)
		}
		kind, rest, _ := strings.Cut(key, ":")
		if kind == "beat" && !contains(s.Beats, rest) {
			continue
		}
		if kind == "topic" {
			tree, id, ok := strings.Cut(rest, ".")
			if !ok || !contains(s.Topics[tree], id) {
				continue
			}
		}
		if !seen[key] {
			seen[key] = true
			d.Seen = append(d.Seen, key)
		}
	}
	sort.Strings(d.Seen)
	for _, line := range w.Chronicle {
		if c, err := CleanFreeText(line, digestChronicleLen); err == nil {
			d.Chronicle = append(d.Chronicle, c)
		}
	}
	return d, nil
}

// hasSeen reports whether the digest holds exactly that seen key.
func (d *Digest) hasSeen(key string) bool {
	for _, k := range d.Seen {
		if k == key {
			return true
		}
	}
	return false
}

// Carries reports whether the item is carried, loose or in any slot.
func (d *Digest) Carries(item string) bool {
	if contains(d.Items, item) {
		return true
	}
	for _, members := range d.Slots {
		if contains(members, item) {
			return true
		}
	}
	return false
}

// Prose writes the digest as short lines with the names of the locale table. Seen keys and the chronicle are not
// part of it.
func (d *Digest) Prose(s *Story, t *Table) string {
	var b strings.Builder
	line := func(label, value string) {
		if value != "" {
			b.WriteString(label + ": " + value + "\n")
		}
	}
	name := func(kind, id string) string { return s.Name(t, kind, id) }
	if d.Place != "" {
		line("Place", name("place", d.Place))
	}
	if d.Chapter != "" {
		line("Chapter", name("chapter", d.Chapter))
	}
	if d.Phase != "" {
		line("Phase", name("phase", d.Phase))
	}
	var parts []string
	for _, id := range sortedKeys(d.Meters) {
		parts = append(parts, name("meter", id)+" "+strconv.Itoa(d.Meters[id]))
	}
	line("Meters", strings.Join(parts, "; "))
	parts = nil
	for _, id := range d.Items {
		parts = append(parts, name("item", id))
	}
	line("Carried items", strings.Join(parts, ", "))
	for _, slot := range sortedKeys(d.Slots) {
		parts = nil
		for _, id := range d.Slots[slot] {
			parts = append(parts, s.Name(t, "slot", slot+"."+id))
			if parts[len(parts)-1] == slot+"."+id {
				parts[len(parts)-1] = id
			}
		}
		line("Slot "+name("slot", slot), strings.Join(parts, ", "))
	}
	for _, set := range sortedKeys(d.Sets) {
		parts = nil
		for _, id := range d.Sets[set] {
			gloss := id
			if t != nil {
				if g, ok := t.Get("saga." + s.ID + ".set." + set + "." + id + ".gloss"); ok && g != "" {
					gloss = g
				}
			}
			parts = append(parts, gloss)
		}
		line("Learned words ("+set+")", strings.Join(parts, "; "))
	}
	for _, entry := range sortedKeys(d.Records) {
		wording := ""
		if t != nil {
			wording, _ = t.Get("saga." + s.ID + ".record." + entry + "." + d.Records[entry])
		}
		if wording == "" {
			wording = d.Records[entry]
		}
		label := entry
		if t != nil {
			if l, ok := t.Get("saga." + s.ID + ".record." + entry + ".label"); ok && l != "" {
				label = l
			}
		}
		line("Record "+label, wording)
	}
	line("Flags set", strings.Join(d.Flags, ", "))
	return b.String()
}
