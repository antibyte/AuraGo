package host

import (
	"encoding/json"
	"math"
	"os"
	"testing"
)

// g3dStep is one step of testdata/g3d_transforms.json: a wb_g3d import, its BASIC arguments in order and, when the
// import returns a value, the value gfx3d.js gave on the real three.
type g3dStep struct {
	Op   string    `json:"op"`
	Args []float64 `json:"args"`
	Want *float64  `json:"want"`
}

// g3dTransformOps are the rows of Part 0 §6.1, which the capture must cover.
var g3dTransformOps = []string{
	"position_entity", "move_entity", "translate_entity", "rotate_entity", "turn_entity", "scale_entity",
	"point_entity", "look_at", "entity_parent", "entity_x", "entity_y", "entity_z", "entity_pitch", "entity_yaw",
	"entity_roll", "entity_distance", "copy_entity",
}

// TestG3dTransformsMatchThree replays the sequences that scripts/wasbas/g3d-capture.mjs ran through gfx3d.js in
// model mode on the real three, each on a fresh model, and compares every handle and value within 1e-9 (P6 Part 0
// §13). A larger difference means an operation of g3dmath.go or g3d.go differs from three.
func TestG3dTransformsMatchThree(t *testing.T) {
	data, err := os.ReadFile("testdata/g3d_transforms.json")
	if err != nil {
		t.Fatal(err)
	}
	var capture struct {
		Cases []struct {
			Name  string    `json:"name"`
			Steps []g3dStep `json:"steps"`
		} `json:"cases"`
	}
	if err := json.Unmarshal(data, &capture); err != nil {
		t.Fatal(err)
	}
	if len(capture.Cases) < 12 {
		t.Fatalf("%d cases, want at least 12", len(capture.Cases))
	}
	seen := map[string]bool{}
	for _, c := range capture.Cases {
		g := NewMedia(0, nil, nil).G3d()
		for n, s := range c.Steps {
			seen[s.Op] = true
			idx, ok := index["wb_g3d."+s.Op]
			if !ok {
				t.Fatalf("%s step %d: no import wb_g3d.%s", c.Name, n, s.Op)
			}
			imp := Registry[idx]
			params := imp.Params
			if imp.Stmt {
				params = params[:len(params)-1]
			}
			if len(params) != len(s.Args) {
				t.Fatalf("%s step %d: %s takes %d arguments, the step has %d", c.Name, n, s.Op, len(params), len(s.Args))
			}
			var a G3dArgs
			for k, vt := range params {
				switch vt {
				case VI32:
					a.I = append(a.I, int32(s.Args[k]))
				case VF64:
					a.F = append(a.F, s.Args[k])
				default:
					t.Fatalf("%s step %d: %s has a parameter of type %d", c.Name, n, s.Op, vt)
				}
			}
			res := g.Call(idx, a)
			if res.Err != 0 {
				t.Fatalf("%s step %d: %s gives error %d", c.Name, n, s.Op, res.Err)
			}
			if s.Want == nil {
				continue
			}
			got, want := float64(res.I), *s.Want
			if len(imp.Results) == 1 && imp.Results[0] == VF64 {
				got = res.F
			}
			if math.Abs(got-want) > 1e-9 {
				t.Errorf("%s step %d: %s%v = %.17g, three gives %.17g", c.Name, n, s.Op, s.Args, got, want)
			}
		}
	}
	for _, op := range g3dTransformOps {
		if !seen[op] {
			t.Errorf("the capture has no %s step", op)
		}
	}
}

// TestG3dAnimateSpeedMustBeFinite keeps the model with gfx3d.js: a NaN or infinite Animate speed is error 5.
func TestG3dAnimateSpeedMustBeFinite(t *testing.T) {
	g := NewMedia(0, nil, nil).G3d()
	h := g.Call(IdxG3dCreateCube, G3dArgs{}).I
	for _, speed := range []float64{math.NaN(), math.Inf(1), math.Inf(-1)} {
		if res := g.Call(IdxG3dAnimate, G3dArgs{I: []int32{h, 0}, F: []float64{speed}}); res.Err != 5 {
			t.Errorf("Animate speed %v gives error %d, want 5", speed, res.Err)
		}
	}
	if res := g.Call(IdxG3dAnimate, G3dArgs{I: []int32{h, 0}, F: []float64{1.5}}); res.Err != 0 {
		t.Errorf("Animate speed 1.5 gives error %d, want 0", res.Err)
	}
}
