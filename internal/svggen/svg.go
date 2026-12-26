package svggen

import (
	"bytes"
	"encoding/xml"
	"errors"
	"fmt"
	"image"
	"io"
	"math"
	"regexp"
	"strconv"
	"strings"
)

const (
	maxSVGBytes     = 2 << 20
	maxSVGElements  = 8000
	maxPreviewBytes = 256 << 10
	svgNamespace    = "http://www.w3.org/2000/svg"
)

var (
	ErrSVG       = errors.New("invalid_svg")
	svgStart     = regexp.MustCompile(`<svg[\s>]`)
	svgPaint     = regexp.MustCompile(`^(?:[a-zA-Z]+|#[0-9a-fA-F]{3,8}|(?:rgb|rgba|hsl|hsla)\([0-9.,% +\-/]+\))$`)
	svgTransform = regexp.MustCompile(`^(?:(?:matrix|translate|scale|rotate|skewX|skewY)\([0-9.,eE +\-\s]+\)[,\s]*)+$`)
)

// ASCII class tables replace the regular expressions of the hottest attribute checks. They are
// byte-exact: any byte of 0x80 or more is outside every class, as it was for the expressions.
var (
	svgIDClass      = asciiClass("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_.-")
	svgNameClass    = asciiClass("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_, '\"-")
	svgPathClass    = asciiClass("MmZzLlHhVvCcSsQqTtAa0123456789eE.,+- \t\n\f\r")
	svgMeasureClass = asciiClass("0123456789.,eE% +- \t\n\f\r")
)

func asciiClass(chars string) (table [256]bool) {
	for i := 0; i < len(chars); i++ {
		table[chars[i]] = true
	}
	return table
}

func inClass(table *[256]bool, s string) bool {
	for i := 0; i < len(s); i++ {
		if !table[s[i]] {
			return false
		}
	}
	return true
}

// validSVGID is ^[a-zA-Z0-9_.-]{1,128}$.
func validSVGID(s string) bool { return len(s) >= 1 && len(s) <= 128 && inClass(&svgIDClass, s) }

// validSVGName is ^[a-zA-Z0-9_, '"-]{1,120}$.
func validSVGName(s string) bool { return len(s) >= 1 && len(s) <= 120 && inClass(&svgNameClass, s) }

// validSVGPath is ^[MmZzLlHhVvCcSsQqTtAa0-9eE.,+\-\s]+$.
func validSVGPath(s string) bool { return len(s) >= 1 && inClass(&svgPathClass, s) }

// validSVGMeasure is ^[0-9.,eE% +\-\s]+(?:px|pt|em)?$: a non-empty run of class bytes, then
// at most one unit. A trailing "e" belongs to the run, "em" can only be the unit.
func validSVGMeasure(s string) bool {
	if len(s) >= 1 && inClass(&svgMeasureClass, s) {
		return true
	}
	if len(s) > 2 {
		switch s[len(s)-2:] {
		case "px", "pt", "em":
			return inClass(&svgMeasureClass, s[:len(s)-2])
		}
	}
	return false
}

var svgElements = map[string]string{
	"svg":            " viewBox width height version preserveAspectRatio ",
	"g":              " ",
	"defs":           " ",
	"use":            " href x y ",
	"path":           " d ",
	"rect":           " x y width height rx ry ",
	"circle":         " cx cy r ",
	"ellipse":        " cx cy rx ry ",
	"line":           " x1 x2 y1 y2 ",
	"polyline":       " points ",
	"polygon":        " points ",
	"linearGradient": " x1 x2 y1 y2 gradientUnits gradientTransform spreadMethod ",
	"radialGradient": " cx cy r fx fy fr gradientUnits gradientTransform spreadMethod ",
	"stop":           " offset stop-color stop-opacity ",
	"clipPath":       " clipPathUnits ",
	"text":           " x y dx dy rotate textLength lengthAdjust ",
	"tspan":          " x y dx dy rotate textLength lengthAdjust ",
	"title":          " ",
	"desc":           " ",
}

const svgCommon = " id fill fill-rule fill-opacity stroke stroke-width stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity stroke-dasharray stroke-dashoffset opacity transform clip-path clip-rule font-family font-size font-weight font-style text-anchor dominant-baseline vector-effect "

// svgAttrSets holds, per element, the attribute names it may carry (its own plus svgCommon).
var svgAttrSets = func() map[string]map[string]struct{} {
	sets := make(map[string]map[string]struct{}, len(svgElements))
	for name, own := range svgElements {
		set := make(map[string]struct{})
		for _, key := range strings.Fields(own + svgCommon) {
			set[key] = struct{}{}
		}
		sets[name] = set
	}
	return sets
}()

type svgReference struct{ id, kind string }

type svgElement struct {
	name, reusableID string
	firstElement     int
	firstByte        int64
}

type svgTarget struct {
	name     string
	elements int
	bytes    int64
}

func svgResource(name string) bool {
	return name == "clipPath" || name == "linearGradient" || name == "radialGradient"
}

// svgTextHolder reports the elements whose character data is kept.
func svgTextHolder(name string) bool {
	switch name {
	case "text", "tspan", "title", "desc":
		return true
	}
	return false
}

func svgShape(name string) bool {
	switch name {
	case "path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "text":
		return true
	}
	return false
}

// safeSVG accepts only bounded static vector elements and writes a fresh SVG document.
func safeSVG(raw string, area image.Rectangle) (string, error) {
	return sanitizeSVG(raw, area, false)
}

// Previews use the export allowlist, but may close an unfinished document
// after its last fully decoded element. Never append markup to model text.
func sanitizeSVG(raw string, area image.Rectangle, preview bool) (string, error) {
	limit := maxSVGBytes
	if preview {
		limit = maxPreviewBytes
	}
	if len(raw) > limit {
		return "", ErrSVG
	}
	// Photo-like drawings can start with unsupported effect definitions.
	// In that case preview the base shapes and gradients only. No effect,
	// pattern, or unverified reference is copied into the browser image.
	baseShapes := preview && (strings.Contains(raw, "<filter") || strings.Contains(raw, "<pattern"))
	first := svgStart.FindStringIndex(raw)
	if first == nil || strings.Contains(raw[:first[0]], "<!") {
		return "", ErrSVG
	}
	end := len(raw)
	if last := strings.LastIndex(raw, "</svg>"); last >= first[0] {
		end = last + len("</svg>")
	} else if !preview {
		return "", ErrSVG
	}
	decoder := xml.NewDecoder(strings.NewReader(raw[first[0]:end]))
	var output bytes.Buffer
	output.Grow(end - first[0])
	encoder := xml.NewEncoder(&output)
	var stack []svgElement
	var references []svgReference
	ids := make(map[string]svgTarget)
	elements, segments, defsDepth, resourceDepth := 0, 0, 0, 0
	geometry, closed := false, false
	seen := make(map[string]bool, 8)
	for {
		offset := decoder.InputOffset()
		token, err := decoder.Token()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			var syntax *xml.SyntaxError
			if preview && errors.As(err, &syntax) && syntax.Msg == "unexpected EOF" {
				break
			}
			return "", ErrSVG
		}
		switch t := token.(type) {
		case xml.StartElement:
			name := t.Name.Local
			_, allowed := svgElements[name]
			attrSet := svgAttrSets[name]
			elements++
			if elements > maxSVGElements || len(stack) >= 32 {
				return "", ErrSVG
			}
			if closed ||
				(t.Name.Space != "" && t.Name.Space != svgNamespace) ||
				(name == "svg") != (len(stack) == 0) {
				return "", ErrSVG
			}
			if baseShapes && (name == "filter" || name == "pattern" || name == "use" || name == "clipPath" ||
				defsDepth > 0 && resourceDepth == 0 && name != "linearGradient" && name != "radialGradient") {
				if err := decoder.Skip(); err != nil {
					return "", ErrSVG
				}
				continue
			}
			if !allowed {
				return "", ErrSVG
			}
			if name == "defs" {
				defsDepth++
			} else if svgResource(name) {
				resourceDepth++
			}
			if defsDepth == 0 && resourceDepth == 0 && (name == "use" || svgShape(name)) {
				geometry = true
			}
			clear(seen)
			start := xml.StartElement{Name: xml.Name{Local: name}}
			element := svgElement{name: name}
			var values map[string]string
			if name == "svg" {
				values = make(map[string]string, 3)
			}
			for _, attr := range t.Attr {
				key, value := attr.Name.Local, strings.TrimSpace(attr.Value)
				if seen[key] || attr.Name.Space != "" {
					return "", ErrSVG
				}
				seen[key] = true
				if name == "svg" && key == "xmlns" && value == svgNamespace {
					continue
				}
				if _, known := attrSet[key]; !known {
					if baseShapes && !strings.HasPrefix(strings.ToLower(key), "on") {
						continue
					}
					return "", ErrSVG
				}
				ref, ok := safeSVGAttr(key, value)
				if !ok {
					return "", ErrSVG
				}
				if ref != "" {
					if baseShapes && (key == "clip-path" || ids[ref].name == "") {
						continue
					}
					// Shapes in defs may use gradient paint. Gradients and clips cannot reference assets.
					if resourceDepth > 0 || defsDepth > 0 && key != "fill" && key != "stroke" {
						return "", ErrSVG
					}
					references = append(references, svgReference{ref, key})
				}
				if key == "id" {
					if _, exists := ids[value]; exists {
						// Keep the first element as the target of existing local references.
						continue
					}
					ids[value] = svgTarget{name: name}
					if len(stack) == 2 && stack[1].name == "defs" && (name == "g" || svgShape(name)) {
						element.reusableID = value
						element.firstElement = elements - 1
						element.firstByte = offset
					}
				}
				if key == "d" || key == "points" {
					segments += len(value)
					if segments > maxSVGBytes/2 {
						return "", ErrSVG
					}
				}
				if name == "svg" && (key == "viewBox" || key == "width" || key == "height") {
					values[key] = value
					continue
				}
				start.Attr = append(start.Attr, xml.Attr{Name: xml.Name{Local: key}, Value: value})
			}
			if name == "use" && !seen["href"] {
				return "", ErrSVG
			}
			if name == "svg" && !setSVGViewport(&start, values, area) {
				return "", ErrSVG
			}
			if err := encoder.EncodeToken(start); err != nil {
				return "", ErrSVG
			}
			stack = append(stack, element)
		case xml.EndElement:
			if len(stack) == 0 {
				return "", ErrSVG
			}
			element := stack[len(stack)-1]
			name := element.name
			if name == "defs" {
				defsDepth--
			} else if svgResource(name) {
				resourceDepth--
			}
			if element.reusableID != "" {
				ids[element.reusableID] = svgTarget{
					name:     name,
					elements: elements - element.firstElement,
					bytes:    decoder.InputOffset() - element.firstByte,
				}
			}
			stack = stack[:len(stack)-1]
			closed = len(stack) == 0
			if err := encoder.EncodeToken(xml.EndElement{Name: xml.Name{Local: name}}); err != nil {
				return "", ErrSVG
			}
		case xml.CharData:
			if len(bytes.TrimSpace(t)) == 0 {
				continue
			}
			if len(stack) == 0 || len(t) > 16000 || !svgTextHolder(stack[len(stack)-1].name) {
				return "", ErrSVG
			}
			if err := encoder.EncodeToken(t); err != nil {
				return "", ErrSVG
			}
		case xml.Comment:
		default:
			return "", ErrSVG
		}
	}
	expandedBytes := int64(end - first[0])
	for _, ref := range references {
		target := ids[ref.id]
		switch ref.kind {
		case "href":
			// Keep the reference editable and charge its whole subtree against the limits.
			elements += target.elements
			expandedBytes += target.bytes
			if target.elements == 0 || elements > maxSVGElements || expandedBytes > int64(limit) {
				return "", ErrSVG
			}
		case "clip-path":
			if target.name != "clipPath" {
				return "", ErrSVG
			}
		default:
			if target.name != "linearGradient" && target.name != "radialGradient" {
				return "", ErrSVG
			}
		}
	}
	if !geometry || (!preview && (!closed || len(stack) != 0)) {
		return "", ErrSVG
	}
	// Only close the allowed elements that have already been decoded and validated.
	for i := len(stack) - 1; i >= 0; i-- {
		if err := encoder.EncodeToken(xml.EndElement{Name: xml.Name{Local: stack[i].name}}); err != nil {
			return "", ErrSVG
		}
	}
	if encoder.Flush() != nil || output.Len() > limit {
		return "", ErrSVG
	}
	return output.String(), nil
}

func safeSVGAttr(key, value string) (string, bool) {
	switch key {
	case "id":
		return "", validSVGID(value)
	case "href":
		id, local := strings.CutPrefix(value, "#")
		return id, local && validSVGID(id)
	case "fill", "stroke", "stop-color", "clip-path":
		if (key == "fill" || key == "stroke" || key == "clip-path") && strings.HasPrefix(value, "url(#") && strings.HasSuffix(value, ")") {
			id := value[5 : len(value)-1]
			return id, validSVGID(id)
		}
		return "", key == "clip-path" && value == "none" || key != "clip-path" && svgPaint.MatchString(value)
	case "d":
		return "", len(value) <= 256<<10 && validSVGPath(value)
	case "transform", "gradientTransform":
		return "", len(value) <= 512 && svgTransform.MatchString(value)
	case "font-family":
		return "", validSVGName(value)
	case "fill-rule", "clip-rule", "stroke-linejoin", "stroke-linecap", "font-style", "text-anchor", "dominant-baseline",
		"gradientUnits", "spreadMethod", "clipPathUnits", "preserveAspectRatio", "lengthAdjust", "font-weight", "vector-effect":
		return "", len(value) <= 48 && validSVGName(value)
	case "stroke-dasharray":
		return "", value == "none" || len(value) <= 128 && validSVGMeasure(value)
	default:
		limit := 128
		if key == "points" {
			limit = 256 << 10
		}
		return "", len(value) <= limit && validSVGMeasure(value)
	}
}

func setSVGViewport(start *xml.StartElement, values map[string]string, area image.Rectangle) bool {
	box := [4]float64{}
	parse := func(s string) (float64, bool) {
		value, err := strconv.ParseFloat(s, 64)
		return value, err == nil && !math.IsNaN(value) && !math.IsInf(value, 0) && math.Abs(value) <= 32768
	}
	if viewBox := values["viewBox"]; viewBox != "" {
		fields := strings.Fields(strings.ReplaceAll(viewBox, ",", " "))
		if len(fields) != 4 {
			return false
		}
		for index, field := range fields {
			value, ok := parse(field)
			if !ok {
				return false
			}
			box[index] = value
		}
	} else {
		for index, key := range []string{"width", "height"} {
			value, ok := parse(strings.TrimSuffix(values[key], "px"))
			if !ok {
				return false
			}
			box[index+2] = value
		}
	}
	if box[2] <= 0 || box[3] <= 0 || area.Empty() {
		return false
	}
	box[0] += box[2] * float64(area.Min.X) / encoderSize
	box[1] += box[3] * float64(area.Min.Y) / encoderSize
	box[2] *= float64(area.Dx()) / encoderSize
	box[3] *= float64(area.Dy()) / encoderSize
	for _, attr := range []xml.Attr{
		{Name: xml.Name{Local: "xmlns"}, Value: svgNamespace},
		{Name: xml.Name{Local: "viewBox"}, Value: fmt.Sprintf("%g %g %g %g", box[0], box[1], box[2], box[3])},
		{Name: xml.Name{Local: "width"}, Value: strconv.Itoa(area.Dx())},
		{Name: xml.Name{Local: "height"}, Value: strconv.Itoa(area.Dy())},
	} {
		start.Attr = append(start.Attr, attr)
	}
	return true
}
