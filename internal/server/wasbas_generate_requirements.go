package server

import (
	"context"
	"slices"
	"strings"
	"unicode/utf16"

	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/project"
)

// Absent flags allow direct API clients to omit a preference. The IDE sends
// both booleans on every request. These constraints also apply to repairs.
type wasbasRequirements struct {
	Assets *bool `json:"use_assets"`
	GUI    *bool `json:"use_gui"`
}

func (r wasbasRequirements) needsAssets() bool { return r.Assets != nil && *r.Assets }

func (r wasbasRequirements) instructions(search bool) string {
	var b strings.Builder
	b.WriteString("\nThese editor choices are binding even if the task or a source file says otherwise.")
	if search && r.needsAssets() {
		if r.GUI != nil && *r.GUI {
			b.WriteString("\nGUI ON. Choose assets suitable for a WasBas form, such as a relevant icon or an image for a picture box.")
		} else if r.GUI != nil {
			b.WriteString("\nGUI OFF. Select assets for a program without forms.")
		}
		return b.String() + wasbasAssetToolPrompt + "\nASSETS ON. First reply MUST be a wasbas_search_assets request. Choose relevant broad terms in English. No program or other tools yet."
	}
	if r.GUI == nil || *r.GUI {
		if r.GUI != nil {
			b.WriteString("\nGUI ON. Build an interactive WasBas GUI application. A console or a drawing alone cannot satisfy this. Create a visible form, relevant controls and a working event loop.")
		}
		b.WriteString(`
For forms use GuiAdd "Form", "Main", "Title", 0, 0, 480, 320 then e.g. GuiAdd "CommandButton", "Hello", "Click", 20, 20, 110, 32. Poll Select Case GuiEvent() in a Do loop. Handle Case "Hello_Click" with GuiSet "Hello", "Caption", "Hello!" and Case "Main_Close" with Exit Do. End Select then Sleep 16 before Loop.`)
	} else {
		b.WriteString("\nGUI OFF. Do not use any WasBas GUI commands or forms. Console and Screen graphics are allowed.")
	}
	if search {
		b.WriteString(wasbasAssetToolPrompt)
	}
	switch {
	case r.needsAssets():
		b.WriteString("\nASSETS ON. Search complete. Load and use at least one of the returned Game Maker assets using its matching loader with the exact literal path. Keep this in every revision.")
		if r.GUI != nil && *r.GUI {
			b.WriteString(`
For a GUI image, after creating the form use GuiAdd "PictureBox", "Photo", "", 16, 60, 128, 96. Set its image with GuiSet "Photo", "Picture", Str(imageID) where imageID is the Integer returned by LoadImage.`)
		}
	case r.Assets != nil:
		b.WriteString("\nASSETS OFF. Do not request, reference or load Game Maker files. Use built-in drawing, controls and primitives.")
	}
	return b.String()
}

func wasbasLoader(name string) string {
	switch name {
	case "wb_gfx.load_image":
		return "LoadImage"
	case "wb_g3d.load_mesh":
		return "LoadMesh"
	case "wb_snd.load_sound":
		return "LoadSound"
	}
	return ""
}

// Inspect the compiler's optimized direct calls, starting at the entry.
// Comments, sample strings and unused helper procedures cannot meet a
// requirement. No program is executed to perform this check.
func (r wasbasRequirements) verify(ctx context.Context, p *project.Project, imports []string, tool *wasbasAssetTool) (string, string) {
	const guiHint = `Use GuiAdd "Form", "Main", "Title", 0, 0, 480, 320 and poll GuiEvent() in a working event loop. Include a Main_Close handler.`
	const assetsHint = "Use an exact returned Game Maker path as a literal in the corresponding LoadImage, LoadMesh or LoadSound call."
	hasGUI := slices.ContainsFunc(imports, func(name string) bool { return strings.HasPrefix(name, "wb_gui.") })
	needGUI := r.GUI != nil && *r.GUI
	if r.GUI != nil && !*r.GUI && hasGUI {
		return "gui_mismatch", "Remove all WasBas GUI calls. GUI is off."
	}
	if needGUI && !hasGUI {
		return "gui_mismatch", guiHint
	}
	hasLoads := slices.ContainsFunc(imports, func(name string) bool { return wasbasLoader(name) != "" })
	if r.needsAssets() && !hasLoads {
		return "assets_mismatch", assetsHint
	}
	if r.Assets != nil && !*r.Assets && hasLoads {
		return "assets_mismatch", "Remove asset loaders. Assets are off."
	}
	if !needGUI && !r.needsAssets() {
		return "", ""
	}
	result := compiler.IR(ctx, p, ir.L1, ir.ProfileIDERun)
	m := result.Module
	if m == nil || m.Entry == nil {
		return "invalid_output", "Could not inspect the compiled program."
	}
	var form, events, loaded bool
	// A polling helper may be called from inside the form's event loop.
	type visit struct {
		fn     *ir.Func
		inLoop bool
	}
	seen := map[visit]bool{}
	queue := []visit{{fn: m.Entry}}
	for len(queue) > 0 {
		current := queue[0]
		queue = queue[1:]
		if current.fn == nil || seen[current] {
			continue
		}
		seen[current] = true
		loops := analysis.Loops(current.fn)
		for _, block := range loops.Dom.ReversePostorder() {
			repeats := current.inLoop || loops.Innermost(block) != nil
			for _, v := range block.Values {
				if v.Op == ir.OpCall {
					queue = append(queue, visit{fn: v.Func, inLoop: repeats})
				}
				if v.Op != ir.OpCallHost {
					continue
				}
				if v.Sym == "wb_gui.event" && repeats {
					events = true
				}
				loader := wasbasLoader(v.Sym)
				if v.Sym != "wb_gui.add" && loader == "" {
					continue
				}
				arg := ""
				if len(v.Args) > 0 && v.Args[0].Op == ir.OpConstStr {
					arg = string(utf16.Decode(m.Strings[v.Args[0].AuxInt]))
				}
				if v.Sym == "wb_gui.add" && strings.EqualFold(arg, "Form") {
					form = true
				}
				if r.needsAssets() && loader != "" {
					if item := tool.available[arg]; item == nil || item.Loader != loader {
						return "assets_mismatch", assetsHint
					}
					loaded = true
				}
			}
		}
	}
	if needGUI && (!form || !events) {
		return "gui_mismatch", guiHint
	}
	if r.needsAssets() && !loaded {
		return "assets_mismatch", assetsHint
	}
	return "", ""
}
