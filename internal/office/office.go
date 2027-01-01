package office

import (
	"archive/zip"
	"bytes"
	"encoding/csv"
	"encoding/json"
	"encoding/xml"
	"fmt"
	stdhtml "html"
	"io"
	"math"
	"net/url"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/xuri/excelize/v2"
	xhtml "golang.org/x/net/html"
)

// Document is AuraGo's minimal agent-friendly word-processing model.
type Document struct {
	Path  string `json:"path,omitempty"`
	Title string `json:"title,omitempty"`
	Text  string `json:"text"`
	HTML  string `json:"html,omitempty"`
	Delta Delta  `json:"delta"`
}

// Delta is the subset of Quill's Delta format AuraGo needs for v1.
type Delta struct {
	Ops []DeltaOp `json:"ops"`
}

type DeltaOp struct {
	Insert     string                 `json:"insert"`
	Attributes map[string]interface{} `json:"attributes,omitempty"`
}

// Workbook is AuraGo's minimal agent-friendly spreadsheet model.
type Workbook struct {
	Path   string  `json:"path,omitempty"`
	Sheets []Sheet `json:"sheets"`
}

type Sheet struct {
	Name string   `json:"name"`
	Rows [][]Cell `json:"rows"`
}

type Cell struct {
	Value   string      `json:"value,omitempty"`
	Numeric bool        `json:"numeric,omitempty"`
	Formula string      `json:"formula,omitempty"`
	Format  *CellFormat `json:"format,omitempty"`
}

// UnmarshalJSON preserves explicit numeric values while keeping codes, dates
// and zero-padded identifiers supplied as strings verbatim.
func (c *Cell) UnmarshalJSON(data []byte) error {
	type plain Cell
	var next plain
	var raw struct {
		*plain
		Value json.RawMessage `json:"value"`
	}
	raw.plain = &next
	if err := json.Unmarshal(data, &raw); err != nil {
		return err
	}
	if len(raw.Value) > 0 && string(raw.Value) != "null" {
		if raw.Value[0] == '"' {
			if err := json.Unmarshal(raw.Value, &next.Value); err != nil {
				return err
			}
		} else {
			var number json.Number
			if err := json.Unmarshal(raw.Value, &number); err != nil {
				return fmt.Errorf("cell value must be text or a number: %w", err)
			}
			next.Value, next.Numeric = number.String(), true
		}
	}
	*c = Cell(next)
	return nil
}

type CellFormat struct {
	Bold      bool         `json:"bold,omitempty"`
	Italic    bool         `json:"italic,omitempty"`
	Underline bool         `json:"underline,omitempty"`
	FontColor string       `json:"fontColor,omitempty"`
	FillColor string       `json:"fillColor,omitempty"`
	HAlign    string       `json:"hAlign,omitempty"`
	VAlign    string       `json:"vAlign,omitempty"`
	NumFormat string       `json:"numFormat,omitempty"`
	Borders   *CellBorders `json:"borders,omitempty"`
}

type CellBorders struct {
	Top    *BorderStyle `json:"top,omitempty"`
	Bottom *BorderStyle `json:"bottom,omitempty"`
	Left   *BorderStyle `json:"left,omitempty"`
	Right  *BorderStyle `json:"right,omitempty"`
}

type BorderStyle struct {
	Style string `json:"style"`
	Color string `json:"color"`
}

func DecodeDocument(name string, data []byte) (Document, error) {
	switch strings.ToLower(filepath.Ext(name)) {
	case ".docx":
		return DecodeDOCX(data)
	case ".html", ".htm":
		text := htmlToText(string(data))
		return documentFromText(strings.TrimSuffix(filepath.Base(name), filepath.Ext(name)), text, string(data)), nil
	case ".md", ".txt", "":
		text := string(data)
		return documentFromText(strings.TrimSuffix(filepath.Base(name), filepath.Ext(name)), text, ""), nil
	default:
		return Document{}, fmt.Errorf("unsupported document type %q", filepath.Ext(name))
	}
}

func EncodeDocument(name string, doc Document) ([]byte, string, error) {
	ext := strings.ToLower(filepath.Ext(name))
	if ext == "" {
		ext = ".docx"
	}
	switch ext {
	case ".docx":
		data, err := EncodeDOCX(doc)
		return data, "application/vnd.openxmlformats-officedocument.wordprocessingml.document", err
	case ".html", ".htm":
		htmlText := doc.HTML
		if strings.TrimSpace(htmlText) == "" {
			htmlText = textToHTML(doc.Text)
		}
		return []byte(htmlText), "text/html; charset=utf-8", nil
	case ".md":
		return []byte(doc.Text), "text/markdown; charset=utf-8", nil
	case ".txt":
		return []byte(doc.Text), "text/plain; charset=utf-8", nil
	default:
		return nil, "", fmt.Errorf("unsupported document type %q", ext)
	}
}

func DecodeDOCX(data []byte) (Document, error) {
	parts, err := readOfficeParts(data, "word/document.xml")
	if err != nil {
		return Document{}, fmt.Errorf("open docx: %w", err)
	}
	var documentXML []byte
	var title string
	for name, content := range parts {
		switch name {
		case "word/document.xml":
			documentXML = content
		case "docProps/core.xml":
			title = parseCoreTitle(content)
		}
	}
	if len(documentXML) == 0 {
		return Document{}, fmt.Errorf("docx is missing word/document.xml")
	}
	text, htmlText, err := parseWordDocument(documentXML, docxSourceLinks(parts["word/_rels/document.xml.rels"]))
	if err != nil {
		return Document{}, err
	}
	return documentFromText(title, text, htmlText), nil
}

func EncodeDOCX(doc Document) ([]byte, error) {
	buf := &bytes.Buffer{}
	zw := zip.NewWriter(buf)
	now := time.Now().UTC().Format(time.RFC3339)
	document, links := documentXML(doc)
	files := map[string]string{
		"[Content_Types].xml": contentTypesXML,
		"_rels/.rels":         packageRelsXML,
		"docProps/core.xml":   coreXML(doc.Title, now),
		"word/document.xml":   document,
		"word/styles.xml":     stylesXML,
	}
	order := []string{"[Content_Types].xml", "_rels/.rels", "docProps/core.xml", "word/document.xml", "word/styles.xml"}
	if links != "" {
		files["word/_rels/document.xml.rels"] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` + links + `</Relationships>`
		order = append(order, "word/_rels/document.xml.rels")
	}
	for _, name := range order {
		w, err := zw.Create(name)
		if err != nil {
			_ = zw.Close()
			return nil, fmt.Errorf("create docx part %s: %w", name, err)
		}
		if _, err := io.WriteString(w, files[name]); err != nil {
			_ = zw.Close()
			return nil, fmt.Errorf("write docx part %s: %w", name, err)
		}
	}
	if err := zw.Close(); err != nil {
		return nil, fmt.Errorf("close docx: %w", err)
	}
	return buf.Bytes(), nil
}

func DecodeWorkbook(name string, data []byte) (Workbook, error) {
	switch strings.ToLower(filepath.Ext(name)) {
	case ".xlsx", ".xlsm", ".xltx", ".xltm", "":
		return decodeXLSX(data)
	case ".csv":
		return decodeCSV(data)
	default:
		return Workbook{}, fmt.Errorf("unsupported workbook type %q", filepath.Ext(name))
	}
}

func EncodeWorkbook(workbook Workbook) ([]byte, error) {
	if len(workbook.Sheets) == 0 {
		workbook.Sheets = []Sheet{{Name: "Sheet1"}}
	}
	f := excelize.NewFile()
	defer f.Close()
	for i, sheet := range workbook.Sheets {
		name := cleanSheetName(sheet.Name, i)
		if i == 0 {
			if err := f.SetSheetName("Sheet1", name); err != nil {
				return nil, fmt.Errorf("rename sheet: %w", err)
			}
		} else if _, err := f.NewSheet(name); err != nil {
			return nil, fmt.Errorf("create sheet %q: %w", name, err)
		}
		var maxColumn, lastRow int
		reportWidth := 18
		hasNumbers := false
		for r, row := range sheet.Rows {
			if len(row) != 0 {
				maxColumn, lastRow = max(maxColumn, len(row)), r+1
			}
			for c, cell := range row {
				hasNumbers = hasNumbers || cell.Numeric || cell.Formula != ""
				if reportWidth < 40 {
					reportWidth = max(reportWidth, min(40, utf8.RuneCountInString(cell.Value)+3))
				}
				addr, err := excelize.CoordinatesToCellName(c+1, r+1)
				if err != nil {
					return nil, fmt.Errorf("cell address: %w", err)
				}
				if strings.TrimSpace(cell.Formula) != "" {
					formula := strings.TrimPrefix(strings.TrimSpace(cell.Formula), "=")
					if _, err := EvaluateFormulaForSheet(sheet, formula); err != nil {
						return nil, fmt.Errorf("invalid formula %s!%s: %w", name, addr, err)
					}
					formula = normalizeFormulaForXLSX(formula)
					if err := f.SetCellFormula(name, addr, formula); err != nil {
						return nil, fmt.Errorf("set formula %s!%s: %w", name, addr, err)
					}
				} else if cell.Numeric {
					value, err := strconv.ParseFloat(cell.Value, 64)
					if err != nil || math.IsInf(value, 0) || math.IsNaN(value) {
						return nil, fmt.Errorf("invalid number at %s!%s", name, addr)
					}
					if err := f.SetCellFloat(name, addr, value, -1, 64); err != nil {
						return nil, fmt.Errorf("set number %s!%s: %w", name, addr, err)
					}
				} else if err := f.SetCellStr(name, addr, cell.Value); err != nil {
					return nil, fmt.Errorf("set value %s!%s: %w", name, addr, err)
				}
				if cell.Format != nil && !cellFormatIsEmpty(cell.Format) {
					style := excelizeStyleFromCellFormat(cell.Format)
					if style != nil {
						styleID, err := f.NewStyle(style)
						if err != nil {
							return nil, fmt.Errorf("create style %s!%s: %w", name, addr, err)
						}
						if err := f.SetCellStyle(name, addr, addr, styleID); err != nil {
							return nil, fmt.Errorf("set style %s!%s: %w", name, addr, err)
						}
					}
				}
			}
		}
		// Scope one-page printing to short numeric reports. A sheet default
		// keeps typed edits available without accepting custom column geometry.
		if hasNumbers && lastRow <= 40 && reportWidth*maxColumn <= 160 {
			if err := f.SetSheetProps(name, &excelize.SheetPropsOptions{
				DefaultColWidth: ptr(float64(reportWidth)), FitToPage: ptr(true),
			}); err != nil {
				return nil, fmt.Errorf("set report layout for %s: %w", name, err)
			}
		}
		if maxColumn > 0 {
			last, err := excelize.CoordinatesToCellName(maxColumn, lastRow)
			if err != nil {
				return nil, fmt.Errorf("sheet extent: %w", err)
			}
			if err := f.SetSheetDimension(name, "A1:"+last); err != nil {
				return nil, fmt.Errorf("set used range for %s: %w", name, err)
			}
		}
	}
	buffer, err := f.WriteToBuffer()
	if err != nil {
		return nil, fmt.Errorf("write workbook: %w", err)
	}
	return buffer.Bytes(), nil
}

func EncodeCSV(workbook Workbook, sheetName string) ([]byte, error) {
	if len(workbook.Sheets) == 0 {
		return []byte{}, nil
	}
	sheet := workbook.Sheets[0]
	if strings.TrimSpace(sheetName) != "" {
		for _, candidate := range workbook.Sheets {
			if strings.EqualFold(candidate.Name, sheetName) {
				sheet = candidate
				break
			}
		}
	}
	buf := &bytes.Buffer{}
	writer := csv.NewWriter(buf)
	sheetLabel := defaultSheetName(sheet.Name, 0)
	for r, row := range sheet.Rows {
		record := make([]string, len(row))
		for i, cell := range row {
			addr, err := excelize.CoordinatesToCellName(i+1, r+1)
			if err != nil {
				return nil, fmt.Errorf("cell address: %w", err)
			}
			if cell.Formula != "" {
				formula := strings.TrimPrefix(strings.TrimSpace(cell.Formula), "=")
				if _, err := EvaluateFormulaForSheet(sheet, formula); err != nil {
					return nil, fmt.Errorf("invalid formula %s!%s: %w", sheetLabel, addr, err)
				}
				record[i] = neutralizeCSVFormulaCell("=" + formula)
			} else {
				record[i] = neutralizeCSVFormulaCell(cell.Value)
			}
		}
		if err := writer.Write(record); err != nil {
			return nil, fmt.Errorf("write csv row: %w", err)
		}
	}
	writer.Flush()
	if err := writer.Error(); err != nil {
		return nil, fmt.Errorf("flush csv: %w", err)
	}
	return buf.Bytes(), nil
}

func normalizeFormulaForXLSX(formula string) string {
	var b strings.Builder
	changed := false
	for i := 0; i < len(formula); {
		if isFormulaLetter(formula[i]) {
			start := i
			for i < len(formula) && isFormulaLetter(formula[i]) {
				i++
			}
			name := formula[start:i]
			next := i
			for next < len(formula) && isFormulaWhitespace(formula[next]) {
				next++
			}
			if strings.EqualFold(name, "AVG") && next < len(formula) && formula[next] == '(' {
				b.WriteString("AVERAGE")
				changed = true
			} else {
				b.WriteString(name)
			}
			continue
		}
		b.WriteByte(formula[i])
		i++
	}
	if !changed {
		return formula
	}
	return b.String()
}

func isFormulaWhitespace(ch byte) bool {
	return ch == ' ' || ch == '\t' || ch == '\r' || ch == '\n'
}

func neutralizeCSVFormulaCell(value string) string {
	trimmed := strings.TrimLeft(value, " \t\r\n")
	if trimmed == "" {
		return value
	}
	switch trimmed[0] {
	case '=', '+', '-', '@':
		return "'" + value
	default:
		return value
	}
}

func SetCell(workbook *Workbook, sheetName, ref string, cell Cell) error {
	if workbook == nil {
		return fmt.Errorf("workbook is required")
	}
	if len(workbook.Sheets) == 0 {
		workbook.Sheets = []Sheet{{Name: defaultSheetName(sheetName, 0)}}
	}
	sheetIndex := 0
	if strings.TrimSpace(sheetName) != "" {
		sheetIndex = -1
		for i := range workbook.Sheets {
			if strings.EqualFold(workbook.Sheets[i].Name, sheetName) {
				sheetIndex = i
				break
			}
		}
		if sheetIndex < 0 {
			workbook.Sheets = append(workbook.Sheets, Sheet{Name: sheetName})
			sheetIndex = len(workbook.Sheets) - 1
		}
	}
	col, row, err := excelize.CellNameToCoordinates(strings.ToUpper(strings.TrimSpace(ref)))
	if err != nil {
		return fmt.Errorf("invalid cell reference %q: %w", ref, err)
	}
	sheet := &workbook.Sheets[sheetIndex]
	for len(sheet.Rows) < row {
		sheet.Rows = append(sheet.Rows, []Cell{})
	}
	for len(sheet.Rows[row-1]) < col {
		sheet.Rows[row-1] = append(sheet.Rows[row-1], Cell{})
	}
	sheet.Rows[row-1][col-1] = cell
	return nil
}

func SetRange(workbook *Workbook, sheetName, startRef string, rows [][]Cell) error {
	if strings.TrimSpace(startRef) == "" {
		return fmt.Errorf("start_cell is required")
	}
	startCol, startRow, err := excelize.CellNameToCoordinates(strings.ToUpper(strings.TrimSpace(startRef)))
	if err != nil {
		return fmt.Errorf("invalid start cell %q: %w", startRef, err)
	}
	for r, row := range rows {
		for c, cell := range row {
			ref, err := excelize.CoordinatesToCellName(startCol+c, startRow+r)
			if err != nil {
				return fmt.Errorf("cell address: %w", err)
			}
			if err := SetCell(workbook, sheetName, ref, cell); err != nil {
				return err
			}
		}
	}
	return nil
}

func documentFromText(title, text, htmlText string) Document {
	if strings.TrimSpace(title) == "" {
		title = "Document"
	}
	return Document{
		Title: title,
		Text:  text,
		HTML:  htmlText,
		Delta: textToDelta(text),
	}
}

func textToDelta(text string) Delta {
	if text == "" {
		return Delta{Ops: []DeltaOp{{Insert: "\n"}}}
	}
	return Delta{Ops: []DeltaOp{{Insert: text + trailingNewline(text)}}}
}

func trailingNewline(text string) string {
	if strings.HasSuffix(text, "\n") {
		return ""
	}
	return "\n"
}

func decodeXLSX(data []byte) (Workbook, error) {
	_, f, err := openValidatedXLSX(data)
	if err != nil {
		return Workbook{}, err
	}
	defer f.Close()
	var workbook Workbook
	for _, name := range f.GetSheetList() {
		rows, err := f.GetRows(name, excelize.Options{RawCellValue: true})
		if err != nil {
			return Workbook{}, fmt.Errorf("read sheet %q: %w", name, err)
		}
		if len(rows) > 100000 {
			return Workbook{}, fmt.Errorf("workbook row limit exceeded")
		}
		cells := 0
		for _, row := range rows {
			cells += len(row)
			if cells > 1000000 || len(row) > 16384 {
				return Workbook{}, fmt.Errorf("workbook cell limit exceeded")
			}
		}
		sheet := Sheet{Name: name, Rows: make([][]Cell, len(rows))}
		for r, row := range rows {
			sheet.Rows[r] = make([]Cell, len(row))
			for c, value := range row {
				addr, _ := excelize.CoordinatesToCellName(c+1, r+1)
				formula, _ := f.GetCellFormula(name, addr)
				cell := Cell{Value: value, Formula: formula}
				if value != "" && formula == "" {
					typ, err := f.GetCellType(name, addr)
					cell.Numeric = err == nil && (typ == excelize.CellTypeNumber || typ == excelize.CellTypeUnset)
				}
				if styleID, err := f.GetCellStyle(name, addr); err == nil && styleID > 0 {
					if style, err := f.GetStyle(styleID); err == nil {
						cell.Format = cellFormatFromExcelizeStyle(style)
					}
				}
				sheet.Rows[r][c] = cell
			}
		}
		workbook.Sheets = append(workbook.Sheets, sheet)
	}
	if len(workbook.Sheets) == 0 {
		workbook.Sheets = []Sheet{{Name: "Sheet1"}}
	}
	return workbook, nil
}

var (
	builtInNumFormatByID = map[int]string{
		0:  "general",
		1:  "0",
		2:  "0.00",
		3:  "#,##0",
		4:  "#,##0.00",
		9:  "0%",
		10: "0.00%",
		11: "0.00E+00",
		12: "# ?/?",
		13: "# ??/??",
		14: "mm-dd-yy",
		15: "d-mmm-yy",
		16: "d-mmm",
		17: "mmm-yy",
		18: "h:mm AM/PM",
		19: "h:mm:ss AM/PM",
		20: "hh:mm",
		21: "hh:mm:ss",
		22: "m/d/yy hh:mm",
		37: "#,##0 ;(#,##0)",
		38: "#,##0 ;[red](#,##0)",
		39: "#,##0.00 ;(#,##0.00)",
		40: "#,##0.00 ;[red](#,##0.00)",
		41: "_(* #,##0_);_(* \\(#,##0\\);_(* \"-\"_);_(@_)",
		42: "_(\"$\"* #,##0_);_(\"$\"* \\(#,##0\\);_(\"$\"* \"-\"_);_(@_)",
		43: "_(* #,##0.00_);_(* \\(#,##0.00\\);_(* \"-\"??_);_(@_)",
		44: "_(\"$\"* #,##0.00_);_(\"$\"* \\(#,##0.00\\);_(\"$\"* \"-\"??_);_(@_)",
		45: "mm:ss",
		46: "[h]:mm:ss",
		47: "mm:ss.0",
		48: "##0.0E+0",
		49: "@",
	}
	builtInNumFormatByCode map[string]int

	borderStyleNameByID = map[int]string{
		1:  "thin",
		2:  "medium",
		3:  "dashed",
		4:  "dotted",
		5:  "thick",
		6:  "double",
		7:  "hair",
		8:  "mediumDashed",
		9:  "dashDot",
		10: "mediumDashDot",
		11: "dashDotDot",
		12: "mediumDashDotDot",
		13: "slantDashDot",
	}
	borderStyleIDByName map[string]int
)

func init() {
	builtInNumFormatByCode = make(map[string]int, len(builtInNumFormatByID))
	for id, code := range builtInNumFormatByID {
		builtInNumFormatByCode[strings.ToLower(code)] = id
	}

	borderStyleIDByName = make(map[string]int, len(borderStyleNameByID))
	for id, name := range borderStyleNameByID {
		borderStyleIDByName[strings.ToLower(name)] = id
	}
}

func cellFormatFromExcelizeStyle(style *excelize.Style) *CellFormat {
	if style == nil {
		return nil
	}
	format := &CellFormat{}
	hasFormat := false

	if style.Font != nil {
		if style.Font.Bold {
			format.Bold = true
			hasFormat = true
		}
		if style.Font.Italic {
			format.Italic = true
			hasFormat = true
		}
		if style.Font.Underline != "" && !strings.EqualFold(style.Font.Underline, "none") {
			format.Underline = true
			hasFormat = true
		}
		if style.Font.Color != "" {
			format.FontColor = style.Font.Color
			hasFormat = true
		}
	}

	if style.Fill.Type == "pattern" && len(style.Fill.Color) > 0 {
		format.FillColor = style.Fill.Color[0]
		hasFormat = true
	}

	if style.Alignment != nil {
		if style.Alignment.Horizontal != "" {
			format.HAlign = style.Alignment.Horizontal
			hasFormat = true
		}
		if style.Alignment.Vertical != "" {
			format.VAlign = style.Alignment.Vertical
			hasFormat = true
		}
	}

	if style.CustomNumFmt != nil && *style.CustomNumFmt != "" {
		format.NumFormat = *style.CustomNumFmt
		hasFormat = true
	} else if style.NumFmt != 0 {
		if code, ok := builtInNumFormatByID[style.NumFmt]; ok {
			format.NumFormat = code
			hasFormat = true
		}
	}

	borders := cellBordersFromExcelizeBorder(style.Border)
	if borders != nil {
		format.Borders = borders
		hasFormat = true
	}

	if !hasFormat {
		return nil
	}
	return format
}

func cellBordersFromExcelizeBorder(borders []excelize.Border) *CellBorders {
	cellBorders := &CellBorders{}
	hasBorder := false
	for _, b := range borders {
		if b.Style == 0 && b.Color == "" {
			continue
		}
		style := ""
		if b.Style != 0 {
			style = borderStyleNameByID[b.Style]
			if style == "" {
				style = "thin"
			}
		}
		border := &BorderStyle{Style: style, Color: b.Color}
		switch b.Type {
		case "top":
			cellBorders.Top = border
			hasBorder = true
		case "bottom":
			cellBorders.Bottom = border
			hasBorder = true
		case "left":
			cellBorders.Left = border
			hasBorder = true
		case "right":
			cellBorders.Right = border
			hasBorder = true
		}
	}
	if !hasBorder {
		return nil
	}
	return cellBorders
}

func cellFormatIsEmpty(format *CellFormat) bool {
	if format == nil {
		return true
	}
	return !format.Bold && !format.Italic && !format.Underline &&
		format.FontColor == "" && format.FillColor == "" &&
		format.HAlign == "" && format.VAlign == "" &&
		format.NumFormat == "" && cellBordersIsEmpty(format.Borders)
}

func cellBordersIsEmpty(borders *CellBorders) bool {
	if borders == nil {
		return true
	}
	return borders.Top == nil && borders.Bottom == nil && borders.Left == nil && borders.Right == nil
}

func excelizeStyleFromCellFormat(format *CellFormat) *excelize.Style {
	if format == nil || cellFormatIsEmpty(format) {
		return nil
	}
	style := &excelize.Style{}

	if format.Bold || format.Italic || format.Underline || format.FontColor != "" {
		style.Font = &excelize.Font{
			Bold:   format.Bold,
			Italic: format.Italic,
			Color:  stripHexPrefix(format.FontColor),
		}
		if format.Underline {
			style.Font.Underline = "single"
		}
	}

	if format.FillColor != "" {
		style.Fill = excelize.Fill{
			Type:    "pattern",
			Pattern: 1,
			Color:   []string{stripHexPrefix(format.FillColor)},
		}
	}

	if format.HAlign != "" || format.VAlign != "" {
		style.Alignment = &excelize.Alignment{
			Horizontal: format.HAlign,
			Vertical:   format.VAlign,
		}
	}

	if format.NumFormat != "" {
		code := strings.ToLower(format.NumFormat)
		if code == "general" {
			// Default number format; no need to apply it explicitly.
		} else if id, ok := builtInNumFormatByCode[code]; ok {
			style.NumFmt = id
		} else {
			custom := format.NumFormat
			style.CustomNumFmt = &custom
		}
	}

	style.Border = excelizeBordersFromCellBorders(format.Borders)

	return style
}

func excelizeBordersFromCellBorders(borders *CellBorders) []excelize.Border {
	if borders == nil {
		return nil
	}
	var result []excelize.Border
	addBorder := func(borderType string, border *BorderStyle) {
		if border == nil {
			return
		}
		style := 0
		if border.Style != "" {
			id, ok := borderStyleIDByName[strings.ToLower(border.Style)]
			if ok {
				style = id
			}
		}
		if style == 0 && border.Color == "" {
			return
		}
		result = append(result, excelize.Border{
			Type:  borderType,
			Color: stripHexPrefix(border.Color),
			Style: style,
		})
	}
	addBorder("top", borders.Top)
	addBorder("bottom", borders.Bottom)
	addBorder("left", borders.Left)
	addBorder("right", borders.Right)
	return result
}

func stripHexPrefix(color string) string {
	return strings.TrimPrefix(strings.TrimSpace(color), "#")
}

func decodeCSV(data []byte) (Workbook, error) {
	reader := csv.NewReader(bytes.NewReader(data))
	records, err := reader.ReadAll()
	if err != nil {
		return Workbook{}, fmt.Errorf("read csv: %w", err)
	}
	rows := make([][]Cell, len(records))
	for r, record := range records {
		rows[r] = make([]Cell, len(record))
		for c, value := range record {
			if strings.HasPrefix(value, "=") {
				rows[r][c] = Cell{Formula: strings.TrimPrefix(value, "=")}
			} else {
				rows[r][c] = Cell{Value: value}
			}
		}
	}
	return Workbook{Sheets: []Sheet{{Name: "Sheet1", Rows: rows}}}, nil
}

func cleanSheetName(name string, index int) string {
	name = strings.TrimSpace(name)
	if name == "" {
		name = defaultSheetName("", index)
	}
	replacer := strings.NewReplacer("[", " ", "]", " ", ":", " ", "*", " ", "?", " ", "/", " ", "\\", " ")
	name = strings.TrimSpace(replacer.Replace(name))
	if name == "" {
		name = defaultSheetName("", index)
	}
	if len([]rune(name)) > 31 {
		runes := []rune(name)
		name = string(runes[:31])
	}
	return name
}

func defaultSheetName(name string, index int) string {
	if strings.TrimSpace(name) != "" {
		return cleanSheetName(name, index)
	}
	if index == 0 {
		return "Sheet1"
	}
	return "Sheet" + strconv.Itoa(index+1)
}

func readZipFile(file *zip.File) ([]byte, error) {
	rc, err := file.Open()
	if err != nil {
		return nil, fmt.Errorf("open zip part %s: %w", file.Name, err)
	}
	defer rc.Close()
	data, err := io.ReadAll(rc)
	if err != nil {
		return nil, fmt.Errorf("read zip part %s: %w", file.Name, err)
	}
	return data, nil
}

func parseCoreTitle(data []byte) string {
	decoder := xml.NewDecoder(bytes.NewReader(data))
	var inTitle bool
	for {
		tok, err := decoder.Token()
		if err != nil {
			return ""
		}
		switch token := tok.(type) {
		case xml.StartElement:
			inTitle = token.Name.Local == "title"
		case xml.CharData:
			if inTitle {
				return strings.TrimSpace(string(token))
			}
		case xml.EndElement:
			if token.Name.Local == "title" {
				inTitle = false
			}
		}
	}
}

type docxRun struct {
	Text      string
	Link      string
	Bold      bool
	Italic    bool
	Underline bool
}

type docxParagraph struct {
	Style string
	Runs  []docxRun
	Rows  [][][]docxRun
}

func validDOCXSource(href string) bool {
	target, err := url.Parse(href)
	return err == nil && target.Hostname() != "" && target.User == nil && (target.Scheme == "https" || target.Scheme == "http")
}

func docxSourceLinks(data []byte) map[string]string {
	var rels struct {
		Items []struct {
			ID     string `xml:"Id,attr"`
			Type   string `xml:"Type,attr"`
			Mode   string `xml:"TargetMode,attr"`
			Target string `xml:"Target,attr"`
		} `xml:"Relationship"`
	}
	if len(data) == 0 || len(data) > 16<<20 || xml.Unmarshal(data, &rels) != nil {
		return nil
	}
	links := make(map[string]string)
	for _, r := range rels.Items {
		if r.ID != "" && r.Mode == "External" && r.Type == "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" && validDOCXSource(r.Target) {
			links[r.ID] = r.Target
		}
	}
	return links
}

func parseWordDocument(data []byte, links map[string]string) (string, string, error) {
	decoder := xml.NewDecoder(bytes.NewReader(data))
	var paragraphs []docxParagraph
	var current docxParagraph
	var run docxRun
	var inParagraph bool
	var inText bool
	var inRun bool
	var link string
	linkBudget := 16 << 20 // A single relationship can be referenced by many short runs.
	var body strings.Builder
	written := 0
	flush := func() {
		if written < len(paragraphs) {
			body.WriteString(docxParagraphsHTML(paragraphs[written:]))
			written = len(paragraphs)
		}
	}
	tableTags := map[string]string{"tbl": "table", "tr": "tr", "tc": "td"}
	for {
		tok, err := decoder.Token()
		if err == io.EOF {
			break
		}
		if err != nil {
			return "", "", fmt.Errorf("parse document.xml: %w", err)
		}
		switch token := tok.(type) {
		case xml.StartElement:
			switch token.Name.Local {
			case "tbl", "tr", "tc":
				flush()
				body.WriteString("<" + tableTags[token.Name.Local] + ">")
			case "hyperlink":
				link = links[attrValue(token, "id")]
			case "p":
				inParagraph = true
				current = docxParagraph{}
			case "pStyle":
				if inParagraph {
					current.Style = attrValue(token, "val")
				}
			case "r":
				inRun = true
				run = docxRun{}
			case "b":
				if inRun {
					run.Bold = true
				}
			case "i":
				if inRun {
					run.Italic = true
				}
			case "u":
				if inRun {
					run.Underline = true
				}
			case "t":
				inText = true
			case "tab":
				if inParagraph {
					run.Text += "\t"
				}
			case "br":
				if inParagraph {
					run.Text += "\n"
				}
			}
		case xml.CharData:
			if inParagraph && inText {
				run.Text += string(token)
			}
		case xml.EndElement:
			switch token.Name.Local {
			case "tbl", "tr", "tc":
				flush()
				body.WriteString("</" + tableTags[token.Name.Local] + ">")
			case "hyperlink":
				link = ""
			case "t":
				inText = false
			case "r":
				if run.Text != "" {
					if len(link) > linkBudget {
						return "", "", fmt.Errorf("expanded DOCX source links exceed limit")
					}
					linkBudget -= len(link)
					run.Link = link
					current.Runs = append(current.Runs, run)
				}
				run = docxRun{}
				inRun = false
			case "p":
				paragraphs = append(paragraphs, current)
				current = docxParagraph{}
				inParagraph = false
			}
		}
	}
	for len(paragraphs) > 0 && paragraphText(paragraphs[len(paragraphs)-1]) == "" {
		paragraphs = paragraphs[:len(paragraphs)-1]
	}
	textParts := make([]string, 0, len(paragraphs))
	for _, paragraph := range paragraphs {
		textParts = append(textParts, paragraphText(paragraph))
	}
	flush()
	return strings.Join(textParts, "\n"), body.String(), nil
}

func attrValue(token xml.StartElement, local string) string {
	for _, attr := range token.Attr {
		if attr.Name.Local == local {
			return attr.Value
		}
	}
	return ""
}

func paragraphText(paragraph docxParagraph) string {
	var b strings.Builder
	for _, run := range paragraph.Runs {
		b.WriteString(run.Text)
	}
	return b.String()
}

func docxParagraphsHTML(paragraphs []docxParagraph) string {
	var b strings.Builder
	for _, paragraph := range paragraphs {
		tag := "p"
		if strings.EqualFold(paragraph.Style, "Heading1") {
			tag = "h1"
		} else if strings.EqualFold(paragraph.Style, "Heading2") {
			tag = "h2"
		} else if strings.EqualFold(paragraph.Style, "Heading3") {
			tag = "h3"
		}
		b.WriteString("<")
		b.WriteString(tag)
		b.WriteString(">")
		for _, run := range paragraph.Runs {
			b.WriteString(docxRunHTML(run))
		}
		b.WriteString("</")
		b.WriteString(tag)
		b.WriteString(">")
	}
	return b.String()
}

func docxRunHTML(run docxRun) string {
	text := stdhtml.EscapeString(run.Text)
	if run.Underline {
		text = "<u>" + text + "</u>"
	}
	if run.Italic {
		text = "<em>" + text + "</em>"
	}
	if run.Bold {
		text = "<strong>" + text + "</strong>"
	}
	if run.Link != "" {
		text = `<a href="` + stdhtml.EscapeString(run.Link) + `">` + text + "</a>"
	}
	return text
}

func documentXML(doc Document) (string, string) {
	paragraphs := docxParagraphsFromDocument(doc)
	var body, links strings.Builder
	linkID := 0
	writeParagraph := func(paragraph docxParagraph) {
		body.WriteString(`<w:p>`)
		if paragraph.Style != "" {
			body.WriteString(`<w:pPr><w:pStyle w:val="`)
			body.WriteString(xmlEscape(paragraph.Style))
			body.WriteString(`"/></w:pPr>`)
		}
		for _, run := range paragraph.Runs {
			if run.Link != "" {
				linkID++
				fmt.Fprintf(&links, `<Relationship Id="rId%d" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="%s" TargetMode="External"/>`, linkID, xmlEscape(run.Link))
				fmt.Fprintf(&body, `<w:hyperlink xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rId%d">`, linkID)
			}
			body.WriteString(`<w:r>`)
			if run.Bold || run.Italic || run.Underline {
				body.WriteString(`<w:rPr>`)
				if run.Bold {
					body.WriteString(`<w:b/>`)
				}
				if run.Italic {
					body.WriteString(`<w:i/>`)
				}
				if run.Underline {
					body.WriteString(`<w:u w:val="single"/>`)
				}
				body.WriteString(`</w:rPr>`)
			}
			body.WriteString(`<w:t xml:space="preserve">`)
			body.WriteString(xmlEscape(run.Text))
			body.WriteString(`</w:t></w:r>`)
			if run.Link != "" {
				body.WriteString(`</w:hyperlink>`)
			}
		}
		body.WriteString(`</w:p>`)
	}
	for _, paragraph := range paragraphs {
		if len(paragraph.Rows) == 0 {
			writeParagraph(paragraph)
			continue
		}
		body.WriteString(`<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>`)
		for _, edge := range []string{"top", "left", "bottom", "right", "insideH", "insideV"} {
			fmt.Fprintf(&body, `<w:%s w:val="single" w:sz="4" w:color="CBD5E1"/>`, edge)
		}
		body.WriteString(`</w:tblBorders></w:tblPr><w:tblGrid>`)
		columns := 0
		for _, row := range paragraph.Rows {
			columns = max(columns, len(row))
		}
		for range columns {
			fmt.Fprintf(&body, `<w:gridCol w:w="%d"/>`, 9360/columns)
		}
		body.WriteString(`</w:tblGrid>`)
		for _, row := range paragraph.Rows {
			body.WriteString(`<w:tr>`)
			for _, cell := range row {
				body.WriteString(`<w:tc>`)
				writeParagraph(docxParagraph{Runs: cell})
				body.WriteString(`</w:tc>`)
			}
			body.WriteString(`</w:tr>`)
		}
		body.WriteString(`</w:tbl>`)
	}
	body.WriteString(`<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>`)
	return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>` + body.String() + `</w:body></w:document>`, links.String()
}

func docxParagraphsFromDocument(doc Document) []docxParagraph {
	if strings.TrimSpace(doc.HTML) != "" {
		if paragraphs := docxParagraphsFromHTML(doc.HTML); len(paragraphs) > 0 {
			return paragraphs
		}
	}
	var lines []string
	if doc.Text == "" {
		lines = []string{""}
	} else {
		lines = strings.Split(doc.Text, "\n")
	}
	paragraphs := make([]docxParagraph, 0, len(lines))
	for _, line := range lines {
		paragraphs = append(paragraphs, docxParagraph{Runs: []docxRun{{Text: line}}})
	}
	return paragraphs
}

func docxTableRows(table *xhtml.Node) [][][]docxRun {
	var rows [][][]docxRun
	for child := table.FirstChild; child != nil; child = child.NextSibling {
		if child.Type != xhtml.ElementNode {
			continue
		}
		switch child.Data {
		case "thead", "tbody", "tfoot":
			rows = append(rows, docxTableRows(child)...)
		case "tr":
			var row [][]docxRun
			for cell := child.FirstChild; cell != nil; cell = cell.NextSibling {
				if cell.Type != xhtml.ElementNode || (cell.Data != "th" && cell.Data != "td") {
					continue
				}
				var runs []docxRun
				appendDocxRunsFromHTML(cell, docxRun{Bold: cell.Data == "th"}, &runs)
				row = append(row, runs)
			}
			if len(row) != 0 {
				rows = append(rows, row)
			}
		}
	}
	return rows
}

func docxParagraphsFromHTML(raw string) []docxParagraph {
	node, err := xhtml.Parse(strings.NewReader(raw))
	if err != nil {
		return nil
	}
	var paragraphs []docxParagraph
	var walkBlocks func(*xhtml.Node)
	walkBlocks = func(n *xhtml.Node) {
		if n.Type == xhtml.ElementNode && n.Data == "table" {
			for child := n.FirstChild; child != nil; child = child.NextSibling {
				if child.Type == xhtml.ElementNode && child.Data == "caption" {
					var caption docxParagraph
					appendDocxRunsFromHTML(child, docxRun{Bold: true}, &caption.Runs)
					paragraphs = append(paragraphs, caption)
				}
			}
			if rows := docxTableRows(n); len(rows) > 0 {
				paragraphs = append(paragraphs, docxParagraph{Rows: rows})
			}
			return
		}
		if n.Type == xhtml.ElementNode && (n.Data == "body" || n.Data == "div" || n.Data == "section" || n.Data == "article" || n.Data == "main") {
			var inline docxParagraph
			flush := func() {
				if strings.TrimSpace(paragraphText(inline)) != "" {
					paragraphs = append(paragraphs, inline)
				}
				inline = docxParagraph{}
			}
			for child := n.FirstChild; child != nil; child = child.NextSibling {
				switch child.Data {
				case "a", "span", "b", "strong", "em", "i", "u", "br":
					appendDocxRunsFromHTML(child, docxRun{}, &inline.Runs)
				default:
					if child.Type == xhtml.TextNode {
						appendDocxRunsFromHTML(child, docxRun{}, &inline.Runs)
						continue
					}
					flush()
					walkBlocks(child)
				}
			}
			flush()
			return
		}
		if n.Type == xhtml.ElementNode && isDocxBlockNode(n.Data) {
			paragraph := docxParagraph{Style: docxStyleForHTMLBlock(n.Data)}
			if strings.EqualFold(n.Data, "li") {
				paragraph.Runs = append(paragraph.Runs, docxRun{Text: "- "})
			}
			for child := n.FirstChild; child != nil; child = child.NextSibling {
				appendDocxRunsFromHTML(child, docxRun{}, &paragraph.Runs)
			}
			if len(paragraph.Runs) > 0 || strings.EqualFold(n.Data, "p") {
				paragraphs = append(paragraphs, paragraph)
			}
			return
		}
		for child := n.FirstChild; child != nil; child = child.NextSibling {
			walkBlocks(child)
		}
	}
	walkBlocks(node)
	return paragraphs
}

func isDocxBlockNode(name string) bool {
	switch strings.ToLower(name) {
	case "p", "div", "h1", "h2", "h3", "li":
		return true
	default:
		return false
	}
}

func docxStyleForHTMLBlock(name string) string {
	switch strings.ToLower(name) {
	case "h1":
		return "Heading1"
	case "h2":
		return "Heading2"
	case "h3":
		return "Heading3"
	default:
		return ""
	}
}

func appendDocxRunsFromHTML(n *xhtml.Node, inherited docxRun, runs *[]docxRun) {
	if n.Type == xhtml.TextNode {
		if n.Data != "" {
			run := inherited
			run.Text = n.Data
			*runs = append(*runs, run)
		}
		return
	}
	if n.Type == xhtml.ElementNode {
		switch strings.ToLower(n.Data) {
		case "a":
			for _, attr := range n.Attr {
				if attr.Key != "href" {
					continue
				}
				href := strings.TrimSpace(attr.Val)
				if !validDOCXSource(href) {
					continue
				}
				// Text-only readback must retain the destination as well as the label.
				start := len(*runs)
				for child := n.FirstChild; child != nil; child = child.NextSibling {
					appendDocxRunsFromHTML(child, inherited, runs)
				}
				label := strings.TrimSpace(paragraphText(docxParagraph{Runs: (*runs)[start:]}))
				if label != href && label != "" {
					*runs = append(*runs, docxRun{Text: " "})
				} else {
					*runs = (*runs)[:start]
				}
				*runs = append(*runs, docxRun{Text: href, Link: href, Underline: true})
				return
			}
		case "strong", "b":
			inherited.Bold = true
		case "em", "i":
			inherited.Italic = true
		case "u":
			inherited.Underline = true
		case "br":
			run := inherited
			run.Text = "\n"
			*runs = append(*runs, run)
			return
		}
	}
	for child := n.FirstChild; child != nil; child = child.NextSibling {
		appendDocxRunsFromHTML(child, inherited, runs)
	}
}

func coreXML(title, timestamp string) string {
	return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>` + xmlEscape(title) + `</dc:title><dc:creator>AuraGo</dc:creator><cp:lastModifiedBy>AuraGo</cp:lastModifiedBy><dcterms:created xsi:type="dcterms:W3CDTF">` + timestamp + `</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">` + timestamp + `</dcterms:modified></cp:coreProperties>`
}

func textToHTML(text string) string {
	var b strings.Builder
	b.WriteString("<!doctype html><meta charset=\"utf-8\"><body>")
	for _, paragraph := range strings.Split(text, "\n") {
		b.WriteString("<p>")
		b.WriteString(stdhtml.EscapeString(paragraph))
		b.WriteString("</p>")
	}
	b.WriteString("</body>")
	return b.String()
}

// TextToHTML converts plain text into AuraGo's minimal safe HTML document format.
func TextToHTML(text string) string {
	return textToHTML(text)
}

func htmlToText(raw string) string {
	node, err := xhtml.Parse(strings.NewReader(raw))
	if err != nil {
		re := regexp.MustCompile(`<[^>]+>`)
		return strings.TrimSpace(stdhtml.UnescapeString(re.ReplaceAllString(raw, " ")))
	}
	var lines []string
	var walk func(*xhtml.Node)
	walk = func(n *xhtml.Node) {
		if n.Type == xhtml.TextNode {
			value := strings.TrimSpace(n.Data)
			if value != "" {
				lines = append(lines, value)
			}
		}
		for child := n.FirstChild; child != nil; child = child.NextSibling {
			walk(child)
		}
	}
	walk(node)
	return strings.Join(lines, "\n")
}

func xmlEscape(value string) string {
	var b strings.Builder
	if err := xml.EscapeText(&b, []byte(value)); err != nil {
		return ""
	}
	return b.String()
}

const contentTypesXML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`
const packageRelsXML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`
const stylesXML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/></w:style></w:styles>`

func DocumentToHTML(doc Document) string {
	if doc.HTML != "" {
		return "<div class=\"docx-content\">" + doc.HTML + "</div>"
	}
	if len(doc.Delta.Ops) == 0 {
		return "<div class=\"docx-content\"><p>" + stdhtml.EscapeString(doc.Text) + "</p></div>"
	}
	var b strings.Builder
	b.WriteString("<div class=\"docx-content\">")
	var inList bool
	var listType string
	var inParagraph bool
	closeList := func() {
		if inList {
			if listType == "ordered" {
				b.WriteString("</ol>")
			} else {
				b.WriteString("</ul>")
			}
			inList = false
			listType = ""
		}
	}
	for _, op := range doc.Delta.Ops {
		insert := op.Insert
		if insert == "" {
			continue
		}
		lines := strings.Split(insert, "\n")
		for i, line := range lines {
			if i > 0 {
				if inParagraph {
					b.WriteString("</p>")
					inParagraph = false
				}
				headerLevel := 0
				if op.Attributes != nil {
					if h, ok := op.Attributes["header"].(float64); ok {
						headerLevel = int(h)
					}
				}
				listAttr := ""
				if op.Attributes != nil {
					if l, ok := op.Attributes["list"].(string); ok {
						listAttr = l
					}
				}
				closeList()
				if headerLevel > 0 && headerLevel <= 6 {
					fmt.Fprintf(&b, "<h%d>", headerLevel)
					inParagraph = true
				} else if listAttr != "" {
					newListType := "bullet"
					if listAttr == "ordered" {
						newListType = "ordered"
					}
					if !inList || listType != newListType {
						closeList()
						if newListType == "ordered" {
							b.WriteString("<ol>")
						} else {
							b.WriteString("<ul>")
						}
						inList = true
						listType = newListType
					}
					b.WriteString("<li>")
					inParagraph = true
				}
			}
			if line == "" && i > 0 {
				continue
			}
			if !inParagraph {
				b.WriteString("<p>")
				inParagraph = true
			}
			rendered := stdhtml.EscapeString(line)
			if op.Attributes != nil {
				if _, ok := op.Attributes["bold"]; ok {
					rendered = "<strong>" + rendered + "</strong>"
				}
				if _, ok := op.Attributes["italic"]; ok {
					rendered = "<em>" + rendered + "</em>"
				}
				if _, ok := op.Attributes["underline"]; ok {
					rendered = "<u>" + rendered + "</u>"
				}
				if _, ok := op.Attributes["strike"]; ok {
					rendered = "<del>" + rendered + "</del>"
				}
				if _, ok := op.Attributes["code"]; ok {
					rendered = "<code>" + rendered + "</code>"
				}
				if href, ok := op.Attributes["link"].(string); ok && href != "" {
					rendered = "<a href=\"" + stdhtml.EscapeString(href) + "\">" + rendered + "</a>"
				}
			}
			b.WriteString(rendered)
		}
	}
	if inParagraph {
		b.WriteString("</p>")
	}
	closeList()
	b.WriteString("</div>")
	return b.String()
}

func MarshalWorkbook(raw interface{}) (Workbook, error) {
	var b []byte
	encoded, fromString := raw.(string)
	if fromString {
		b = []byte(strings.TrimSpace(encoded))
		if len(b) == 0 || b[0] != '{' {
			return Workbook{}, fmt.Errorf("workbook must be a JSON object")
		}
	} else {
		var err error
		b, err = json.Marshal(raw)
		if err != nil {
			return Workbook{}, fmt.Errorf("marshal workbook: %w", err)
		}
	}
	var workbook Workbook
	if err := json.Unmarshal(b, &workbook); err != nil {
		return Workbook{}, fmt.Errorf("decode workbook: %w", err)
	}
	if fromString && workbook.Sheets == nil {
		return Workbook{}, fmt.Errorf("workbook requires sheets")
	}
	return workbook, nil
}
