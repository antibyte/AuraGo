package forma

import (
	"archive/zip"
	"bytes"
	"encoding/xml"
	"fmt"
	"math"
	"strconv"
	"strings"
	"testing"
)

func TestLayerling3MF(t *testing.T) {
	engine := testEngine(t)
	for _, tc := range []struct {
		unit       string
		wantScale  float64
		wantMatrix float64
	}{
		{"mm", 1, 1},
		{"cm", 1, 10},
		{"m", 0.018, 18},
	} {
		t.Run(tc.unit, func(t *testing.T) {
			source := fmt.Sprintf(`units(%q)
base = box(10,4,3) | move(0,0,1.5) | color(0,0,1)
roof = box(5,3,2) | move(1,0,4) | color(1,0,0)`, tc.unit)
			built, err := engine.Build(t.Context(), source)
			if err != nil {
				t.Fatal(err)
			}
			native, err := engine.Export(t.Context(), source, "3mf")
			if err != nil {
				t.Fatal(err)
			}
			revision := Revision{Inspection: built.Inspection, GLB: built.GLB}
			data, scale, err := Layerling3MF(t.Context(), native, revision, 180, 180)
			if err != nil || math.Abs(scale-tc.wantScale) > 1e-8 {
				t.Fatalf("scale = %.8g, want %.8g: %v", scale, tc.wantScale, err)
			}
			model, old := readTestThreeMF(t, data), readTestThreeMF(t, native)
			if model.Unit != "millimeter" || model.XMLName.Space != threeMFNamespace || len(model.Resources.Objects) != 2 || len(model.Build.Items) != 2 || model.Resources.Palette == nil {
				t.Fatalf("incomplete millimeter package: unit %s, %d objects, %d items", model.Unit, len(model.Resources.Objects), len(model.Build.Items))
			}
			wantColors := map[string]string{"base": "#0000FF", "roof": "#FF0000"}
			for i, object := range model.Resources.Objects {
				if object.Name != old.Resources.Objects[i].Name || object.Mesh.Source != old.Resources.Objects[i].Mesh.Source {
					t.Fatalf("mesh or identity changed for %s", object.Name)
				}
				palette := model.Resources.Palette
				if object.PID != palette.ID || object.Index == nil || *object.Index >= len(palette.Base) || palette.Base[*object.Index].Color != wantColors[object.Name] {
					t.Fatalf("missing Forma color for %s", object.Name)
				}
				matrix := strings.Fields(model.Build.Items[i].Transform)
				if len(matrix) != 12 || model.Build.Items[i].ID != old.Build.Items[i].ID {
					t.Fatalf("invalid build item for %s", object.Name)
				}
				for j, component := range matrix {
					want := 0.0
					if j == 0 || j == 4 || j == 8 {
						want = tc.wantMatrix
					}
					got, err := strconv.ParseFloat(component, 64)
					if err != nil || math.Abs(got-want) > 1e-5 {
						t.Fatalf("incorrect transform for %s: %v", object.Name, matrix)
					}
				}
			}
		})
	}
}

func readTestThreeMF(t *testing.T, data []byte) threeMFModel {
	t.Helper()
	pkg, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		t.Fatal(err)
	}
	reader, err := pkg.Open(threeMFPath)
	if err != nil {
		t.Fatal(err)
	}
	defer reader.Close()
	var model threeMFModel
	if err := xml.NewDecoder(reader).Decode(&model); err != nil {
		t.Fatal(err)
	}
	return model
}
