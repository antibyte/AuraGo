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
	maxSVGBytes  = 2 << 20
	svgNamespace = "http://www.w3.org/2000/svg"
)

var (
	ErrSVG       = errors.New("invalid_svg")
	svgStart     = regexp.MustCompile(`<svg[\s>]`)
	svgID        = regexp.MustCompile(`^[a-zA-Z0-9_.-]{1,128}$`)
	svgPaint     = regexp.MustCompile(`^(?:[a-zA-Z]+|#[0-9a-fA-F]{3,8}|(?:rgb|rgba|hsl|hsla)\([0-9.,% +\-/]+\))$`)
	svgMeasure   = regexp.MustCompile(`^[0-9.,eE% +\-\s]+(?:px|pt|em)?$`)
	svgPath      = regexp.MustCompile(`^[MmZzLlHhVvCcSsQqTtAa0-9eE.,+\-\s]+$`)
	svgTransform = regexp.MustCompile(`^(?:(?:matrix|translate|scale|rotate|skewX|skewY)\([0-9.,eE +\-\s]+\)[,\s]*)+$`)
	svgName      = regexp.MustCompile(`^[a-zA-Z0-9_, '"-]{1,120}$`)
)

var svgElements = map[string]string{
	"svg":            " viewBox width height version preserveAspectRatio ",
	"g":              " ",
	"defs":           " ",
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

type svgReference struct{ id, kind string }

func svgDefinition(name string) bool {
	return strings.Contains(" defs clipPath linearGradient radialGradient ", " "+name+" ")
}

// safeSVG accepts only bounded static vector elements and writes a fresh SVG document.
func safeSVG(raw string, area image.Rectangle) (string, error) {
	if len(raw) > maxSVGBytes {
		return "", ErrSVG
	}
	first := svgStart.FindStringIndex(raw)
	last := strings.LastIndex(raw, "</svg>")
	if first == nil || last < first[0] || strings.Contains(raw[:first[0]], "<!") {
		return "", ErrSVG
	}
	decoder := xml.NewDecoder(strings.NewReader(raw[first[0] : last+len("</svg>")]))
	var output bytes.Buffer
	encoder := xml.NewEncoder(&output)
	var stack []string
	var references []svgReference
	ids := make(map[string]string)
	elements, segments, definitions := 0, 0, 0
	geometry, closed := false, false
	for {
		token, err := decoder.Token()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return "", ErrSVG
		}
		switch t := token.(type) {
		case xml.StartElement:
			name := t.Name.Local
			attrs, allowed := svgElements[name]
			elements++
			if !allowed || closed || elements > 8000 || len(stack) >= 32 ||
				(t.Name.Space != "" && t.Name.Space != svgNamespace) ||
				(name == "svg") != (len(stack) == 0) {
				return "", ErrSVG
			}
			if svgDefinition(name) {
				definitions++
			}
			if definitions == 0 && strings.Contains(" path rect circle ellipse line polyline polygon text ", " "+name+" ") {
				geometry = true
			}
			seen := make(map[string]bool, len(t.Attr))
			start := xml.StartElement{Name: xml.Name{Local: name}}
			values := make(map[string]string, 3)
			for _, attr := range t.Attr {
				key, value := attr.Name.Local, strings.TrimSpace(attr.Value)
				if seen[key] || attr.Name.Space != "" {
					return "", ErrSVG
				}
				seen[key] = true
				if name == "svg" && key == "xmlns" && value == svgNamespace {
					continue
				}
				if !strings.Contains(attrs+svgCommon, " "+key+" ") {
					return "", ErrSVG
				}
				ref, ok := safeSVGAttr(key, value)
				if !ok {
					return "", ErrSVG
				}
				if ref != "" {
					// Prevent chained resource evaluation inside a definition.
					if definitions > 0 {
						return "", ErrSVG
					}
					references = append(references, svgReference{ref, key})
				}
				if key == "id" {
					if ids[value] != "" {
						return "", ErrSVG
					}
					ids[value] = name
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
			if name == "svg" && !setSVGViewport(&start, values, area) {
				return "", ErrSVG
			}
			if err := encoder.EncodeToken(start); err != nil {
				return "", ErrSVG
			}
			stack = append(stack, name)
		case xml.EndElement:
			if len(stack) == 0 {
				return "", ErrSVG
			}
			name := stack[len(stack)-1]
			if svgDefinition(name) {
				definitions--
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
			if len(stack) == 0 || len(t) > 16000 ||
				!strings.Contains(" text tspan title desc ", " "+stack[len(stack)-1]+" ") {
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
	for _, ref := range references {
		kind := ids[ref.id]
		switch ref.kind {
		case "clip-path":
			if kind != "clipPath" {
				return "", ErrSVG
			}
		default:
			if kind != "linearGradient" && kind != "radialGradient" {
				return "", ErrSVG
			}
		}
	}
	if !geometry || !closed || len(stack) != 0 || encoder.Flush() != nil || output.Len() > maxSVGBytes {
		return "", ErrSVG
	}
	return output.String(), nil
}

func safeSVGAttr(key, value string) (string, bool) {
	switch key {
	case "id":
		return "", svgID.MatchString(value)
	case "fill", "stroke", "stop-color", "clip-path":
		if (key == "fill" || key == "stroke" || key == "clip-path") && strings.HasPrefix(value, "url(#") && strings.HasSuffix(value, ")") {
			id := value[5 : len(value)-1]
			return id, svgID.MatchString(id)
		}
		return "", key == "clip-path" && value == "none" || key != "clip-path" && svgPaint.MatchString(value)
	case "d":
		return "", len(value) <= 256<<10 && svgPath.MatchString(value)
	case "transform", "gradientTransform":
		return "", len(value) <= 512 && svgTransform.MatchString(value)
	case "font-family":
		return "", svgName.MatchString(value)
	case "fill-rule", "clip-rule", "stroke-linejoin", "stroke-linecap", "font-style", "text-anchor", "dominant-baseline",
		"gradientUnits", "spreadMethod", "clipPathUnits", "preserveAspectRatio", "lengthAdjust", "font-weight", "vector-effect":
		return "", len(value) <= 48 && svgName.MatchString(value)
	case "stroke-dasharray":
		return "", value == "none" || len(value) <= 128 && svgMeasure.MatchString(value)
	default:
		limit := 128
		if key == "points" {
			limit = 256 << 10
		}
		return "", len(value) <= limit && svgMeasure.MatchString(value)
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
