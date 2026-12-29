package sema

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/builtins"
)

// g3dChoice is a String argument of a P6 builtin whose literal values sema
// checks (P6 Part 0 section 9, WB2501).
type g3dChoice struct {
	arg     int
	what    string
	choices string
	valid   map[string]bool
}

// g3dChoices maps an upper-case builtin name to its checked arguments.
var g3dChoices = map[string][]g3dChoice{
	"ADDBODY": {
		{1, "body kind", "dynamic, static or kinematic", wordSet("dynamic static kinematic")},
		{2, "body shape", "auto, box, sphere, capsule, cylinder, cone, hull or mesh", wordSet("auto box sphere capsule cylinder cone hull mesh")},
	},
	"CREATELIGHT": {
		{0, "light kind", "ambient, hemisphere, directional, point or spot", wordSet("ambient hemisphere directional point spot")},
	},
	"ENTITYTEXTURE": {
		{2, "texture slot", "color, emissive, normal, roughness or bump", wordSet("color emissive normal roughness bump")},
	},
}

// meshExts are the LoadMesh formats (WB6006).
var meshExts = wordSet("glb gltf obj stl")

// wordSet returns the set of the space-separated words.
func wordSet(words string) map[string]bool {
	set := map[string]bool{}
	for _, w := range strings.Fields(words) {
		set[w] = true
	}
	return set
}

// g3dArgs checks the String literal arguments of the P6 builtins. It reports
// WB6006 for a LoadMesh path whose extension is not .glb, .gltf, .obj or .stl,
// and WB2501 for a body kind or shape, light kind or texture slot that the
// runtime would reject with error 5. Both checks ignore case. A variable
// argument is checked at run time.
func (c *checker) g3dArgs(b *builtins.Builtin, args []ast.Expr) {
	name := strings.ToUpper(b.Name)
	if name == "LOADMESH" {
		if lit := stringArg(args, 0); lit != nil && !meshExts[meshExt(lit.Value)] {
			c.report("WB6006", lit.S, "path", lit.Value)
		}
		return
	}
	for _, ch := range g3dChoices[name] {
		if lit := stringArg(args, ch.arg); lit != nil && !ch.valid[strings.ToLower(lit.Value)] {
			c.report("WB2501", lit.S, "value", lit.Value, "what", ch.what, "choices", ch.choices)
		}
	}
}

// meshExt is the lower-case extension of the last path segment without its
// dot, as extOf in gfx3d.js computes it; "" when there is none.
func meshExt(p string) string {
	dot := strings.LastIndexByte(p, '.')
	if dot <= strings.LastIndexByte(p, '/') {
		return ""
	}
	return strings.ToLower(p[dot+1:])
}

// stringArg returns argument i when it is a String literal, else nil.
func stringArg(args []ast.Expr, i int) *ast.StringLit {
	if i >= len(args) {
		return nil
	}
	lit, _ := args[i].(*ast.StringLit)
	return lit
}
