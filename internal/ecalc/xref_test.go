package ecalc

import (
	"fmt"
	"math"
	"regexp"
	"strconv"
	"strings"
	"testing"
)

// The cross-reference ("Ersatztypen") tables of catalog/tables/xref.yaml restate key data of the pinout pages: one row per
// part, where a part is a pinout item or one variant of an item. This file keeps them honest. For every table whose id
// starts with xref_ and every row:
//
//   - the part (the key column) names exactly one pinout item or variant that has key data (resolvePart);
//   - vmax, imax and ptot equal the merged specs of that part (first listed parameter of the table below, max, else typ,
//     else min; empty exactly when the page has none), the package is the case named in the item name and the pins are the
//     pin names in the drawing order of the item;
//   - the class columns (hfe, hfe_ic, ft, rds_on, rds_vgs, vgs_th, logic, vf, vf_if, trr) follow the rules of
//     documentation/ecalc-sources/components/xref_*.md;
//   - the substitutes use the fixed vocabulary, and every claim is checked against the rows (pin-compatible: same case, pins and
//     type and ratings at least as high; pins differ: same case and type, both orders named correctly; other package: another
//     case, case and pins named; lower rating: same case and pins, at least one rating lower);
//   - every tag is a search word, a part number of the table or a pinout id, and the pinout ids are exactly the items the rows
//     come from (pinout.de links item pages to the table through them).
//
// A table of another group of parts (regulators, op-amps) joins by adding its limit parameters below and a rule per class column.

const (
	xrefMinRows = 15
	xrefMaxRows = 40
	xrefDash    = " \u2013 "
)

// xrefLimit lists, per rating column, the spec parameters it restates, in priority order.
var xrefLimit = map[string][]string{
	"vmax": {"vceo", "vds", "vrrm", "vin_max", "vdrm", "vsupply"},
	"imax": {"ic", "id", "if_av", "if_dc", "it_rms", "iout"},
	"ptot": {"ptot"},
}

var xrefLimitCols = []string{"vmax", "imax", "ptot"}

// xrefBaseColumns every xref table has.
var xrefBaseColumns = []string{"part", "type", "package", "pins", "substitutes", "remark"}

// xrefMinRowsOf overrides the minimum number of rows of a table whose class has fewer parts in the catalog.
var xrefMinRowsOf = map[string]int{"xref_opamps": 12}

// xrefSearchWords are the tags that are neither a pinout id nor a part number.
var xrefSearchWords = map[string]bool{
	"ersatztyp": true, "vergleichstyp": true, "equivalent": true, "substitute": true, "replacement": true, "cross-reference": true,
	"austausch": true, "transistor": true, "bjt": true, "npn": true, "pnp": true, "kleinsignal": true, "small signal": true,
	"pinfolge": true, "pin order": true, "power transistor": true, "leistungstransistor": true, "darlington": true, "mosfet": true,
	"n-channel": true, "p-channel": true, "logic level": true, "logikpegel": true, "diode": true, "schottky": true,
	"gleichrichter": true, "rectifier": true, "switching diode": true, "schaltdiode": true,
	"voltage regulator": true, "spannungsregler": true, "linear regulator": true, "ldo": true, "low dropout": true, "7805": true, "78xx": true, "79xx": true,
	"op-amp": true, "opamp": true, "operational amplifier": true, "operationsverstärker": true,
}

// xrefPartAlias maps a part text to "item" or "item/variant" where the name matching of resolvePart cannot reach it.
var xrefPartAlias = map[string]string{}

// the substitute labels, English and German (the index is the kind of claim)
var (
	xrefLabelsEN = []string{"pin-compatible", "pins differ", "other package", "lower rating"}
	xrefLabelsDE = []string{"pinkompatibel", "andere Pinfolge", "anderes Gehäuse", "geringerer Grenzwert"}
)

const (
	claimCompat = iota
	claimPins
	claimPackage
	claimLower
)

var (
	xrefReIC  = regexp.MustCompile(`IC = (\d+(?:\.\d+)?) (mA|A|µA)`)
	xrefReIF  = regexp.MustCompile(`IF = (\d+(?:\.\d+)?) (mA|A|µA)`)
	xrefReIO  = regexp.MustCompile(`\bI(?:OUT|O|L) = (\d+(?:\.\d+)?) (mA|A)`)
	xrefReVGS = regexp.MustCompile(`VGS = [-\x{2212}]?(\d+(?:\.\d+)?) V`)
)

// xrefPart is a row resolved against the catalog.
type xrefPart struct {
	item    *Pinout
	variant string
	specs   []Spec
}

// resolvePart finds the pinout item or variant of a part text. Only candidates with key data count; the tiers are tried in
// order and the first tier with a match must have exactly one: variant name, item name, item name without the trailing
// "(case)", and each " / " part of that.
func resolvePart(cat *Catalog, part string) (*xrefPart, error) {
	if a, ok := xrefPartAlias[part]; ok {
		item, variant, _ := strings.Cut(a, "/")
		p := cat.Pinout(item)
		if p == nil {
			return nil, fmt.Errorf("alias %q names the unknown pinout %q", part, item)
		}
		return &xrefPart{item: p, variant: variant, specs: p.SpecsOf(variant)}, nil
	}
	tiers := make([][]*xrefPart, 4)
	for _, p := range cat.Pinouts {
		if len(p.Variants) > 0 {
			for _, v := range p.Variants {
				if v.Name["en"] == part && len(v.EffectiveSpecs) > 0 {
					tiers[0] = append(tiers[0], &xrefPart{item: p, variant: v.ID, specs: v.EffectiveSpecs})
				}
			}
			continue
		}
		if len(p.Specs) == 0 {
			continue
		}
		name := p.Name["en"]
		stripped := xrefStripCase(name)
		switch {
		case name == part:
			tiers[1] = append(tiers[1], &xrefPart{item: p, specs: p.Specs})
		case stripped == part:
			tiers[2] = append(tiers[2], &xrefPart{item: p, specs: p.Specs})
		default:
			for _, f := range strings.Split(stripped, " / ") {
				if f == part {
					tiers[3] = append(tiers[3], &xrefPart{item: p, specs: p.Specs})
					break
				}
			}
		}
	}
	for _, tier := range tiers {
		switch len(tier) {
		case 0:
			continue
		case 1:
			return tier[0], nil
		default:
			var ids []string
			for _, c := range tier {
				ids = append(ids, c.item.ID+"/"+c.variant)
			}
			return nil, fmt.Errorf("part %q is ambiguous: %s", part, strings.Join(ids, ", "))
		}
	}
	return nil, fmt.Errorf("part %q names no pinout item or variant with key data", part)
}

// partExists reports whether a part text names any pinout item or variant, with or without key data.
func partExists(cat *Catalog, part string) bool {
	for _, p := range cat.Pinouts {
		if len(p.Variants) > 0 {
			for _, v := range p.Variants {
				if v.Name["en"] == part {
					return true
				}
			}
			continue
		}
		name := p.Name["en"]
		if name == part || xrefStripCase(name) == part {
			return true
		}
		for _, f := range strings.Split(xrefStripCase(name), " / ") {
			if f == part {
				return true
			}
		}
	}
	return false
}

var xrefReCase = regexp.MustCompile(`\s*\([^()]*\)\s*$`)

func xrefStripCase(name string) string { return xrefReCase.ReplaceAllString(name, "") }

// xrefCase is the case named in the item name, "" when there is none.
func xrefCase(p *Pinout) string {
	name := p.Name["en"]
	loc := xrefReCase.FindString(name)
	return strings.TrimSpace(strings.Trim(strings.TrimSpace(loc), "()"))
}

// xrefPinCanon shortens pin names to their function so that parts of different makers compare: the regulators (IN, OUT, GND, ADJ, FB)
// and the op-amps (OUTn, INn-, INn+, V-, V+, N1 and N2 for the offset-null pins).
var xrefPinCanon = map[string]string{
	"INPUT": "IN", "VIN": "IN", "OUTPUT": "OUT", "Output": "OUT", "VOUT": "OUT", "GROUND": "GND", "Ground": "GND", "COMMON": "GND",
	"ADJUST": "ADJ", "ADJUSTMENT": "ADJ", "FEEDBACK": "FB", "Feedback": "FB",
	"1OUT": "OUT1", "VOUTA": "OUT1", "1IN-": "IN1-", "VINA-": "IN1-", "1IN+": "IN1+", "VINA+": "IN1+",
	"2OUT": "OUT2", "VOUTB": "OUT2", "2IN-": "IN2-", "VINB-": "IN2-", "2IN+": "IN2+", "VINB+": "IN2+",
	"3OUT": "OUT3", "3IN-": "IN3-", "3IN+": "IN3+", "4OUT": "OUT4", "4IN-": "IN4-", "4IN+": "IN4+",
	"VCC-": "V-", "VSS": "V-", "VCC+": "V+", "VDD": "V+",
	"INVERTING INPUT": "IN-", "NONINVERTING INPUT": "IN+",
	"OFFSET NULL 1": "N1", "N1/NC": "N1", "OFFSET N1": "N1", "OFFSET NULL 2": "N2", "N2/NC": "N2", "OFFSET N2": "N2",
}

// xrefPins writes the pin names (shortened by xrefPinCanon) of a variant in the drawing order: a `to` shape in the order of its
// list joined by "-" (the pin "case" as "case"), a dip or soic as pins 1 to N joined by a blank.
func xrefPins(p *Pinout, variant string) (string, error) {
	pins, _, ok := p.PinsOf(variant)
	if !ok {
		return "", fmt.Errorf("pinout %s has no variant %q", p.ID, variant)
	}
	names := map[string]string{}
	for _, pin := range pins {
		n := pin.Name
		if short, ok := xrefPinCanon[n]; ok {
			n = short
		}
		names[pin.Number] = n
	}
	var order []string
	sep := "-"
	switch p.Shape.Type {
	case "to":
		order = p.Shape.ToPins
	case "dip", "soic":
		sep = " "
		for i := 1; i <= p.Shape.DipPins; i++ {
			order = append(order, strconv.Itoa(i))
		}
	default:
		return "", fmt.Errorf("pinout %s: the shape %q has no linear pin order", p.ID, p.Shape.Type)
	}
	var out []string
	for _, n := range order {
		if n == "case" {
			out = append(out, "case")
			continue
		}
		out = append(out, names[n])
	}
	return strings.Join(out, sep), nil
}

// specNum is the value of a spec: max, else typ, else min.
func specNum(s Spec) float64 {
	for _, v := range []*float64{s.Max, s.Typ, s.Min} {
		if v != nil {
			return *v
		}
	}
	return math.NaN()
}

func firstSpec(specs []Spec, params ...string) *Spec {
	for _, want := range params {
		for i := range specs {
			if specs[i].Param == want {
				return &specs[i]
			}
		}
	}
	return nil
}

func ampsOf(n, unit string) float64 {
	v, _ := strconv.ParseFloat(n, 64)
	switch unit {
	case "mA":
		return v * 1e-3
	case "µA":
		return v * 1e-6
	}
	return v
}

// xrefExpect is what a column of a row must hold: a number (NaN: empty), or a text ("" and isText: empty).
type xrefExpect struct {
	num    float64
	text   string
	isText bool
}

func numExpect(v float64) xrefExpect { return xrefExpect{num: v} }

func textExpect(s string) xrefExpect { return xrefExpect{text: s, isText: true} }

// classExpect computes the expected cell of the class columns from the specs; ok is false for an unknown column.
func classExpect(col string, specs []Spec, imax float64) (xrefExpect, bool) {
	nan := math.NaN()
	switch col {
	case "hfe":
		if s := firstSpec(specs, "hfe"); s != nil && s.Min != nil {
			return numExpect(*s.Min), true
		}
		return numExpect(nan), true
	case "hfe_ic":
		if s := firstSpec(specs, "hfe"); s != nil && s.Min != nil {
			if m := xrefReIC.FindStringSubmatch(s.Cond["en"]); m != nil {
				return textExpect(m[1] + " " + m[2]), true
			}
		}
		return textExpect(""), true
	case "ft":
		if s := firstSpec(specs, "ft"); s != nil {
			for _, v := range []*float64{s.Typ, s.Min, s.Max} {
				if v != nil {
					return numExpect(*v), true
				}
			}
		}
		return numExpect(nan), true
	case "rds_on", "rds_vgs":
		var best *Spec
		bestV := -1.0
		for i := range specs {
			if specs[i].Param != "rds_on" {
				continue
			}
			if m := xrefReVGS.FindStringSubmatch(specs[i].Cond["en"]); m != nil {
				if v, _ := strconv.ParseFloat(m[1], 64); v > bestV {
					best, bestV = &specs[i], v
				}
			}
		}
		if best == nil {
			if col == "rds_on" {
				return numExpect(nan), true
			}
			return textExpect(""), true
		}
		if col == "rds_on" {
			return numExpect(specNum(*best)), true
		}
		return textExpect(xrefReVGS.FindStringSubmatch(best.Cond["en"])[1] + " V"), true
	case "vgs_th":
		if s := firstSpec(specs, "vgs_th"); s != nil {
			return numExpect(specNum(*s)), true
		}
		return numExpect(nan), true
	case "logic":
		for _, s := range specs {
			if s.Param != "rds_on" {
				continue
			}
			if m := xrefReVGS.FindStringSubmatch(s.Cond["en"]); m != nil {
				if v, _ := strconv.ParseFloat(m[1], 64); v <= 5 {
					return textExpect("yes"), true
				}
			}
		}
		return textExpect("no"), true
	case "vf", "vf_if":
		type cand struct {
			amps, v float64
			text    string
		}
		var cands []cand
		for _, s := range specs {
			if s.Param != "vf" {
				continue
			}
			if m := xrefReIF.FindStringSubmatch(s.Cond["en"]); m != nil {
				cands = append(cands, cand{ampsOf(m[1], m[2]), specNum(s), m[1] + " " + m[2]})
			}
		}
		if len(cands) == 0 {
			if col == "vf" {
				return numExpect(nan), true
			}
			return textExpect(""), true
		}
		pool := cands[:0:0]
		for _, c := range cands {
			if math.IsNaN(imax) || c.amps <= imax*(1+1e-9) {
				pool = append(pool, c)
			}
		}
		if len(pool) == 0 {
			pool = cands
		}
		top := 0.0
		for _, c := range pool {
			top = math.Max(top, c.amps)
		}
		var best *cand
		for i := range pool {
			if closeEnough(pool[i].amps, top) && (best == nil || pool[i].v > best.v) {
				best = &pool[i]
			}
		}
		if col == "vf" {
			return numExpect(best.v), true
		}
		return textExpect(best.text), true
	case "trr":
		if s := firstSpec(specs, "trr"); s != nil {
			return numExpect(specNum(*s)), true
		}
		return numExpect(nan), true
	case "vout", "vout_max":
		s := firstSpec(specs, "vout")
		switch {
		case s == nil:
			return numExpect(nan), true
		case s.Typ != nil:
			if col == "vout" {
				return numExpect(*s.Typ), true
			}
			return numExpect(nan), true
		case col == "vout":
			if s.Min != nil {
				return numExpect(*s.Min), true
			}
			return numExpect(nan), true
		case s.Max != nil:
			return numExpect(*s.Max), true
		}
		return numExpect(nan), true
	case "vdo":
		if s := firstSpec(specs, "vdo"); s != nil {
			return numExpect(specNum(*s)), true
		}
		return numExpect(nan), true
	case "vdo_at":
		if s := firstSpec(specs, "vdo"); s != nil {
			if m := xrefReIO.FindStringSubmatch(s.Cond["en"]); m != nil {
				return textExpect(m[1] + " " + m[2]), true
			}
		}
		return textExpect(""), true
	case "iq":
		if s := firstSpec(specs, "iq"); s != nil {
			return numExpect(specNum(*s)), true
		}
		return numExpect(nan), true
	case "vmin":
		if s := firstSpec(specs, "vsupply"); s != nil && s.Min != nil {
			return numExpect(*s.Min), true
		}
		return numExpect(nan), true
	case "gbw", "slew":
		if s := firstSpec(specs, col); s != nil {
			for _, v := range []*float64{s.Typ, s.Min, s.Max} {
				if v != nil {
					return numExpect(*v), true
				}
			}
		}
		return numExpect(nan), true
	}
	return xrefExpect{}, false
}

// xrefRow is the decoded row used by the substitute checks.
type xrefRow struct {
	part, typ, pkg, pins string
	limit                map[string]float64 // vmax, imax, ptot; NaN where empty
	logic                string
	rds                  float64
	rdsVGS               string
	vout, voutMax, vdo   float64
	vdoAt                string
	vmin, gbw, slew      float64
}

type xrefChecker struct {
	cat  *Catalog
	t    *Table
	errs []string
}

func (c *xrefChecker) fail(format string, args ...any) {
	c.errs = append(c.errs, fmt.Sprintf("%s: %s", c.t.ID, fmt.Sprintf(format, args...)))
}

func (c *xrefChecker) cellNum(row int, col string) float64 {
	i := c.t.ColumnIndex(col)
	if i < 0 || c.t.Rows[row][i].Null {
		return math.NaN()
	}
	return c.t.Rows[row][i].Num
}

func (c *xrefChecker) cellText(row int, col, lang string) string {
	i := c.t.ColumnIndex(col)
	if i < 0 {
		return ""
	}
	return c.t.CellText(row, i, lang)
}

// checkXrefTable returns every problem of one xref table.
func checkXrefTable(cat *Catalog, t *Table) []string {
	c := &xrefChecker{cat: cat, t: t}
	for _, id := range xrefBaseColumns {
		if t.ColumnIndex(id) < 0 {
			c.fail("column %q is missing", id)
		}
	}
	if len(c.errs) > 0 {
		return c.errs
	}
	if t.Group != "components" {
		c.fail("group is %q, want components", t.Group)
	}
	if t.Columns[t.KeyColumn()].ID != "part" {
		c.fail("the key column is %q, want part", t.Columns[t.KeyColumn()].ID)
	}
	minRows := xrefMinRows
	if m, ok := xrefMinRowsOf[t.ID]; ok {
		minRows = m
	}
	if n := len(t.Rows); n < minRows || n > xrefMaxRows {
		c.fail("%d rows, want %d to %d", n, minRows, xrefMaxRows)
	}
	for col, dim := range map[string]string{"vmax": "voltage", "imax": "current", "ptot": "power", "vmin": "voltage", "vout": "voltage", "vout_max": "voltage",
		"vdo": "voltage", "iq": "current", "gbw": "frequency", "slew": "slew_rate"} {
		if i := t.ColumnIndex(col); i >= 0 && t.Columns[i].Dim != dim {
			c.fail("column %s has the dimension %s, want %s", col, t.Columns[i].Dim, dim)
		}
	}

	rows := map[string]*xrefRow{}
	used := map[string]bool{} // pinout ids the rows come from
	for r := range t.Rows {
		part := c.cellText(r, "part", "en")
		xp, err := resolvePart(cat, part)
		if err != nil {
			c.fail("row %d: %v", r+1, err)
			continue
		}
		used[xp.item.ID] = true
		row := &xrefRow{part: part, typ: c.cellText(r, "type", "en"), pkg: c.cellText(r, "package", "en"), pins: c.cellText(r, "pins", "en"),
			limit: map[string]float64{}, logic: c.cellText(r, "logic", "en"), rds: c.cellNum(r, "rds_on"), rdsVGS: xrefHidden("rds_vgs", xp.specs),
			vout: c.cellNum(r, "vout"), voutMax: c.cellNum(r, "vout_max"), vdo: c.cellNum(r, "vdo"), vdoAt: xrefHidden("vdo_at", xp.specs),
			vmin: c.cellNum(r, "vmin"), gbw: c.cellNum(r, "gbw"), slew: c.cellNum(r, "slew")}
		rows[part] = row

		// the limits
		for _, col := range xrefLimitCols {
			if t.ColumnIndex(col) < 0 {
				row.limit[col] = math.NaN()
				continue
			}
			want := math.NaN()
			if s := firstSpec(xp.specs, xrefLimit[col]...); s != nil {
				want = specNum(*s)
			}
			got := c.cellNum(r, col)
			row.limit[col] = got
			switch {
			case math.IsNaN(want) && !math.IsNaN(got):
				c.fail("%s: %s is %v but the pinout page has no such spec", part, col, got)
			case !math.IsNaN(want) && math.IsNaN(got):
				c.fail("%s: %s is empty but the pinout page gives %v", part, col, want)
			case !math.IsNaN(want) && !closeEnough(got, want):
				c.fail("%s: %s = %v, the pinout page (%s) gives %v", part, col, got, xp.item.ID, want)
			}
		}
		// case and pins
		if want := xrefCase(xp.item); want == "" || want != row.pkg {
			c.fail("%s: package %q, the item name %q names %q", part, row.pkg, xp.item.Name["en"], want)
		}
		if want, err := xrefPins(xp.item, xp.variant); err != nil {
			c.fail("%s: %v", part, err)
		} else if want != row.pins {
			c.fail("%s: pins %q, the drawing order of %s gives %q", part, row.pins, xp.item.ID, want)
		}
		// polarity of transistors
		if t.ColumnIndex("hfe") >= 0 || t.ColumnIndex("rds_on") >= 0 {
			ty := ""
			if s := firstSpec(xp.specs, "type"); s != nil {
				ty = s.Text["en"]
			}
			if first, _, _ := strings.Cut(row.typ, " "); first == "" || !strings.HasPrefix(ty, first) {
				c.fail("%s: type %q does not match the page type %q", part, row.typ, ty)
			}
		}
		if t.ColumnIndex("gbw") >= 0 { // op-amps: the type is the number of amplifiers
			first := "Single"
			if s := firstSpec(xp.specs, "type"); s != nil {
				if w, _, _ := strings.Cut(s.Text["en"], " "); w == "Dual" || w == "Quad" || w == "Single" {
					first = w
				}
			}
			if row.typ != first {
				c.fail("%s: type %q, the type text of the page gives %q", part, row.typ, first)
			}
		}
		// the class columns
		for _, col := range t.Columns {
			exp, ok := classExpect(col.ID, xp.specs, row.limit["imax"])
			if !ok {
				continue
			}
			i := t.ColumnIndex(col.ID)
			switch {
			case exp.isText:
				if got := c.cellText(r, col.ID, "en"); got != exp.text {
					c.fail("%s: %s = %q, the pinout page gives %q", part, col.ID, got, exp.text)
				}
			case math.IsNaN(exp.num):
				if !t.Rows[r][i].Null {
					c.fail("%s: %s should be empty", part, col.ID)
				}
			case t.Rows[r][i].Null || !closeEnough(t.Rows[r][i].Num, exp.num):
				c.fail("%s: %s = %v, the pinout page gives %v", part, col.ID, t.Rows[r][i].Num, exp.num)
			}
		}
	}

	c.checkSubstitutes(rows)
	c.checkTags(used, rows)
	return c.errs
}

func xrefIsClass(t *Table, id string) bool { return t.ColumnIndex(id) >= 0 }

type xrefEntry struct {
	name, label, detail string
	kind                int
}

// parseSubstitutes splits a substitutes cell; labels is the vocabulary of the language.
func parseSubstitutes(text string, labels []string) ([]xrefEntry, error) {
	if text == "" {
		return nil, nil
	}
	var out []xrefEntry
	for _, e := range strings.Split(text, "; ") {
		name, rest, ok := strings.Cut(e, xrefDash)
		if !ok || name == "" {
			return nil, fmt.Errorf("entry %q has no \"part – label\" form", e)
		}
		found := false
		for k, l := range labels {
			if rest == l || strings.HasPrefix(rest, l+" (") {
				detail := strings.TrimPrefix(rest, l)
				if detail != "" && !(strings.HasPrefix(detail, " (") && strings.HasSuffix(detail, ")")) {
					return nil, fmt.Errorf("entry %q: the detail must be in brackets", e)
				}
				out = append(out, xrefEntry{name: name, label: l, detail: strings.TrimSuffix(strings.TrimPrefix(detail, " ("), ")"), kind: k})
				found = true
				break
			}
		}
		if !found {
			return nil, fmt.Errorf("entry %q does not use the fixed vocabulary %s", e, strings.Join(labels, " / "))
		}
	}
	return out, nil
}

func (c *xrefChecker) checkSubstitutes(rows map[string]*xrefRow) {
	t := c.t
	for r := range t.Rows {
		part := c.cellText(r, "part", "en")
		me := rows[part]
		if me == nil {
			continue
		}
		en, err := parseSubstitutes(c.cellText(r, "substitutes", "en"), xrefLabelsEN)
		if err != nil {
			c.fail("%s: substitutes (en): %v", part, err)
			continue
		}
		de, err := parseSubstitutes(c.cellText(r, "substitutes", "de"), xrefLabelsDE)
		if err != nil {
			c.fail("%s: substitutes (de): %v", part, err)
			continue
		}
		if len(en) != len(de) {
			c.fail("%s: substitutes have %d entries in English and %d in German", part, len(en), len(de))
			continue
		}
		seen := map[string]bool{}
		for i, e := range en {
			d := de[i]
			if e.name != d.name || e.kind != d.kind {
				c.fail("%s: substitute %d differs between the languages (%s / %s)", part, i+1, e.name, d.name)
			}
			if e.name == part || seen[e.name] {
				c.fail("%s: substitute %s is listed twice or is the part itself", part, e.name)
			}
			seen[e.name] = true
			other := rows[e.name]
			if other == nil {
				if !partExists(c.cat, e.name) {
					c.fail("%s: substitute %s is neither a row of the table nor a catalog part", part, e.name)
				}
				continue
			}
			c.checkClaim(me, other, e, "instead of")
			c.checkClaim(me, other, d, "statt")
		}
	}
}

// checkClaim checks one substitute entry against the rows; word is "instead of" or "statt".
func (c *xrefChecker) checkClaim(me, other *xrefRow, e xrefEntry, word string) {
	sameCase := me.pkg == other.pkg
	samePins := me.pins == other.pins
	where := fmt.Sprintf("%s: substitute %s (%s)", me.part, other.part, e.label)
	if me.typ != other.typ {
		c.fail("%s: the type differs (%s / %s)", where, other.typ, me.typ)
	}
	lowerAny, higherAll := false, true
	for _, col := range xrefLimitCols {
		a, b := math.Abs(other.limit[col]), math.Abs(me.limit[col]) // the magnitude counts (negative regulators)
		if math.IsNaN(a) || math.IsNaN(b) {
			continue
		}
		if a < b && !closeEnough(a, b) {
			lowerAny, higherAll = true, false
		}
	}
	switch e.kind {
	case claimCompat:
		if !sameCase || !samePins {
			c.fail("%s: case or pin order differs (%s %s / %s %s)", where, other.pkg, other.pins, me.pkg, me.pins)
		}
		if lowerAny || !higherAll {
			c.fail("%s: a rating is lower than that of %s", where, me.part)
		}
		if xrefIsClass(c.t, "logic") && me.logic == "yes" && other.logic != "yes" {
			c.fail("%s: %s is logic-level, %s is not", where, me.part, other.part)
		}
		if xrefIsClass(c.t, "rds_on") && me.rdsVGS == other.rdsVGS && !math.IsNaN(me.rds) && !math.IsNaN(other.rds) && other.rds > me.rds*(1+1e-9) {
			c.fail("%s: RDS(on) is higher than that of %s at the same gate voltage", where, me.part)
		}
		if !math.IsNaN(me.vout) && !math.IsNaN(other.vout) && math.IsNaN(me.voutMax) && math.IsNaN(other.voutMax) && !closeEnough(me.vout, other.vout) {
			c.fail("%s: the output voltage differs (%v / %v)", where, other.vout, me.vout)
		}
		if me.vdoAt != "" && me.vdoAt == other.vdoAt && !math.IsNaN(me.vdo) && !math.IsNaN(other.vdo) && other.vdo > me.vdo*(1+1e-9) {
			c.fail("%s: the dropout is higher than that of %s at the same test current", where, me.part)
		}
		if !math.IsNaN(me.vmin) && !math.IsNaN(other.vmin) && other.vmin > me.vmin*(1+1e-9) {
			c.fail("%s: the minimum supply is higher than that of %s", where, me.part)
		}
		for _, p := range [][2]float64{{other.gbw, me.gbw}, {other.slew, me.slew}} {
			if !math.IsNaN(p[0]) && !math.IsNaN(p[1]) && p[0] < p[1]*(1-1e-9) {
				c.fail("%s: bandwidth or slew rate is lower than that of %s", where, me.part)
			}
		}
		if e.detail != "" {
			c.fail("%s: pin-compatible takes no detail, got %q", where, e.detail)
		}
	case claimPins:
		if !sameCase || samePins {
			c.fail("%s: want the same case and another pin order (%s %s / %s %s)", where, other.pkg, other.pins, me.pkg, me.pins)
		}
		if want := fmt.Sprintf("%s %s %s", other.pins, word, me.pins); e.detail != want {
			c.fail("%s: detail %q, want %q", where, e.detail, want)
		}
	case claimPackage:
		if sameCase {
			c.fail("%s: the case %s is the same", where, me.pkg)
		}
		if want := other.pkg + ", " + other.pins; e.detail != want {
			c.fail("%s: detail %q, want %q", where, e.detail, want)
		}
	case claimLower:
		if !sameCase || !samePins {
			c.fail("%s: want the same case and pin order (%s %s / %s %s)", where, other.pkg, other.pins, me.pkg, me.pins)
		}
		if !lowerAny {
			c.fail("%s: no rating is lower than that of %s", where, me.part)
		}
		if !regexp.MustCompile(`^\S.* ` + word + ` \S.*$`).MatchString(e.detail) {
			c.fail("%s: detail %q is not \"<value> %s <value>\"", where, e.detail, word)
		}
	}
}

func (c *xrefChecker) checkTags(used map[string]bool, rows map[string]*xrefRow) {
	parts := map[string]bool{}
	for p := range rows {
		parts[strings.ToLower(p)] = true
	}
	tagged := map[string]bool{}
	for _, tag := range c.t.Tags {
		low := strings.ToLower(tag)
		switch {
		case xrefSearchWords[low]:
		case c.cat.Pinout(tag) != nil:
			tagged[tag] = true
			if !used[tag] {
				c.fail("tag %q is a pinout id but no row comes from that pinout", tag)
			}
		case parts[low]:
		default:
			c.fail("tag %q is no search word, no part of the table and no pinout id", tag)
		}
	}
	for id := range used {
		if !tagged[id] {
			c.fail("the rows come from the pinout %s, which is not among the tags", id)
		}
	}
}

func TestXrefTablesMatchPinoutSpecs(t *testing.T) {
	cat, err := Default()
	if err != nil {
		t.Fatal(err)
	}
	n := 0
	for _, tbl := range cat.Tables {
		if !strings.HasPrefix(tbl.ID, "xref_") {
			continue
		}
		n++
		t.Run(tbl.ID, func(t *testing.T) {
			for _, e := range checkXrefTable(cat, tbl) {
				t.Error(e)
			}
		})
	}
	if n == 0 {
		t.Fatal("the catalog has no xref_ table")
	}
}

// cloneXref copies a table deeply enough to be edited by a test.
func cloneXref(t *Table) *Table {
	c := *t
	c.Rows = make([][]Cell, len(t.Rows))
	for i, row := range t.Rows {
		c.Rows[i] = make([]Cell, len(row))
		for j, cell := range row {
			if cell.Text != nil {
				txt := Text{}
				for k, v := range cell.Text {
					txt[k] = v
				}
				cell.Text = txt
			}
			c.Rows[i][j] = cell
		}
	}
	c.Tags = append([]string(nil), t.Tags...)
	return &c
}

// TestXrefCheckCanFail proves that the check is not vacuous: each edit of a clean table must be reported.
func TestXrefCheckCanFail(t *testing.T) {
	cat, err := Default()
	if err != nil {
		t.Fatal(err)
	}
	base := cat.Table("xref_bjt_small")
	if base == nil {
		t.Skip("no xref_bjt_small table")
	}
	if errs := checkXrefTable(cat, base); len(errs) > 0 {
		t.Fatalf("the table is not clean: %v", errs)
	}
	row := func(tb *Table, part string) int {
		for r := range tb.Rows {
			if tb.CellText(r, tb.ColumnIndex("part"), "en") == part {
				return r
			}
		}
		t.Fatalf("no row %s", part)
		return -1
	}
	setText := func(tb *Table, part, col, lang, text string) {
		r, ci := row(tb, part), tb.ColumnIndex(col)
		cell := tb.Rows[r][ci]
		if cell.Text == nil {
			cell.Text = Text{}
		}
		cell.Text[lang] = text
		cell.Null = false
		tb.Rows[r][ci] = cell
	}
	cases := []struct {
		name string
		edit func(tb *Table)
		want string
	}{
		{"a rating differs", func(tb *Table) { tb.Rows[row(tb, "BC547")][tb.ColumnIndex("vmax")].Num *= 2 }, "vmax"},
		{"a rating is emptied", func(tb *Table) { tb.Rows[row(tb, "BC547")][tb.ColumnIndex("imax")] = nullCell() }, "imax is empty"},
		{"the pins differ from the drawing", func(tb *Table) { setText(tb, "2N3904", "pins", "en", "C-B-E") }, "drawing order"},
		{"the case differs", func(tb *Table) { setText(tb, "BC847", "package", "en", "TO-92") }, "package"},
		{"the gain differs", func(tb *Table) { tb.Rows[row(tb, "BC547")][tb.ColumnIndex("hfe")].Num = 999 }, "hfe"},
		{"a part is unknown", func(tb *Table) { setText(tb, "BC547", "part", "en", "XYZ123") }, "names no pinout"},
		{"a compat claim is wrong", func(tb *Table) {
			setText(tb, "BC547", "substitutes", "en", "2N3904 \u2013 pin-compatible")
			setText(tb, "BC547", "substitutes", "de", "2N3904 \u2013 pinkompatibel")
		}, "case or pin order differs"},
		{"the pin orders are named wrongly", func(tb *Table) {
			setText(tb, "BC547", "substitutes", "en", "2N3904 \u2013 pins differ (C-B-E instead of E-B-C)")
			setText(tb, "BC547", "substitutes", "de", "2N3904 \u2013 andere Pinfolge (C-B-E statt E-B-C)")
		}, "want"},
		{"the vocabulary is left", func(tb *Table) {
			setText(tb, "BC547", "substitutes", "en", "BC550 \u2013 equivalent")
		}, "fixed vocabulary"},
		{"a substitute does not exist", func(tb *Table) {
			setText(tb, "BC547", "substitutes", "en", "BC999 \u2013 pin-compatible")
			setText(tb, "BC547", "substitutes", "de", "BC999 \u2013 pinkompatibel")
		}, "neither a row"},
		{"the languages disagree", func(tb *Table) {
			setText(tb, "BC547", "substitutes", "de", "BC546 \u2013 pinkompatibel")
		}, "entries in English"},
		{"a tag is made up", func(tb *Table) { tb.Tags = append(tb.Tags, "bogus_part") }, "bogus_part"},
		{"a pinout id tag is dropped", func(tb *Table) {
			var keep []string
			for _, g := range tb.Tags {
				if g != "bc547" {
					keep = append(keep, g)
				}
			}
			tb.Tags = keep
		}, "not among the tags"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			tb := cloneXref(base)
			tc.edit(tb)
			errs := checkXrefTable(cat, tb)
			if len(errs) == 0 {
				t.Fatalf("the edit %q was not reported", tc.name)
			}
			joined := strings.Join(errs, "\n")
			if !strings.Contains(joined, tc.want) {
				t.Errorf("the reported problems do not mention %q:\n%s", tc.want, joined)
			}
		})
	}
}

// TestXrefClassRulesCanFail does the same for the rules of the regulator and op-amp tables.
func TestXrefClassRulesCanFail(t *testing.T) {
	cat, err := Default()
	if err != nil {
		t.Fatal(err)
	}
	set := func(tb *Table, part, col, lang, text string) {
		for r := range tb.Rows {
			if tb.CellText(r, tb.ColumnIndex("part"), "en") != part {
				continue
			}
			ci := tb.ColumnIndex(col)
			cell := tb.Rows[r][ci]
			if cell.Text == nil {
				cell.Text = Text{}
			}
			cell.Text[lang] = text
			cell.Null = false
			tb.Rows[r][ci] = cell
			return
		}
		t.Fatalf("no row %s", part)
	}
	num := func(tb *Table, part, col string, f func(float64) float64) {
		for r := range tb.Rows {
			if tb.CellText(r, tb.ColumnIndex("part"), "en") == part {
				c := &tb.Rows[r][tb.ColumnIndex(col)]
				c.Num = f(c.Num)
				return
			}
		}
		t.Fatalf("no row %s", part)
	}
	cases := []struct {
		table, want string
		edit        func(tb *Table)
	}{
		{"xref_regulators", "output voltage", func(tb *Table) {
			set(tb, "L78xx", "substitutes", "en", "LM2940-8.0 \u2013 pin-compatible")
			set(tb, "L78xx", "substitutes", "de", "LM2940-8.0 \u2013 pinkompatibel")
		}},
		{"xref_regulators", "vdo", func(tb *Table) { num(tb, "LM2940-5.0", "vdo", func(x float64) float64 { return x * 2 }) }},
		{"xref_regulators", "pins", func(tb *Table) { set(tb, "LM317", "pins", "en", "ADJ-IN-OUT") }},
		{"xref_opamps", "case or pin order differs", func(tb *Table) {
			set(tb, "LM741", "substitutes", "en", "OP07 \u2013 pin-compatible")
			set(tb, "LM741", "substitutes", "de", "OP07 \u2013 pinkompatibel")
		}},
		{"xref_opamps", "minimum supply", func(tb *Table) {
			set(tb, "LM358", "substitutes", "en", "TL072 \u2013 pin-compatible")
			set(tb, "LM358", "substitutes", "de", "TL072 \u2013 pinkompatibel")
		}},
		{"xref_opamps", "gbw", func(tb *Table) { num(tb, "TL072", "gbw", func(x float64) float64 { return x / 2 }) }},
	}
	for _, tc := range cases {
		base := cat.Table(tc.table)
		if base == nil {
			t.Skipf("no %s table", tc.table)
		}
		if errs := checkXrefTable(cat, base); len(errs) > 0 {
			t.Fatalf("%s is not clean: %v", tc.table, errs)
		}
		tb := cloneXref(base)
		tc.edit(tb)
		errs := checkXrefTable(cat, tb)
		if joined := strings.Join(errs, "\n"); !strings.Contains(joined, tc.want) {
			t.Errorf("%s: the reported problems do not mention %q:\n%s", tc.table, tc.want, joined)
		}
	}
}

// xrefHidden is a text the rules need but the table has no column for (the gate voltage of RDS(on), the test current of the
// dropout): it is read from the specs of the part, so the columns stay narrow.
func xrefHidden(col string, specs []Spec) string {
	e, _ := classExpect(col, specs, math.NaN())
	return e.text
}
