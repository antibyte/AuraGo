package ecalc

import (
	"fmt"
	"strings"
	"testing"
)

// packagePageAliases maps the id of a variant of a package page to the id of its standalone item where they differ.
var packagePageAliases = map[string]string{
	"q2n2222":  "pn2222a",
	"reg78l05": "l78l05",
}

// packagePageItems are the package pages whose variants are examples of parts that also have a page of their own.
// A variant is only compared with a standalone item of the same package, so a part drawn in another case is skipped
// (lm1117 sits in SOT-223 here, but its own item is the TO-220 part).
var packagePageItems = []string{"to92", "sot23", "sot223"}

// packagePageMismatches compares every variant of the package pages with its standalone counterpart (the item whose id
// is the variant id or its alias, same package) and describes each difference in (number, name, type) of the pins.
// Names of the items are not compared. Variants without a counterpart are skipped.
func packagePageMismatches(cat *Catalog) []string {
	var problems []string
	for _, pageID := range packagePageItems {
		page := cat.Pinout(pageID)
		if page == nil {
			continue
		}
		for _, v := range page.Variants {
			id := v.ID
			if alias, ok := packagePageAliases[id]; ok {
				id = alias
			}
			if id == "lm1117" {
				continue
			}
			sa := cat.Pinout(id)
			if sa == nil || sa == page || sa.Shape.Type != "to" || sa.Shape.Package != page.Shape.Package {
				continue
			}
			// The standalone item compares through its variant of the same id, else through its first pin list.
			pins, _, ok := sa.PinsOf(v.ID)
			if !ok {
				pins, _, ok = sa.PinsOf(id)
			}
			if !ok {
				pins, _, _ = sa.PinsOf("")
			}
			problems = append(problems, comparePackagePins(pageID, v.ID, v.Pins, sa.ID, pins)...)
		}
	}
	return problems
}

func comparePackagePins(pageID, variantID string, page []Pin, itemID string, item []Pin) []string {
	label := fmt.Sprintf("package page %q variant %q and standalone item %q", pageID, variantID, itemID)
	if len(page) != len(item) {
		return []string{fmt.Sprintf("%s: %d pins against %d pins", label, len(page), len(item))}
	}
	var out []string
	for i, a := range page {
		b := item[i]
		if a.Number != b.Number || a.Name != b.Name || a.Type != b.Type {
			out = append(out, fmt.Sprintf("%s differ at pin %d: (%s, %s, %s) on the page against (%s, %s, %s) on the item",
				label, i+1, a.Number, a.Name, a.Type, b.Number, b.Name, b.Type))
		}
	}
	return out
}

// Every part on a package page that also has its own item must have the same pins there. Without standalone items the
// check passes trivially; it becomes active as they arrive.
func TestPackagePagesMatchStandaloneItems(t *testing.T) {
	cat, err := Default()
	if err != nil {
		t.Fatal(err)
	}
	if problems := packagePageMismatches(cat); len(problems) > 0 {
		t.Errorf("a package page and a standalone item disagree:\n%s", strings.Join(problems, "\n"))
	}
}

func TestPackagePageCheckCanFail(t *testing.T) {
	to92Item := func(id, pins string) string {
		return fixtureItem(id, "", "    type: to\n    package: to92\n    pins: [\"1\", \"2\", \"3\"]\n", pins)
	}
	three := func(n1, n2, n3, t3 string) string {
		return "  pins:\n" + pinLine("1", n1, "signal", "") + pinLine("2", n2, "signal", "") + pinLine("3", n3, t3, "")
	}
	page := strings.Replace(to92Item("to92", ""), "  pins:\n", "", 1)
	page += "  variants:\n" +
		"    - id: bc547\n      name: {en: \"BC547\", de: \"BC547\"}\n      pins:\n" + indent(three("C", "B", "E", "signal")[len("  pins:\n"):], "    ") +
		"    - id: q2n2222\n      name: {en: \"2N2222\", de: \"2N2222\"}\n      pins:\n" + indent(three("E", "B", "C", "signal")[len("  pins:\n"):], "    ")
	load := func(items ...string) *Catalog {
		return loadPinouts(t, strings.Join(items, "\n"))
	}

	if got := packagePageMismatches(load(page)); len(got) != 0 {
		t.Errorf("no standalone items must pass, got %v", got)
	}
	if got := packagePageMismatches(load(page, to92Item("bc547", three("C", "B", "E", "signal")))); len(got) != 0 {
		t.Errorf("equal pins must pass, got %v", got)
	}
	// The name of the item is not compared: to92Item uses the same name everywhere, the pins decide.
	got := packagePageMismatches(load(page, to92Item("bc547", three("C", "E", "B", "signal"))))
	if len(got) != 2 || !strings.Contains(got[0], `"to92"`) || !strings.Contains(got[0], `"bc547"`) || !strings.Contains(got[0], "pin 2") {
		t.Errorf("a swapped pin must be reported with both items and the pin, got %v", got)
	}
	// The alias q2n2222 -> pn2222a, and a differing pin type.
	got = packagePageMismatches(load(page, to92Item("pn2222a", three("E", "B", "C", "power"))))
	if len(got) != 1 || !strings.Contains(got[0], `"pn2222a"`) || !strings.Contains(got[0], "pin 3") || !strings.Contains(got[0], "signal") || !strings.Contains(got[0], "power") {
		t.Errorf("an alias with a different pin type must be reported, got %v", got)
	}
	// Another package is skipped.
	other := strings.Replace(to92Item("bc547", three("C", "E", "B", "signal")), "package: to92", "package: to126", 1)
	if got := packagePageMismatches(load(page, other)); len(got) != 0 {
		t.Errorf("a counterpart in another package must be skipped, got %v", got)
	}
}
