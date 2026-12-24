package ui

import (
	"math"
	"regexp"
	"testing"
)

const codeStudioEditorSheet = "css/code-studio-editor.css"

var codeStudioBracketRule = regexp.MustCompile(`\.cs-bracket-(\d)\s*\{\s*color:\s*var\(--cs-([\w-]+)\)`)

// codeStudioOKLab is a colour in a space where equal distances look equally different.
func codeStudioOKLab(color [3]float64) [3]float64 {
	var linear [3]float64
	for index, value := range color {
		value /= 255
		if value <= 0.04045 {
			linear[index] = value / 12.92
		} else {
			linear[index] = math.Pow((value+0.055)/1.055, 2.4)
		}
	}
	r, g, b := linear[0], linear[1], linear[2]
	l := math.Cbrt(0.4122214708*r + 0.5363325363*g + 0.0514459929*b)
	m := math.Cbrt(0.2119034982*r + 0.6806995451*g + 0.1073969566*b)
	s := math.Cbrt(0.0883024619*r + 0.2817188376*g + 0.6299787005*b)
	return [3]float64{
		0.2104542553*l + 0.7936177850*m - 0.0040720468*s,
		1.9779984951*l - 2.4285922050*m + 0.4505937099*s,
		0.0259040371*l + 0.7827717662*m - 0.8086757660*s,
	}
}

// TestCodeStudioBracketColors measures the colours of brackets inside each other in every desktop theme and with every
// colour theme of the code: readable on the code, and different enough from each other to tell the levels apart.
func TestCodeStudioBracketColors(t *testing.T) {
	t.Parallel()
	inks := []string{"syn-punct"} // the first level looks like all punctuation
	for _, match := range codeStudioBracketRule.FindAllStringSubmatch(readDesktopThemeSource(t, codeStudioEditorSheet), -1) {
		inks = append(inks, match[2])
	}
	if len(inks) != 3 {
		t.Fatalf("%s colours the brackets with %v, want two rules .cs-bracket-1 and .cs-bracket-2", codeStudioEditorSheet, inks)
	}
	var ids []string
	for _, match := range codeStudioColorThemeID.FindAllStringSubmatch(readDesktopThemeSource(t, codeStudioThemeTokens), -1) {
		ids = append(ids, match[1])
	}
	const least = 0.075 // OKLab; 0.02 is just visible on large areas, a bracket is one thin sign
	rules := []codeStudioContrastRule{{4.5, inks[1:], []string{"isle"}}, {3, inks[1:], []string{"current-line", "selection-strong"}}}
	sheets := codeStudioSheets(t)
	checked := 0
	closest := math.Inf(1)
	for _, variant := range codeStudioVariants(t) {
		if variant.Body["data-accent"] != "theme" {
			continue // the accent does not touch the code
		}
		for _, id := range ids {
			variant.Body["data-cs-colors"] = id
			tokens := codeStudioCascade(sheets(append(variant.Skin[:len(variant.Skin):len(variant.Skin)], codeStudioEditorSheet)), variant.Body)
			for _, violation := range tokens.violations(rules) {
				t.Errorf("%s with the colour theme %s: %s", variant.Name, id, violation)
			}
			isle, _, _ := tokens.colour("var(--cs-isle)", 0)
			var seen [][3]float64
			for _, ink := range inks {
				color, alpha, err := tokens.colour("var(--cs-"+ink+")", 0)
				if err != nil {
					t.Fatalf("%s: --cs-%s: %v", variant.Name, ink, err)
				}
				seen = append(seen, codeStudioOKLab(codeStudioOver(color, alpha, isle)))
			}
			for index, one := range seen {
				for other := index + 1; other < len(seen); other++ {
					distance := math.Sqrt(math.Pow(one[0]-seen[other][0], 2) + math.Pow(one[1]-seen[other][1], 2) + math.Pow(one[2]-seen[other][2], 2))
					closest = math.Min(closest, distance)
					if distance < least {
						t.Errorf("%s with the colour theme %s: --cs-%s and --cs-%s are %.3f apart, want %.2f", variant.Name, id, inks[index], inks[other], distance, least)
					}
				}
			}
			checked++
		}
	}
	if checked < 16*len(ids) {
		t.Errorf("only %d combinations of themes were measured", checked)
	}
	t.Logf("%d combinations, the closest two colours are %.3f apart", checked, closest)
}
