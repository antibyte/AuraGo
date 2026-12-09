package lexer

import "strings"

// softBreak is a line break inside brackets. It lies before toks[at] and covers
// src[start:end]; a block comment gives an empty one.
type softBreak struct{ at, start, end int }

// promote turns the line breaks of multi-line lambda bodies inside brackets
// into NEWLINE tokens (contract C6); every other break inside brackets stays
// suppressed.
func (lx *lexer) promote() {
	keep := lambdaBreaks(lx.toks, lx.soft)
	if len(keep) == 0 {
		return
	}
	out := make([]Token, 0, len(lx.toks)+len(keep))
	j := 0
	for i, t := range lx.toks {
		for ; j < len(keep) && keep[j].at == i; j++ {
			b := keep[j]
			out = append(out, Token{Kind: NEWLINE, Span: lx.f.SpanAt(b.start, b.end), Text: lx.src[b.start:b.end]})
		}
		out = append(out, t)
	}
	lx.toks = out
}

// lambdaBreaks returns the breaks that lie in the body of a multi-line lambda,
// at the bracket depth of its Sub or Function token, between the end of the
// header and its End Sub or End Function. A lambda that is still open when its
// bracket closes is dropped.
func lambdaBreaks(toks []Token, soft []softBreak) []softBreak {
	if len(soft) == 0 {
		return nil
	}
	breakAt := make(map[int]bool, len(soft))
	for _, b := range soft {
		breakAt[b.at] = true
	}
	var keep []softBreak
	var open []int // bracket depth of each unfinished lambda body
	depth, s := 0, 0
	for i := 0; i < len(toks); i++ {
		for ; s < len(soft) && soft[s].at <= i; s++ {
			if n := len(open); n > 0 && open[n-1] == depth {
				keep = append(keep, soft[s])
			}
		}
		switch toks[i].Kind {
		case LPAREN, LBRACE:
			depth++
		case RPAREN, RBRACE:
			if depth > 0 {
				depth--
			}
			for len(open) > 0 && open[len(open)-1] > depth {
				open = open[:len(open)-1]
			}
		case END:
			n := len(open)
			if n > 0 && open[n-1] == depth && i+1 < len(toks) && (toks[i+1].Kind == SUB || toks[i+1].Kind == FUNCTION) {
				open = open[:n-1]
				i++
			}
		case SUB, FUNCTION:
			if depth > 0 && lambdaStart(toks, i) && multiLine(toks, i, breakAt) {
				open = append(open, depth)
			}
		}
	}
	return keep
}

// lambdaStart reports whether the Sub or Function at toks[i] starts a lambda:
// "(" follows, and End, Exit, As or the word Of does not precede it.
func lambdaStart(toks []Token, i int) bool {
	if i+1 >= len(toks) || toks[i+1].Kind != LPAREN {
		return false
	}
	if i == 0 {
		return true
	}
	switch prev := toks[i-1]; prev.Kind {
	case END, EXIT, AS:
		return false
	case IDENT:
		return prev.Suffix != 0 || !strings.EqualFold(prev.Text, "of")
	}
	return true
}

// multiLine reports whether a line break inside the brackets follows the
// lambda header at toks[i]. After the matching ")" an optional "As <type>" is
// skipped. The break must come next, and the token after it must not be ")",
// "}", "," or the end of the file.
func multiLine(toks []Token, i int, breakAt map[int]bool) bool {
	k, depth := i+1, 0
	for ; k < len(toks); k++ {
		switch toks[k].Kind {
		case LPAREN, LBRACE:
			depth++
		case RPAREN, RBRACE:
			depth--
		case EOF:
			return false
		}
		if depth == 0 {
			break
		}
	}
	k++
	if k < len(toks) && toks[k].Kind == AS {
		for k, depth = k+1, 0; k < len(toks); k++ {
			kind := toks[k].Kind
			if depth == 0 && (breakAt[k] || kind == RPAREN || kind == RBRACE || kind == COMMA || kind == EOF) {
				break
			}
			switch kind {
			case LPAREN, LBRACE:
				depth++
			case RPAREN, RBRACE:
				depth--
			}
		}
	}
	if k >= len(toks) || !breakAt[k] {
		return false
	}
	switch toks[k].Kind {
	case RPAREN, RBRACE, COMMA, EOF:
		return false
	}
	return true
}
