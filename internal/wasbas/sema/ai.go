package sema

import (
	"bytes"
	"encoding/json"
	"math"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

// Tool Sub declarations (AI plan 2, contracts K6 and K7). A Tool Sub is a
// module-level Sub that the engine may call. Its description and parameter
// descriptions come from the comment block directly above its first line; its
// trigger words become regular expressions that are valid by construction.

func init() {
	finishers = append(finishers, (*checker).aiTools)
}

// aiMaxWords and aiMaxWordLen are the limits of a "When" list (WB2618).
const (
	aiMaxWords   = 24
	aiMaxWordLen = 40
)

// AiParam is one parameter of a tool: the property of its JSON schema.
type AiParam struct {
	Name     string
	Type     string   // string, boolean, integer or number
	Enum     []string // member names of an Enum parameter
	Min, Max string   // formatted range bounds; set when HasRange
	HasRange bool
	Desc     string
	Optional bool
}

// AiTool is one Tool Sub (or one record schema) as the engine sees it.
type AiTool struct {
	Name     string
	Desc     string
	Params   []AiParam
	Triggers []string // the regular expressions of the When words
	Proc     *Proc    // the Tool Sub; nil for a record schema
}

// AiInfo lists the Tool Subs of the user files. Tools is in file-set order and
// then source position: the global number of a tool is its 1-based position.
// Sets[0] is every tool in that order; SetJSON[k] is the tools JSON of set k.
type AiInfo struct {
	Tools   []*AiTool
	Sets    [][]int
	SetJSON []string
	// Records holds the schema of each record Type that Extract fills.
	Records map[*types.StructType]*AiRecord
}

// aiTools is the finisher of the Tool Sub checks: the declaration rules, the
// global numbering and the set-0 JSON.
func (c *checker) aiTools() {
	procs := map[*ast.ProcDecl]*Proc{}
	for _, p := range c.prog.Procs {
		if p.Decl != nil {
			procs[p.Decl] = p
		}
	}
	type entry struct {
		decl *ast.ProcDecl
		tool *AiTool
	}
	var found []entry
	names := map[string]bool{}
	for _, m := range c.prog.Modules {
		if m.isPrelude() || m.File == nil {
			continue
		}
		top := map[*ast.ProcDecl]bool{}
		for _, s := range m.File.Body {
			if d, ok := s.(*ast.ProcDecl); ok {
				top[d] = true
			}
		}
		var decls []*ast.ProcDecl
		ast.Inspect(m.File, func(n ast.Node) bool {
			if d, ok := n.(*ast.ProcDecl); ok && (d.Tool || d.WhenSpan.IsValid()) {
				decls = append(decls, d)
			}
			return true
		})
		for _, d := range decls {
			if d.Name == nil {
				// The parser already reported the missing name (WB1010).
				continue
			}
			if c.qbAt(d.S) {
				// Tool and When are not part of QB (spec 2.11).
				if d.Tool {
					c.report("WB4103", d.ToolSpan, "feature", "Tool")
				}
				if d.WhenSpan.IsValid() {
					c.report("WB4103", d.WhenSpan, "feature", "When")
				}
				continue
			}
			if !d.Tool {
				c.report("WB2619", d.WhenSpan)
				continue
			}
			if !top[d] || d.Function {
				c.report("WB2610", d.ToolSpan)
				continue
			}
			t := c.toolDecl(d, procs[d])
			if key := fold(d.Name.Name); names[key] {
				c.report("WB2616", d.Name.S, "name", d.Name.Name)
				continue
			} else {
				names[key] = true
			}
			found = append(found, entry{d, t})
		}
	}
	sort.SliceStable(found, func(i, j int) bool {
		a, b := found[i].decl.S.Start, found[j].decl.S.Start
		if a.File != b.File {
			return a.File < b.File
		}
		return a.Offset < b.Offset
	})
	info := &AiInfo{Sets: [][]int{{}}}
	for i, e := range found {
		info.Tools = append(info.Tools, e.tool)
		info.Sets[0] = append(info.Sets[0], i+1)
	}
	info.SetJSON = []string{toolsJSON(info.Tools)}
	c.aiAttach(info)
	c.prog.Ai = info
}

// toolDecl checks one module-level Tool Sub and builds its tool. proc is nil
// when the declaration did not reach the procedure list (an earlier error).
func (c *checker) toolDecl(d *ast.ProcDecl, proc *Proc) *AiTool {
	t := &AiTool{Name: d.Name.Name, Proc: proc}
	var file *source.File
	if c.fs != nil {
		file = c.fs.File(d.S.Start.File)
	}
	desc, lines := "", commentBlock(file, d.S.Start.Line)
	pdesc := map[string]string{}
	prange := map[string]string{}
	var line []string
	for _, l := range lines {
		m := aiParamLine.FindStringSubmatch(l)
		if m != nil && toolParam(d, m[1]) {
			key := fold(m[1])
			pdesc[key] = strings.TrimSpace(m[3])
			if m[2] != "" {
				prange[key] = m[2]
			}
			continue
		}
		line = append(line, l)
	}
	desc = strings.TrimSpace(strings.Join(line, " "))
	t.Desc = desc
	if desc == "" {
		c.report("WB3205", d.Name.S, "name", d.Name.Name)
	}
	generic := len(d.TypeParams) > 0
	for i, p := range d.Params {
		if p.Name == nil {
			continue // the parser reported the missing parameter name (WB1010)
		}
		ap := AiParam{Name: p.Name.Name, Optional: p.Optional, Desc: pdesc[fold(p.Name.Name)]}
		var pt types.Type
		if proc != nil && len(proc.Params) == len(d.Params) {
			pt = proc.Params[i].Type
		}
		ok := true
		typeName := ""
		switch {
		case generic:
			ok, typeName = false, "generic"
		case p.ParamArray:
			ok, typeName = false, "ParamArray"
		case p.Mode == ast.ModeByRef:
			ok, typeName = false, "ByRef"
		case p.Array:
			ok, typeName = false, "array"
			if pt != nil {
				typeName = pt.String()
			}
		case pt != nil && !bad(pt):
			var whole bool
			ap.Type, ap.Enum, whole, ok = aiPropType(pt)
			if !ok {
				typeName = pt.String()
			}
			if r, has := prange[fold(p.Name.Name)]; has {
				if ap.Type != "integer" && ap.Type != "number" {
					c.report("WB2615", p.Name.S, "param", p.Name.Name)
				} else if lo, hi, rok := parseRange(r, whole); !rok {
					c.report("WB2615", p.Name.S, "param", p.Name.Name)
				} else {
					ap.HasRange = true
					ap.Min, ap.Max = formatBound(lo, whole), formatBound(hi, whole)
				}
			}
		case pt == nil:
			ap.Type = "string"
		}
		if !ok {
			c.report("WB2611", p.Name.S, "name", d.Name.Name, "param", p.Name.Name, "type", typeName)
		}
		if ap.Type == "" {
			ap.Type = "string"
		}
		t.Params = append(t.Params, ap)
	}
	if len(d.Triggers) > 0 {
		var words []string
		for i, x := range d.Triggers {
			lit, isLit := x.(*ast.StringLit)
			w := ""
			if isLit {
				w = strings.TrimSpace(lit.Value)
			}
			if !isLit || w == "" || utf8.RuneCountInString(w) > aiMaxWordLen || i >= aiMaxWords {
				c.report("WB2618", x.Span(), "n", strconv.Itoa(i+1))
				continue
			}
			words = append(words, w)
		}
		t.Triggers = triggerPatterns(words)
	}
	return t
}

// toolParam reports whether name is a parameter of d, ignoring case.
func toolParam(d *ast.ProcDecl, name string) bool {
	for _, p := range d.Params {
		if p.Name != nil && fold(p.Name.Name) == fold(name) {
			return true
		}
	}
	return false
}

// aiParamLine matches "name: text" and "name [lo To hi]: text" after the
// comment mark; the groups are the name, the range text and the text.
var aiParamLine = regexp.MustCompile(`^([\p{L}_][\p{L}\p{N}_]*)\s*(?:\[([^\]]*)\])?\s*:\s*(.*)$`)

// aiRange matches the text of "[lo To hi]".
var aiRange = regexp.MustCompile(`(?i)^\s*(\S+)\s+to\s+(\S+)\s*$`)

// commentBlock returns the text of the comment lines directly above line
// (1-based), top to bottom, without the comment mark. A blank line or a line
// of code ends the block.
func commentBlock(f *source.File, line int) []string {
	if f == nil {
		return nil
	}
	var out []string
	for n := line - 1; n >= 1; n-- {
		l := strings.TrimSpace(f.LineText(n))
		if !strings.HasPrefix(l, "'") {
			break
		}
		out = append(out, strings.TrimSpace(l[1:]))
	}
	for i, j := 0, len(out)-1; i < j; i, j = i+1, j-1 {
		out[i], out[j] = out[j], out[i]
	}
	return out
}

// aiPropType maps a parameter type to its JSON type (K7). whole is set for the
// whole number types.
func aiPropType(t types.Type) (jt string, enum []string, whole, ok bool) {
	switch t.Kind() {
	case types.String:
		return "string", nil, false, true
	case types.Boolean:
		return "boolean", nil, false, true
	case types.Byte, types.SByte, types.Short, types.UShort, types.Integer, types.Long:
		return "integer", nil, true, true
	case types.Single, types.Double:
		return "number", nil, false, true
	case types.Enum:
		if e, isEnum := t.(*types.EnumType); isEnum {
			for _, m := range e.Members {
				enum = append(enum, m.Name)
			}
			return "string", enum, false, true
		}
	}
	return "", nil, false, false
}

// parseRange reads "lo To hi" as numbers; whole bounds must be whole numbers.
func parseRange(text string, whole bool) (lo, hi float64, ok bool) {
	m := aiRange.FindStringSubmatch(text)
	if m == nil {
		return 0, 0, false
	}
	var v [2]float64
	for i, s := range m[1:] {
		if strings.Trim(s, "0123456789+-.eE") != "" {
			return 0, 0, false
		}
		f, err := strconv.ParseFloat(s, 64)
		if err != nil || math.IsInf(f, 0) || math.IsNaN(f) || (whole && (f != math.Trunc(f) || math.Abs(f) > 1<<53)) {
			return 0, 0, false
		}
		v[i] = f
	}
	return v[0], v[1], v[0] <= v[1]
}

// formatBound writes a range bound: whole types as integers, the others with
// the shortest 'g' form.
func formatBound(v float64, whole bool) string {
	if whole {
		return strconv.FormatInt(int64(v), 10)
	}
	return strconv.FormatFloat(v, 'g', -1, 64)
}

// jsonString quotes s like encoding/json without HTML escaping.
func jsonString(s string) string {
	var b bytes.Buffer
	e := json.NewEncoder(&b)
	e.SetEscapeHTML(false)
	_ = e.Encode(s)
	return strings.TrimSuffix(b.String(), "\n")
}

// toolJSON writes one tool in the key order of K7.
func toolJSON(t *AiTool) string {
	var b strings.Builder
	b.WriteString(`{"name":` + jsonString(t.Name) + `,"description":` + jsonString(t.Desc))
	b.WriteString(`,"parameters":{"type":"object","properties":{`)
	var req []string
	for i, p := range t.Params {
		if i > 0 {
			b.WriteByte(',')
		}
		b.WriteString(jsonString(p.Name) + `:{"type":` + jsonString(p.Type))
		if len(p.Enum) > 0 {
			b.WriteString(`,"enum":[`)
			for j, e := range p.Enum {
				if j > 0 {
					b.WriteByte(',')
				}
				b.WriteString(jsonString(e))
			}
			b.WriteByte(']')
		}
		if p.HasRange {
			b.WriteString(`,"minimum":` + p.Min + `,"maximum":` + p.Max)
		}
		if p.Desc != "" {
			b.WriteString(`,"description":` + jsonString(p.Desc))
		}
		b.WriteByte('}')
		if !p.Optional {
			req = append(req, jsonString(p.Name))
		}
	}
	b.WriteString(`},"required":[` + strings.Join(req, ",") + `]}`)
	if len(t.Triggers) > 0 {
		b.WriteString(`,"triggers":[`)
		for i, tr := range t.Triggers {
			if i > 0 {
				b.WriteByte(',')
			}
			b.WriteString(jsonString(tr))
		}
		b.WriteByte(']')
	}
	b.WriteByte('}')
	return b.String()
}

// toolsJSON writes a tool set: a JSON array of tools.
func toolsJSON(tools []*AiTool) string {
	parts := make([]string, len(tools))
	for i, t := range tools {
		parts[i] = toolJSON(t)
	}
	return "[" + strings.Join(parts, ",") + "]"
}

// recordSchema builds the schema of an Extract record (K7): one tool named
// after the Type, described by the comment block above it, with every field
// optional and no triggers. ok is false when a field has a type the model
// cannot fill (an array, an object or a nested Type).
func recordSchema(fs *source.FileSet, st *types.StructType) (string, bool) {
	var file *source.File
	if fs != nil {
		file = fs.File(st.Decl.Start.File)
	}
	fdesc := map[string]string{}
	frange := map[string]string{}
	var line []string
	for _, l := range commentBlock(file, st.Decl.Start.Line) {
		if m := aiParamLine.FindStringSubmatch(l); m != nil && recordField(st, m[1]) {
			key := fold(m[1])
			fdesc[key] = strings.TrimSpace(m[3])
			if m[2] != "" {
				frange[key] = m[2]
			}
			continue
		}
		line = append(line, l)
	}
	t := &AiTool{Name: st.Name, Desc: strings.TrimSpace(strings.Join(line, " "))}
	for _, f := range st.Fields {
		if len(f.Dims) > 0 || f.Type == nil {
			return "", false
		}
		ap := AiParam{Name: f.Name, Optional: true, Desc: fdesc[fold(f.Name)]}
		var whole, ok bool
		ap.Type, ap.Enum, whole, ok = aiPropType(f.Type)
		if !ok {
			return "", false
		}
		if r, has := frange[fold(f.Name)]; has && (ap.Type == "integer" || ap.Type == "number") {
			if lo, hi, rok := parseRange(r, whole); rok {
				ap.HasRange, ap.Min, ap.Max = true, formatBound(lo, whole), formatBound(hi, whole)
			}
		}
		t.Params = append(t.Params, ap)
	}
	return toolsJSON([]*AiTool{t}), true
}

// recordField reports whether name is a field of st, ignoring case.
func recordField(st *types.StructType, name string) bool {
	for _, f := range st.Fields {
		if fold(f.Name) == fold(name) {
			return true
		}
	}
	return false
}

// triggerPatterns turns the trigger words of one Tool Sub into at most two
// regular expressions (spec 2.7). Words that start with an ASCII letter, digit
// or "_" share "\b(w1|w2)", all other words "(^|[^A-Za-z0-9_])(w1|w2)", because
// "\b" is ASCII only in the engine. The engine matches without case, and an
// inline flag would abort it, so none is written; a non-ASCII letter with a
// one-letter case partner becomes the group "(lower|Upper)".
func triggerPatterns(words []string) []string {
	var ascii, other []string
	for _, w := range words {
		w = strings.TrimSpace(w)
		if w == "" {
			continue
		}
		r, _ := utf8.DecodeRuneInString(w)
		if r < utf8.RuneSelf && (r == '_' || unicode.IsLetter(r) || unicode.IsDigit(r)) {
			ascii = append(ascii, triggerWord(w))
		} else {
			other = append(other, triggerWord(w))
		}
	}
	var out []string
	if len(ascii) > 0 {
		out = append(out, `\b(`+strings.Join(ascii, "|")+`)`)
	}
	if len(other) > 0 {
		out = append(out, `(^|[^A-Za-z0-9_])(`+strings.Join(other, "|")+`)`)
	}
	return out
}

// triggerWord escapes one word for the engine's regular expression dialect.
func triggerWord(w string) string {
	var b strings.Builder
	space := false
	for _, r := range w {
		if unicode.IsSpace(r) {
			if !space {
				b.WriteString(`\s+`)
			}
			space = true
			continue
		}
		space = false
		switch {
		case strings.ContainsRune(`\^$.|?*+()[]{}`, r):
			b.WriteByte('\\')
			b.WriteRune(r)
		case r >= utf8.RuneSelf && unicode.IsLetter(r):
			lo, up := unicode.ToLower(r), unicode.ToUpper(r)
			if lo != up {
				b.WriteString("(" + string(lo) + "|" + string(up) + ")")
			} else {
				b.WriteRune(r)
			}
		default:
			b.WriteRune(r)
		}
	}
	return b.String()
}
