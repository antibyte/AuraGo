package storymaker

import (
	"fmt"
	"strings"
)

// facadeMembers are the members of the restricted drawing object `g` that api.onFrame passes.
var facadeMembers = map[string]bool{
	"save": true, "restore": true, "translate": true, "rotate": true, "scale": true, "alpha": true,
	"fill": true, "stroke": true, "rect": true, "strokeRect": true, "circle": true, "line": true,
	"path": true, "text": true,
}

// facadeHints maps common canvas names to the facade way of doing the same.
var facadeHints = map[string]string{
	"fillStyle":        "%[1]s.fill(color)",
	"strokeStyle":      "%[1]s.stroke(color, width)",
	"lineWidth":        "%[1]s.stroke(color, width)",
	"globalAlpha":      "%[1]s.alpha(a)",
	"fillRect":         "%[1]s.fill(color) then %[1]s.rect(x, y, w, h)",
	"clearRect":        "%[1]s.fill(color) then %[1]s.rect(x, y, w, h)",
	"arc":              "%[1]s.circle(x, y, r)",
	"ellipse":          "%[1]s.circle(x, y, r)",
	"beginPath":        "%[1]s.line(x1, y1, x2, y2) or %[1]s.path('M x y L x y', 'stroke')",
	"moveTo":           "%[1]s.line(x1, y1, x2, y2) or %[1]s.path('M x y L x y', 'stroke')",
	"lineTo":           "%[1]s.line(x1, y1, x2, y2) or %[1]s.path('M x y L x y', 'stroke')",
	"closePath":        "%[1]s.line(x1, y1, x2, y2) or %[1]s.path('M x y L x y Z', 'stroke')",
	"quadraticCurveTo": "%[1]s.path('M x y Q cx cy x y', 'stroke')",
	"bezierCurveTo":    "%[1]s.path('M x y C c1x c1y c2x c2y x y', 'stroke')",
	"fillText":         "%[1]s.text(text, x, y, {size, color})",
	"strokeText":       "%[1]s.text(text, x, y, {size, color})",
}

// facadeNoEffect names the canvas properties that have no equivalent and the option that comes closest.
var facadeNoEffect = map[string]string{
	"lineCap":      "it has no effect here",
	"lineJoin":     "it has no effect here",
	"font":         "use the size and weight options of %[1]s.text(text, x, y, {size, weight, color})",
	"textAlign":    "use the align option of %[1]s.text(text, x, y, {align})",
	"textBaseline": "it has no effect here",
}

var notParamKeywords = map[string]bool{
	"if": true, "for": true, "while": true, "switch": true, "catch": true, "with": true, "return": true,
}

func isPunct(t srcTok, s string) bool { return t.kind == tokPunct && t.text == s }

// checkFacade flags g.<unknown> inside api.onFrame callbacks and bare $palette identifiers.
func checkFacade(toks []srcTok) []BundleError {
	var errs []BundleError
	for i, t := range toks {
		if t.kind != tokIdent || t.text != "onFrame" || i+2 >= len(toks) || !isPunct(toks[i+1], "(") {
			continue
		}
		name, open, end, ok := frameCallback(toks, i+2)
		if !ok {
			continue
		}
		errs = append(errs, facadeUses(toks[open+1:end], name)...)
	}
	errs = append(errs, barePalette(toks)...)
	return errs
}

// frameCallback parses `function [name] (p1, p2) {` or `(p1, p2) => {` at j and returns the facade
// name (p2), the index of the body's `{` and of its matching `}`.
func frameCallback(toks []srcTok, j int) (name string, open, end int, ok bool) {
	if j < len(toks) && toks[j].kind == tokIdent && toks[j].text == "function" {
		j++
		if j < len(toks) && toks[j].kind == tokIdent {
			j++
		}
	}
	if j >= len(toks) || !isPunct(toks[j], "(") {
		return
	}
	var params []string
	depth, expectName := 0, true
	k := j
	for ; k < len(toks); k++ {
		t := toks[k]
		if t.kind == tokPunct {
			switch t.text {
			case "(", "[", "{":
				depth++
				continue
			case ")", "]", "}":
				depth--
			case ",":
				if depth == 1 {
					expectName = true
				}
			}
			if depth == 0 {
				break
			}
			continue
		}
		if depth == 1 && expectName && t.kind == tokIdent {
			params = append(params, t.text)
			expectName = false
		}
	}
	if k >= len(toks) || len(params) < 2 {
		return
	}
	k++
	if k+1 < len(toks) && isPunct(toks[k], "=") && isPunct(toks[k+1], ">") {
		k += 2
	}
	if k >= len(toks) || !isPunct(toks[k], "{") {
		return
	}
	d := 0
	for e := k; e < len(toks); e++ {
		if isPunct(toks[e], "{") {
			d++
		} else if isPunct(toks[e], "}") {
			d--
			if d == 0 {
				return params[1], k, e, true
			}
		}
	}
	return
}

func facadeUses(body []srcTok, g string) []BundleError {
	var errs []BundleError
	for i, t := range body {
		if t.kind != tokIdent || t.text != g {
			continue
		}
		if i > 0 {
			p := body[i-1]
			if p.kind == tokIdent && (p.text == "var" || p.text == "let" || p.text == "const") {
				break // redeclared: stop
			}
			if isPunct(p, ".") && !(i > 1 && isPunct(body[i-2], ".")) {
				continue
			}
		}
		if i+2 >= len(body) || !isPunct(body[i+1], ".") || body[i+2].kind != tokIdent {
			continue
		}
		m := body[i+2]
		if facadeMembers[m.text] {
			continue
		}
		assign := i+3 < len(body) && isPunct(body[i+3], "=") && !(i+4 < len(body) && isPunct(body[i+4], "="))
		errs = append(errs, BundleError{Line: m.line, Column: m.col, Message: facadeMessage(g, m.text, assign)})
	}
	return errs
}

func facadeMessage(g, member string, assign bool) string {
	var b strings.Builder
	if assign {
		fmt.Fprintf(&b, "%s.%s = ... does nothing: %s is not a canvas context.", g, member, g)
	} else {
		fmt.Fprintf(&b, "%s.%s is not part of the drawing object %s: %s is not a canvas context.", g, member, g, g)
	}
	b.WriteString(" It has save, restore, translate, rotate, scale, alpha, fill(color), stroke(color, width), rect, strokeRect, circle, line, path(svgPath, mode) and text.")
	if h, ok := facadeHints[member]; ok {
		fmt.Fprintf(&b, " Use "+h+".", g)
	} else if h, ok := facadeNoEffect[member]; ok {
		fmt.Fprintf(&b, " For %s: "+h+".", member, g)
	} else {
		fmt.Fprintf(&b, " Use %s.fill('$accent') then %s.rect(x, y, w, h).", g, g)
	}
	return b.String()
}

// barePalette flags `$bg` used as a variable when the source never declares it.
func barePalette(toks []srcTok) []BundleError {
	isPalette := func(s string) bool {
		for _, n := range paletteTokenNames {
			if s == "$"+n {
				return true
			}
		}
		return false
	}
	declared := map[string]bool{}
	for i, t := range toks {
		if t.kind != tokIdent || !isPalette(t.text) {
			continue
		}
		if i > 0 && toks[i-1].kind == tokIdent {
			switch toks[i-1].text {
			case "var", "let", "const", "function", "class":
				declared[t.text] = true
			}
		}
		if i+2 < len(toks) && isPunct(toks[i+1], "=") && isPunct(toks[i+2], ">") {
			declared[t.text] = true
		}
	}
	// parameter lists: ( ... ) followed by => or { and preceded by a name or function
	for i, t := range toks {
		if !isPunct(t, "(") {
			continue
		}
		depth, e := 0, i
		for ; e < len(toks); e++ {
			if isPunct(toks[e], "(") {
				depth++
			} else if isPunct(toks[e], ")") {
				depth--
				if depth == 0 {
					break
				}
			}
		}
		if e+1 >= len(toks) {
			continue
		}
		arrow := e+2 < len(toks) && isPunct(toks[e+1], "=") && isPunct(toks[e+2], ">")
		method := isPunct(toks[e+1], "{") && i > 0 && toks[i-1].kind == tokIdent && !notParamKeywords[toks[i-1].text]
		if arrow || method {
			for _, p := range toks[i+1 : e] {
				if p.kind == tokIdent && isPalette(p.text) {
					declared[p.text] = true
				}
			}
		}
	}
	var errs []BundleError
	for i, t := range toks {
		if t.kind != tokIdent || !isPalette(t.text) || declared[t.text] {
			continue
		}
		if i > 0 && isPunct(toks[i-1], ".") && !(i > 1 && isPunct(toks[i-2], ".")) {
			continue
		}
		if i+1 < len(toks) && isPunct(toks[i+1], ":") {
			continue
		}
		errs = append(errs, BundleError{Line: t.line, Column: t.col, Message: fmt.Sprintf(
			"%s is a colour name, not a variable: write it as a string, for example g.fill('%s') or {fill: '%s'}.", t.text, t.text, t.text)})
	}
	return errs
}
