package rules

import (
	"strings"
	"unicode"
	"unicode/utf8"
)

// Endings a keyword may carry: plurals, German inflection and the possessive.
var keywordEndings = [...]string{"", "s", "es", "n", "en", "'s", "\u2019s"}

// containsKeyword reports whether keyword stands in text as whole words. Both
// arguments must be lower case. Any run of white space in text matches the
// space between two words of the keyword.
func containsKeyword(text, keyword string) bool {
	first, rest := nextWord(keyword)
	if first == "" {
		return false
	}
	startRune, _ := utf8.DecodeRuneInString(first)
	for from := 0; ; {
		i := strings.Index(text[from:], first)
		if i < 0 {
			return false
		}
		start := from + i
		from = start + 1
		if isWordRune(startRune) {
			if before, _ := utf8.DecodeLastRuneInString(text[:start]); isWordRune(before) {
				continue
			}
		}
		if keywordEndsAt(text[start+len(first):], rest, keyword) {
			return true
		}
	}
}

// keywordEndsAt matches the remaining words of keyword against the start of
// tail and then requires the end of a word.
func keywordEndsAt(tail, rest, keyword string) bool {
	for {
		word, remaining := nextWord(rest)
		if word == "" {
			break
		}
		trimmed := strings.TrimLeftFunc(tail, unicode.IsSpace)
		if len(trimmed) == len(tail) || !strings.HasPrefix(trimmed, word) {
			return false
		}
		tail, rest = trimmed[len(word):], remaining
	}
	last, _ := utf8.DecodeLastRuneInString(strings.TrimRightFunc(keyword, unicode.IsSpace))
	if !isWordRune(last) {
		return true
	}
	inflects := unicode.IsLetter(last) && letterCount(keyword) >= 4
	for _, ending := range keywordEndings {
		if ending != "" && !inflects {
			break
		}
		if after, ok := strings.CutPrefix(tail, ending); ok {
			if next, _ := utf8.DecodeRuneInString(after); !isWordRune(next) {
				return true
			}
		}
	}
	return false
}

func nextWord(s string) (word, rest string) {
	s = strings.TrimLeftFunc(s, unicode.IsSpace)
	if i := strings.IndexFunc(s, unicode.IsSpace); i >= 0 {
		return s[:i], s[i:]
	}
	return s, ""
}

// isWordRune reports whether r continues a word. Characters of scripts written
// without spaces (and Korean, which attaches particles) count as boundaries.
func isWordRune(r rune) bool {
	if r == '_' {
		return true
	}
	if r == utf8.RuneError || !(unicode.IsLetter(r) || unicode.IsDigit(r) || unicode.IsMark(r)) {
		return false
	}
	// U+30FC and U+FF70, the Japanese long vowel marks, belong to no script table.
	return r != '\u30fc' && r != '\uff70' &&
		!unicode.In(r, unicode.Han, unicode.Hiragana, unicode.Katakana, unicode.Thai, unicode.Hangul)
}

func letterCount(s string) int {
	n := 0
	for _, r := range s {
		if unicode.IsLetter(r) {
			n++
		}
	}
	return n
}
