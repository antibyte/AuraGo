package aurasaga

import (
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"
)

// ErrUnknownKey means a text key does not match the pattern of the story or is not in the text table.
var ErrUnknownKey = errors.New("aurasaga: unknown text key")

// ErrBadVars means the variables of a speech request are over a cap or malformed.
var ErrBadVars = errors.New("aurasaga: bad variables")

const (
	varsMaxMeters  = 64
	varsMaxRecords = 64
	varsMaxKnown   = 256
	varsMeterLimit = 1000000
)

var (
	textKeyTailRe = regexp.MustCompile(`^[a-z0-9_.]{1,120}$`)
	textMarkerRe  = regexp.MustCompile(`\{(meter|record|name):([a-z0-9_.]+)\}|\[\[word:([a-z0-9_]+)\.([a-z0-9_]+)\]\]`)
	varsKnownRe   = regexp.MustCompile(`^[a-z0-9_]{1,40}\.[a-z0-9_]{1,40}$`)
	spaceRunRe    = regexp.MustCompile(`[ \t]{2,}`)
)

// Vars is the play state a spoken text may read: meter values, record variants and learned words ("set.id").
type Vars struct {
	Meters  map[string]int
	Records map[string]string
	Known   []string
}

func (v Vars) check(s *Story) error {
	if len(v.Meters) > varsMaxMeters || len(v.Records) > varsMaxRecords || len(v.Known) > varsMaxKnown {
		return fmt.Errorf("%w: over a cap", ErrBadVars)
	}
	for id, n := range v.Meters {
		if !digestIDRe.MatchString(id) || n < -varsMeterLimit || n > varsMeterLimit {
			return fmt.Errorf("%w: meter", ErrBadVars)
		}
	}
	for entry, variant := range v.Records {
		if !digestIDRe.MatchString(entry) || !digestIDRe.MatchString(variant) {
			return fmt.Errorf("%w: record", ErrBadVars)
		}
		if variants, known := s.Records[entry]; known && !contains(variants, variant) {
			return fmt.Errorf("%w: record variant", ErrBadVars)
		}
	}
	for _, k := range v.Known {
		if !varsKnownRe.MatchString(k) {
			return fmt.Errorf("%w: known word", ErrBadVars)
		}
	}
	return nil
}

// ResolveText returns the plain spoken form of a story text: markers are replaced by what they stand for, and a
// marker without a spoken form is removed.
func ResolveText(s *Story, t *Table, key string, v Vars) (string, error) {
	rest, ok := strings.CutPrefix(key, "saga."+s.ID+".")
	if !ok || !textKeyTailRe.MatchString(rest) {
		return "", ErrUnknownKey
	}
	text, ok := t.Get(key)
	if !ok {
		return "", ErrUnknownKey
	}
	if err := v.check(s); err != nil {
		return "", err
	}
	pre := "saga." + s.ID + "."
	out := textMarkerRe.ReplaceAllStringFunc(text, func(m string) string {
		g := textMarkerRe.FindStringSubmatch(m)
		if g[3] != "" {
			members, known := s.Sets[g[3]]
			if !known || !contains(members, g[4]) || !contains(v.Known, g[3]+"."+g[4]) {
				return ""
			}
			if gloss, ok := t.Get(pre + "set." + g[3] + "." + g[4] + ".gloss"); ok {
				return gloss
			}
			return g[4]
		}
		switch g[1] {
		case "meter":
			n, has := v.Meters[g[2]]
			if !contains(s.Meters, g[2]) || !has {
				return ""
			}
			return strconv.Itoa(n)
		case "record":
			variant, has := v.Records[g[2]]
			if _, known := s.Records[g[2]]; !known || !has {
				return ""
			}
			wording, _ := t.Get(pre + "record." + g[2] + "." + variant)
			return wording
		}
		kind, id, ok := strings.Cut(g[2], ".")
		if !ok || kind == "" || id == "" {
			return ""
		}
		if name, ok := t.Get(pre + kind + "." + id + ".name"); ok {
			return name
		}
		return id
	})
	return strings.TrimSpace(spaceRunRe.ReplaceAllString(out, " ")), nil
}
