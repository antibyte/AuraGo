package interp

import (
	"regexp"
	"strconv"
	"strings"

	"aurago/internal/wasbas/host"
)

// The reference machine has no input devices. Keep a per-run property model and
// request closure when the program polls, so a form is testable without a browser.
type guiState struct {
	main     string
	parent   string
	children int
	canvas   bool
	controls map[string]map[string]string
	visible  []string // back to front, with hidden windows removed
}

var guiIdentifier = regexp.MustCompile("^[A-Za-z][A-Za-z0-9_]{0,62}$")

var guiKinds = func() map[string]string {
	kinds := make(map[string]string)
	for _, name := range strings.Fields("Form Label TextBox CommandButton Icon CheckBox OptionButton ComboBox ListBox Frame PictureBox Image HScrollBar VScrollBar Slider SpinButton ProgressBar Timer Shape Line Canvas2D Canvas3D RichTextBox TreeView ListView DataGrid TabStrip ToolBar MenuBar StatusBar DatePicker TimePicker ColorPicker LinkLabel TextArea Chart Dialog FileTransfer") {
		kinds[strings.ToLower(name)] = name
	}
	return kinds
}()

// Keep the default property values in sync with runtime/gui.js.
func guiProperties(kind string) map[string]string {
	p := map[string]string{"value": "0", "visible": "1", "enabled": "1"}
	switch kind {
	case "Form":
		p["theme"] = "VB6"
	case "Icon":
		p["icon"], p["clickable"] = "star", "1"
	case "Label", "CommandButton", "CheckBox", "Frame", "Canvas2D", "Canvas3D", "StatusBar", "LinkLabel":
	case "TextBox":
		p["password"], p["readonly"] = "0", "0"
	case "RichTextBox", "TextArea":
		p["readonly"] = "0"
	case "OptionButton":
		p["group"] = "Options"
	case "ListBox", "ComboBox", "MenuBar", "TabStrip", "ToolBar":
		p["items"] = "Alpha|Beta|Gamma"
	case "PictureBox", "Image":
		p["picture"] = "0"
	case "HScrollBar", "VScrollBar", "Slider", "SpinButton":
		p["min"], p["max"], p["step"], p["value"] = "0", "100", "1", "40"
	case "ProgressBar":
		p["max"], p["value"] = "100", "60"
	case "Timer":
		p["interval"] = "1000"
	case "Line":
		p["forecolor"] = "#555555"
	case "Shape":
		p["backcolor"], p["round"] = "#4386ce", "0"
	case "TreeView":
		p["items"] = "A/Alpha|A/Beta|B/Gamma"
	case "ListView", "DataGrid":
		p["items"] = "ID,Name|1,Alpha|2,Beta"
	case "DatePicker":
		p["value"] = "2026-01-01"
	case "TimePicker":
		p["value"] = "12:00"
	case "ColorPicker":
		p["value"] = "#126ac0"
	case "Chart":
		p["series"], p["charttype"] = "20|45|30|65", "Line"
	case "Dialog":
		p["mode"] = "Message"
	case "FileTransfer":
		p["format"] = "JSON"
	default:
		return nil
	}
	return p
}

func guiOn(value string) bool {
	switch strings.ToLower(value) {
	case "0", "false", "off", "no", "":
		return false
	}
	return true
}

func (g *guiState) show(name string, visible bool) {
	for i, entry := range g.visible {
		if entry == name {
			g.visible = append(g.visible[:i], g.visible[i+1:]...)
			break
		}
	}
	if visible {
		g.visible = append(g.visible, name)
	}
}

func (it *interp) guiCall(idx int, args []any) []any {
	g := &it.gui
	text := func(i int) string { return host.UTF8(argU16(args, i)) }
	result := func(s string) []any { return []any{it.newStr(host.UTF16(s))} }
	switch idx {
	case host.IdxGuiAdd:
		kind, name := text(0), text(1)
		key := strings.ToLower(name)
		kind = guiKinds[strings.ToLower(kind)]
		form := kind == "Form"
		canvas := kind == "Canvas2D" || kind == "Canvas3D"
		p := guiProperties(kind)
		if p == nil || canvas && g.canvas {
			return resI32(5)
		}
		if !guiIdentifier.MatchString(name) || !guiIdentifier.MatchString(kind) || !form && (g.parent == "" || g.children >= 128) || g.controls[key] != nil || len(argU16(args, 2)) > 16384 {
			return resI32(5)
		}
		if form {
			if g.main == "" {
				g.main = name
				g.controls = make(map[string]map[string]string)
			}
			g.parent, g.children = name, 0
			g.visible = append(g.visible, name)
		} else {
			p["parent"] = g.parent
			g.children++
		}
		g.canvas = g.canvas || canvas
		p["name"], p["kind"], p["caption"] = name, kind, text(2)
		for i, prop := range []string{"left", "top", "width", "height"} {
			p[prop] = strconv.Itoa(int(argI32(args, i+3)))
		}
		g.controls[key] = p
		return resI32(0)
	case host.IdxGuiSet:
		p := g.controls[strings.ToLower(text(0))]
		k := strings.ToLower(text(1))
		if p == nil || !guiIdentifier.MatchString(k) || k == "name" || k == "kind" || k == "parent" || len(argU16(args, 2)) > 16384 {
			return resI32(5)
		}
		// Browser actions do not create persistent properties or acquire a
		// device or local file when a form is run headlessly.
		if k == "action" && (p["kind"] == "Dialog" || p["kind"] == "FileTransfer") ||
			k == "focus" && (p["kind"] == "Canvas2D" || p["kind"] == "Canvas3D") {
			return resI32(0)
		}
		if p["kind"] == "Form" {
			switch k {
			case "active":
				if !guiOn(text(2)) {
					return resI32(5)
				}
				p["visible"] = "1"
				g.show(p["name"], true)
				return resI32(0)
			case "visible":
				if guiOn(p[k]) != guiOn(text(2)) {
					g.show(p["name"], guiOn(text(2)))
				}
			}
		}
		if k == "text" {
			k = "caption"
		}
		if _, ok := p[k]; !ok && len(p) >= 32 {
			return resI32(5)
		}
		if p["kind"] == "Form" && k == "theme" {
			value := strings.ToLower(text(2))
			for _, name := range []string{"VB6", "AuraGoDark", "AuraGoLight", "iOS", "Futuristic", "GlossyBlack", "Glass", "Ubuntu", "Amiga"} {
				if strings.ToLower(name) == value {
					p[k] = name
					return resI32(0)
				}
			}
			return resI32(5)
		}
		if p["kind"] == "OptionButton" && k == "value" && guiOn(text(2)) {
			for _, other := range g.controls {
				if other["kind"] == "OptionButton" && other["parent"] == p["parent"] && other["group"] == p["group"] {
					other["value"] = "0"
				}
			}
		}
		p[k] = text(2)
		return resI32(0)
	case host.IdxGuiGet:
		p := g.controls[strings.ToLower(text(0))]
		k := strings.ToLower(text(1))
		if p["kind"] == "Form" && k == "active" {
			if len(g.visible) > 0 && g.visible[len(g.visible)-1] == p["name"] {
				return result("1")
			}
			return result("0")
		}
		if k == "text" {
			if items, ok := p["items"]; ok {
				values := strings.Split(items, "|")
				i, err := strconv.Atoi(strings.TrimSpace(p["value"]))
				if err != nil || i < 0 || i >= len(values) || i >= 512 {
					return result("")
				}
				return result(values[i])
			}
			k = "caption"
		}
		if _, ok := p[k]; !ok && k == "iconcolor" {
			switch p["kind"] {
			case "Form", "Icon", "CommandButton", "Label", "LinkLabel", "CheckBox", "OptionButton", "Frame", "StatusBar", "Image", "PictureBox", "TabStrip", "ToolBar", "MenuBar", "TreeView":
				return result("Color")
			}
		}
		return result(p[k])
	case host.IdxGuiEvent:
		if g.main != "" {
			return result(g.main + "_Close")
		}
	}
	return result("")
}
