package ui

import (
	"encoding/json"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

func TestDesktopCalculatorDoesNotUseFunctionEval(t *testing.T) {
	t.Parallel()

	script := readDesktopCalculatorScript(t)
	for _, forbidden := range []struct {
		name    string
		pattern string
	}{
		{name: "Function call", pattern: `\bFunction\s*\(`},
		{name: "new Function", pattern: `\bnew\s+Function\b`},
		{name: "eval", pattern: `\beval\s*\(`},
		{name: "globalThis.Function", pattern: `\bglobalThis\s*\.\s*Function\b`},
		{name: "window.Function", pattern: `\bwindow\s*\.\s*Function\b`},
		{name: "window bracket Function", pattern: `\bwindow\s*\[\s*['"]Function['"]\s*\]`},
		{name: "constructor constructor", pattern: `\bconstructor\s*\.\s*constructor\b`},
	} {
		if regexp.MustCompile(forbidden.pattern).MatchString(script) {
			t.Fatalf("desktop calculator must not use dynamic evaluation pattern %s", forbidden.name)
		}
	}
	for _, marker := range []string{
		"function tokenize(expression)",
		"function parse(tokens)",
		"function evaluate(expression)",
		"window.AuraCalculatorExpression = Object.freeze({ evaluate });",
		"function evaluateCalculatorExpression",
		"window.AuraCalculatorExpression.evaluate(expression)",
		"case 'sin':",
		"case 'cos':",
		"case 'tan':",
		"case 'sqrt':",
		"case 'log':",
		"case 'abs':",
		"factorial(value)",
		"if (name === 'pi') return Math.PI;",
		"if (name === 'e') return Math.E;",
		"peek().value === '*' || peek().value === '/' || peek().value === '%'",
	} {
		if !strings.Contains(script, marker) {
			t.Fatalf("desktop calculator script missing safe parser marker %q", marker)
		}
	}
}

func TestDesktopCalculatorRejectsNonFiniteResults(t *testing.T) {
	t.Parallel()

	script := readDesktopCalculatorScript(t)
	for _, marker := range []string{
		"if (peek().type !== 'eof' || !Number.isFinite(value)) throw new Error('Invalid expression');",
		"!Number.isInteger(value) || value > 170) throw new Error('Invalid expression');",
		"value = factorial(value);",
		"window.AuraCalculatorExpression.evaluate(expression)",
		"result = Number(value.toFixed(10));",
		"result = value;",
	} {
		if !strings.Contains(script, marker) {
			t.Fatalf("desktop calculator script missing finite-result guard marker %q", marker)
		}
	}
}

func TestDesktopCalculatorUsesReadableKeysAndOrderedLayouts(t *testing.T) {
	t.Parallel()

	script := readDesktopCalculatorScript(t)
	if strings.ContainsRune(script, '\uFFFD') {
		t.Fatal("desktop calculator script contains replacement characters")
	}
	for _, forbidden := range []string{
		"{ key: '?' }",
		"key === '?'",
		"Backspace: '?'",
		"key: '\u00f7'",
		"key: '\u00d7'",
		"key: '\u232b'",
		"key: '\u00b1'",
		"key: '\u03c0'",
		"key: '\u221a'",
		"key: 'x\u00b2'",
		"key: 'x\u02b8'",
	} {
		if strings.Contains(script, forbidden) {
			t.Fatalf("desktop calculator script still contains unreadable key marker %q", forbidden)
		}
	}
	for _, marker := range []string{
		"{ key: 'backspace', label: t('desktop.calc_back') }",
		"else if (key === 'backspace') expression = expression.slice(0, -1);",
		"else if (key === 'CE') expression = clearCalculatorEntry(expression, mode, progBase);",
		"else if (key === 'negate') expression = negateCalculatorExpression(expression);",
		"else if (key === 'square') expression += '^2';",
		"else if (key === 'power') expression += '^';",
		"else if (['sin', 'cos', 'tan', 'log', 'ln', 'sqrt'].includes(key)) expression += `${key}(`;",
		"const map = { Enter: '=', Backspace: 'backspace', Escape: 'C', '*': '*', '/': '/' };",
	} {
		if !strings.Contains(script, marker) {
			t.Fatalf("desktop calculator script missing readable key marker %q", marker)
		}
	}

	assertOrderedCalculatorMarkers(t, script, []string{
		"standard: [",
		"{ key: 'C', kind: 'danger' }",
		"{ key: 'CE', kind: 'danger' }",
		"{ key: 'backspace', label: t('desktop.calc_back') }",
		"{ key: '/', kind: 'op' }",
		"{ key: '7' }",
		"{ key: '8' }",
		"{ key: '9' }",
		"{ key: '*', kind: 'op' }",
		"{ key: '4' }",
		"{ key: '5' }",
		"{ key: '6' }",
		"{ key: '-', kind: 'op' }",
		"{ key: '1' }",
		"{ key: '2' }",
		"{ key: '3' }",
		"{ key: '+', kind: 'op' }",
		"{ key: 'negate', label: '+/-' }",
		"{ key: '0' }",
		"{ key: '.' }",
		"{ key: '=', kind: 'eq' }",
	})
	assertOrderedCalculatorMarkers(t, script, []string{
		"scientific: [",
		"{ key: 'sin', kind: 'fn' }",
		"{ key: 'C', kind: 'danger' }",
		"{ key: 'CE', kind: 'danger' }",
		"{ key: 'backspace', label: t('desktop.calc_back') }",
		"{ key: '/', kind: 'op' }",
		"{ key: 'cos', kind: 'fn' }",
		"{ key: '7' }",
		"{ key: '8' }",
		"{ key: '9' }",
		"{ key: '*', kind: 'op' }",
		"{ key: 'tan', kind: 'fn' }",
		"{ key: '4' }",
		"{ key: '5' }",
		"{ key: '6' }",
		"{ key: '-', kind: 'op' }",
		"{ key: 'log', kind: 'fn' }",
		"{ key: '1' }",
		"{ key: '2' }",
		"{ key: '3' }",
		"{ key: '+', kind: 'op' }",
		"{ key: 'ln', kind: 'fn' }",
		"{ key: 'negate', label: '+/-' }",
		"{ key: '0' }",
		"{ key: '.' }",
		"{ key: '=', kind: 'eq' }",
	})
	assertOrderedCalculatorMarkers(t, script, []string{
		"programmer: [",
		"{ key: 'AND', kind: 'fn' }",
		"{ key: 'C', kind: 'danger' }",
		"{ key: 'CE', kind: 'danger' }",
		"{ key: 'backspace', label: t('desktop.calc_back') }",
		"{ key: '/', kind: 'op' }",
		"{ key: 'OR', kind: 'fn' }",
		"{ key: '7' }",
		"{ key: '8' }",
		"{ key: '9' }",
		"{ key: '*', kind: 'op' }",
		"{ key: 'XOR', kind: 'fn' }",
		"{ key: '4' }",
		"{ key: '5' }",
		"{ key: '6' }",
		"{ key: '-', kind: 'op' }",
		"{ key: 'NOT', kind: 'fn' }",
		"{ key: '1' }",
		"{ key: '2' }",
		"{ key: '3' }",
		"{ key: '+', kind: 'op' }",
	})
}

func TestDesktopCalculatorGridKeepsEqualsButtonInRow(t *testing.T) {
	t.Parallel()

	css := strings.ReplaceAll(readAllDesktopAppCSS(t), "\r\n", "\n")
	eqRuleStart := strings.Index(css, ".vd-calc-keys button.eq {")
	if eqRuleStart < 0 {
		t.Fatal("desktop calculator CSS missing equals button rule")
	}
	eqRuleEnd := strings.Index(css[eqRuleStart:], "}")
	if eqRuleEnd < 0 {
		t.Fatal("desktop calculator CSS equals button rule is not closed")
	}
	eqRule := css[eqRuleStart : eqRuleStart+eqRuleEnd]
	if strings.Contains(eqRule, "grid-column") {
		t.Fatalf("desktop calculator equals button must not span columns by default: %s", eqRule)
	}
	for _, marker := range []string{
		".vd-calc.scientific-on .vd-calc-keys {\n    grid-template-columns: repeat(5, 1fr);",
		".vd-calc.programmer-on .vd-calc-keys {\n    grid-template-columns: repeat(5, 1fr);",
		".vd-calc.programmer-on .vd-calc-keys button.fn",
	} {
		if !strings.Contains(css, marker) {
			t.Fatalf("desktop calculator CSS missing grid marker %q", marker)
		}
	}
}

func TestDesktopCalculatorDisplayLocksResultHeight(t *testing.T) {
	t.Parallel()

	css := strings.ReplaceAll(readDesktopAssetText(t, "css/desktop-app-calculator.css"), "\r\n", "\n")
	for _, marker := range []string{
		"--calc-result-base: clamp(26px, 4.6vw, 46px);",
		"height: calc(var(--calc-result-base) * 1.15);",
		"grid-template-columns: repeat(2, minmax(0, 1fr));",
	} {
		if !strings.Contains(css, marker) {
			t.Fatalf("desktop calculator CSS missing fixed-layout marker %q", marker)
		}
	}
	ruleBody := func(selector string) string {
		start := strings.Index(css, selector+" {")
		if start < 0 {
			t.Fatalf("desktop calculator CSS missing rule %q", selector)
		}
		end := strings.Index(css[start:], "}")
		if end < 0 {
			t.Fatalf("desktop calculator CSS rule %q is not closed", selector)
		}
		return css[start : start+end]
	}
	if resultRule := ruleBody(".vd-calc-result"); strings.Contains(resultRule, "min-height: 1.15em;") {
		t.Fatalf("desktop calculator result rule must not size height relative to scaled em: %s", resultRule)
	}
	if errorRule := ruleBody(".vd-calc-result.error"); strings.Contains(errorRule, "line-height: 1.35;") {
		t.Fatalf("desktop calculator error rule must inherit fixed result line-height: %s", errorRule)
	}
	if progRule := ruleBody(".vd-calc-prog-display"); !strings.Contains(progRule, "grid-template-columns: repeat(2, minmax(0, 1fr));") {
		t.Fatalf("desktop calculator programmer display must bound both grid columns: %s", progRule)
	}
}

func TestDesktopCalculatorVisualPolishContracts(t *testing.T) {
	t.Parallel()

	script := readDesktopAssetText(t, "js/desktop/apps/calculator.js")
	for _, marker := range []string{
		"const CALCULATOR_KEY_GLYPHS = {",
		"const syncActiveOperator = () => {",
		"data-prog-row=",
		"has-error",
		"has-overflow",
	} {
		if !strings.Contains(script, marker) {
			t.Fatalf("desktop calculator script missing visual polish marker %q", marker)
		}
	}

	css := strings.ReplaceAll(readDesktopAssetText(t, "css/desktop-app-calculator.css"), "\r\n", "\n")
	ruleBody := func(selector string) string {
		start := strings.Index(css, selector+" {")
		if start < 0 {
			t.Fatalf("desktop calculator CSS missing rule %q", selector)
		}
		end := strings.Index(css[start:], "}")
		if end < 0 {
			t.Fatalf("desktop calculator CSS rule %q is not closed", selector)
		}
		return css[start : start+end]
	}
	if keyRule := ruleBody(".vd-calc-keys button"); strings.Contains(keyRule, "text-shadow") {
		t.Fatalf("desktop calculator keypad button must not use dark-only text-shadow: %s", keyRule)
	}
	if eqRule := ruleBody(".vd-calc-keys button.eq"); !strings.Contains(eqRule, "--vd-mat-primary") {
		t.Fatalf("desktop calculator equals button must paint from --vd-mat-primary: %s", eqRule)
	}
	for _, selector := range []string{
		".vd-calc-keys button.op-active",
		".vd-calc-prog-cell.active",
	} {
		_ = ruleBody(selector)
	}
}

func TestDesktopCalculatorUXPolishMarkers(t *testing.T) {
	t.Parallel()

	script := readDesktopCalculatorScript(t)
	for _, marker := range []string{
		"function clearCalculatorEntry(expression, mode, base)",
		"function negateCalculatorExpression(expression)",
		"const previewExpression = () => {",
		"const renderHistory = () => {",
		"const carryCalculatorValue = (text, fromMode, toMode, base) => {",
		"const syncProgrammerKeyStates = () => {",
		"const copyResult = async () => {",
		"const setCopyFeedback = state => {",
		"data-history-index",
		"data-clear-history",
		"data-copy",
		"class=\"vd-calc-copy\"",
		"aria-live=\"polite\"",
		"role=\"tablist\"",
		"desktop.calc_history_restore",
		"desktop.calc_copied",
		"desktop.calc_copy_failed",
		"desktop.calc_history_empty",
		"desktop.calc_clear_history",
	} {
		if !strings.Contains(script, marker) {
			t.Fatalf("desktop calculator script missing UX marker %q", marker)
		}
	}
}

func TestDesktopCalculatorUXKeysAreTranslated(t *testing.T) {
	t.Parallel()

	for _, lang := range []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"} {
		path := filepath.ToSlash(filepath.Join("lang", "desktop", lang+".json"))
		var values map[string]string
		if err := json.Unmarshal([]byte(rawDesktopAssetText(t, path)), &values); err != nil {
			t.Fatalf("parse %s: %v", path, err)
		}
		for _, key := range []string{
			"desktop.calc_base_label",
			"desktop.calc_clear_history",
			"desktop.calc_copied",
			"desktop.calc_copy",
			"desktop.calc_copy_failed",
			"desktop.calc_display_label",
			"desktop.calc_history_empty",
			"desktop.calc_history_restore",
			"desktop.calc_key_clear",
			"desktop.calc_key_clear_entry",
			"desktop.calc_key_factorial",
			"desktop.calc_key_negate",
			"desktop.calc_key_power",
			"desktop.calc_key_square",
			"desktop.calc_keys_label",
			"desktop.calc_mode_label",
		} {
			if strings.TrimSpace(values[key]) == "" {
				t.Fatalf("%s missing non-empty %s", path, key)
			}
		}
	}
}
func readDesktopCalculatorScript(t *testing.T) string {
	t.Helper()
	parser := readDesktopAssetText(t, "js/desktop/shared/calculator-expression.js")
	calculator := readDesktopAssetText(t, "js/desktop/apps/calculator.js")
	return parser + "\n" + calculator
}

func assertOrderedCalculatorMarkers(t *testing.T, source string, markers []string) {
	t.Helper()

	offset := 0
	for _, marker := range markers {
		index := strings.Index(source[offset:], marker)
		if index < 0 {
			t.Fatalf("desktop calculator layout marker %q missing after offset %d", marker, offset)
		}
		offset += index + len(marker)
	}
}
