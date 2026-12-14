package ecalc

import (
	"fmt"
	"strings"
	"unicode"
	"unicode/utf8"
)

// The query API of the pinouts for the agent tool: DescribePinout describes a pinout item without its pins, QueryPinout
// lists the pins of one variant (all of them, those with a number or name, or those that match a filter), one page at a
// time. Output texts are English; the structs carry JSON tags because the tool sends them as they are.

const (
	// DefaultPinoutLimit and MaxPinoutLimit bound the number of pins of one QueryPinout answer.
	DefaultPinoutLimit = 50
	MaxPinoutLimit     = 50
	// maxPinQueryLength is the longest pin number or name a request can match (the loader allows 24 characters for a
	// name); a longer text finds nothing and is not repeated in the answer.
	maxPinQueryLength = 24
)

// pinoutOutlineNames are the English names of the outlines of a "rows" shape (the keys are PinoutOutlines).
var pinoutOutlineNames = map[string]string{
	"card": "microSD card", "displayport": "DisplayPort", "dsub": "D-sub", "dvi": "DVI", "hdmi_a": "HDMI type A", "jst": "JST", "minifit": "Mini-Fit", "molex": "Molex",
	"obd2": "OBD-II", "rect": "Rectangular", "rj11": "RJ11/RJ12 (6P)", "rj45": "RJ45", "sata_data": "SATA data", "sata_power": "SATA power", "scart": "SCART",
	"usb_a": "USB-A", "usb_b": "USB-B", "usb_c": "USB-C", "usb_micro_b": "USB micro-B", "usb_mini_b": "USB mini-B",
}

func plural(n int, one, many string) string {
	if n == 1 {
		return fmt.Sprintf("%d %s", n, one)
	}
	return fmt.Sprintf("%d %s", n, many)
}

// pinoutPackageNames are the display names of the packages of a "to" shape.
var pinoutPackageNames = map[string]string{
	"to92": "TO-92", "to220": "TO-220", "sot23": "SOT-23", "sot223": "SOT-223", "to126": "TO-126", "to247": "TO-247", "to3": "TO-3",
	"to252": "TO-252 (DPAK)", "to263": "TO-263 (D2PAK)", "sot23_5": "SOT-23-5", "sot23_6": "SOT-23-6", "do35": "DO-35", "do41": "DO-41",
	"do15": "DO-15", "do201": "DO-201", "sod123": "SOD-123", "sma": "SMA (DO-214AC)", "smb": "SMB (DO-214AA)", "smc": "SMC (DO-214AB)",
	"led5": "LED 3 mm / 5 mm", "sip": "SIP bridge rectifier",
}

func packageName(id string) string {
	if n := pinoutPackageNames[id]; n != "" {
		return n
	}
	return strings.ToUpper(id)
}

// pinoutConnector is the short English text for the shape of a pinout: what it is and how many pins it has.
func pinoutConnector(p *Pinout, pinCount int) string {
	s := p.Shape
	pins := plural(pinCount, "pin", "pins")
	switch s.Type {
	case "rows":
		name := pinoutOutlineNames[s.Outline]
		if name == "" {
			name = s.Outline
		}
		return fmt.Sprintf("%s connector, %s, %s contacts, %s", name, plural(len(s.Rows), "row", "rows"), s.Contact, pins)
	case "dip":
		return "DIP package, " + pins
	case "soic", "qfp", "qfn":
		return strings.ToUpper(s.Type) + " package, " + pins
	case "to":
		return packageName(s.Package) + " package, " + pins
	case "circular":
		return fmt.Sprintf("Circular connector, %s contacts, %s", s.Contact, pins)
	case "jack":
		return "Audio jack plug, " + plural(len(s.Segments), "segment", "segments")
	case "board":
		if s.Connector == "none" {
			return "Board without a main connector, " + pins
		}
		return fmt.Sprintf("Board, main connector at the %s, %s", s.Connector, pins)
	}
	return pins
}

// lowerFirst makes the first letter of a caption lower case unless the caption starts with an acronym (USB, HDMI).
func lowerFirst(s string) string {
	r := []rune(s)
	if len(r) == 0 || !unicode.IsUpper(r[0]) || (len(r) > 1 && unicode.IsUpper(r[1])) {
		return s
	}
	r[0] = unicode.ToLower(r[0])
	return string(r)
}

// pinoutView is one English sentence that says what the drawing of the pinout shows, derived from the shape and the
// English caption of the view that is drawn.
func pinoutView(p *Pinout) string {
	s := p.Shape
	face := func(what string) string {
		caption := strings.TrimRight(strings.TrimSpace(p.Views[s.Drawn].in("en")), ".")
		if caption == "" {
			caption = map[string]string{"plug": "male connector (plug)", "socket": "female connector (socket)"}[s.Drawn]
		}
		return fmt.Sprintf("%s as seen looking at the mating face of the %s.", what, lowerFirst(caption))
	}
	switch s.Type {
	case "rows":
		return face("Rows")
	case "circular":
		return face("Pin positions")
	case "dip":
		return "Package seen from above: notch at the top, pin 1 at the top left, numbers run counter-clockwise."
	case "soic":
		return "SOIC seen from above: notch at the top, pin 1 at the top left, numbers run counter-clockwise, gull-wing pads on both long sides."
	case "qfp", "qfn":
		return strings.ToUpper(s.Type) + " seen from above with pin 1 at the upper left dot. Perimeter pins run counter-clockwise down the left edge first."
	case "to":
		name := packageName(s.Package)
		switch s.Package {
		case "sot23":
			return "SOT-23 seen from above, marking side up: pin 1 at the lower left, pin 2 at the lower right, pin 3 at the top centre."
		case "sot223":
			return "SOT-223 seen from above, marking side up: pins 1, 2 and 3 along the bottom from left to right, the tab (pin 4) at the top."
		case "to126", "to247":
			return name + " seen from the front (label side), leads pointing down, pins left to right."
		case "to3":
			return "TO-3 seen from the pin side: pin 1, pin 2, then the case (the metal can is the third connection)."
		case "to252", "to263":
			return name + " seen from above, marking side up: the pins along the bottom from left to right, the tab last (a cut middle lead is not drawn)."
		case "sot23_5", "sot23_6":
			return name + " seen from above, marking side up: pin 1 at the lower left, numbers run counter-clockwise."
		case "do35", "do41", "do15", "do201":
			return name + " seen from the side, leads horizontal: [left, right]" + markSentence(s.Key, cathode)
		case "sod123", "sma", "smb", "smc":
			return name + " seen from above: [left pad, right pad]" + markSentence(s.Key, cathode)
		case "led5":
			return name + " seen from the front, leads pointing down, pins left to right" + markSentence(s.Key, map[string]string{"left": "the flat side is on the left", "right": "the flat side is on the right", "none": "no flat side"})
		case "sip":
			return name + " seen from the front (label side), leads pointing down, pins left to right" + markSentence(s.Key, map[string]string{"left": "the chamfer is on the left", "right": "the chamfer is on the right", "none": "no chamfer"})
		}
		return fmt.Sprintf("%s seen from the front (%s), leads pointing down, pins left to right.", name, map[bool]string{true: "label side", false: "flat side"}[s.Package == "to220"])
	case "jack":
		return "Plug seen from the side, tip at the left, segments from tip to sleeve."
	case "board":
		if s.Connector == "none" {
			return "Board seen from the component side, portrait, without a main connector."
		}
		return fmt.Sprintf("Board seen from the component side, portrait, main connector at the %s.", s.Connector)
	}
	return ""
}

// cathode is the mark text of the diode packages.
var cathode = map[string]string{"right": "the cathode band is on the right", "none": "no polarity band (bidirectional)"}

// markSentence ends the view sentence of a package with a mark: "; <what the key means>." or just ".".
func markSentence(key string, texts map[string]string) string {
	if t := texts[key]; t != "" {
		return "; " + t + "."
	}
	return "."
}

// typeCounts counts the pins of every type (types without a pin are left out).
func typeCounts(pins []Pin) map[string]int {
	counts := map[string]int{}
	for _, p := range pins {
		counts[p.Type]++
	}
	return counts
}

// lookupPinout finds a pinout by id (case-insensitive), like lookupTable.
func (c *Catalog) lookupPinout(id string) (*Pinout, error) {
	if qe := idTooLong(id, "pinout"); qe != nil {
		return nil, qe
	}
	key := strings.ToLower(strings.TrimSpace(id))
	if key == "" {
		return nil, queryErr(CodeUnknownID, "id is required; use search to find a pinout id")
	}
	if p := c.Pinout(key); p != nil {
		return p, nil
	}
	return nil, c.notFound(id, key, "pinout")
}

// ---- describe -------------------------------------------------------------------------------------------------

// PinoutVariantInfo is one variant in a PinoutDescription: its id, its name and the number of pins of every type.
type PinoutVariantInfo struct {
	ID      string         `json:"id"`
	Name    string         `json:"name"`
	Counts  map[string]int `json:"counts"`
	Summary string         `json:"summary,omitempty"` // the one-line key data of the variant, see SpecSummary
}

// KeyDatum is one line of the key data of a PinoutDescription: the section (info, limit, char), the parameter id, its name
// and symbol, the value in one line and the condition it holds under.
type KeyDatum struct {
	Section   string `json:"section"`
	Param     string `json:"param"`
	Name      string `json:"name"`
	Symbol    string `json:"symbol,omitempty"`
	Value     string `json:"value"`
	Condition string `json:"condition,omitempty"`
}

// PinoutDescription is what DescribePinout returns: everything but the pins. Connector says what the shape is, View what
// the drawing shows. PinCount and Counts (pins per type) are those of the first variant for an item with variants.
type PinoutDescription struct {
	ID        string              `json:"id"`
	Kind      string              `json:"kind"`
	Category  string              `json:"category"`
	Group     string              `json:"group"`
	Name      string              `json:"name"`
	Doc       string              `json:"doc,omitempty"`
	Connector string              `json:"connector"`
	View      string              `json:"view"`
	PinCount  int                 `json:"pin_count"`
	Counts    map[string]int      `json:"counts"`
	Variants  []PinoutVariantInfo `json:"variants,omitempty"`
	Summary   string              `json:"summary,omitempty"`
	KeyData   []KeyDatum          `json:"key_data,omitempty"`
	Notes     string              `json:"notes,omitempty"`
	Source    string              `json:"source"`
}

// DescribePinout returns what a pinout is: its group, connector, view, number of pins, variants, the pin counts per type,
// the key data (of the first variant for an item with variants; Summary is its one line), the notes and the source. The pins themselves are read with QueryPinout.
func (c *Catalog) DescribePinout(id string) (PinoutDescription, error) {
	p, err := c.lookupPinout(id)
	if err != nil {
		return PinoutDescription{}, err
	}
	pins, _, _ := p.PinsOf("")
	d := PinoutDescription{
		ID: p.ID, Kind: "pinout", Category: p.Category, Group: p.Group, Name: p.Name.in("en"), Doc: p.Doc.in("en"),
		Connector: pinoutConnector(p, len(pins)), View: pinoutView(p), PinCount: len(pins), Counts: typeCounts(pins),
		Notes: p.Notes.in("en"), Source: p.Source,
	}
	for _, v := range p.Variants {
		d.Variants = append(d.Variants, PinoutVariantInfo{ID: v.ID, Name: v.Name.in("en"), Counts: typeCounts(v.Pins), Summary: c.SpecSummary(p, v.ID, "en")})
	}
	d.Summary = c.SpecSummary(p, "", "en")
	for _, sp := range p.SpecsOf("") {
		param := c.specByID[sp.Param]
		d.KeyData = append(d.KeyData, KeyDatum{
			Section: param.Section, Param: param.ID, Name: param.Name.in("en"), Symbol: param.Symbol,
			Value: c.specValueText(sp, param, "en"), Condition: sp.Cond.in("en"),
		})
	}
	return d, nil
}

// ---- pins -----------------------------------------------------------------------------------------------------

// PinoutRequest is the input of QueryPinout. Pin keeps the pins whose number or name equals it (case-insensitive, exact:
// several pins can share a name such as GND). Variant is a variant id ("" = the first). Filter keeps the pins with a
// number, name, function or note that contains the text (English and German, case-insensitive); with Pin both have to
// match. Offset and Limit page through the kept pins (Limit 0 = DefaultPinoutLimit, at most MaxPinoutLimit).
type PinoutRequest struct {
	Pin     string
	Variant string
	Filter  string
	Offset  int
	Limit   int
}

// PinAnswer is one pin of a QueryPinout answer. Wire is the English name of the standard wire colour, empty when the
// pin has none.
type PinAnswer struct {
	Number   string `json:"number"`
	Name     string `json:"name"`
	Function string `json:"function"`
	Type     string `json:"type"`
	Wire     string `json:"wire,omitempty"`
	Notes    string `json:"notes,omitempty"`
}

// PinoutResult is what QueryPinout returns. Variant (with VariantName) is the variant that was read and Variants the ids
// of all variants (both absent for an item without variants). Found is set when a Pin was asked for: false means no
// pin of that variant has the number or name, which is an answer and not an error. Total counts the pins that match,
// Truncated means that more of them exist than are listed and NextOffset is where to continue.
type PinoutResult struct {
	ID          string      `json:"id"`
	Name        string      `json:"name"`
	Group       string      `json:"group"`
	Connector   string      `json:"connector"`
	View        string      `json:"view"`
	Variant     string      `json:"variant,omitempty"`
	VariantName string      `json:"variant_name,omitempty"`
	Variants    []string    `json:"variants,omitempty"`
	Found       *bool       `json:"found,omitempty"`
	Pins        []PinAnswer `json:"pins"`
	Total       int         `json:"total"`
	Offset      int         `json:"offset"`
	Returned    int         `json:"returned"`
	Truncated   bool        `json:"truncated,omitempty"`
	NextOffset  int         `json:"next_offset,omitempty"`
	Notes       string      `json:"notes,omitempty"`
	Source      string      `json:"source"`
	Note        string      `json:"note,omitempty"`
}

// Keep shortens the listed pins to the first n (the tool does that to fit its output budget) and keeps Returned,
// Truncated and NextOffset consistent.
func (r *PinoutResult) Keep(n int) {
	if n < 0 || n >= len(r.Pins) {
		return
	}
	r.Pins = r.Pins[:n]
	r.Returned = n
	r.Truncated = true
	r.NextOffset = r.Offset + n
}

func pinMatchesFilter(p Pin, needle string) bool {
	for _, s := range []string{p.Number, p.Name, p.Function.in("en"), p.Function.in("de"), p.Notes.in("en"), p.Notes.in("de")} {
		if s != "" && strings.Contains(strings.ToLower(s), needle) {
			return true
		}
	}
	return false
}

// QueryPinout reads the pins of a pinout: those that match Pin and Filter, one page of them.
func (c *Catalog) QueryPinout(id string, req PinoutRequest) (PinoutResult, error) {
	p, err := c.lookupPinout(id)
	if err != nil {
		return PinoutResult{}, err
	}
	filter := strings.TrimSpace(req.Filter)
	if utf8.RuneCountInString(filter) > MaxFilterLength {
		return PinoutResult{}, queryErr(CodeInvalidFilter, "filter must be at most %d characters; give a word or a number that occurs in a pin", MaxFilterLength)
	}
	variant := strings.ToLower(strings.TrimSpace(req.Variant))
	pins, used, ok := p.PinsOf(variant)
	if !ok {
		if len(p.Variants) == 0 {
			return PinoutResult{}, queryErr(CodeUnknownVariant, "pinout %s has no variants; leave variant out", p.ID)
		}
		return PinoutResult{}, queryErr(CodeUnknownVariant, "pinout %s has no variant %q; variants: %s", p.ID, clipText(req.Variant, MaxIDLength), strings.Join(variantIDs(p), ", "))
	}
	res := PinoutResult{
		ID: p.ID, Name: p.Name.in("en"), Group: p.Group, Connector: pinoutConnector(p, len(pins)), View: pinoutView(p),
		Variant: used, Variants: variantIDs(p), Pins: []PinAnswer{}, Offset: max(req.Offset, 0), Notes: p.Notes.in("en"), Source: p.Source,
	}
	for _, v := range p.Variants {
		if v.ID == used {
			res.VariantName = v.Name.in("en")
		}
	}

	pin := strings.TrimSpace(req.Pin)
	needle := strings.ToLower(filter)
	var matches []Pin
	if utf8.RuneCountInString(pin) <= maxPinQueryLength {
		for _, pn := range pins {
			if pin != "" && !strings.EqualFold(pn.Number, pin) && !strings.EqualFold(pn.Name, pin) {
				continue
			}
			if needle != "" && !pinMatchesFilter(pn, needle) {
				continue
			}
			matches = append(matches, pn)
		}
	}
	res.Total = len(matches)
	if pin != "" {
		found := res.Total > 0
		res.Found = &found
		if !found {
			what := "No pin has that number or name"
			if utf8.RuneCountInString(pin) <= maxPinQueryLength {
				what = fmt.Sprintf("No pin has the number or name %q", pin)
			}
			if needle != "" {
				what += " that also matches the filter"
			}
			res.Note = what + fmt.Sprintf(" in %s", pinoutScope(p, used)) + "."
			if len(p.Variants) > 1 {
				res.Note += " Variants: " + strings.Join(variantIDs(p), ", ") + "."
			}
			res.Note += " Leave pin out to list the pins."
		}
	} else if res.Total == 0 {
		res.Note = "No pin matches the filter."
	}

	limit := req.Limit
	if limit < 1 {
		limit = DefaultPinoutLimit
	}
	limit = min(limit, MaxPinoutLimit)
	page := matches[min(res.Offset, len(matches)):]
	if len(page) > limit {
		page = page[:limit]
	}
	for _, pn := range page {
		out := PinAnswer{Number: pn.Number, Name: pn.Name, Function: pn.Function.in("en"), Type: pn.Type, Notes: pn.Notes.in("en")}
		if pn.Wire != "" {
			out.Wire = pn.Wire
			if w := c.Wire(pn.Wire); w != nil {
				out.Wire = w.Name.in("en")
			}
		}
		res.Pins = append(res.Pins, out)
	}
	res.Returned = len(page)
	if end := min(res.Offset, len(matches)) + len(page); end < len(matches) {
		res.Truncated, res.NextOffset = true, end
	}
	return res, nil
}

func variantIDs(p *Pinout) []string {
	var ids []string
	for _, v := range p.Variants {
		ids = append(ids, v.ID)
	}
	return ids
}

// pinoutScope names where a pin was looked for: the pinout, with its variant when it has any.
func pinoutScope(p *Pinout, variant string) string {
	if variant == "" {
		return p.ID
	}
	return p.ID + " variant " + variant
}

// clipText cuts s to at most n characters (a trailing ellipsis counts), for texts of a request that an error repeats.
func clipText(s string, n int) string {
	s = strings.Join(strings.Fields(strings.ToValidUTF8(s, "")), " ")
	if r := []rune(s); len(r) > n {
		return strings.TrimSpace(string(r[:n-1])) + "…"
	}
	return s
}
