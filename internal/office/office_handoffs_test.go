package office

import (
	"bytes"
	"strings"
	"testing"

	"github.com/xuri/excelize/v2"
)

func TestWorkbookToolNumbersAndUsedRange(t *testing.T) {
	const input = `{"sheets":[{"name":"Sample","rows":[[{"value":"Code"},{"value":"People"}],[{"value":"0017"},{"value":68552653}],[{"value":"-12"},{"value":83287273}],[],[{},{"formula":"=SUM(B2:B3)"}]]}]}`
	book, err := MarshalWorkbook(input)
	if err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 2; i++ {
		data, err := EncodeWorkbook(book)
		if err != nil {
			t.Fatal(err)
		}
		if err := CheckLegacyWorkbookRewrite("sample.xlsx", data); err == nil {
			t.Fatal("untyped overwrite of a numeric workbook was allowed")
		}
		if err := CheckWorkbookCellEdit("sample.xlsx", data); err != nil {
			t.Fatalf("numeric cell edit: %v", err)
		}
		file, err := excelize.OpenReader(bytes.NewReader(data))
		if err != nil {
			t.Fatal(err)
		}
		if bounds, err := file.GetSheetDimension("Sample"); err != nil || bounds != "A1:B5" {
			t.Errorf("used range = %q, %v", bounds, err)
		}
		if code, err := file.GetCellValue("Sample", "A2"); err != nil || code != "0017" {
			t.Errorf("code = %q, %v", code, err)
		}
		if typ, _ := file.GetCellType("Sample", "A3"); typ != excelize.CellTypeSharedString {
			t.Errorf("numeric-looking text coerced: %v", typ)
		}
		if typ, _ := file.GetCellType("Sample", "B2"); typ != excelize.CellTypeNumber && typ != excelize.CellTypeUnset {
			t.Errorf("number stored as text: %v", typ)
		}
		if sum, err := file.CalcCellValue("Sample", "B5"); err != nil || sum != "151839926" {
			t.Errorf("external SUM = %s, %v", sum, err)
		}
		file.Close()
		book, err = DecodeWorkbook("sample.xlsx", data)
		if err != nil {
			t.Fatal(err)
		}
	}
	if _, err := MarshalWorkbook(Workbook{}); err != nil {
		t.Errorf("empty native workbook: %v", err)
	}
	for _, bad := range []string{"null", "[]", `{"sheets":[{"rows":[[{"value":true}]]}]}`, `"{\"sheets\":[]}"`} {
		if _, err := MarshalWorkbook(bad); err == nil {
			t.Errorf("accepted invalid workbook %q", bad)
		}
	}
}

func TestWorkbookCellEditRejectsLossyAndUnsupportedValues(t *testing.T) {
	for _, raw := range []string{`<c r="A1"><v>9007199254740993</v></c>`, `<c r="A1" t="b"><v>1</v></c>`, `<c r="A1" t="e"><v>#N/A</v></c>`} {
		data, err := EncodeWorkbook(Workbook{})
		if err != nil {
			t.Fatal(err)
		}
		parts, err := readOfficeParts(data, "xl/workbook.xml")
		if err != nil {
			t.Fatal(err)
		}
		parts[sheetPartByName(parts, "Sheet1")] = []byte(`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1">` + raw + `</row></sheetData></worksheet>`)
		data, err = writeOfficeParts(parts)
		if err != nil {
			t.Fatal(err)
		}
		if err := CheckWorkbookCellEdit("sample.xlsx", data); err == nil {
			t.Fatalf("lossy numeric or unsupported cell accepted: %s", raw)
		}
	}
}

func TestDOCXIncludesHTMLTablesAndSources(t *testing.T) {
	const html = `<div><h1>Orbits</h1><span>Reference</span><table><caption>Periods</caption><thead><tr><th>Planet</th><th>Years</th></tr></thead><tbody><tr><td>Jupiter</td><td>12</td></tr><tr><td>Saturn</td><td>29.4</td></tr></tbody></table><p><a href="https://science.nasa.gov/saturn/facts/">Source</a> <a href="file:///not-an-external-link">local</a><a href="https://invalid@example.org/">private</a></p></div>`
	data, err := EncodeDOCX(Document{HTML: html})
	if err != nil {
		t.Fatal(err)
	}
	xml := readDocxPart(t, data, "word/document.xml")
	if strings.Count(xml, "<w:tbl>") != 1 || strings.Count(xml, "<w:tr>") != 3 || strings.Count(xml, "<w:tc>") != 6 {
		t.Errorf("table missing in %s", xml)
	}
	rels := readDocxPart(t, data, "word/_rels/document.xml.rels")
	if strings.Count(xml, "<w:hyperlink ") != 1 || !strings.Contains(rels, `Target="https://science.nasa.gov/saturn/facts/"`) || strings.Contains(rels, "file:") || strings.Contains(rels, "example.org") {
		t.Fatalf("unsafe or missing source link: %s", rels)
	}
	doc, err := DecodeDOCX(data)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Count(doc.HTML, "<table>") != 1 || strings.Count(doc.HTML, "<tr>") != 3 || strings.Count(doc.HTML, "<td>") != 6 ||
		!strings.Contains(doc.HTML, `<a href="https://science.nasa.gov/saturn/facts/">`) {
		t.Errorf("table or hyperlink lost in HTML projection: %s", doc.HTML)
	}
	for _, want := range []string{"Orbits", "Reference", "Periods", "Jupiter", "12", "Saturn", "29.4", "https://science.nasa.gov/saturn/facts/"} {
		if !strings.Contains(doc.Text, want) {
			t.Errorf("readback missing %s: %q", want, doc.Text)
		}
	}
	if err := CheckLegacyDocumentRewrite("sample.docx", data); err == nil {
		t.Error("legacy rewrite would flatten a table")
	}
}

func TestDOCXReadOnlySafeHyperlinks(t *testing.T) {
	data, err := EncodeDOCX(Document{HTML: `<p><a href="https://example.org/a?x=3&amp;y=4">Reference</a></p>`})
	if err != nil {
		t.Fatal(err)
	}
	doc, err := DecodeDOCX(data)
	if err != nil || !strings.Contains(doc.HTML, `href="https://example.org/a?x=3&amp;y=4"`) {
		t.Fatalf("escaped URL missing: %s, %v", doc.HTML, err)
	}
	if err := CheckLegacyDocumentRewrite("source.docx", data); err == nil {
		t.Error("legacy write could lose the link")
	}
	parts, err := ReadDOCXParts(data)
	if err != nil {
		t.Fatal(err)
	}
	const rels = "word/_rels/document.xml.rels"
	original := string(parts[rels])
	for _, change := range [][2]string{
		{"https://example.org", "file:///local"},
		{"https://example.org", "https://user@example.org"},
		{"https://example.org", "javascript:alert"},
		{"/relationships/hyperlink", "/relationships/image"},
		{`TargetMode="External"`, `TargetMode="Internal"`},
	} {
		parts[rels] = []byte(strings.Replace(original, change[0], change[1], 1))
		modified, err := writeOfficeParts(parts)
		if err != nil {
			t.Fatal(err)
		}
		got, err := DecodeDOCX(modified)
		if err != nil || strings.Contains(got.HTML, "href=") || !strings.Contains(got.Text, "Reference") {
			t.Errorf("unexpected projection %s: %v", got.HTML, err)
		}
	}
}

func TestWorkbookNumericReportPrintWidth(t *testing.T) {
	for _, tc := range []struct {
		name      string
		label     string
		reference string
		rows      int
		wantWidth float64
	}{
		{"population", "Population", "Census", 6, 18},
		{"periods", "Ratio in Earth days", "https://example.org/reference/data/", 5, 38},
		{"large", "Reading", "Station", 500, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			rows := make([][]Cell, tc.rows)
			rows[0] = []Cell{{Value: tc.label}, {Value: "Value"}, {Value: "Reference"}, {Value: "Code"}}
			rows[tc.rows-1] = []Cell{{Value: "Total"}, {Value: "276356576", Numeric: true}, {Value: tc.reference}, {Value: "0017"}}
			data, err := EncodeWorkbook(Workbook{Sheets: []Sheet{{Name: "Report", Rows: rows}}})
			if err != nil {
				t.Fatal(err)
			}
			f, err := excelize.OpenReader(bytes.NewReader(data))
			if err != nil {
				t.Fatal(err)
			}
			defer f.Close()
			opts, err := f.GetSheetProps("Report")
			if err != nil {
				t.Fatal(err)
			}
			if tc.wantWidth > 0 && (opts.DefaultColWidth == nil || *opts.DefaultColWidth != tc.wantWidth || opts.FitToPage == nil || !*opts.FitToPage) {
				t.Errorf("short report does not fit its labels: %+v", opts)
			}
			if tc.wantWidth == 0 && opts.FitToPage != nil && *opts.FitToPage {
				t.Error("long report forced onto one page")
			}
			if err := CheckWorkbookCellEdit("report.xlsx", data); err != nil {
				t.Fatalf("generated report is no longer editable: %v", err)
			}
		})
	}
}
