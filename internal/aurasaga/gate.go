package aurasaga

import (
	"sort"
	"strings"
)

// Unlocked reports whether a fact gated by `by` may reach a prompt. Empty is open; beat:<id> and
// topic:<tree>.<id> need exactly that seen key; flag:<id> needs the flag; anything else stays locked.
func Unlocked(by string, d *Digest) bool {
	if by == "" {
		return true
	}
	if d == nil {
		return false
	}
	kind, rest, ok := strings.Cut(by, ":")
	if !ok || rest == "" {
		return false
	}
	switch kind {
	case "beat", "topic":
		return d.hasSeen(by)
	case "flag":
		return contains(d.Flags, rest)
	}
	return false
}

// UnlockedFacts returns the texts of the facts whose gate is open, in order.
func UnlockedFacts(facts []Fact, d *Digest) []string {
	var out []string
	for _, f := range facts {
		if strings.TrimSpace(f.Text) != "" && Unlocked(f.UnlockedBy, d) {
			out = append(out, f.Text)
		}
	}
	return out
}

// Fragments returns, for every fragment of a persona in item order, the `has` line when the item is carried
// (loose or in a slot) and the `lacks` line otherwise.
func Fragments(frags map[string]Fragment, d *Digest) []string {
	ids := make([]string, 0, len(frags))
	for id := range frags {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	var out []string
	for _, id := range ids {
		line := frags[id].Lacks
		if d != nil && d.Carries(id) {
			line = frags[id].Has
		}
		if strings.TrimSpace(line) != "" {
			out = append(out, line)
		}
	}
	return out
}
