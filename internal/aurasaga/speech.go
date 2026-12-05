package aurasaga

import (
	"strings"
	"unicode"
)

// SpeechChunks splits text into pieces of at most limit characters (runes) for speech synthesis.
// It splits at sentence ends, joins short sentences up to limit and cuts a sentence that is longer
// than limit at the last space before limit (hard at limit when it has none). The same input always
// gives the same chunks. Empty or whitespace-only text gives no chunk; a limit below 1 gives the
// trimmed text as one chunk.
func SpeechChunks(text string, limit int) []string {
	text = strings.TrimSpace(text)
	if text == "" {
		return nil
	}
	if limit < 1 {
		return []string{text}
	}
	var units []string
	for _, sentence := range chunkSentences(text) {
		units = append(units, chunkCut(sentence, limit)...)
	}
	var out []string
	cur := ""
	curLen := 0
	for _, u := range units {
		n := len([]rune(u))
		if cur != "" && curLen+1+n <= limit {
			cur += " " + u
			curLen += 1 + n
			continue
		}
		if cur != "" {
			out = append(out, cur)
		}
		cur, curLen = u, n
	}
	if cur != "" {
		out = append(out, cur)
	}
	return out
}

func chunkIsStop(r rune) bool {
	switch r {
	case '.', '!', '?', '…', '。', '！', '？':
		return true
	}
	return false
}

func chunkIsCJKStop(r rune) bool { return r == '。' || r == '！' || r == '？' }

// chunkSentences splits at a sentence end: a run of end marks followed by white space or the end of
// the text. The CJK end marks need no following space, those scripts do not write one.
func chunkSentences(text string) []string {
	runes := []rune(text)
	var out []string
	start := 0
	for i := 0; i < len(runes); i++ {
		if !chunkIsStop(runes[i]) {
			continue
		}
		j := i
		for j+1 < len(runes) && chunkIsStop(runes[j+1]) {
			j++
		}
		if j+1 == len(runes) || unicode.IsSpace(runes[j+1]) || chunkIsCJKStop(runes[j]) {
			if s := strings.TrimSpace(string(runes[start : j+1])); s != "" {
				out = append(out, s)
			}
			start = j + 1
		}
		i = j
	}
	if s := strings.TrimSpace(string(runes[start:])); s != "" {
		out = append(out, s)
	}
	return out
}

// chunkCut cuts one sentence into pieces of at most limit runes.
func chunkCut(sentence string, limit int) []string {
	runes := []rune(sentence)
	var out []string
	for len(runes) > limit {
		cut := -1
		for i := limit; i >= 1; i-- {
			if unicode.IsSpace(runes[i]) {
				cut = i
				break
			}
		}
		if cut < 0 {
			out = append(out, string(runes[:limit]))
			runes = runes[limit:]
		} else {
			if piece := strings.TrimSpace(string(runes[:cut])); piece != "" {
				out = append(out, piece)
			}
			runes = runes[cut+1:]
		}
		for len(runes) > 0 && unicode.IsSpace(runes[0]) {
			runes = runes[1:]
		}
	}
	if len(runes) > 0 {
		out = append(out, string(runes))
	}
	return out
}
