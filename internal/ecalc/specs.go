package ecalc

import (
	"errors"
	"fmt"
	"io/fs"
	"math"
	"regexp"
	"sort"
	"strings"
	"unicode/utf8"

	"gopkg.in/yaml.v3"
)

// Key data ("Kenndaten") of the pinout items: catalog/specparams.yaml is the dictionary of the parameters (id, section,
// symbol, names, dimension, unit), and an item or a variant lists its `specs` against it. The values are quoted strings
// with a unit that Units.Parse reads ("45 V", "44 mΩ", "-55 °C") and are stored in SI.

// Sections of the key data, in display order.
const (
	specInfo  = "info"
	specLimit = "limit"
	specChar  = "char"
)

var specSections = []string{specInfo, specLimit, specChar}

const (
	specTextDim   = "text" // the dimension of a parameter that holds a text
	maxSpecSymbol = 16
	maxSpecs      = 40
)

// SpecParam is one entry of the dictionary specparams.yaml. Dim is a dimension of units.yaml or "text"; Unit is "" (the
// SI prefix is chosen automatically) or an explicit unit of the dimension (degC, degCW, pct); Summary marks the parameters
// that may appear in the one-line summary (SpecSummary). Order is the position in the file.
type SpecParam struct {
	ID, Section, Symbol string
	Name                Text
	Dim, Unit           string
	Summary             bool
	Order               int
}

// Numeric reports whether the parameter holds numbers (min, typ, max) rather than a text.
func (p *SpecParam) Numeric() bool { return p.Dim != specTextDim }

// Spec is one key-data entry of an item or a variant. A numeric spec has at least one of Min, Typ and Max (SI values, nil
// when unused), a text spec has Text. Cond is the condition the value holds under ("" = none).
type Spec struct {
	Param         string
	Min, Typ, Max *float64
	Text, Cond    Text
}

// key identifies a spec inside a list: the parameter and the English condition.
func (s Spec) key() string { return s.Param + "\x00" + s.Cond["en"] }

// SpecParam returns the dictionary entry with the given id, or nil.
func (c *Catalog) SpecParam(id string) *SpecParam { return c.specByID[id] }

type rawSpecParam struct {
	ID      string `yaml:"id"`
	Section string `yaml:"section"`
	Symbol  string `yaml:"symbol"`
	Name    Text   `yaml:"name"`
	Dim     string `yaml:"dim"`
	Unit    string `yaml:"unit"`
	Summary bool   `yaml:"summary"`
}

type rawSpec struct {
	Param string    `yaml:"param"`
	Min   yaml.Node `yaml:"min"`
	Typ   yaml.Node `yaml:"typ"`
	Max   yaml.Node `yaml:"max"`
	Text  yaml.Node `yaml:"text"`
	Cond  yaml.Node `yaml:"cond"`
}

// specParams reads specparams.yaml. The file is optional like pinstyles.yaml; without it every `specs` entry fails with an
// unknown parameter.
func (l *loader) specParams(fsys fs.FS, cat *Catalog) {
	if _, err := fs.Stat(fsys, "specparams.yaml"); err != nil {
		if !errors.Is(err, fs.ErrNotExist) {
			l.fail("specparams.yaml: %v", err)
		}
		return
	}
	raws, ok := readItems[rawSpecParam](l, fsys, "specparams.yaml")
	if !ok {
		return
	}
	for i, r := range raws {
		before := len(l.errs)
		label := r.ID
		if label == "" {
			label = fmt.Sprintf("entry %d", i+1)
		}
		fail := func(format string, args ...any) {
			l.errs = append(l.errs, fmt.Errorf("specparams.yaml: %s: %s", label, fmt.Sprintf(format, args...)))
		}
		switch {
		case !idRe.MatchString(r.ID):
			fail("id must match %s", idRe)
		case len(r.ID) > maxIDLength:
			fail("id must be at most %d characters", maxIDLength)
		case cat.specByID[r.ID] != nil:
			fail("id is used twice")
		}
		if !contains(specSections, r.Section) {
			fail("section must be one of %s, got %q", strings.Join(specSections, ", "), r.Section)
		}
		if utf8.RuneCountInString(r.Symbol) > maxSpecSymbol || strings.TrimSpace(r.Symbol) != r.Symbol {
			fail("symbol must be at most %d characters without surrounding spaces", maxSpecSymbol)
		}
		l.checkText("specparams.yaml: "+label+": name", r.Name, docLocales)
		switch d := l.units.Dim(r.Dim); {
		case r.Dim == specTextDim:
			if r.Unit != "" {
				fail("a text parameter has no unit")
			}
		case d == nil:
			fail("dim must be a dimension of units.yaml or text, got %q", r.Dim)
		case d.Integer:
			fail("dim %s is an integer dimension; use number", r.Dim)
		case r.Unit != "":
			if un := d.Unit(r.Unit); un == nil || un.Radix != 0 {
				fail("unit %q is not an explicit unit of %s", r.Unit, r.Dim)
			}
		}
		if len(l.errs) > before {
			continue
		}
		p := &SpecParam{ID: r.ID, Section: r.Section, Symbol: r.Symbol, Name: r.Name, Dim: r.Dim, Unit: r.Unit, Summary: r.Summary, Order: len(cat.SpecParams)}
		cat.SpecParams = append(cat.SpecParams, p)
		cat.specByID[p.ID] = p
	}
}

var bareNumberRe = regexp.MustCompile(`^[+-]?([0-9]+([.,][0-9]*)?|[.,][0-9]+)([eE][+-]?[0-9]+)?$`)

// specs validates and converts one list of specs; what names the list in messages. The result is in dictionary order.
func (l *loader) specs(fail func(string, ...any), text func(string, Text, []string), what string, raws []rawSpec, cat *Catalog) []Spec {
	if len(raws) > maxSpecs {
		fail("%s: at most %d specs, got %d", what, maxSpecs, len(raws))
	}
	out := make([]Spec, 0, len(raws))
	seen := map[string]bool{}
	for i, rs := range raws {
		label := fmt.Sprintf("%s: spec %d (%s)", what, i+1, rs.Param)
		param := cat.specByID[rs.Param]
		if param == nil {
			fail("%s: unknown parameter (see specparams.yaml)", label)
			continue
		}
		bad := len(l.errs)
		sp := Spec{Param: rs.Param}
		if rs.Cond.Kind != 0 {
			sp.Cond = specText(fail, text, label+": cond", &rs.Cond)
		}
		if param.Numeric() {
			if rs.Text.Kind != 0 {
				fail("%s: a numeric parameter has no text", label)
			}
			sp.Min = l.specNumber(fail, label, "min", &rs.Min, param)
			sp.Typ = l.specNumber(fail, label, "typ", &rs.Typ, param)
			sp.Max = l.specNumber(fail, label, "max", &rs.Max, param)
			switch {
			case sp.Min == nil && sp.Typ == nil && sp.Max == nil:
				fail("%s: at least one of min, typ and max is required", label)
			case param.Section == specLimit && sp.Typ != nil:
				fail("%s: a limit has no typ", label)
			}
			if !specOrdered(sp) {
				fail("%s: min, typ and max must satisfy min <= typ <= max", label)
			}
		} else {
			if rs.Min.Kind != 0 || rs.Typ.Kind != 0 || rs.Max.Kind != 0 {
				fail("%s: a text parameter has no min, typ or max", label)
			}
			if rs.Text.Kind == 0 {
				fail("%s: text is required", label)
			} else {
				sp.Text = specText(fail, text, label+": text", &rs.Text)
			}
		}
		if k := sp.key(); seen[k] {
			if sp.Cond["en"] == "" {
				fail("%s: the parameter is listed twice without a condition", label)
			} else {
				fail("%s: the parameter is listed twice with the condition %q", label, sp.Cond["en"])
			}
		} else {
			seen[k] = true
		}
		if len(l.errs) > bad {
			continue
		}
		out = append(out, sp)
	}
	cat.sortSpecs(out)
	return out
}

// specText reads a string or a language mapping with the required English text.
func specText(fail func(string, ...any), text func(string, Text, []string), what string, n *yaml.Node) Text {
	switch {
	case n.Kind == yaml.ScalarNode && n.Tag == "!!str":
		if strings.TrimSpace(n.Value) == "" {
			fail("%s: must not be empty", what)
			return nil
		}
		return Text{"en": n.Value}
	case n.Kind == yaml.MappingNode:
		var t Text
		if err := decodeNode(n, &t); err != nil {
			fail("%s: %v", what, err)
			return nil
		}
		text(what, t, []string{"en"})
		return t
	}
	fail("%s: a string (quote numbers) or a mapping of languages is required (line %d)", what, n.Line)
	return nil
}

// specNumber reads one bound of a numeric spec: a quoted string that Units.Parse reads in the dimension of the parameter.
// A bare number is refused when the dimension has a symbol or the parameter an explicit unit ("150" must not become 150 K).
func (l *loader) specNumber(fail func(string, ...any), label, field string, n *yaml.Node, param *SpecParam) *float64 {
	if n.Kind == 0 {
		return nil
	}
	if n.Kind != yaml.ScalarNode || n.Tag != "!!str" {
		fail("%s: %s must be a quoted string with its unit, for example \"45 V\" (line %d)", label, field, n.Line)
		return nil
	}
	d := l.units.Dim(param.Dim)
	if bareNumberRe.MatchString(strings.Join(strings.Fields(n.Value), "")) && (d.Symbol != "" || param.Unit != "") {
		fail("%s: %s %q has no unit", label, field, n.Value)
		return nil
	}
	v, err := l.units.Parse(n.Value, param.Dim, "")
	if err != nil {
		fail("%s: %s: %v", label, field, err)
		return nil
	}
	return &v
}

// sortSpecs puts a list in dictionary order; specs of one parameter keep their order.
func (c *Catalog) sortSpecs(list []Spec) {
	sort.SliceStable(list, func(i, j int) bool { return c.specByID[list[i].Param].Order < c.specByID[list[j].Param].Order })
}

// mergeSpecs returns the effective list of a variant: the item's specs, those of the variant replacing the ones with the
// same parameter and English condition, and the rest added; in dictionary order.
func (c *Catalog) mergeSpecs(item, own []Spec) []Spec {
	out := append([]Spec{}, item...)
	for _, s := range own {
		replaced := false
		for i := range out {
			if out[i].key() == s.key() {
				out[i], replaced = s, true
				break
			}
		}
		if !replaced {
			out = append(out, s)
		}
	}
	c.sortSpecs(out)
	return out
}

// SpecsOf returns the effective key data of a variant, "" meaning the item or the first variant: the specs of the item with
// those of the variant replacing the ones with the same parameter and condition and the rest added, in dictionary order.
// It is nil for a variant that the item does not have.
func (p *Pinout) SpecsOf(variant string) []Spec {
	if len(p.Variants) == 0 {
		if variant != "" {
			return nil
		}
		return p.Specs
	}
	for i, v := range p.Variants {
		if v.ID == variant || (variant == "" && i == 0) {
			return v.EffectiveSpecs
		}
	}
	return nil
}

// ---- values as text --------------------------------------------------------------------------------------------

// specNumberText writes one SI value in the unit of the parameter with up to 9 significant digits.
func (c *Catalog) specNumberText(v float64, p *SpecParam) string {
	return c.Units.Format(v, p.Dim, p.Unit, 9)
}

// specValueText writes the value of a spec in one line: a text as it is, a limit as its maximum ("45 V"), a
// characteristic as "min … max (typ. t)" or, with one bound, behind "min.", "typ." or "max.".
func (c *Catalog) specValueText(s Spec, p *SpecParam, lang string) string {
	if !p.Numeric() {
		return s.Text.in(lang)
	}
	f := func(v *float64) string { return c.specNumberText(*v, p) }
	switch {
	case s.Min != nil && s.Max != nil:
		out := f(s.Min) + " … " + f(s.Max)
		if s.Typ != nil {
			out += " (typ. " + f(s.Typ) + ")"
		}
		return out
	case s.Min != nil && s.Typ != nil:
		return "min. " + f(s.Min) + ", typ. " + f(s.Typ)
	case s.Typ != nil && s.Max != nil:
		return "typ. " + f(s.Typ) + ", max. " + f(s.Max)
	case s.Max != nil:
		if p.Section == specLimit {
			return f(s.Max)
		}
		return "max. " + f(s.Max)
	case s.Typ != nil:
		return "typ. " + f(s.Typ)
	case s.Min != nil:
		return "min. " + f(s.Min)
	}
	return ""
}

// specSummaryNumber is the value of a numeric spec in the one-line summary: the typical value when there is one, for a
// limit the maximum, with both bounds the range "min … max" (the unit once when both carry the same), else the one bound.
func (c *Catalog) specSummaryNumber(s Spec, p *SpecParam) string {
	f := func(v *float64) string { return c.specNumberText(*v, p) }
	switch {
	case s.Typ != nil:
		return f(s.Typ)
	case s.Max != nil && (p.Section == specLimit || s.Min == nil):
		return f(s.Max)
	case s.Min != nil && s.Max != nil:
		lo, hi := f(s.Min), f(s.Max)
		if i, j := strings.LastIndex(lo, " "), strings.LastIndex(hi, " "); i > 0 && j > 0 && lo[i:] == hi[j:] {
			lo = lo[:i]
		}
		return lo + " … " + hi
	case s.Min != nil:
		return f(s.Min)
	}
	return ""
}

// SpecSummary is the one-line key data of a variant ("" meaning the item or the first variant): up to four parameters
// that the dictionary marks as summary, in dictionary order, each with its first spec; a number is the typical value,
// for a limit the maximum, with both bounds the range "min … max", else the one bound, written with up to 9 significant
// digits ("NPN, 45 V, 100 mA"). It is "" without specs.
func (c *Catalog) SpecSummary(p *Pinout, variant, lang string) string {
	var parts []string
	last := ""
	for _, s := range p.SpecsOf(variant) {
		param := c.specByID[s.Param]
		if param == nil || !param.Summary || s.Param == last {
			continue
		}
		last = s.Param
		var part string
		if !param.Numeric() {
			part = s.Text.in(lang)
		} else {
			part = c.specSummaryNumber(s, param)
		}
		if part == "" {
			continue
		}
		parts = append(parts, part)
		if len(parts) == 4 {
			break
		}
	}
	return strings.Join(parts, ", ")
}

// ---- catalog JSON ----------------------------------------------------------------------------------------------

// specJSON is one spec in the catalog JSON; every spec has all 11 keys. min, typ and max are SI numbers or null, text and
// cond are "" when unused, symbol and name come from the dictionary.
type specJSON struct {
	Param   string   `json:"param"`
	Section string   `json:"section"`
	Symbol  string   `json:"symbol"`
	Name    string   `json:"name"`
	Dim     string   `json:"dim"`
	Unit    string   `json:"unit"`
	Min     *float64 `json:"min"`
	Typ     *float64 `json:"typ"`
	Max     *float64 `json:"max"`
	Text    string   `json:"text"`
	Cond    string   `json:"cond"`
}

func (c *Catalog) specsJSON(in []Spec, lang string) []specJSON {
	out := make([]specJSON, 0, len(in))
	for _, s := range in {
		p := c.specByID[s.Param]
		out = append(out, specJSON{
			Param: s.Param, Section: p.Section, Symbol: p.Symbol, Name: p.Name.in(lang), Dim: p.Dim, Unit: p.Unit,
			Min: s.Min, Typ: s.Typ, Max: s.Max, Text: s.Text.in(lang), Cond: s.Cond.in(lang),
		})
	}
	return out
}

// specOrdered reports whether the given bounds satisfy min <= typ <= max.
func specOrdered(s Spec) bool {
	prev := math.Inf(-1)
	for _, v := range []*float64{s.Min, s.Typ, s.Max} {
		if v == nil {
			continue
		}
		if *v < prev {
			return false
		}
		prev = *v
	}
	return true
}
