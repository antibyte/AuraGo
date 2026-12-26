package server

import "strings"

// Bound the total growth from repeating the capability prefix in one resource.
type homepagePreviewScope struct {
	base      string
	remaining int
}

func newHomepagePreviewScope(base string) *homepagePreviewScope {
	return &homepagePreviewScope{base: base, remaining: 8 << 20}
}

func (s *homepagePreviewScope) local(value string) bool {
	if !strings.HasPrefix(value, "/") || strings.HasPrefix(value, "//") || strings.HasPrefix(value, "/\\") || len(s.base) > s.remaining {
		return false
	}
	s.remaining -= len(s.base)
	return true
}

func previewSpace(c byte) bool {
	return c == ' ' || c == '\t' || c == '\n' || c == '\r' || c == '\f'
}

// A srcset URL is a non-space token. Commas within it (notably in data:
// images) are content; trailing commas and commas after descriptors end it.
func (s *homepagePreviewScope) srcset(src string) string {
	var out strings.Builder
	last := 0
	for i := 0; i < len(src); {
		if previewSpace(src[i]) || src[i] == ',' {
			i++
			continue
		}
		start := i
		for i < len(src) && !previewSpace(src[i]) {
			i++
		}
		if s.local(src[start:i]) {
			out.WriteString(src[last:start])
			out.WriteString(s.base)
			last = start + 1
		}
		if src[i-1] != ',' {
			for i < len(src) && src[i] != ',' {
				i++
			}
		}
	}
	if last == 0 {
		return src
	}
	out.WriteString(src[last:])
	return out.String()
}

// Skip a quoted CSS string or an unquoted url() argument, including escapes.
func previewCSSSkip(src string, i int, end byte) int {
	for i < len(src) {
		c := src[i]
		i++
		if c == end {
			break
		}
		if c == '\\' && i < len(src) {
			i++
		}
	}
	return i
}

func previewCSSName(c byte) bool {
	return c >= 'A' && c <= 'Z' || c >= 'a' && c <= 'z' || c >= '0' && c <= '9' || c == '_' || c == '-' || c >= 128
}

// Only prefix actual url() arguments and quoted @import addresses. Preserve
// comments, quoted content, data URIs, descriptors and relative references.
func (s *homepagePreviewScope) css(src string) string {
	var out strings.Builder
	last := 0
	for i := 0; i < len(src); {
		switch {
		case strings.HasPrefix(src[i:], "/*"):
			n := strings.Index(src[i+2:], "*/")
			if n < 0 {
				i = len(src)
			} else {
				i += n + 4
			}
			continue
		case src[i] == '"' || src[i] == '\'':
			i = previewCSSSkip(src, i+1, src[i])
			continue
		case src[i] == '\\':
			i += 2
			continue
		}
		url := (i == 0 || !previewCSSName(src[i-1])) && i+4 <= len(src) && strings.EqualFold(src[i:i+4], "url(")
		if url {
			i += 4
		} else if i+7 <= len(src) && strings.EqualFold(src[i:i+7], "@import") {
			i += 7
		} else {
			i++
			continue
		}
		for i < len(src) && previewSpace(src[i]) {
			i++
		}
		if i >= len(src) {
			break
		}
		end := byte(')')
		if src[i] == '"' || src[i] == '\'' {
			end = src[i]
			i++
		} else if !url {
			continue // @import url(...) is handled in the next iteration.
		}
		if s.local(src[i:]) {
			out.WriteString(src[last:i])
			out.WriteString(s.base)
			last = i + 1
		}
		i = previewCSSSkip(src, i, end)
	}
	if last == 0 {
		return src
	}
	out.WriteString(src[last:])
	return out.String()
}
