package forma

import (
	"errors"
	"fmt"
	"math"
	"strings"
	"testing"
)

const rotateSceneSource = `units("cm")
def leg(dx, dy)=box(4, 4, 44) | move(dx, dy, 22) | color(0.24, 0.18, 0.14)
top = box(64, 46, 3) | move(0, 0, 45) | mat("oak", color=(0.66, 0.39, 0.22))
front_left = leg(-28, -19)
front_right = leg(28, -19)
back_left = leg(-28, 19)
back_right = leg(28, 19)`

func TestRotateSourceTurnsTheWholeScene(t *testing.T) {
	engine := testEngine(t)
	before, err := engine.Build(t.Context(), rotateSceneSource)
	if err != nil {
		t.Fatalf("build scene: %v: %+v", err, before.Inspection)
	}
	centre := [3]float64{}
	for axis := range 3 {
		centre[axis] = (before.Bounds[0][axis] + before.Bounds[1][axis]) / 2
	}
	for _, turn := range []struct {
		axis    string
		degrees int
	}{
		{"x", 90}, {"x", -90}, {"y", 90}, {"y", 180}, {"z", 90}, {"z", -270}, {"x", 360},
	} {
		t.Run(fmt.Sprintf("%s/%d", turn.axis, turn.degrees), func(t *testing.T) {
			source, err := RotateSource(rotateSceneSource, before.Inspection, turn.axis, turn.degrees)
			if err != nil {
				t.Fatalf("rotate source: %v", err)
			}
			after, err := engine.Build(t.Context(), source)
			if err != nil {
				t.Fatalf("build rotated scene: %v: %+v", err, after.Inspection)
			}
			if err := VerifyRotation(before.Inspection, after.Inspection, turn.axis, turn.degrees); err != nil {
				t.Fatalf("rotated scene does not match the original: %v", err)
			}
			if len(after.Materials) != len(before.Materials) || after.Unit != before.Unit {
				t.Fatalf("rotation changed materials or unit: %+v", after.Inspection)
			}
			// The scene keeps its place: the centre of its bounds does not move.
			for axis := range 3 {
				moved := (after.Bounds[0][axis] + after.Bounds[1][axis]) / 2
				if math.Abs(moved-centre[axis]) > 1e-6 {
					t.Fatalf("scene centre moved on axis %d: %v, want %v", axis, moved, centre[axis])
				}
			}
			// The opposite quarter turn returns the original geometry.
			full, err := RotateSource(source, after.Inspection, turn.axis, -turn.degrees)
			if err != nil {
				t.Fatalf("rotate back: %v", err)
			}
			back, err := engine.Build(t.Context(), full)
			if err != nil {
				t.Fatalf("build restored scene: %v: %+v", err, back.Inspection)
			}
			for end := range 2 {
				for axis := range 3 {
					if math.Abs(back.Bounds[end][axis]-before.Bounds[end][axis]) > 1e-6 {
						t.Fatalf("round trip changed bounds: %v, want %v", back.Bounds, before.Bounds)
					}
				}
			}
		})
	}
}

func TestRotateSourceRejectsUnsupportedScenes(t *testing.T) {
	engine := testEngine(t)
	instances, err := engine.Build(t.Context(), `units("m")
p = box(1, 1, 1)
bar = inst(p, at=[(0, 0, 0), (3, 0, 0)])`)
	if err != nil {
		t.Fatalf("build instanced scene: %v: %+v", err, instances.Inspection)
	}
	source, err := RotateSource(`units("m")
p = box(1, 1, 1)
bar = inst(p, at=[(0, 0, 0), (3, 0, 0)])`, instances.Inspection, "y", 90)
	if err != nil {
		t.Fatalf("rotate instanced source: %v", err)
	}
	if _, err := engine.Build(t.Context(), source); !errors.Is(err, ErrInvalidSource) {
		t.Fatalf("instanced scene must not build as a rotated source: %v", err)
	}

	// A rebuilt scene that kept an instance untouched is refused before saving.
	untouched := instances.Inspection
	if err := VerifyRotation(instances.Inspection, untouched, "y", 90); !errors.Is(err, ErrRotateUnsupported) {
		t.Fatalf("unrotated scene passed verification: %v", err)
	}
	unknownUnit := instances.Inspection
	unknownUnit.Unit = "furlong"
	if _, err := RotateSource("p = box(1, 1, 1)", unknownUnit, "y", 90); !errors.Is(err, ErrRotateUnsupported) {
		t.Fatalf("unknown unit was accepted: %v", err)
	}
	noParts := instances.Inspection
	noParts.Parts = nil
	if _, err := RotateSource("p = box(1, 1, 1)", noParts, "y", 90); !errors.Is(err, ErrRotateUnsupported) {
		t.Fatalf("empty scene was accepted: %v", err)
	}
	for _, invalid := range []struct {
		axis    string
		degrees int
	}{{"", 90}, {"w", 90}, {"x", 45}, {"x", 450}} {
		if _, err := RotateSource("p = box(1, 1, 1)", instances.Inspection, invalid.axis, invalid.degrees); !errors.Is(err, ErrInvalidRequest) {
			t.Fatalf("axis %q with %d degrees was accepted: %v", invalid.axis, invalid.degrees, err)
		}
	}
}

func TestRotateSourceKeepsGroupsAndMaterials(t *testing.T) {
	engine := testEngine(t)
	const source = `units("mm")
body = box(20, 40, 60) | mat("paint", color=(0.7, 0.2, 0.1), metallic=0.3) | group("car/body")
roof = sphere(5) | move(0, 0, 35) | color(0.1, 0.1, 0.1) | group("car/top")`
	before, err := engine.Build(t.Context(), source)
	if err != nil {
		t.Fatalf("build grouped scene: %v: %+v", err, before.Inspection)
	}
	rotated, err := RotateSource(source, before.Inspection, "x", 90)
	if err != nil {
		t.Fatalf("rotate source: %v", err)
	}
	if !strings.Contains(rotated, "body = body | move(") || !strings.Contains(rotated, "roof = roof | move(") {
		t.Fatalf("every named part needs its own turn: %q", rotated)
	}
	after, err := engine.Build(t.Context(), rotated)
	if err != nil {
		t.Fatalf("build rotated grouped scene: %v: %+v", err, after.Inspection)
	}
	if err := VerifyRotation(before.Inspection, after.Inspection, "x", 90); err != nil {
		t.Fatalf("grouped scene did not rotate: %v", err)
	}
	if len(after.Materials) != len(before.Materials) || after.Materials[0].Name != "paint" {
		t.Fatalf("rotation lost the named material: %+v", after.Materials)
	}
	// The rotated source stays inside the engine's source budget.
	if _, err := RotateSource(strings.Repeat("a", MaxSourceBytes), before.Inspection, "x", 90); !errors.Is(err, ErrLimit) {
		t.Fatalf("oversized source was accepted: %v", err)
	}
}
