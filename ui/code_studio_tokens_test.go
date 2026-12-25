package ui

import (
	"fmt"
	"math"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"testing"
)

const (
	codeStudioBaseSheet   = "css/code-studio-base.css"
	codeStudioColorsSheet = "css/code-studio-colors.css"
	codeStudioThemeTokens = "js/desktop/apps/code-studio/theme-tokens.js"
)

var (
	codeStudioBodySelector  = regexp.MustCompile(`^\.desktop-body((?:\[[^\]]+\]|:where\(\[[^\]]+\]\))*)$`)
	codeStudioBodyAttribute = regexp.MustCompile(`(:where\()?\[([\w-]+)="([^"]*)"\]`)
	codeStudioVarRef        = regexp.MustCompile(`^var\((--[\w-]+)(?:\s*,\s*(.+))?\)$`)
	codeStudioMixPart       = regexp.MustCompile(`^(.*?)(?:\s+([\d.]+)%)?$`)
	codeStudioRGBA          = regexp.MustCompile(`^rgba?\(([^()]+)\)$`)
)

// codeStudioTokens is the cascade of the custom properties on the desktop body for one set of body attributes.
type codeStudioTokens map[string]string

// codeStudioListSpecificity is the specificity of the strongest selector of a list that matches the body.
func codeStudioListSpecificity(list string, body map[string]string) (best int, matches bool) {
	for _, selector := range splitCSSSelectorList(list) {
		if specificity, ok := codeStudioBodySpecificity(strings.TrimSpace(selector), body); ok && (!matches || specificity > best) {
			best, matches = specificity, true
		}
	}
	return best, matches
}

// codeStudioBodySpecificity returns how many attributes of a .desktop-body selector count, and whether it matches.
// The defaults on :root are weaker than every rule of the body.
func codeStudioBodySpecificity(selector string, body map[string]string) (int, bool) {
	if selector == ":root" {
		return -1, true
	}
	match := codeStudioBodySelector.FindStringSubmatch(canonicalCSSSelector(selector))
	if match == nil {
		return 0, false
	}
	attributes := codeStudioBodyAttribute.FindAllStringSubmatch(match[1], -1)
	if strings.Count(match[1], "[") != len(attributes) {
		return 0, false
	}
	specificity := 0
	for _, attribute := range attributes {
		if body[attribute[2]] != attribute[3] {
			return 0, false
		}
		if attribute[1] == "" {
			specificity++
		}
	}
	return specificity, true
}

func codeStudioCascade(sheets []cssSheet, body map[string]string) codeStudioTokens {
	tokens, won := codeStudioTokens{}, map[string]int{}
	for _, sheet := range sheets {
		for _, rule := range sheet.Rules {
			if len(rule.Context) > 0 {
				continue
			}
			specificity, matches := codeStudioListSpecificity(rule.Selector, body)
			if !matches {
				continue
			}
			for _, decl := range rule.Decls {
				if !strings.HasPrefix(decl.Property, "--") {
					continue
				}
				if previous, set := won[decl.Property]; !set || specificity >= previous {
					tokens[decl.Property], won[decl.Property] = cssDeclarationValue(decl.Value), specificity
				}
			}
		}
	}
	return tokens
}

// colour resolves var(), color-mix(in srgb, ...), hex, rgba() and transparent to 0..255 channels and an alpha.
func (tokens codeStudioTokens) colour(value string, depth int) (rgb [3]float64, alpha float64, err error) {
	value = strings.TrimSpace(value)
	if depth > 12 {
		return rgb, 0, fmt.Errorf("%q refers to itself", value)
	}
	if hex, ok := parseCSSHexColor(value); ok {
		return hex, 1, nil
	}
	if value == "transparent" {
		return rgb, 0, nil
	}
	if ref := codeStudioVarRef.FindStringSubmatch(value); ref != nil {
		if next := tokens[ref[1]]; next != "" {
			return tokens.colour(next, depth+1)
		}
		if ref[2] == "" {
			return rgb, 0, fmt.Errorf("%s is not defined", ref[1])
		}
		return tokens.colour(ref[2], depth+1)
	}
	if match := codeStudioRGBA.FindStringSubmatch(value); match != nil {
		alpha = 1
		for i, part := range strings.Split(match[1], ",") {
			number, parseErr := strconv.ParseFloat(strings.TrimSpace(part), 64)
			if parseErr != nil || i > 3 {
				return rgb, 0, fmt.Errorf("cannot read %q", value)
			}
			if i == 3 {
				alpha = number
			} else {
				rgb[i] = number
			}
		}
		return rgb, alpha, nil
	}
	body, isMix := strings.CutPrefix(value, "color-mix(in srgb,")
	parts := splitCSSSelectorList(strings.TrimSuffix(body, ")"))
	if !isMix || len(parts) != 2 {
		return rgb, 0, fmt.Errorf("cannot read %q", value)
	}
	var share [2]float64
	var part [2][3]float64
	var opacity [2]float64
	for i := range parts {
		match := codeStudioMixPart.FindStringSubmatch(strings.TrimSpace(parts[i]))
		share[i] = -1
		if match[2] != "" {
			percent, _ := strconv.ParseFloat(match[2], 64)
			share[i] = percent / 100
		}
		if part[i], opacity[i], err = tokens.colour(match[1], depth+1); err != nil {
			return rgb, 0, err
		}
	}
	switch {
	case share[0] < 0 && share[1] < 0:
		share = [2]float64{0.5, 0.5}
	case share[0] < 0:
		share[0] = 1 - share[1]
	case share[1] < 0:
		share[1] = 1 - share[0]
	}
	alpha = opacity[0]*share[0] + opacity[1]*share[1]
	for i := range rgb {
		if alpha > 0 {
			rgb[i] = (part[0][i]*opacity[0]*share[0] + part[1][i]*opacity[1]*share[1]) / alpha
		}
	}
	return rgb, alpha, nil
}

func codeStudioOver(rgb [3]float64, alpha float64, below [3]float64) [3]float64 {
	for i := range rgb {
		rgb[i] = rgb[i]*alpha + below[i]*(1-alpha)
	}
	return rgb
}

// codeStudioContrastRule asks for a contrast of the inks on the surfaces. A translucent surface lies on the isle.
type codeStudioContrastRule struct {
	Want     float64
	Inks     []string
	Surfaces []string
}

var codeStudioContrastRules = []codeStudioContrastRule{
	{4.5, []string{"text", "soft"}, []string{"canvas", "isle", "raise", "raise-2"}},
	{4.5, []string{"text"}, []string{"raise-3", "selection", "find", "current-line"}},
	{3, []string{"muted"}, []string{"canvas", "isle", "raise", "raise-2"}},
	{2, []string{"faint"}, []string{"isle"}},
	{3, []string{"ai", "success", "warning", "danger", "info", "focus"}, []string{"isle", "raise", "raise-2"}},
	{4.5, []string{"success-ink", "warning-ink", "danger-ink", "info-ink", "ai-ink"}, []string{"canvas", "isle", "raise", "raise-2"}}, // small letters and numbers
	{4.5, []string{"accent-ink"}, []string{"isle", "raise"}},
	{4.5, []string{"accent-contrast"}, []string{"accent"}},
	{4.5, []string{"primary-ink"}, []string{"primary", "primary-hover"}},
	{4.5, []string{"ai-contrast"}, []string{"ai-fill", "ai-hover"}},
	{3, codeStudioLanes, []string{"isle", "raise", "raise-2"}},
	{3, []string{"breakpoint"}, []string{"isle", "raise", "raise-2", "stop-line", "frame-line"}},
	{4.5, []string{"text", "soft"}, []string{"changed"}},
	{4.5, []string{"soft", "warning"}, []string{"stop-line"}}, // comments and the number of the line, see code-studio-debug-editor.css
	{4.5, []string{"soft"}, []string{"frame-line"}},
	{3, []string{"muted"}, []string{"changed"}},
}

// codeStudioLanes are the lines and commits of the graph in the history.
var codeStudioLanes = []string{"graph-0", "graph-1", "graph-2", "graph-3", "graph-4", "graph-5", "graph-6", "graph-7"}

// codeStudioLaneViolations finds lanes that cannot be told apart: each from the next one that takes its turn, and the left one, which
// has a colour of the theme, from all others.
func (tokens codeStudioTokens) codeStudioLaneViolations(t testing.TB) []string {
	t.Helper()
	colours := make([][3]float64, len(codeStudioLanes))
	for i, lane := range codeStudioLanes {
		rgb, _, err := tokens.colour("var(--cs-"+lane+")", 0)
		if err != nil {
			t.Fatalf("--cs-%s: %v", lane, err)
		}
		colours[i] = codeStudioOKLab(rgb)
	}
	var found []string
	check := func(a, b int, want float64) {
		one, other := colours[a], colours[b]
		if distance := math.Sqrt(math.Pow(one[0]-other[0], 2) + math.Pow(one[1]-other[1], 2) + math.Pow(one[2]-other[2], 2)); distance < want {
			found = append(found, fmt.Sprintf("--cs-%s and --cs-%s are only %.3f apart, want %.2f", codeStudioLanes[a], codeStudioLanes[b], distance, want))
		}
	}
	turns := len(codeStudioLanes) - 1
	for lane := 1; lane <= turns; lane++ {
		check(0, lane, 0.095)
		check(lane, lane%turns+1, 0.12)
	}
	return found
}

// codeStudioLabelViolations measures the tones of the status bar and the names of branches: --cs-lane-ink on the tint of their lane, as in
// code-studio-history.css, on a row at rest, below the pointer and chosen.
func (tokens codeStudioTokens) codeStudioLabelViolations(t testing.TB) []string {
	t.Helper()
	var found []string
	for _, lane := range codeStudioLanes {
		ink, _, err := tokens.colour("color-mix(in srgb, var(--cs-"+lane+") 45%, var(--cs-text))", 0)
		tint, alpha, tintErr := tokens.colour("color-mix(in srgb, var(--cs-"+lane+") 16%, transparent)", 0)
		if err != nil || tintErr != nil {
			t.Fatalf("--cs-%s: %v %v", lane, err, tintErr)
		}
		for _, surface := range []string{"isle", "raise", "raise-2"} {
			below, _, err := tokens.colour("var(--cs-"+surface+")", 0)
			if err != nil {
				t.Fatalf("--cs-%s: %v", surface, err)
			}
			if ratio := cssContrastRatio(ink, codeStudioOver(tint, alpha, below)); ratio < 4.5 {
				found = append(found, fmt.Sprintf("the label of --cs-%s on --cs-%s is %.2f:1, want 4.5:1", lane, surface, ratio))
			}
		}
	}
	for _, tone := range []string{"warning", "danger"} { // as in code-studio-chrome.css
		ink, _, err := tokens.colour("color-mix(in srgb, var(--cs-"+tone+") 62%, var(--cs-text))", 0)
		canvas, _, canvasErr := tokens.colour("var(--cs-canvas)", 0)
		if err != nil || canvasErr != nil {
			t.Fatalf("--cs-%s: %v %v", tone, err, canvasErr)
		}
		if ratio := cssContrastRatio(ink, canvas); ratio < 4.5 {
			found = append(found, fmt.Sprintf("--cs-%s in the status bar is %.2f:1, want 4.5:1", tone, ratio))
		}
	}
	return found
}

// codeStudioSyntaxRules hold for the default colours and for every colour theme of the code.
var codeStudioSyntaxRules = []codeStudioContrastRule{
	{4.5, []string{"syn-keyword", "syn-function", "syn-type", "syn-string", "syn-number", "syn-plain"}, []string{"isle"}},
	{3, []string{"syn-keyword", "syn-function", "syn-type", "syn-string", "syn-number", "syn-plain"}, []string{"selection-strong", "find-active"}},
	{3, []string{"syn-comment", "syn-punct"}, []string{"isle", "current-line"}},
	{4.5, []string{"syn-keyword", "syn-function", "syn-type", "syn-string", "syn-number", "syn-plain"}, []string{"stop-line", "frame-line"}},
	{3, []string{"syn-punct"}, []string{"stop-line", "frame-line"}},
}

// codeStudioHighContrastRules hold for the colour theme that promises more.
var codeStudioHighContrastRules = []codeStudioContrastRule{
	{7, []string{"syn-keyword", "syn-function", "syn-type", "syn-string", "syn-number", "syn-plain"}, []string{"isle"}},
	{4.5, []string{"syn-comment"}, []string{"isle", "current-line"}},
}

func (tokens codeStudioTokens) violations(rules []codeStudioContrastRule) []string {
	var found []string
	isle, isleAlpha, err := tokens.colour("var(--cs-isle)", 0)
	if err != nil || isleAlpha != 1 {
		return []string{fmt.Sprintf("--cs-isle is no opaque colour: %v", err)}
	}
	for _, rule := range rules {
		for _, surfaceName := range rule.Surfaces {
			surface, alpha, err := tokens.colour("var(--cs-"+surfaceName+")", 0)
			if err != nil {
				found = append(found, fmt.Sprintf("--cs-%s: %v", surfaceName, err))
				continue
			}
			surface = codeStudioOver(surface, alpha, isle)
			for _, inkName := range rule.Inks {
				ink, inkAlpha, err := tokens.colour("var(--cs-"+inkName+")", 0)
				if err != nil {
					found = append(found, fmt.Sprintf("--cs-%s: %v", inkName, err))
					continue
				}
				if ratio := cssContrastRatio(codeStudioOver(ink, inkAlpha, surface), surface); ratio < rule.Want {
					found = append(found, fmt.Sprintf("--cs-%s on --cs-%s is %.2f:1, want %.1f:1", inkName, surfaceName, ratio, rule.Want))
				}
			}
		}
	}
	return found
}

// codeStudioVariant is one look of the desktop: a theme, its scheme and, where the user picks the accent, the accent.
type codeStudioVariant struct {
	Name string
	Body map[string]string
	Skin []string
}

func codeStudioVariants(t testing.TB) []codeStudioVariant {
	t.Helper()
	var variants []codeStudioVariant
	for _, theme := range parseDesktopThemeRegistry(t) {
		sheets := []string{"css/desktop-base.css", "css/desktop-shell-overrides.css"}
		if !desktopThemeBuiltInShellThemes[theme.ID] {
			sheets = append(sheets, desktopThemeSkinPath(theme))
		}
		sheets = append(sheets, desktopMaterialsPath(theme), codeStudioBaseSheet, codeStudioColorsSheet)
		schemes := []string{theme.Scheme}
		if theme.SchemeSetting != "" {
			schemes = []string{"light", "dark"}
		}
		accents := []string{"theme"}
		if theme.Accent == "user" {
			accents = append(accents, "teal", "orange", "blue", "violet", "green")
		}
		for _, scheme := range schemes {
			for _, accent := range accents {
				variants = append(variants, codeStudioVariant{
					Name: theme.ID + "/" + scheme + "/" + accent,
					Body: map[string]string{"data-theme": theme.ID, "data-scheme": scheme, "data-fruity-mode": scheme, "data-accent": accent},
					Skin: sheets,
				})
			}
		}
	}
	return variants
}

// codeStudioSheets parses every stylesheet once and hands out the ones of a variant in cascade order.
func codeStudioSheets(t testing.TB) func(paths []string) []cssSheet {
	parsed := map[string]cssSheet{}
	return func(paths []string) []cssSheet {
		t.Helper()
		sheets := make([]cssSheet, 0, len(paths))
		for _, path := range paths {
			if _, known := parsed[path]; !known {
				parsed[path] = parseCSSSheet(readDesktopThemeSource(t, path))
			}
			sheets = append(sheets, parsed[path])
		}
		return sheets
	}
}

// TestCodeStudioTokensContrast measures every ink of Code Studio on every surface it is used on, in every desktop
// theme, both schemes and every accent preset, so that a new theme or a changed colour cannot make the IDE unreadable.
func TestCodeStudioTokensContrast(t *testing.T) {
	t.Parallel()
	sheets := codeStudioSheets(t)
	variants := codeStudioVariants(t)
	if len(variants) < 18 {
		t.Fatalf("only %d theme variants found, the theme registry no longer parses", len(variants))
	}
	for _, variant := range variants {
		tokens := codeStudioCascade(sheets(variant.Skin), variant.Body)
		found := append(tokens.violations(codeStudioContrastRules), tokens.codeStudioLabelViolations(t)...)
		for _, violation := range append(found, tokens.codeStudioLaneViolations(t)...) {
			t.Errorf("%s: %s", variant.Name, violation)
		}
		for _, surface := range []string{"canvas", "raise", "raise-2", "raise-3"} {
			if _, alpha, err := tokens.colour("var(--cs-"+surface+")", 0); err != nil || math.Abs(alpha-1) > 1e-9 {
				t.Errorf("%s: --cs-%s must be opaque, isles lie above each other when they slide in (alpha %.2f, %v)", variant.Name, surface, alpha, err)
			}
		}
	}
}

var (
	codeStudioColorThemeID    = regexp.MustCompile(`\{ id: '(\w+)', label: \(\) => tr\('codeStudio\.colors`)
	codeStudioColorsAttribute = regexp.MustCompile(`\[data-cs-colors="(\w+)"\]`)
)

// TestCodeStudioColorThemes measures the colours of the code: every colour theme the settings offer, in every desktop
// theme and both schemes. The ids of the picker and of the style sheet are the same.
func TestCodeStudioColorThemes(t *testing.T) {
	t.Parallel()
	var ids []string
	for _, match := range codeStudioColorThemeID.FindAllStringSubmatch(readDesktopThemeSource(t, codeStudioThemeTokens), -1) {
		ids = append(ids, match[1])
	}
	if len(ids) < 6 {
		t.Fatalf("%s offers only %v, COLOR_THEMES no longer parses", codeStudioThemeTokens, ids)
	}
	styled := map[string]int{}
	for _, rule := range parseCSSSheet(readDesktopThemeSource(t, codeStudioColorsSheet)).Rules {
		for _, match := range codeStudioColorsAttribute.FindAllStringSubmatch(rule.Selector, -1) {
			styled[match[1]]++
		}
	}
	for _, id := range ids {
		if styled[id] == 0 {
			t.Errorf("%s has no colours for the colour theme %q", codeStudioColorsSheet, id)
		}
		delete(styled, id)
	}
	for id := range styled {
		t.Errorf("%s has colours for %q, which COLOR_THEMES does not offer", codeStudioColorsSheet, id)
	}

	sheets := codeStudioSheets(t)
	for _, variant := range codeStudioVariants(t) {
		if variant.Body["data-accent"] != "theme" {
			continue // the accent does not touch the code
		}
		for _, id := range ids {
			variant.Body["data-cs-colors"] = id
			tokens := codeStudioCascade(sheets(variant.Skin), variant.Body)
			violations := tokens.violations(codeStudioSyntaxRules)
			if id == "kontrast" {
				violations = append(violations, tokens.violations(codeStudioHighContrastRules)...)
			}
			for _, violation := range violations {
				t.Errorf("%s with the colour theme %s: %s", variant.Name, id, violation)
			}
		}
	}
}

var (
	codeStudioTokenUse = regexp.MustCompile(`var\((--cs-[\w-]+)\s*\)`)
	codeStudioClass    = regexp.MustCompile(`\.(cs-[\w-]+)`)
)

// TestCodeStudioBaseSheet checks the contract of the shared stylesheet: it parses, every token it reads exists, the
// tokens sit on the desktop body (dialogs and the deck are outside the app), nothing is loaded from elsewhere and the
// class names the packages agreed on are there.
func TestCodeStudioBaseSheet(t *testing.T) {
	t.Parallel()
	sheet := parseCSSSheet(readDesktopThemeSource(t, codeStudioBaseSheet))
	for _, problem := range sheet.Problems {
		t.Errorf("%s: %s", codeStudioBaseSheet, problem)
	}
	if strings.Contains(sheet.Text, "url(") || strings.Contains(sheet.Text, "@import") || strings.Contains(sheet.Text, "!important") {
		t.Errorf("%s must not load assets, import sheets or use !important", codeStudioBaseSheet)
	}
	defined, classes := map[string]bool{}, map[string]bool{}
	for _, rule := range sheet.Rules {
		for _, decl := range rule.Decls {
			if !strings.HasPrefix(decl.Property, "--cs-") {
				continue
			}
			defined[decl.Property] = true
			if !strings.HasPrefix(rule.Selector, ".desktop-body") && rule.Selector != ".cs-card" {
				t.Errorf("%s:%d: %s is set on %s, tokens belong on the desktop body", codeStudioBaseSheet, rule.Line, decl.Property, rule.Selector)
			}
			if strings.HasPrefix(decl.Property, "--cs-radius") || decl.Property == "--cs-corner" || decl.Property == "--cs-gap" {
				if strings.TrimSpace(decl.Value) == "0" {
					t.Errorf("%s:%d: %s needs a unit, min() and calc() reject a plain 0", codeStudioBaseSheet, rule.Line, decl.Property)
				}
			}
		}
		for _, match := range codeStudioClass.FindAllStringSubmatch(rule.Selector, -1) {
			classes[match[1]] = true
		}
	}
	missing := map[string]bool{}
	for _, match := range codeStudioTokenUse.FindAllStringSubmatch(sheet.Text, -1) {
		if !defined[match[1]] {
			missing[match[1]] = true
		}
	}
	names := make([]string, 0, len(missing))
	for name := range missing {
		names = append(names, name)
	}
	sort.Strings(names)
	if len(names) > 0 {
		t.Errorf("%s reads tokens it does not define: %s", codeStudioBaseSheet, strings.Join(names, ", "))
	}
	for _, class := range []string{"cs-isle", "cs-btn", "cs-iconbtn", "cs-field", "cs-row", "cs-section", "cs-section-head", "cs-count", "cs-kbd", "cs-empty", "cs-card", "cs-seg", "cs-chip", "cs-dot"} {
		if !classes[class] {
			t.Errorf("%s no longer styles .%s, a shared class of Code Studio", codeStudioBaseSheet, class)
		}
	}
}
