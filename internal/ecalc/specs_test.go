package ecalc

import (
	"math"
	"reflect"
	"strings"
	"testing"
	"testing/fstest"
)

// specItem is a valid to92 item with the given spec lines (flow mappings, one per entry).
func specItem(lines ...string) string {
	src := toFixture("to92", `["B", "C", "E"]`)
	if len(lines) > 0 {
		src += "  specs:\n"
		for _, l := range lines {
			src += "    - " + l + "\n"
		}
	}
	return src
}

// specVariantsItem is an item with the variants aa and bb; item, a and b are lists of spec lines (nil = no specs field).
func specVariantsItem(item, a, b []string) string {
	block := func(indentBy string, lines []string) string {
		if lines == nil {
			return ""
		}
		out := indentBy + "specs:\n"
		for _, l := range lines {
			out += indentBy + "  - " + l + "\n"
		}
		return out
	}
	three := pinLine("1", "A", "power", "") + pinLine("2", "B", "ground", "") + pinLine("3", "C", "data", "")
	src := fixtureItem("t_conn", fixtureViews, `    type: rows
    outline: rect
    contact: round
    drawn: plug
    rows:
      - {pins: ["1", "2", "3"]}
`, `  variants:
    - id: aa
      name: {en: "A", de: "A"}
      pins:
`+indent(three, "    ")+block("      ", a)+`    - id: bb
      name: {en: "B", de: "B"}
      pins:
`+indent(three, "    ")+block("      ", b))
	return src + block("  ", item)
}

func loadSpecs(t *testing.T, src string) *Catalog {
	t.Helper()
	return loadPinouts(t, src)
}

func loadError(t *testing.T, src string) error {
	t.Helper()
	_, err := Load(pinTreeFS(t, map[string]string{"pinouts/p.yaml": src}))
	return err
}

func specF64(v float64) *float64 { return &v }

func specNear(a, b *float64) bool {
	if a == nil || b == nil {
		return a == b
	}
	return math.Abs(*a-*b) <= 1e-9*math.Max(math.Abs(*a), math.Abs(*b))
}

// The real dictionary: every id is unique, every dimension and unit exists, the sections are in order, the initial ids of the
// plan are all there.
func TestSpecParamsDictionary(t *testing.T) {
	cat, err := Default()
	if err != nil {
		t.Fatal(err)
	}
	var ids []string
	rank := map[string]int{specInfo: 0, specLimit: 1, specChar: 2}
	last := 0
	summary := 0
	for _, p := range cat.SpecParams {
		ids = append(ids, p.ID)
		if rank[p.Section] < last {
			t.Errorf("%s: section %s is out of order", p.ID, p.Section)
		}
		last = rank[p.Section]
		if cat.SpecParam(p.ID) != p {
			t.Errorf("SpecParam(%s) is another entry", p.ID)
		}
		if p.Summary {
			summary++
		}
	}
	for _, want := range strings.Fields("type complement marking controller resolution size interface i2c_addr touch colour " +
		"vceo vcbo vebo ic vds vgs id idm vrrm if_av ifsm vdrm it_rms itsm vin_max vcc_max voffset_max viso ptot tj tstg " +
		"vsupply vio vih vin icc ibl pcons iq vout iout iload_min iout_pk ilim rout ika vdo vref hfe vce_sat ft vgs_th rds_on qg ciss vf ir trr tpd tresp tdead vz izt igt vgt ih vbo vbr vc if_dc ppk ippm vwm vr gbw slew vos ib av pout ctr fmax fsw fosc rth_ja rth_jc top rate ift trange accuracy bop brp") {
		if cat.SpecParam(want) == nil {
			t.Errorf("the dictionary lacks %s", want)
		}
	}
	if len(ids) != 93 || summary != 16 {
		t.Errorf("%d parameters, %d summary; want 93 and 16", len(ids), summary)
	}
	for id, want := range map[string][3]string{
		"tj": {"temperature", "degC", "T_j"}, "rth_ja": {"thermal_resistance", "degCW", "R_th(JA)"}, "ctr": {"ratio", "pct", "CTR"},
		"slew": {"slew_rate", "Vus", "SR"}, "qg": {"charge", "", "Q_g"}, "ciss": {"capacitance", "", "C_iss"}, "type": {"text", "", ""},
	} {
		p := cat.SpecParam(id)
		if p.Dim != want[0] || p.Unit != want[1] || p.Symbol != want[2] {
			t.Errorf("%s = %+v, want dim %s unit %q symbol %q", id, p, want[0], want[1], want[2])
		}
	}
	if p := cat.SpecParam("vceo"); p.Name["de"] != "Kollektor-Emitter-Spannung" || p.Section != "limit" || !p.Summary || p.Order != 10 {
		t.Errorf("vceo = %+v", p)
	}
}

func TestSpecParamsFileIsOptionalAndChecked(t *testing.T) {
	// Without the file a catalog loads, and a spec has no parameter to name.
	fsys := pinTreeFS(t, map[string]string{"pinouts/p.yaml": specItem(`{param: vceo, max: "45 V"}`)})
	delete(fsys, "specparams.yaml")
	if _, err := Load(fsys); err == nil || !strings.Contains(err.Error(), "(vceo): unknown parameter") {
		t.Errorf("a spec without a dictionary: error = %v", err)
	}
	fsys = pinTreeFS(t, map[string]string{"pinouts/p.yaml": toFixture("to92", `["B", "C", "E"]`)})
	delete(fsys, "specparams.yaml")
	cat, err := Load(fsys)
	if err != nil || len(cat.SpecParams) != 0 {
		t.Errorf("a catalog without specparams.yaml: %v, %d params", err, len(cat.SpecParams))
	}

	good := `- {id: vx, section: limit, symbol: "V_X", name: {en: "X", de: "X"}, dim: voltage, unit: ""}`
	cases := []struct{ name, src, want string }{
		{"unknown field", strings.Replace(good, `unit: ""}`, `unit: "", colour: red}`, 1), "colour"},
		{"empty file", "", "the file is empty"},
		{"bad id", strings.Replace(good, "id: vx", "id: V-x", 1), "id must match"},
		{"duplicate id", good + "\n" + good, "vx: id is used twice"},
		{"bad section", strings.Replace(good, "section: limit", "section: other", 1), "section must be one of info, limit, char"},
		{"long symbol", strings.Replace(good, `"V_X"`, `"V_ABCDEFGHIJKLMNOPQ"`, 1), "symbol must be at most 16 characters"},
		{"no german name", strings.Replace(good, `, de: "X"`, ``, 1), `name: missing "de" text`},
		{"unknown dim", strings.Replace(good, "dim: voltage", "dim: volume", 1), "dim must be a dimension of units.yaml or text"},
		{"integer dim", strings.Replace(good, "dim: voltage", "dim: integer", 1), "integer dimension"},
		{"text unit given", strings.Replace(strings.Replace(good, "dim: voltage", "dim: text", 1), `unit: ""`, "unit: degC", 1), "a text parameter has no unit"},
		{"unit of another dim", strings.Replace(good, `unit: ""`, "unit: degC", 1), `unit "degC" is not an explicit unit of voltage`},
	}
	for _, c := range cases {
		_, err := Load(pinTreeFS(t, map[string]string{"specparams.yaml": c.src}))
		if err == nil || !strings.Contains(err.Error(), c.want) {
			t.Errorf("%s: error = %v, want it to contain %q", c.name, err, c.want)
		}
	}
	if _, err := Load(pinTreeFS(t, map[string]string{"specparams.yaml": good})); err != nil {
		t.Errorf("a valid dictionary: %v", err)
	}
}

func TestSpecsAreAccepted(t *testing.T) {
	cat := loadSpecs(t, specItem(
		`{param: type, text: {en: "NPN transistor", de: "NPN-Transistor"}}`,
		`{param: complement, text: "BC557"}`,
		`{param: vceo, max: "45 V"}`,
		`{param: ic, max: "100 mA"}`,
		`{param: hfe, min: "110", max: "800", cond: {en: "IC = 2 mA, VCE = 5 V", de: "IC = 2 mA, VCE = 5 V"}}`,
		`{param: hfe, typ: "290", cond: "IC = 10 mA"}`,
		`{param: tj, max: "150 °C"}`,
		`{param: tstg, min: "-55 °C", max: "150 °C"}`,
		`{param: rds_on, min: "30 mΩ", typ: "44 mΩ", max: "52 mΩ", cond: "VGS = 10 V"}`,
		`{param: rds_on, typ: "71 mΩ", cond: "VGS = 4.5 V"}`,
		`{param: qg, typ: "71 nC"}`,
		`{param: ctr, min: "50 %", max: "600 %"}`,
		`{param: rth_ja, typ: "62.5 °C/W"}`,
		`{param: slew, typ: "0.5 V/µs"}`,
		`{param: ciss, typ: "1,5 nF"}`,
	))
	specs := cat.Pinout("t_to").Specs
	if len(specs) != 15 {
		t.Fatalf("%d specs", len(specs))
	}
	by := func(param, cond string) Spec {
		for _, s := range specs {
			if s.Param == param && s.Cond["en"] == cond {
				return s
			}
		}
		t.Fatalf("no spec %s (%s)", param, cond)
		return Spec{}
	}
	if s := by("type", ""); s.Text["de"] != "NPN-Transistor" || s.Min != nil {
		t.Errorf("type = %+v", s)
	}
	if s := by("complement", ""); s.Text["en"] != "BC557" || len(s.Text) != 1 {
		t.Errorf("complement = %+v", s)
	}
	if s := by("ic", ""); !specNear(s.Max, specF64(0.1)) || s.Min != nil || s.Typ != nil {
		t.Errorf("ic = %+v", s)
	}
	if s := by("tstg", ""); !specNear(s.Min, specF64(218.15)) || !specNear(s.Max, specF64(423.15)) {
		t.Errorf("tstg = %v .. %v", *s.Min, *s.Max)
	}
	if s := by("rds_on", "VGS = 10 V"); !specNear(s.Typ, specF64(0.044)) {
		t.Errorf("rds_on = %+v", s)
	}
	if s := by("qg", ""); !specNear(s.Typ, specF64(71e-9)) {
		t.Errorf("qg = %v", *s.Typ)
	}
	if s := by("ctr", ""); !specNear(s.Min, specF64(0.5)) || !specNear(s.Max, specF64(6)) {
		t.Errorf("ctr = %v .. %v", *s.Min, *s.Max)
	}
	if s := by("slew", ""); !specNear(s.Typ, specF64(5e5)) {
		t.Errorf("slew = %v", *s.Typ)
	}
	if s := by("ciss", ""); !specNear(s.Typ, specF64(1.5e-9)) {
		t.Errorf("ciss = %v", *s.Typ)
	}
	// Dictionary order: type, complement, vceo, ic, tj, tstg, hfe ... ; the two rds_on keep their order.
	var order []string
	for _, s := range specs {
		order = append(order, s.Param)
	}
	if !sortedByDictionary(cat, order) {
		t.Errorf("specs are not in dictionary order: %v", order)
	}
	if specs[len(specs)-1].Param != "rth_ja" || specs[0].Param != "type" {
		t.Errorf("order = %v", order)
	}
}

// sortedByDictionary reports whether the parameters follow the dictionary order.
func sortedByDictionary(cat *Catalog, params []string) bool {
	last := -1
	for _, p := range params {
		o := cat.SpecParam(p).Order
		if o < last {
			return false
		}
		last = o
	}
	return true
}

func TestSpecsAreRefused(t *testing.T) {
	forty1 := make([]string, 41)
	for i := range forty1 {
		forty1[i] = `{param: rds_on, typ: "1 mΩ", cond: "C` + itoa(i) + `"}`
	}
	forty := forty1[:40]
	cases := []struct {
		name  string
		lines []string
		want  string
	}{
		// 1: the parameter exists
		{"unknown parameter", []string{`{param: voltage, max: "1 V"}`}, "spec 1 (voltage): unknown parameter"},
		{"no parameter", []string{`{max: "1 V"}`}, "unknown parameter"},
		{"unknown spec field", []string{`{param: vceo, max: "45 V", ref: x}`}, "ref"},
		// 2: text and numeric parameters
		{"text parameter with max", []string{`{param: type, text: "NPN", max: "1 V"}`}, "a text parameter has no min, typ or max"},
		{"text parameter with typ", []string{`{param: type, typ: "1"}`}, "a text parameter has no min, typ or max"},
		{"text parameter without text", []string{`{param: type}`}, "text is required"},
		{"text of a number", []string{`{param: type, text: 5}`}, "a string (quote numbers)"},
		{"numeric parameter with text", []string{`{param: vceo, max: "45 V", text: "x"}`}, "a numeric parameter has no text"},
		{"numeric parameter without value", []string{`{param: vceo}`}, "at least one of min, typ and max is required"},
		{"numeric parameter with a cond only", []string{`{param: hfe, cond: "x"}`}, "at least one of min, typ and max is required"},
		// 3: quoted strings that Units.Parse reads in the dimension
		{"unquoted number", []string{`{param: vceo, max: 45}`}, "max must be a quoted string"},
		{"null value", []string{`{param: vceo, max: null}`}, "max must be a quoted string"},
		{"unreadable number", []string{`{param: vceo, max: "45 X"}`}, "max: cannot read"},
		{"wrong dimension", []string{`{param: vceo, max: "45 A"}`}, "cannot read"},
		{"text instead of a number", []string{`{param: vceo, max: "high"}`}, "cannot read"},
		{"too large", []string{`{param: vceo, max: "1e400 V"}`}, "out of range"},
		// 4: a bare number is refused where the dimension has a symbol or the parameter a unit
		{"bare voltage", []string{`{param: vceo, max: "45"}`}, `max "45" has no unit`},
		{"bare temperature", []string{`{param: tj, max: "150"}`}, `max "150" has no unit`},
		{"bare current with a decimal comma", []string{`{param: ic, max: "0,1"}`}, "has no unit"},
		{"bare exponent", []string{`{param: ic, max: "1e-1"}`}, "has no unit"},
		{"bare percentage", []string{`{param: ctr, min: "50"}`}, `min "50" has no unit`},
		{"bare thermal resistance", []string{`{param: rth_ja, typ: "62"}`}, "has no unit"},
		// 5: min <= typ <= max
		{"min above max", []string{`{param: hfe, min: "800", max: "110"}`}, "min <= typ <= max"},
		{"typ above max", []string{`{param: hfe, typ: "900", max: "800"}`}, "min <= typ <= max"},
		{"min above typ", []string{`{param: hfe, min: "300", typ: "200"}`}, "min <= typ <= max"},
		{"min above max in another unit", []string{`{param: rds_on, min: "1 Ω", max: "500 mΩ"}`}, "min <= typ <= max"},
		// 6: a limit has no typ
		{"limit with typ", []string{`{param: vceo, typ: "45 V"}`}, "a limit has no typ"},
		// 7: text and cond are a string or a mapping with en
		{"cond without en", []string{`{param: hfe, typ: "1", cond: {de: "x"}}`}, `cond: missing "en" text`},
		{"cond as a number", []string{`{param: hfe, typ: "1", cond: 5}`}, "cond: a string (quote numbers)"},
		{"empty cond", []string{`{param: hfe, typ: "1", cond: ""}`}, "cond: must not be empty"},
		{"cond with an unknown language", []string{`{param: hfe, typ: "1", cond: {en: "x", xx: "y"}}`}, "xx"},
		{"text without en", []string{`{param: type, text: {de: "NPN"}}`}, `text: missing "en" text`},
		{"text list", []string{`{param: type, text: [a, b]}`}, "text: a string (quote numbers)"},
		// 8: (param, cond.en) is unique
		{"two without cond", []string{`{param: vceo, max: "45 V"}`, `{param: vceo, max: "50 V"}`}, "listed twice without a condition"},
		{"two with the same cond", []string{`{param: hfe, typ: "1", cond: "A"}`, `{param: hfe, typ: "2", cond: {en: "A", de: "B"}}`}, `listed twice with the condition "A"`},
		// 9: at most 40 specs
		{"41 specs", forty1, "at most 40 specs, got 41"},
	}
	for _, c := range cases {
		err := loadError(t, specItem(c.lines...))
		if err == nil || !strings.Contains(err.Error(), c.want) {
			t.Errorf("%s: error = %v, want it to contain %q", c.name, err, c.want)
		}
	}
	// The limits of the accepting side: 40 specs, a param twice with different conditions, one with and one without.
	if err := loadError(t, specItem(forty...)); err != nil {
		t.Errorf("40 specs: %v", err)
	}
	if err := loadError(t, specItem(`{param: hfe, typ: "1"}`, `{param: hfe, typ: "2", cond: "x"}`, `{param: hfe, typ: "3", cond: "y"}`)); err != nil {
		t.Errorf("one parameter under three conditions: %v", err)
	}
	if err := loadError(t, specItem(`{param: hfe, typ: "1", cond: "x"}`, `{param: vf, typ: "1 V", cond: "x"}`)); err != nil {
		t.Errorf("one condition on two parameters: %v", err)
	}
	// The same errors are reported together with the other load errors of the item.
	err := loadError(t, strings.Replace(specItem(`{param: vceo, max: "45"}`, `{param: nope, max: "1 V"}`), `source: "Datasheet"`, `source: ""`, 1))
	for _, want := range []string{"source is required", `has no unit`, "nope"} {
		if err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("together: error = %v, want %q", err, want)
		}
	}
}

func TestSpecsOfVariantsAreMerged(t *testing.T) {
	item := []string{
		`{param: type, text: "NPN"}`,
		`{param: vceo, max: "45 V"}`,
		`{param: ic, max: "100 mA"}`,
		`{param: hfe, min: "110", max: "800", cond: "IC = 2 mA"}`,
		`{param: hfe, typ: "150", cond: "IC = 100 mA"}`,
	}
	a := []string{`{param: vceo, max: "65 V"}`, `{param: vcbo, max: "80 V"}`}
	b := []string{`{param: hfe, min: "200", max: "450", cond: "IC = 2 mA"}`, `{param: type, text: "PNP"}`}
	cat := loadSpecs(t, specVariantsItem(item, a, b))
	p := cat.Pinout("t_conn")

	params := func(list []Spec) string {
		var out []string
		for _, s := range list {
			out = append(out, s.Param+"/"+s.Cond["en"])
		}
		return strings.Join(out, " ")
	}
	if got := params(p.Specs); got != "type/ vceo/ ic/ hfe/IC = 2 mA hfe/IC = 100 mA" {
		t.Errorf("item specs = %s", got)
	}
	ea := p.SpecsOf("aa")
	if got := params(ea); got != "type/ vceo/ vcbo/ ic/ hfe/IC = 2 mA hfe/IC = 100 mA" {
		t.Errorf("effective specs of aa = %s", got)
	}
	if !specNear(ea[1].Max, specF64(65)) || !specNear(ea[2].Max, specF64(80)) {
		t.Errorf("variant aa: vceo %v, vcbo %v", *ea[1].Max, *ea[2].Max)
	}
	eb := p.SpecsOf("bb")
	if got := params(eb); got != "type/ vceo/ ic/ hfe/IC = 2 mA hfe/IC = 100 mA" {
		t.Errorf("effective specs of bb = %s", got)
	}
	if eb[0].Text["en"] != "PNP" || !specNear(eb[1].Max, specF64(45)) || !specNear(eb[3].Min, specF64(200)) || !specNear(eb[4].Typ, specF64(150)) {
		t.Errorf("variant bb merged wrongly: %+v", eb)
	}
	// The item list and the other variant are not touched.
	if p.Specs[0].Text["en"] != "NPN" || !specNear(p.Specs[1].Max, specF64(45)) || !specNear(p.Specs[3].Min, specF64(110)) {
		t.Errorf("the item specs changed: %+v", p.Specs)
	}
	if !reflect.DeepEqual(p.SpecsOf(""), ea) || p.SpecsOf("zz") != nil {
		t.Errorf("SpecsOf(\"\") must be the first variant, SpecsOf(zz) nil")
	}
	// An item without variants: its own list; a variant name is unknown.
	solo := loadSpecs(t, specItem(`{param: vceo, max: "45 V"}`)).Pinout("t_to")
	if len(solo.SpecsOf("")) != 1 || solo.SpecsOf("aa") != nil {
		t.Errorf("SpecsOf of an item without variants: %v / %v", solo.SpecsOf(""), solo.SpecsOf("aa"))
	}
	// Variants may differ only in their specs (the pins are the same).
	only := loadSpecs(t, specVariantsItem(nil, []string{`{param: vrrm, max: "50 V"}`}, []string{`{param: vrrm, max: "1000 V"}`}))
	q := only.Pinout("t_conn")
	if len(q.Specs) != 0 || len(q.SpecsOf("aa")) != 1 || !specNear(q.SpecsOf("bb")[0].Max, specF64(1000)) {
		t.Errorf("variants that differ only in their specs: %+v / %+v", q.Specs, q.Variants)
	}
}

func TestSpecsVariantRules(t *testing.T) {
	// Duplicates inside the own list of a variant, an unknown parameter in a variant, too many in the effective list.
	err := loadError(t, specVariantsItem(nil, []string{`{param: vceo, max: "1 V"}`, `{param: vceo, max: "2 V"}`}, nil))
	if err == nil || !strings.Contains(err.Error(), "variant aa: specs: spec 2 (vceo): the parameter is listed twice without a condition") {
		t.Errorf("duplicate in a variant: %v", err)
	}
	err = loadError(t, specVariantsItem(nil, nil, []string{`{param: nope, max: "1 V"}`}))
	if err == nil || !strings.Contains(err.Error(), "variant bb: specs: spec 1 (nope): unknown parameter") {
		t.Errorf("unknown parameter in a variant: %v", err)
	}
	var itemLines, varLines []string
	for i := 0; i < 30; i++ {
		itemLines = append(itemLines, `{param: rds_on, typ: "1 mΩ", cond: "I`+itoa(i)+`"}`)
	}
	for i := 0; i < 15; i++ {
		varLines = append(varLines, `{param: rds_on, typ: "2 mΩ", cond: "V`+itoa(i)+`"}`)
	}
	err = loadError(t, specVariantsItem(itemLines, varLines, nil))
	if err == nil || !strings.Contains(err.Error(), "variant aa: the specs of the item and the variant are 45, at most 40") {
		t.Errorf("effective list too long: %v", err)
	}
	// A variant may replace a spec of the item under the same condition and add another one under a new condition.
	err = loadError(t, specVariantsItem([]string{`{param: hfe, typ: "1", cond: "A"}`}, []string{`{param: hfe, typ: "2", cond: "A"}`, `{param: hfe, typ: "3", cond: "B"}`}, nil))
	if err != nil {
		t.Errorf("replace and add: %v", err)
	}
}

func TestSpecSummary(t *testing.T) {
	cat := loadSpecs(t, specItem(
		`{param: type, text: {en: "NPN", de: "NPN-Typ"}}`,
		`{param: complement, text: "BC557"}`,
		`{param: vceo, max: "45 V"}`,
		`{param: ic, max: "100 mA"}`,
		`{param: vds, max: "60 V"}`,
		`{param: hfe, min: "110", max: "800"}`,
	))
	p := cat.Pinout("t_to")
	// Four summary parameters at most, in dictionary order; complement and hfe are no summary parameters.
	if got := cat.SpecSummary(p, "", "en"); got != "NPN, 45 V, 100 mA, 60 V" {
		t.Errorf("summary = %q", got)
	}
	if got := cat.SpecSummary(p, "", "de"); got != "NPN-Typ, 45 V, 100 mA, 60 V" {
		t.Errorf("German summary = %q", got)
	}
	if got := cat.SpecSummary(p, "zz", "en"); got != "" {
		t.Errorf("unknown variant: %q", got)
	}

	// Typ first, a limit its maximum, both bounds a range, else the one bound; the first spec of a parameter; nine digits.
	cat = loadSpecs(t, specItem(
		`{param: vout, min: "4.75 V", typ: "5 V", max: "5.25 V"}`,
		`{param: iout, typ: "1.5 A"}`,
		`{param: vz, min: "4.3 V"}`,
		`{param: rds_on, typ: "44 mΩ", cond: "VGS = 10 V"}`,
		`{param: rds_on, typ: "71 mΩ", cond: "VGS = 4.5 V"}`,
		`{param: vrrm, max: "1.23456789 kV"}`,
	))
	p = cat.Pinout("t_to")
	if got := cat.SpecSummary(p, "", "en"); got != "1.23456789 kV, 5 V, 1.5 A, 44 mΩ" {
		t.Errorf("summary = %q", got)
	}
	cat = loadSpecs(t, specItem(`{param: vout, min: "1.2 V", max: "5 V"}`, `{param: iout, min: "200 mA", max: "1 A"}`, `{param: vz, max: "5.1 V"}`))
	if got := cat.SpecSummary(cat.Pinout("t_to"), "", "en"); got != "1.2 … 5 V, 200 mA … 1 A, 5.1 V" {
		t.Errorf("ranges: %q", got)
	}
	cat = loadSpecs(t, specItem(`{param: vz, min: "4.3 V"}`))
	if got := cat.SpecSummary(cat.Pinout("t_to"), "", "en"); got != "4.3 V" {
		t.Errorf("min only: %q", got)
	}
	// A list without a summary parameter has no summary.
	cat = loadSpecs(t, specItem(`{param: tj, max: "150 °C"}`, `{param: hfe, typ: "100"}`))
	if got := cat.SpecSummary(cat.Pinout("t_to"), "", "en"); got != "" {
		t.Errorf("summary = %q", got)
	}
	// Variants have their own summary: the headline part is the first.
	cat = loadSpecs(t, specVariantsItem([]string{`{param: type, text: "NPN"}`, `{param: vceo, max: "45 V"}`}, nil, []string{`{param: vceo, max: "65 V"}`}))
	v := cat.Pinout("t_conn")
	if cat.SpecSummary(v, "", "en") != "NPN, 45 V" || cat.SpecSummary(v, "aa", "en") != "NPN, 45 V" || cat.SpecSummary(v, "bb", "en") != "NPN, 65 V" {
		t.Errorf("variant summaries: %q %q %q", cat.SpecSummary(v, "", "en"), cat.SpecSummary(v, "aa", "en"), cat.SpecSummary(v, "bb", "en"))
	}
}

func TestSpecJSON(t *testing.T) {
	cat := loadSpecs(t, specVariantsItem(
		[]string{`{param: type, text: {en: "NPN transistor", de: "NPN-Transistor"}}`, `{param: vceo, max: "45 V"}`,
			`{param: hfe, min: "110", max: "800", cond: {en: "IC = 2 mA", de: "IC = 2 mA, alle Gruppen"}}`, `{param: tj, max: "150 °C"}`},
		nil, []string{`{param: vceo, max: "65 V"}`}))
	items, _ := jsonItems(t, cat, "de")
	it := items[0]
	if len(it) != 15 {
		t.Errorf("item has %d keys, want 15", len(it))
	}
	specs := it["specs"].([]any)
	if len(specs) != 4 {
		t.Fatalf("item specs = %v", specs)
	}
	want := []map[string]any{
		{"param": "type", "section": "info", "symbol": "", "name": "Typ", "dim": "text", "unit": "", "min": nil, "typ": nil, "max": nil, "text": "NPN-Transistor", "cond": ""},
		{"param": "vceo", "section": "limit", "symbol": "V_CEO", "name": "Kollektor-Emitter-Spannung", "dim": "voltage", "unit": "", "min": nil, "typ": nil, "max": float64(45), "text": "", "cond": ""},
		{"param": "tj", "section": "limit", "symbol": "T_j", "name": "Sperrschichttemperatur", "dim": "temperature", "unit": "degC", "min": nil, "typ": nil, "max": 423.15, "text": "", "cond": ""},
		{"param": "hfe", "section": "char", "symbol": "h_FE", "name": "Gleichstromverstärkung", "dim": "number", "unit": "", "min": float64(110), "typ": nil, "max": float64(800), "text": "", "cond": "IC = 2 mA, alle Gruppen"},
	}
	for i, s := range specs {
		m := s.(map[string]any)
		if len(m) != 11 {
			t.Errorf("spec %d has %d keys, want 11: %v", i, len(m), m)
		}
		if !reflect.DeepEqual(m, want[i]) {
			t.Errorf("spec %d = %#v\nwant %#v", i, m, want[i])
		}
	}
	variants := it["variants"].([]any)
	if len(variants) != 2 {
		t.Fatalf("variants = %v", variants)
	}
	for i, v := range variants {
		m := v.(map[string]any)
		if len(m) != 4 {
			t.Errorf("variant %d has %d keys, want 4: %v", i, len(m), m)
		}
		if len(m["specs"].([]any)) != 4 {
			t.Errorf("variant %d specs = %v", i, m["specs"])
		}
	}
	// The effective list of bb has the replaced limit, in dictionary order.
	if vceo := variants[1].(map[string]any)["specs"].([]any)[1].(map[string]any); vceo["param"] != "vceo" || vceo["max"] != float64(65) {
		t.Errorf("variant bb vceo = %v", vceo)
	}
	if vceo := variants[0].(map[string]any)["specs"].([]any)[1].(map[string]any); vceo["max"] != float64(45) {
		t.Errorf("variant aa vceo = %v", vceo)
	}
	// English: the condition falls back, the text of another language falls back to English.
	en, _ := jsonItems(t, cat, "fr")
	if c := en[0]["specs"].([]any)[3].(map[string]any)["cond"]; c != "IC = 2 mA" {
		t.Errorf("French fallback cond = %v", c)
	}
	// Top level: no new key.
	_, doc := jsonItems(t, cat, "en")
	if len(doc) != 7 {
		t.Errorf("top level has %d keys, want the 7 it had before the key data", len(doc))
	}
}

func TestDescribePinoutKeyData(t *testing.T) {
	cat := loadSpecs(t, specVariantsItem(
		[]string{`{param: type, text: "NPN"}`, `{param: vceo, max: "45 V"}`, `{param: ic, max: "100 mA"}`,
			`{param: hfe, min: "110", max: "800", typ: "290", cond: "IC = 2 mA"}`, `{param: vf, typ: "0.7 V"}`, `{param: tstg, min: "-55 °C", max: "150 °C"}`},
		nil, []string{`{param: vceo, max: "65 V"}`}))
	d, err := cat.DescribePinout("t_conn")
	if err != nil {
		t.Fatal(err)
	}
	if d.Summary != "NPN, 45 V, 100 mA" || len(d.Variants) != 2 || d.Variants[0].Summary != "NPN, 45 V, 100 mA" || d.Variants[1].Summary != "NPN, 65 V, 100 mA" {
		t.Errorf("summaries: %q, %+v", d.Summary, d.Variants)
	}
	got := map[string]string{}
	for _, k := range d.KeyData {
		got[k.Param] = k.Section + "|" + k.Symbol + "|" + k.Name + "|" + k.Value + "|" + k.Condition
	}
	for param, want := range map[string]string{
		"type": "info||Type|NPN|",
		"vceo": "limit|V_CEO|Collector-emitter voltage|45 V|",
		"ic":   "limit|I_C|Collector current|100 mA|",
		"hfe":  "char|h_FE|DC current gain|110 … 800 (typ. 290)|IC = 2 mA",
		"vf":   "char|V_F|Forward voltage|typ. 700 mV|",
		"tstg": "limit|T_stg|Storage temperature|-55 °C … 150 °C|",
	} {
		if got[param] != want {
			t.Errorf("key data %s = %q, want %q", param, got[param], want)
		}
	}
	if len(d.KeyData) != 6 || d.KeyData[0].Param != "type" {
		t.Errorf("KeyData = %+v", d.KeyData)
	}
	// An item without specs has no key data and no summary.
	plain := loadPinouts(t, basePinout)
	if d, _ := plain.DescribePinout("t_conn"); d.Summary != "" || d.KeyData != nil {
		t.Errorf("an item without specs: %+v", d)
	}
}

// ---- vectors ---------------------------------------------------------------------------------------------------

const specVectorPins = `"counts": {"signal": 2, "ground": 1}, "pins": [
  {"number": "B", "name": "B", "type": "signal", "ref": "R"}, {"number": "C", "name": "C", "type": "signal", "ref": "R"}, {"number": "E", "name": "E", "type": "ground", "ref": "R"}]`

func specVector(count int, specs string) string {
	return `{"pinout": "t_to", "variants": [{"variant": "", ` + specVectorPins + `, "spec_count": ` + itoa(count) + `, "specs": [` + specs + `]}]}`
}

const goodSpecChecks = `
  {"param": "vceo", "max": 45, "ref": "Datasheet table 1"},
  {"param": "ic", "max": 0.1, "ref": "Datasheet table 1"},
  {"param": "type", "text": "NPN", "ref": "Datasheet title"},
  {"param": "hfe", "cond": "IC = 2 mA", "min": 110, "max": 800, "ref": "Datasheet table 3"},
  {"param": "hfe", "cond": "IC = 100 mA", "typ": 150, "ref": "Datasheet table 3"},
  {"param": "tj", "max": 423.15, "ref": "Datasheet table 1"}`

// A vector can fail for the key data: the count, the number of checks, values, text, conditions, duplicates and refs.
func TestPinoutSpecVectorChecksCanFail(t *testing.T) {
	cat := loadSpecs(t, specItem(
		`{param: type, text: "NPN"}`, `{param: vceo, max: "45 V"}`, `{param: ic, max: "100 mA"}`,
		`{param: hfe, min: "110", max: "800", cond: "IC = 2 mA"}`, `{param: hfe, typ: "150", cond: "IC = 100 mA"}`, `{param: tj, max: "150 °C"}`))
	run := func(vec string) string {
		return strings.Join(checkPinoutVectors(cat, fstest.MapFS{"t_to.json": {Data: []byte(vec)}}), "\n")
	}
	if problems := run(specVector(6, goodSpecChecks)); problems != "" {
		t.Fatalf("the good vector fails: %s", problems)
	}
	// Values agree to 1e-9 relative, not exactly.
	if problems := run(specVector(6, strings.Replace(goodSpecChecks, "423.15", "423.1500000001", 1))); problems != "" {
		t.Errorf("a value within 1e-9: %s", problems)
	}
	// An item without specs has spec_count 0 and needs no checks (the other vectors are unchanged).
	plain := loadPinouts(t, basePinout)
	if problems := checkPinoutVectors(plain, fstest.MapFS{"t_conn.json": {Data: []byte(goodVector)}}); len(problems) != 0 {
		t.Errorf("a variant without specs: %v", problems)
	}

	cases := []struct{ name, vec, want string }{
		{"too few in spec_count", specVector(5, goodSpecChecks), "spec_count = 5, but the variant has 6 specs"},
		{"spec_count missing", strings.Replace(specVector(6, goodSpecChecks), `"spec_count": 6, `, "", 1), "spec_count = 0, but the variant has 6 specs"},
		{"too few checks", specVector(6, `{"param": "vceo", "max": 45, "ref": "R"}, {"param": "ic", "max": 0.1, "ref": "R"}`), "2 spec checks, want at least 3"},
		{"a wrong max", specVector(6, strings.Replace(goodSpecChecks, `"max": 45,`, `"max": 46,`, 1)), "spec vceo is min null, typ null, max 45; the vector says min null, typ null, max 46"},
		{"a bound the spec lacks", specVector(6, strings.Replace(goodSpecChecks, `"max": 45,`, `"min": 1, "max": 45,`, 1)), "spec vceo is min null"},
		{"a bound the vector lacks", specVector(6, strings.Replace(goodSpecChecks, `"min": 110, "max": 800`, `"max": 800`, 1)), "spec hfe (IC = 2 mA) is min 110"},
		{"a wrong value in another unit", specVector(6, strings.Replace(goodSpecChecks, `"max": 0.1`, `"max": 100`, 1)), "spec ic is"},
		{"a wrong text", specVector(6, strings.Replace(goodSpecChecks, `"text": "NPN"`, `"text": "PNP"`, 1)), `spec type has the text "NPN", the vector says "PNP"`},
		{"an unknown parameter", specVector(6, strings.Replace(goodSpecChecks, `"param": "ic"`, `"param": "vcbo"`, 1)), "the variant has no spec vcbo"},
		{"an unknown condition", specVector(6, strings.Replace(goodSpecChecks, `"cond": "IC = 100 mA"`, `"cond": "IC = 1 A"`, 1)), "the variant has no spec hfe (IC = 1 A)"},
		{"a condition left out", specVector(6, strings.Replace(goodSpecChecks, `"cond": "IC = 2 mA", `, "", 1)), "spec hfe occurs 2 times; give the condition in cond"},
		{"checked twice", specVector(6, strings.Replace(goodSpecChecks, `"param": "ic"`, `"param": "vceo"`, 1)), "spec vceo is checked twice"},
		{"no ref", specVector(6, strings.Replace(goodSpecChecks, `"max": 45, "ref": "Datasheet table 1"`, `"max": 45, "ref": " "`, 1)), "spec vceo has no ref"},
		{"an unknown field", specVector(6, strings.Replace(goodSpecChecks, `"param": "vceo"`, `"param": "vceo", "colour": 1`, 1)), `unknown field "colour"`},
	}
	for _, c := range cases {
		if problems := run(c.vec); !strings.Contains(problems, c.want) {
			t.Errorf("%s: problems = %q, want it to contain %q", c.name, problems, c.want)
		}
	}

	// A variants item: every variant carries the count of its effective list.
	vcat := loadSpecs(t, specVariantsItem([]string{`{param: vceo, max: "45 V"}`, `{param: ic, max: "100 mA"}`}, nil, []string{`{param: vceo, max: "65 V"}`, `{param: vcbo, max: "80 V"}`}))
	three := `"counts": {"power": 1, "ground": 1, "data": 1}, "pins": [{"number": "1", "name": "A", "type": "power", "ref": "R"}, {"number": "2", "name": "B", "type": "ground", "ref": "R"}, {"number": "3", "name": "C", "type": "data", "ref": "R"}]`
	vvec := func(bb string) string {
		return `{"pinout": "t_conn", "variants": [
 {"variant": "aa", ` + three + `, "spec_count": 2, "specs": [{"param": "vceo", "max": 45, "ref": "R"}, {"param": "ic", "max": 0.1, "ref": "R"}]},
 {"variant": "bb", ` + three + `, ` + bb + `}]}`
	}
	good := vvec(`"spec_count": 3, "specs": [{"param": "vceo", "max": 65, "ref": "R"}, {"param": "vcbo", "max": 80, "ref": "R"}, {"param": "ic", "max": 0.1, "ref": "R"}]`)
	if problems := checkPinoutVectors(vcat, fstest.MapFS{"t_conn.json": {Data: []byte(good)}}); len(problems) != 0 {
		t.Fatalf("the good variant vector fails: %v", problems)
	}
	for name, c := range map[string]struct{ vec, want string }{
		"the item value instead of the variant's": {strings.Replace(good, `"max": 65`, `"max": 45`, 1), "variant bb: spec vceo is min null, typ null, max 65"},
		"the count of the item list":              {strings.Replace(good, `"spec_count": 3`, `"spec_count": 2`, 1), "variant bb: spec_count = 2, but the variant has 3 specs"},
	} {
		if problems := strings.Join(checkPinoutVectors(vcat, fstest.MapFS{"t_conn.json": {Data: []byte(c.vec)}}), "\n"); !strings.Contains(problems, c.want) {
			t.Errorf("%s: problems = %q, want %q", name, problems, c.want)
		}
	}
}

// ---- packages --------------------------------------------------------------------------------------------------

// packageFixture is a "to" item with n pins "1".."n" and the key, when given.
func packageFixture(pkg string, n int, key string) string {
	var nums []string
	pins := "  pins:\n"
	for i := 1; i <= n; i++ {
		nums = append(nums, `"`+itoa(i)+`"`)
		pins += pinLine(itoa(i), "P"+itoa(i), "io", "")
	}
	shape := "    type: to\n    package: " + pkg + "\n    pins: [" + strings.Join(nums, ", ") + "]\n"
	if key != "" {
		shape += "    key: " + key + "\n"
	}
	return fixtureItem("t_pkg", "", shape, pins)
}

func TestToPackagesAcceptTheirPinCountsAndKeys(t *testing.T) {
	type pk struct {
		pkg    string
		counts []int
		keys   []string // nil: the package has no key
		drawn  string
	}
	diode := []string{"right", "none"}
	flat := []string{"left", "right", "none"}
	for _, c := range []pk{
		{"to92", []int{2, 3, 4, 5}, nil, "front"}, {"to220", []int{2, 3, 4, 5}, nil, "front"},
		{"sot23", []int{3}, nil, "top"}, {"sot223", []int{4}, nil, "top"},
		{"to126", []int{3}, nil, "front"}, {"to247", []int{3}, nil, "front"}, {"to3", []int{3}, nil, "bottom"},
		{"to252", []int{3, 4, 5, 6}, nil, "top"}, {"to263", []int{3, 4, 5, 6, 7, 8}, nil, "top"},
		{"sot23_5", []int{5}, nil, "top"}, {"sot23_6", []int{6}, nil, "top"},
		{"do35", []int{2}, diode, "side"}, {"do41", []int{2}, diode, "side"}, {"do15", []int{2}, diode, "side"}, {"do201", []int{2}, diode, "side"},
		{"sod123", []int{2}, diode, "top"}, {"sma", []int{2}, diode, "top"}, {"smb", []int{2}, diode, "top"}, {"smc", []int{2}, diode, "top"},
		{"led5", []int{2, 3, 4}, flat, "front"}, {"sip", []int{3, 4, 5}, flat, "front"},
	} {
		keys := c.keys
		if keys == nil {
			keys = []string{""}
		}
		for _, n := range c.counts {
			for _, key := range keys {
				cat := loadPinouts(t, packageFixture(c.pkg, n, key))
				p := cat.Pinout("t_pkg")
				if p.Shape.Package != c.pkg || p.Shape.Key != key || p.Shape.Drawn != c.drawn || len(p.Shape.ToPins) != n {
					t.Errorf("%s with %d pins and key %q: shape = %+v", c.pkg, n, key, p.Shape)
				}
				items, _ := jsonItems(t, cat, "en")
				shape := items[0]["shape"].(map[string]any)
				if len(shape) != 16 {
					t.Errorf("%s: the shape has %d keys, want 16", c.pkg, len(shape))
				}
				if key == "" && shape["key"] != nil {
					t.Errorf("%s: key = %v, want null", c.pkg, shape["key"])
				}
				if key != "" && shape["key"] != key {
					t.Errorf("%s: key = %v, want %s", c.pkg, shape["key"], key)
				}
				if len(shape["pins"].([]any)) != n || shape["package"] != c.pkg || shape["drawn"] != c.drawn {
					t.Errorf("%s: shape = %v", c.pkg, shape)
				}
			}
		}
	}
}

func TestToPackagesRefuseWrongPinCountsAndKeys(t *testing.T) {
	cases := []struct {
		name, src, want string
	}{
		{"to92 with one pin", packageFixture("to92", 1, ""), "a to shape has 2 to 5 pins, got 1"},
		{"to220 with six pins", packageFixture("to220", 6, ""), "a to shape has 2 to 5 pins, got 6"},
		{"to126 with two pins", packageFixture("to126", 2, ""), "a to126 shape has exactly 3 pins, got 2"},
		{"to247 with four pins", packageFixture("to247", 4, ""), "a to247 shape has exactly 3 pins, got 4"},
		{"to3 with two pins", packageFixture("to3", 2, ""), "a to3 shape has exactly 3 pins, got 2"},
		{"to3 with four pins", packageFixture("to3", 4, ""), "a to3 shape has exactly 3 pins, got 4"},
		{"to252 with two pins", packageFixture("to252", 2, ""), "a to252 shape has 3 to 6 pins, got 2"},
		{"to252 with seven pins", packageFixture("to252", 7, ""), "a to252 shape has 3 to 6 pins, got 7"},
		{"to263 with two pins", packageFixture("to263", 2, ""), "a to263 shape has 3 to 8 pins, got 2"},
		{"to263 with nine pins", packageFixture("to263", 9, ""), "a to263 shape has 3 to 8 pins, got 9"},
		{"sot23_5 with four pins", packageFixture("sot23_5", 4, ""), "a sot23_5 shape has exactly 5 pins, got 4"},
		{"sot23_5 with six pins", packageFixture("sot23_5", 6, ""), "a sot23_5 shape has exactly 5 pins, got 6"},
		{"sot23_6 with five pins", packageFixture("sot23_6", 5, ""), "a sot23_6 shape has exactly 6 pins, got 5"},
		{"do41 with three pins", packageFixture("do41", 3, "right"), "a do41 shape has exactly 2 pins, got 3"},
		{"do35 with one pin", packageFixture("do35", 1, "none"), "a do35 shape has exactly 2 pins, got 1"},
		{"sma with three pins", packageFixture("sma", 3, "right"), "a sma shape has exactly 2 pins, got 3"},
		{"led5 with one pin", packageFixture("led5", 1, "none"), "a led5 shape has 2 to 4 pins, got 1"},
		{"led5 with five pins", packageFixture("led5", 5, "none"), "a led5 shape has 2 to 4 pins, got 5"},
		{"sip with two pins", packageFixture("sip", 2, "none"), "a sip shape has 3 to 5 pins, got 2"},
		{"sip with six pins", packageFixture("sip", 6, "none"), "a sip shape has 3 to 5 pins, got 6"},
		// the key rules
		{"do41 without a key", packageFixture("do41", 2, ""), "package do41 needs key (one of right, none)"},
		{"led5 without a key", packageFixture("led5", 3, ""), "package led5 needs key (one of left, right, none)"},
		{"sip without a key", packageFixture("sip", 4, ""), "package sip needs key"},
		{"smb without a key", packageFixture("smb", 2, ""), "package smb needs key"},
		{"do41 with the key left", packageFixture("do41", 2, "left"), `key must be one of right, none, got "left"`},
		{"sod123 with the key left", packageFixture("sod123", 2, "left"), `key must be one of right, none, got "left"`},
		{"led5 with the key top", packageFixture("led5", 3, "top"), `key must be one of left, right, none, got "top"`},
		{"sip with the key middle", packageFixture("sip", 4, "middle"), `key must be one of left, right, none, got "middle"`},
		{"a key as a list", packageFixture("do41", 2, "[right]"), "key must be one of right, none"},
		{"to92 with a key", packageFixture("to92", 3, "right"), "key is not used by package to92"},
		{"sot23 with a key", packageFixture("sot23", 3, "none"), "key is not used by package sot23"},
		{"to263 with a key", packageFixture("to263", 3, "right"), "key is not used by package to263"},
		{"to3 with a key", packageFixture("to3", 3, "left"), "key is not used by package to3"},
		{"an unknown package", packageFixture("to999", 3, ""), "package must be one of to92, to220, sot23, sot223, to126, to247, to3, to252, to263, sot23_5, sot23_6, do35, do41, do15, do201, sod123, sma, smb, smc, led5, sip"},
	}
	for _, c := range cases {
		err := loadError(t, c.src)
		if err == nil || !strings.Contains(err.Error(), c.want) {
			t.Errorf("%s: error = %v, want it to contain %q", c.name, err, c.want)
		}
	}
	// A key on a shape type that has none for it still names the type.
	if err := loadError(t, strings.Replace(dipFixture(4), "    pins: 4\n", "    pins: 4\n    key: right\n", 1)); err == nil || !strings.Contains(err.Error(), "field key is not used by type dip") {
		t.Errorf("dip with a key: %v", err)
	}
}

func TestToPackageQueryTexts(t *testing.T) {
	for _, c := range []struct {
		pkg  string
		n    int
		key  string
		conn string
		view string
	}{
		{"to126", 3, "", "TO-126 package, 3 pins", "TO-126 seen from the front (label side), leads pointing down, pins left to right."},
		{"to247", 3, "", "TO-247 package, 3 pins", "TO-247 seen from the front"},
		{"to3", 3, "", "TO-3 package, 3 pins", "TO-3 seen from the pin side: pin 1, pin 2, then the case"},
		{"to252", 3, "", "TO-252 (DPAK) package, 3 pins", "a cut middle lead is not drawn"},
		{"to263", 5, "", "TO-263 (D2PAK) package, 5 pins", "the tab last"},
		{"sot23_5", 5, "", "SOT-23-5 package, 5 pins", "SOT-23-5 seen from above, marking side up: pin 1 at the lower left, numbers run counter-clockwise."},
		{"sot23_6", 6, "", "SOT-23-6 package, 6 pins", "SOT-23-6 seen from above"},
		{"do41", 2, "right", "DO-41 package, 2 pins", "DO-41 seen from the side, leads horizontal: [left, right]; the cathode band is on the right."},
		{"do35", 2, "none", "DO-35 package, 2 pins", "no polarity band (bidirectional)."},
		{"smc", 2, "right", "SMC (DO-214AB) package, 2 pins", "SMC (DO-214AB) seen from above: [left pad, right pad]; the cathode band is on the right."},
		{"sod123", 2, "none", "SOD-123 package, 2 pins", "no polarity band"},
		{"led5", 3, "left", "LED 3 mm / 5 mm package, 3 pins", "the flat side is on the left."},
		{"led5", 2, "right", "LED 3 mm / 5 mm package, 2 pins", "the flat side is on the right."},
		{"sip", 4, "left", "SIP bridge rectifier package, 4 pins", "the chamfer is on the left."},
		{"sip", 4, "none", "SIP bridge rectifier package, 4 pins", "no chamfer."},
		{"to220", 3, "", "TO-220 package, 3 pins", "TO-220 seen from the front (label side), leads pointing down, pins left to right."},
		{"to92", 3, "", "TO-92 package, 3 pins", "TO-92 seen from the front (flat side), leads pointing down, pins left to right."},
	} {
		cat := loadPinouts(t, packageFixture(c.pkg, c.n, c.key))
		d, err := cat.DescribePinout("t_pkg")
		if err != nil {
			t.Fatal(err)
		}
		if d.Connector != c.conn || !strings.Contains(d.View, c.view) {
			t.Errorf("%s/%s: connector %q, view %q", c.pkg, c.key, d.Connector, d.View)
		}
	}
}

// ---- soic ------------------------------------------------------------------------------------------------------

func soicFixture(n int) string {
	pins := "  pins:\n"
	for i := 1; i <= n; i++ {
		pins += pinLine(itoa(i), "P"+itoa(i), "io", "")
	}
	return fixtureItem("t_soic", "", "    type: soic\n    pins: "+itoa(n)+"\n", pins)
}

func TestQuadPackages(t *testing.T) {
	for _, kind := range []string{"qfp", "qfn"} {
		makeItem := func(n int) string {
			return strings.ReplaceAll(soicFixture(n), "soic", kind)
		}
		for _, n := range []int{8, 24, 28, 44, 100, 144} {
			cat := loadPinouts(t, makeItem(n))
			p := cat.Pinout("t_" + kind)
			if p.Shape.Type != kind || p.Shape.Drawn != "top" || len(p.Shape.Numbers()) != n || p.Shape.Numbers()[n-1] != itoa(n) {
				t.Errorf("%s %d: shape = %+v", kind, n, p.Shape)
			}
			items, _ := jsonItems(t, cat, "en")
			shape := items[0]["shape"].(map[string]any)
			if len(shape) != 16 || shape["type"] != kind || shape["pins"] != float64(n) || shape["drawn"] != "top" {
				t.Errorf("%s %d JSON shape = %v", kind, n, shape)
			}
			d, err := cat.DescribePinout(p.ID)
			if err != nil || d.Connector != strings.ToUpper(kind)+" package, "+itoa(n)+" pins" || !strings.Contains(d.View, "counter-clockwise") {
				t.Errorf("%s %d: %+v %v", kind, n, d, err)
			}
		}
		for _, n := range []int{4, 18, 30, 148} {
			if err := loadError(t, makeItem(n)); err == nil || !strings.Contains(err.Error(), "multiple of 4") {
				t.Errorf("invalid %s %d: %v", kind, n, err)
			}
		}
	}
}

func TestSoicShape(t *testing.T) {
	for _, n := range []int{4, 8, 14, 16, 20, 64} {
		cat := loadPinouts(t, soicFixture(n))
		p := cat.Pinout("t_soic")
		if p.Shape.Type != "soic" || p.Shape.DipPins != n || p.Shape.Drawn != "top" || len(p.Shape.Numbers()) != n || p.Shape.Numbers()[n-1] != itoa(n) {
			t.Errorf("soic %d: shape = %+v", n, p.Shape)
		}
		items, _ := jsonItems(t, cat, "en")
		shape := items[0]["shape"].(map[string]any)
		if len(shape) != 16 || shape["type"] != "soic" || shape["pins"] != float64(n) || shape["drawn"] != "top" || shape["key"] != nil || shape["package"] != "" {
			t.Errorf("soic %d JSON shape = %v", n, shape)
		}
		d, err := cat.DescribePinout("t_soic")
		if err != nil || d.Connector != "SOIC package, "+itoa(n)+" pins" || !strings.Contains(d.View, "SOIC seen from above: notch at the top, pin 1 at the top left") {
			t.Errorf("soic %d: %+v %v", n, d, err)
		}
	}
	for name, c := range map[string]struct{ src, want string }{
		"odd":            {soicFixture(7), "a soic has an even number of pins from 4 to 64, got 7"},
		"too small":      {soicFixture(2), "a soic has an even number of pins from 4 to 64, got 2"},
		"too large":      {soicFixture(66), "a soic has an even number of pins from 4 to 64, got 66"},
		"a list":         {strings.Replace(soicFixture(4), "    pins: 4\n", "    pins: [\"1\", \"2\", \"3\", \"4\"]\n", 1), "pins of a soic must be the number of pins"},
		"with a package": {strings.Replace(soicFixture(4), "    pins: 4\n", "    pins: 4\n    package: to92\n", 1), "field package is not used by type soic"},
		"with a key":     {strings.Replace(soicFixture(4), "    pins: 4\n", "    pins: 4\n    key: right\n", 1), "field key is not used by type soic"},
		"not numbered":   {strings.Replace(soicFixture(4), `number: "4"`, `number: "A4"`, 1), `shape: pin "A4" is not drawn`},
		"without pins":   {strings.Replace(soicFixture(4), "    pins: 4\n", "", 1), "shape: type soic needs pins"},
	} {
		if err := loadError(t, c.src); err == nil || !strings.Contains(err.Error(), c.want) {
			t.Errorf("soic %s: error = %v, want it to contain %q", name, err, c.want)
		}
	}
}

// ---- groups ----------------------------------------------------------------------------------------------------

// A group without items is allowed (displays and discretes are empty until the items move in), and every group is accepted.
func TestEmptyPinoutGroupsAndNewGroups(t *testing.T) {
	cat, err := Default()
	if err != nil {
		t.Fatal(err)
	}
	counts := map[string]int{}
	for _, p := range cat.Pinouts {
		counts[p.Group]++
	}
	for g := range counts {
		if !contains(PinoutGroups, g) {
			t.Errorf("group %s is not in PinoutGroups", g)
		}
	}
	for _, g := range []string{"displays", "discretes"} {
		if !contains(PinoutGroups, g) {
			t.Errorf("PinoutGroups lacks %s", g)
		}
		p := loadPinouts(t, strings.Replace(basePinout, "group: data", "group: "+g, 1)).Pinout("t_conn")
		if p == nil || p.Group != g {
			t.Errorf("an item of group %s: %+v", g, p)
		}
	}
	if _, err := Load(pinTreeFS(t, nil)); err != nil {
		t.Errorf("a catalog without any item: %v", err)
	}
}
