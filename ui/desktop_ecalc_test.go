package ui

import (
	"aurago/internal/ecalc"
	"io/fs"
	"regexp"
	"strings"
	"testing"
)

// The ECalc app is a set of classic scripts in js/desktop/apps/ecalc/ plus css/desktop-app-ecalc.css. The tests here
// are source markers in the style of desktop_calculator_test.go; the behaviour is covered by scripts/test-ecalc-core.mjs
// (the core) and desktop_ecalc_browser_test.go (the page).

const ecalcDir = "js/desktop/apps/ecalc"

func ecalcScripts(t *testing.T) map[string]string {
	t.Helper()
	entries, err := fs.ReadDir(Content, ecalcDir)
	if err != nil {
		t.Fatalf("read %s: %v", ecalcDir, err)
	}
	scripts := map[string]string{}
	for _, entry := range entries {
		if !entry.IsDir() && strings.HasSuffix(entry.Name(), ".js") {
			scripts[entry.Name()] = readDesktopAssetText(t, ecalcDir+"/"+entry.Name())
		}
	}
	// Several phases add scripts (phase 3: tables, table page, codes, code pages): the loader test pins the exact list.
	if len(scripts) < 21 {
		t.Fatalf("%s holds %d scripts, want at least the 21 of phase 2", ecalcDir, len(scripts))
	}
	return scripts
}

func assertECalcMarkersInOrder(t *testing.T, source string, markers []string) {
	t.Helper()
	offset := 0
	for _, marker := range markers {
		index := strings.Index(source[offset:], marker)
		if index < 0 {
			t.Fatalf("marker %q missing after offset %d", marker, offset)
		}
		offset += index + len(marker)
	}
}

func TestECalcDoesNotUseDynamicEvaluation(t *testing.T) {
	t.Parallel()
	forbidden := map[string]string{
		"Function call":           `\bFunction\s*\(`,
		"new Function":            `\bnew\s+Function\b`,
		"eval":                    `\beval\s*\(`,
		"globalThis.Function":     `\bglobalThis\s*\.\s*Function\b`,
		"window.Function":         `\bwindow\s*\.\s*Function\b`,
		"window bracket Function": `\bwindow\s*\[\s*['"]Function['"]\s*\]`,
		"constructor constructor": `\bconstructor\s*\.\s*constructor\b`,
		"string timer":            `\bset(?:Timeout|Interval)\s*\(\s*['"]`,
	}
	for name, script := range ecalcScripts(t) {
		for label, pattern := range forbidden {
			if regexp.MustCompile(pattern).MatchString(script) {
				t.Errorf("%s must not use %s", name, label)
			}
		}
	}
	expr := ecalcScripts(t)["ecalc-expr.js"]
	for _, marker := range []string{"function tokenize(", "function parseTokens(", "function evaluate(", "case 'sqrt': return Math.sqrt(x[0]);", "const ARITY = {", "throw fail('unknown function '"} {
		if !strings.Contains(expr, marker) {
			t.Errorf("ecalc-expr.js is missing the safe parser marker %q", marker)
		}
	}
}

// Every storage access sits in a try block, so a browser that blocks storage still gets a working app.
func TestECalcStorageIsGuarded(t *testing.T) {
	t.Parallel()
	for name, script := range ecalcScripts(t) {
		if name != "ecalc-store.js" && strings.Contains(script, "localStorage") {
			t.Errorf("%s touches localStorage; only ecalc-store.js may", name)
		}
	}
	store := ecalcScripts(t)["ecalc-store.js"]
	if !strings.Contains(store, "const KEY = 'aurago.ecalc.v1';") {
		t.Error("ecalc-store.js must keep its data under aurago.ecalc.v1")
	}
	lines := strings.Split(store, "\n")
	guarded := 0
	for i, line := range lines {
		if !strings.Contains(line, "backend()") || strings.Contains(line, "const backend") {
			continue
		}
		guarded++
		window := strings.Join(lines[max(0, i-2):i+1], "\n")
		if !strings.Contains(window, "try {") {
			t.Errorf("ecalc-store.js line %d reads or writes storage outside a try block: %s", i+1, strings.TrimSpace(line))
		}
	}
	if guarded != 2 {
		t.Errorf("ecalc-store.js has %d storage accesses, want the read and the write", guarded)
	}
	if strings.Count(store, "catch (error)") < 2 {
		t.Error("ecalc-store.js must catch the storage errors")
	}
}

// Ctrl/Cmd+K focuses the in-app search and must not reach the desktop's Spotlight shortcut on the document.
func TestECalcSearchShortcutStopsPropagation(t *testing.T) {
	t.Parallel()
	root := ecalcScripts(t)["ecalc.js"]
	assertECalcMarkersInOrder(t, root, []string{
		"root.addEventListener('keydown', event => {",
		"(event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k'",
		"event.preventDefault();",
		"event.stopPropagation();",
		"shell.focusSearch()",
	})
	for _, marker := range []string{"function dispose(id)", "window.ECalcApp = { render, dispose, launch };", "ctx.api(catalogURL(lang), { cache: 'no-cache' })", "desktop.ecalc_load_failed", "desktop.ecalc_retry"} {
		if !strings.Contains(root, marker) {
			t.Errorf("ecalc.js is missing %q", marker)
		}
	}
	shell := ecalcScripts(t)["ecalc-shell.js"]
	for _, marker := range []string{"const COMPACT_BELOW = 720;", "ui.compact", "data-action=\"back\""} {
		if !strings.Contains(shell, marker) {
			t.Errorf("ecalc-shell.js is missing %q", marker)
		}
	}
}

// The app only speaks through desktop.ecalc_* and desktop.app_ecalc keys, and the dimension names that are looked up
// dynamically exist in every language.
func TestECalcUsesOnlyItsOwnTranslationKeys(t *testing.T) {
	t.Parallel()
	allowed := map[string]bool{}
	for _, key := range strings.Fields(`app_ecalc ecalc_search_placeholder ecalc_favorites ecalc_recent ecalc_empty_favorites ecalc_empty_recent
		ecalc_no_results ecalc_favorite_add ecalc_favorite_remove ecalc_copy_results ecalc_copied ecalc_reset ecalc_explanation ecalc_source
		ecalc_derived ecalc_eseries_nearest ecalc_eseries_series ecalc_lock ecalc_unlock ecalc_unit_auto ecalc_error_undetermined
		ecalc_error_nonfinite ecalc_error_range ecalc_error_parse ecalc_error_radix ecalc_error_radix_range ecalc_result_stale ecalc_error_locked ecalc_settings ecalc_settings_digits ecalc_settings_symbols ecalc_symbols_iec
		ecalc_symbols_ansi ecalc_back ecalc_load_failed ecalc_retry ecalc_warnings ecalc_inputs ecalc_computed ecalc_dim_voltage ecalc_dim_current
		ecalc_dim_resistance ecalc_dim_power ecalc_dim_charge ecalc_dim_energy ecalc_dim_number ecalc_dim_gain
		ecalc_dim_capacitance ecalc_dim_inductance ecalc_dim_frequency ecalc_dim_time ecalc_dim_length ecalc_dim_area ecalc_dim_temperature
		ecalc_dim_tempdiff ecalc_dim_thermal_resistance ecalc_dim_resistivity ecalc_dim_tempco ecalc_dim_ratio ecalc_dim_angle ecalc_dim_baudrate
		ecalc_dim_apparent_power ecalc_dim_reactive_power ecalc_dim_slew_rate ecalc_dim_torque ecalc_dim_rotational_speed ecalc_dim_datasize ecalc_dim_datarate
		ecalc_dim_integer ecalc_unused_field ecalc_combos ecalc_combo_single ecalc_combo_series ecalc_combo_parallel ecalc_combo_value
		ecalc_combo_deviation ecalc_chart ecalc_guide_values ecalc_mains_note ecalc_page_unavailable ecalc_table_columns_hidden ecalc_table_copy ecalc_table_filter
		ecalc_table_no_match ecalc_table_no_rows ecalc_table_notes ecalc_table_rows ecalc_table_rows_filtered ecalc_table_sort ecalc_table_unit`) {
		allowed["desktop."+key] = true
	}
	for _, key := range ecalcCodeKeys { // the code pages (desktop_ecalc_codes_browser_test.go)
		allowed[key] = true
	}
	for _, key := range ecalcPinoutKeys { // the pinout pages (desktop_ecalc_pinouts_test.go)
		allowed[key] = true
	}
	keyPattern := regexp.MustCompile(`['"](desktop\.[A-Za-z0-9_.]+)['"]`)
	used := 0
	for name, script := range ecalcScripts(t) {
		for _, match := range keyPattern.FindAllStringSubmatch(script, -1) {
			used++
			key := match[1]
			if key == "desktop.ecalc_dim_" || key == "desktop.ecalc_group_" {
				continue // the prefixes of the dimension names and of the group names of the Tables list
			}
			if !allowed[key] {
				t.Errorf("%s uses the translation key %s, which is not one of the ECalc keys", name, key)
			}
		}
	}
	if used < 30 {
		t.Fatalf("found only %d translation keys in the ECalc scripts, the pattern no longer matches", used)
	}
	for _, lang := range []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"} {
		words := readMergedLangMap(t, lang)
		for _, dim := range []string{"voltage", "current", "resistance", "power", "charge", "energy", "number", "gain",
			"capacitance", "inductance", "frequency", "time", "length", "area", "temperature", "tempdiff", "thermal_resistance",
			"resistivity", "tempco", "ratio", "angle", "baudrate", "integer"} {
			if strings.TrimSpace(words["desktop.ecalc_dim_"+dim]) == "" {
				t.Errorf("%s misses desktop.ecalc_dim_%s, which the unit dropdown looks up dynamically", lang, dim)
			}
		}
	}
}

// The stylesheet takes every colour from tokens and gates its motion.
func TestECalcStylesheetUsesOnlyTokens(t *testing.T) {
	t.Parallel()
	css := readDesktopAssetText(t, "css/desktop-app-ecalc.css")
	body := regexp.MustCompile(`(?s)/\*.*?\*/`).ReplaceAllString(css, "")
	for label, pattern := range map[string]string{
		"hex colour":          `#[0-9a-fA-F]{3,8}\b`,
		"colour function":     `\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(\s*[\d.]`,
		"named colour":        `(?i)[:\s(,](?:white|black|red|green|blue|gray|grey|orange|yellow|purple)\b\s*[;,)]`,
		"external url":        `url\(`,
		"import":              `@import`,
		"theme id":            `data-theme=`,
		"cookie banner class": `\.cc-`,
	} {
		if match := regexp.MustCompile(pattern).FindString(body); match != "" {
			t.Errorf("css/desktop-app-ecalc.css has a %s: %q", label, match)
		}
	}
	if strings.Count(body, "!important") != 1 || !strings.Contains(body, ".ec-app [hidden] { display: none !important; }") {
		t.Error("the only !important allowed is the [hidden] rule")
	}
	for _, marker := range []string{"var(--vd-mat-canvas", "var(--vd-mat-bar", "var(--vd-mat-side", "var(--vd-mat-card", "var(--vd-mat-well", "var(--vd-mat-field", "var(--vd-mat-btn", "var(--vd-mat-selected", "var(--ds-color-success-fg)", "var(--ds-color-danger-fg)", "var(--ds-color-border-focus)", `.ec-app[data-compact="true"]`, `.ec-field[data-state="computed"]`, `.ec-field[data-state="error"]`, `.ec-field[data-unused="true"]`, ".ec-combo-table", ".ec-chart-curve", ".ec-chart-dot", ".ec-sr {",
		".ec-table-scroll", ".ec-table thead th { position: sticky; top: 0;", `.ec-table tbody tr[data-match="true"]`, `.ec-banner[data-kind="mains"]`, `.ec-banner[data-kind="guide"]`, ".ec-page[data-finder]", ".ec-group-title", ".ec-table-hidden",
		// a wide control or table never widens the page or the list: the tracks of the grids have a zero minimum
		".ec-page { display: grid; grid-template-columns: minmax(0, 1fr);", ".ec-items { display: grid; grid-template-columns: minmax(0, 1fr);", ".ec-item-text { display: grid; grid-template-columns: minmax(0, 1fr);", ".ec-seg { display: inline-flex; flex-wrap: wrap;"} {
		if !strings.Contains(body, marker) {
			t.Errorf("css/desktop-app-ecalc.css is missing %q", marker)
		}
	}
	gate := strings.Index(body, "@media (prefers-reduced-motion: no-preference)")
	if gate < 0 {
		t.Fatal("css/desktop-app-ecalc.css has no reduced-motion gate")
	}
	for _, motion := range regexp.MustCompile(`\b(?:transition|animation)\s*:`).FindAllStringIndex(body, -1) {
		if motion[0] < gate {
			t.Errorf("a transition or animation at offset %d sits outside @media (prefers-reduced-motion: no-preference)", motion[0])
		}
	}
}

// ECalc is registered in the loader, the router, the global-name table and the window presets, and the bundle holds them.
func TestECalcIsWiredIntoTheDesktopCore(t *testing.T) {
	t.Parallel()
	loader := readDesktopAssetText(t, "js/desktop/core/module-loader.js")
	start := strings.Index(loader, "        ecalc: {")
	if start < 0 {
		t.Fatal("module-loader.js has no ecalc entry in DESKTOP_APP_ASSETS")
	}
	entry := loader[start : start+strings.Index(loader[start:], "\n        },")]
	if !strings.Contains(entry, "appStyles('/css/desktop-app-ecalc.css')") {
		t.Error("the ecalc loader entry must load css/desktop-app-ecalc.css")
	}
	order := []string{"ecalc-expr.js", "ecalc-units.js", "ecalc-eseries.js", "ecalc-solve.js", "ecalc-tables.js", "ecalc-typeset.js", "ecalc-symbols.js", "ecalc-chart.js", "ecalc-schematics-basics.js", "ecalc-schematics-digital.js", "ecalc-schematics-drives.js", "ecalc-schematics-filters.js", "ecalc-schematics-opamps.js", "ecalc-schematics-passive.js", "ecalc-schematics-power.js", "ecalc-schematics-rf.js", "ecalc-schematics-semiconductors.js", "ecalc-schematics-sensors.js", "ecalc-schematics-timers.js", "ecalc-schematics-wiring.js", "ecalc-store.js", "ecalc-calc-page.js", "ecalc-table-page.js", "ecalc-shell.js", "/ecalc.js'"}
	offset := 0
	for _, script := range order {
		index := strings.Index(entry[offset:], script)
		if index < 0 {
			t.Fatalf("the ecalc loader entry lists %s out of order or not at all (the core first, the composition root last)", script)
		}
		offset += index + len(script)
	}
	for _, check := range []struct{ file, marker string }{
		{"js/desktop/core/menus-and-routing.js", "if (appId === 'ecalc') {"},
		{"js/desktop/core/menus-and-routing.js", "window.ECalcApp.render(contentEl(id), id,"},
		{"js/desktop/core/desktop-foundation.js", "ecalc: 'ECalcApp',"},
		{"js/desktop/core/window-shell-runtime.js", "ecalc: { width: 1100, height: 760 },"},
		{"js/desktop/core/window-shell-runtime.js", "if (appId === 'ecalc') return { width: 640, height: 480 };"},
		{"js/desktop/bundles/main.bundle.js", "ecalc: 'ECalcApp',"},
		{"js/desktop/bundles/main.bundle.js", "window.ECalcApp.render(contentEl(id), id,"},
		{"js/desktop/bundles/main.bundle.js", "if (appId === 'ecalc') return { width: 640, height: 480 };"},
	} {
		if !strings.Contains(readDesktopAssetText(t, check.file), check.marker) {
			t.Errorf("%s is missing %q", check.file, check.marker)
		}
	}
}

// The chart builder is a DOM-free string builder (it is run by the page, the markup uses currentColor and the ec-chart-*
// classes of the stylesheet), so it holds no document access and no colour of its own.
func TestECalcChartIsADomFreeStringBuilder(t *testing.T) {
	t.Parallel()
	chart := ecalcScripts(t)["ecalc-chart.js"]
	for _, marker := range []string{"window.ECalcChart = { svg };", "function svg(spec, sample)", "function axis(lo, hi)", "const TICKS = 5,", `stroke="currentColor"`, `class="ec-chart-curve"`, `class="ec-chart-dot"`, `class="ec-chart-axis"`} {
		if !strings.Contains(chart, marker) {
			t.Errorf("ecalc-chart.js is missing %q", marker)
		}
	}
	body := regexp.MustCompile(`(?s)/\*.*?\*/`).ReplaceAllString(chart, "")
	for label, pattern := range map[string]string{
		"document access": `\bdocument\b`,
		"DOM write":       `\b(?:innerHTML|createElement|appendChild)\b`,
		"hex colour":      `#[0-9a-fA-F]{3,8}\b`,
		"colour function": `\b(?:rgba?|hsla?)\(`,
	} {
		if regexp.MustCompile(pattern).MatchString(body) {
			t.Errorf("ecalc-chart.js must not contain a %s", label)
		}
	}
}

// The page extensions of phase 2 are wired where the contract puts them: the unit whitelist, the dimmed fields of an
// `ignore` list, the radix keyboard, the combiner block and the chart block.
func TestECalcPageExtensionsAreWired(t *testing.T) {
	t.Parallel()
	page := ecalcScripts(t)["ecalc-calc-page.js"]
	for _, marker := range []string{
		"function unitChoices(v, units)", "function unitFor(calc, store, units)", "function ignoredIds()", "dataset.unused",
		"desktop.ecalc_unused_field", "isRadix(v) ? 'text' : 'decimal'", "calc.finder === 'combine'",
		"core.eseries.combine(series, target, COMBO_LIMIT)", "function paintCombos()", "function drawCombos()", "clearTimeout(comboTimer);", "function chartData()",
		"window.ECalcChart.svg(data.spec, data.sample)", "if (unused.has(v.id)) continue;",
	} {
		if !strings.Contains(page, marker) {
			t.Errorf("ecalc-calc-page.js is missing %q", marker)
		}
	}
}

// The finder header of a table page is the calculator page in a compact mode: it takes the item as `item`, pins and hides
// the choices the table fixes, keeps its stored inputs apart (the table page hands it a scoped store) and reports every
// solve; it is not a page of its own, so it carries data-finder instead of data-calc.
func TestECalcCalcPageHasAFinderHeaderMode(t *testing.T) {
	t.Parallel()
	page := ecalcScripts(t)["ecalc-calc-page.js"]
	for _, marker := range []string{
		"const calc = options.item || options.calc;", "const header = options.header && typeof options.header === 'object' ? options.header : null;",
		"const pinned = next => (header ? Object.assign({}, next, { choices: Object.assign({}, next.choices, fixed) }) : next);",
		"let state = pinned(S.restoreState(", "state = pinned(S.defaultState(", "if (header) el.dataset.finder = calc.id; else el.dataset.calc = calc.id;",
		"const shownChoices = (calc.choices || []).filter(choice => !has(fixed, choice.id));",
		"if (header && typeof header.onResult === 'function') header.onResult(result);", "if (!button) return;", "function copyText(text)",
	} {
		if !strings.Contains(page, marker) {
			t.Errorf("ecalc-calc-page.js is missing %q", marker)
		}
	}
}

// The table page reads the table JSON (SI numbers, null, localized strings), shows numbers through the units formatter
// (the cells of a transcribed table with at least 9 significant digits, those of a generated table with the setting),
// highlights the finder row with a relative tolerance of 1e-9 and shares the unit and clipboard helpers of the calculator page.
func TestECalcTablePageIsWired(t *testing.T) {
	t.Parallel()
	page := ecalcScripts(t)["ecalc-table-page.js"]
	for _, marker := range []string{
		"window.ECalcTablePage = { create };", "const MATCH_TOLERANCE = 1e-9;", "function sameValue(a, b)", "function findRow(rows, index, value)",
		"function scopedStore(store, key)", "finderCalc.id + '@' + table.id", "Page.unitChoices(column, units)", "Page.unitFor({ id: table.id, vars: columns }, store, units)",
		"Page.copyText(plainText())", "units.format(value, column.dim, id, cellSig(column))", "const TRANSCRIBED_SIG = 9;", "table.generate ||", "Math.max(sig(), TRANSCRIBED_SIG)", "const NO_VALUE = '—';", "'aria-sort'", `role="region"`,
		"el.dataset.table = table.id;", "header: {", "onResult(result)", "desktop.ecalc_table_copy", "desktop.ecalc_table_filter", "desktop.ecalc_table_rows_filtered",
		"desktop.ecalc_table_no_match", "desktop.ecalc_table_columns_hidden", "el.dataset.hiddenColumns = String(hiddenCount);", "const shownColumns =", "desktop.ecalc_guide_values", "desktop.ecalc_mains_note", "focusFilter()", "tr[data-match]",
	} {
		if !strings.Contains(page, marker) {
			t.Errorf("ecalc-table-page.js is missing %q", marker)
		}
	}
	body := regexp.MustCompile(`(?s)/\*.*?\*/`).ReplaceAllString(page, "")
	for label, pattern := range map[string]string{
		"hex colour":      `#[0-9a-fA-F]{3,8}\b`,
		"colour function": `\b(?:rgba?|hsla?)\(`,
		"inline style":    `\.style\.`,
		"smooth scroll":   `behavior\s*:\s*['"]smooth`,
	} {
		if regexp.MustCompile(pattern).MatchString(body) {
			t.Errorf("ecalc-table-page.js must not contain a %s", label)
		}
	}
}

// The shell picks the page by kind, hands every creator the same options object, registers the tables for the table
// functions and sections the Tables list by group; a kind without a page creator shows a message.
func TestECalcShellRoutesByKind(t *testing.T) {
	t.Parallel()
	shell := ecalcScripts(t)["ecalc-shell.js"]
	assertECalcMarkersInOrder(t, shell, []string{
		"const TABLE_GROUPS = ['conductors', 'components', 'materials', 'general'];",
		"core.tables.register(tableItems)",
		"function pageCreator(item)", "return window.ECalcCalcPage || null;", "return window.ECalcTablePage || null;", "return window.ECalcCodePage || null;", "return window.ECalcPinoutPage || null;",
		"function pageOptions(item)", "getItem: id => itemById.get(id) || null,",
		"function unavailablePage(item)", "desktop.ecalc_page_unavailable",
		"creator.create(pageOptions(item)) : unavailablePage(item)",
	})
	for _, marker := range []string{
		"typeof page.layout === 'function'", "typeof page.refresh === 'function'", "typeof page.focusFilter === 'function'", `class="ec-page-host" tabindex="-1"`,
		"'desktop.ecalc_group_' + group", "info: '<circle", "bolt: '<path",
	} {
		if !strings.Contains(shell, marker) {
			t.Errorf("ecalc-shell.js is missing %q", marker)
		}
	}
}

// The launch hook is wired where the contract puts it: ctx.launch at render time and ECalcApp.launch for an open window
// reach the shell, which stores the pre-filled state (ECalcCalcPage.launchState) and opens the page. The desktop core
// itself is not touched by this part.
func TestECalcLaunchHookIsWired(t *testing.T) {
	t.Parallel()
	scripts := ecalcScripts(t)
	for file, markers := range map[string][]string{
		"ecalc-calc-page.js": {"function launchState(calc, payload, units, unitOf)", "window.ECalcCalcPage = { create, launchState, unitFor, unitChoices, copyText };"},
		"ecalc-shell.js":     {"function launch(payload)", "Page.launchState(item, payload, units, Page.unitFor(item, store, units))", "if (wanted) launch(options.launch);"},
		"ecalc.js":           {"ctx.launch", "function launch(id, payload)", "if (shell) shell.launch(payload); else pending = payload;", "uid, launch: pending"},
	} {
		for _, marker := range markers {
			if !strings.Contains(scripts[file], marker) {
				t.Errorf("%s is missing %q", file, marker)
			}
		}
	}
}

// The symbol list of the Go loader (ecalc.SymbolIDs, the ids a table column of dim "symbol" accepts) is the key list of the
// SYMBOLS object of ecalc-symbols.js, in the same order; every symbol carries a bounding box for the table page.
func TestECalcSymbolIDsMatchTheLibrary(t *testing.T) {
	t.Parallel()
	source := ecalcScripts(t)["ecalc-symbols.js"]
	start := strings.Index(source, "const SYMBOLS = {")
	end := strings.Index(source[max(start, 0):], "\n    };")
	if start < 0 || end < 0 {
		t.Fatal("ecalc-symbols.js: the SYMBOLS object was not found")
	}
	var keys []string
	for _, m := range regexp.MustCompile(`(?m)^        (\w+): \{`).FindAllStringSubmatch(source[start:start+end], -1) {
		keys = append(keys, m[1])
	}
	if strings.Join(keys, " ") != strings.Join(ecalc.SymbolIDs, " ") {
		t.Errorf("SYMBOLS keys %v differ from ecalc.SymbolIDs %v", keys, ecalc.SymbolIDs)
	}
	if got := len(regexp.MustCompile(`(?m)(?:\{ |^ +)box: `).FindAllString(source[start:start+end], -1)); got != len(keys) {
		t.Errorf("%d of %d symbols have a box", got, len(keys))
	}
}

// A symbol column draws every cell twice, IEC and ANSI, from the symbol library with a tight viewBox and an accessible name.
func TestECalcTablePageDrawsSymbolColumns(t *testing.T) {
	t.Parallel()
	page := ecalcScripts(t)["ecalc-table-page.js"]
	for _, marker := range []string{
		"column.dim !== 'symbol'", "Symbols.symbolMarkup(part, standard)", "Symbols.box(id)", "Symbols.sample(id)", "symbolFigure(id, 'iec', name) + symbolFigure(id, 'ansi', name)",
		`role="img"`, "aria-label", "columns[at].dim === 'symbol'",
	} {
		if !strings.Contains(page, marker) {
			t.Errorf("ecalc-table-page.js is missing %q", marker)
		}
	}
	if !strings.Contains(ecalcScripts(t)["ecalc-tables.js"], "const isNumeric = column =>") {
		t.Error("ecalc-tables.js must refuse every non-numeric column")
	}
}
