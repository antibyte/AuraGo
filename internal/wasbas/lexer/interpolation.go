package lexer

// interpolated scans the raw contents. Expression parsing and format validation
// belong to the parser, which can retain source locations for each part.
func (lx *lexer) interpolated() {
	start := lx.pos
	i := start + 2
	depth := 0
	quoted := false
	for i < len(lx.src) && lx.src[i] != '\n' && lx.src[i] != '\r' {
		c := lx.src[i]
		if c == '"' {
			if lx.at(i+1) == '"' {
				i += 2
				continue
			}
			if depth == 0 {
				lx.pos = i + 1
				lx.emit(INTERPOLATED, start, lx.pos, lx.src[start+2:i], 0)
				return
			}
			quoted = !quoted
		} else if !quoted {
			if depth == 0 && (c == '{' || c == '}') && lx.at(i+1) == c {
				i += 2
				continue
			}
			if c == '{' {
				depth++
			}
			if c == '}' && depth > 0 {
				depth--
			}
		}
		i++
	}
	lx.errorAt(start, i, "WB1002")
	lx.pos = i
	lx.emit(INTERPOLATED, start, i, lx.src[start+2:i], 0)
}
