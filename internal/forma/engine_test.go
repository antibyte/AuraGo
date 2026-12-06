package forma

import (
	"bytes"
	"context"
	"encoding/binary"
	"errors"
	"math"
	"strings"
	"testing"
	"time"
)

const sceneSource = `units("cm")
base = box(2, 4, 6) | color(0.5, 0.1, 0.2)
cap = sphere(1) | move(0, 0, 3.5)`

func testEngine(t *testing.T) *Engine {
	t.Helper()
	engine, err := NewEngine(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = engine.Close(context.Background()) })
	return engine
}

func TestFormaSceneExports(t *testing.T) {
	engine := testEngine(t)
	result, err := engine.Build(t.Context(), sceneSource)
	if err != nil {
		t.Fatalf("build Forma scene: %v, inspection: %+v", err, result.Inspection)
	}
	if len(result.Parts) != 2 || result.Triangles != 972 || result.Unit != "cm" ||
		result.Parts[0].Name != "base" || !result.Parts[0].Watertight ||
		len(result.Materials) == 0 || !result.OK {
		t.Fatalf("unexpected scene metadata: %+v", result.Inspection)
	}
	wantBounds := [2][3]float64{{-0.01, -0.03, -0.02}, {0.01, 0.045, 0.02}}
	for end, vertex := range result.Bounds {
		for axis, value := range vertex {
			if math.Abs(value-wantBounds[end][axis]) > 1e-8 {
				t.Fatalf("expected meter/Y-up bounds %v, got %v", wantBounds, result.Bounds)
			}
		}
	}
	if len(result.Diagnostics) == 0 || result.Diagnostics[0].Code != "PART_INTERSECTION" {
		t.Fatalf("intersection lint missing: %+v", result.Diagnostics)
	}

	stl, err := engine.Export(t.Context(), sceneSource, "stl")
	if err != nil || len(stl) != 84+50*result.Triangles ||
		int(binary.LittleEndian.Uint32(stl[80:84])) != result.Triangles {
		t.Fatalf("invalid scene STL, %d bytes: %v", len(stl), err)
	}
	mf, err := engine.Export(t.Context(), sceneSource, "3mf")
	if err != nil || !bytes.HasPrefix(mf, []byte{'P', 'K', 3, 4}) {
		t.Fatalf("invalid scene 3MF, %d bytes: %v", len(mf), err)
	}
	source, err := engine.Export(t.Context(), sceneSource, "forma")
	if err != nil || string(source) != sceneSource {
		t.Fatalf("Forma source did not round-trip: %v", err)
	}
	ref, err := engine.Reference(t.Context(), "scene")
	if err != nil || !strings.Contains(ref, "scene") {
		t.Fatalf("missing Forma language topic: %v, %q", err, ref)
	}

	// Repeated translated shapes share a mesh prototype in the real exporter.
	table, err := engine.Inspect(t.Context(), `units("cm")
top = box(64, 46, 3) | move(0, 0, 45) | color(0.66, 0.39, 0.22)
shelf = box(55, 37, 2.5) | move(0, 0, 14) | color(0.52, 0.29, 0.15)
front_left = box(4, 4, 44) | move(-28, -19, 22) | color(0.24, 0.18, 0.14)
front_right = box(4, 4, 44) | move(28, -19, 22) | color(0.24, 0.18, 0.14)
back_left = box(4, 4, 44) | move(-28, 19, 22) | color(0.24, 0.18, 0.14)
back_right = box(4, 4, 44) | move(28, 19, 22) | color(0.24, 0.18, 0.14)`)
	if err != nil || len(table.Parts) != 6 || table.Triangles != 72 {
		t.Fatalf("instanced scene: %+v, %v", table, err)
	}
	for end, vertex := range [2][3]float64{{-0.32, 0, -0.23}, {0.32, 0.465, 0.23}} {
		for axis, value := range vertex {
			if math.Abs(table.Bounds[end][axis]-value) > 1e-7 {
				t.Fatalf("unexpected transformed table bounds: %v", table.Bounds)
			}
		}
	}
}

func TestFormaRequestIsolation(t *testing.T) {
	engine := testEngine(t)
	for _, invalid := range []string{
		`body = load("arbitrary.glb")`,
		`body = unknownOperation(1)`,
		`_unused = box(1, 1, 1)`,
	} {
		result, err := engine.Build(t.Context(), invalid)
		if !errors.Is(err, ErrInvalidSource) || len(result.Diagnostics) == 0 || len(result.GLB) != 0 {
			t.Fatalf("invalid source %q returned %+v, %v", invalid, result.Inspection, err)
		}
	}
	ctx, cancel := context.WithTimeout(t.Context(), time.Millisecond)
	defer cancel()
	_, err := engine.Build(ctx, `body = torus(1, 0.2) | remesh(0.001)`)
	if !errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("deadline did not interrupt work: %v", err)
	}
	fresh, err := engine.Inspect(t.Context(), `fresh = box(1, 1, 1)`)
	if err != nil || len(fresh.Parts) != 1 || fresh.Parts[0].Name != "fresh" {
		t.Fatalf("next request after cancellation: %+v, %v", fresh, err)
	}
}
