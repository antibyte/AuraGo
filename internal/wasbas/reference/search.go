package reference

import (
	"strings"

	"aurago/internal/wasbas/builtins"
)

// Hit is one search result (Part 0 section 4.4).
type Hit struct {
	Kind      string `json:"kind"`                // "builtin" or "topic"
	Name      string `json:"name"`                // builtin name or topic id
	Title     string `json:"title,omitempty"`     // topics
	Signature string `json:"signature,omitempty"` // builtins: first signature label
	Doc       string `json:"doc"`                 // EN
	Example   string `json:"example,omitempty"`
}

// Search ranks builtins and topics for query, case-insensitively and with
// surrounding blanks ignored:
//   - rank 0: an exact builtin name or alias, or topic id;
//   - rank 1: a prefix of one of them;
//   - rank 2: an exact topic keyword;
//   - rank 3: a substring of a builtin name, alias or doc, or of a topic id,
//     title or body.
//
// Within a rank, builtins come first in registry order, then topics in order.
// limit is clamped to 1..25 (0 gives 10). An empty query returns every topic
// in order and ignores limit. The result is never nil.
func Search(query string, limit int) []Hit {
	q := strings.ToLower(strings.TrimSpace(query))
	if q == "" {
		out := make([]Hit, 0, len(topics))
		for _, tp := range topics {
			out = append(out, topicHit(tp))
		}
		return out
	}
	if limit == 0 {
		limit = 10
	}
	limit = min(max(limit, 1), 25)
	var ranks [4][]Hit
	for _, b := range builtins.All {
		if r := builtinRank(b, q); r >= 0 {
			ranks[r] = append(ranks[r], builtinHit(b))
		}
	}
	for _, tp := range topics {
		if r := topicRank(tp, q); r >= 0 {
			ranks[r] = append(ranks[r], topicHit(tp))
		}
	}
	out := []Hit{}
	for _, hits := range ranks {
		for _, h := range hits {
			if len(out) == limit {
				return out
			}
			out = append(out, h)
		}
	}
	return out
}

// builtinRank returns the rank of b for the lower-case query q, or -1.
func builtinRank(b *builtins.Builtin, q string) int {
	rank := -1
	for _, n := range append([]string{b.Name}, b.Aliases...) {
		n = strings.ToLower(n)
		switch {
		case n == q:
			return 0
		case strings.HasPrefix(n, q):
			rank = 1
		case rank < 0 && strings.Contains(n, q):
			rank = 3
		}
	}
	if rank < 0 && strings.Contains(strings.ToLower(b.DocEN), q) {
		rank = 3
	}
	return rank
}

// topicRank returns the rank of tp for the lower-case query q, or -1.
func topicRank(tp topic, q string) int {
	id := strings.ToLower(tp.ID)
	switch {
	case id == q:
		return 0
	case strings.HasPrefix(id, q):
		return 1
	}
	for _, k := range tp.Keywords {
		if strings.EqualFold(k, q) {
			return 2
		}
	}
	for _, s := range []string{id, tp.Title, tp.Body} {
		if strings.Contains(strings.ToLower(s), q) {
			return 3
		}
	}
	return -1
}

// builtinHit describes b with its English doc and its first signature.
func builtinHit(b *builtins.Builtin) Hit {
	h := Hit{Kind: "builtin", Name: b.Name, Doc: b.DocEN, Example: b.Example}
	if sigs := signatures(b); len(sigs) > 0 {
		h.Signature = sigs[0].Label
	}
	return h
}

// topicHit describes one topic.
func topicHit(tp topic) Hit {
	return Hit{Kind: "topic", Name: tp.ID, Title: tp.Title, Doc: tp.Body, Example: tp.Example}
}
