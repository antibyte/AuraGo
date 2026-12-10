package forma

import (
	"errors"
	"fmt"
	"math"
	"regexp"
	"strconv"
	"strings"
)

// ErrRotateUnsupported marks a model whose scene cannot be turned as a whole,
// for example a scene built from inst() instances.
var ErrRotateUnsupported = errors.New("Forma model cannot be rotated as a whole")

// sourceVariable matches the part names Forma-Pipe can reassign.
var sourceVariable = regexp.MustCompile(`^[A-Za-z_][A-Za-z0-9_]*$`)

// unitMeters converts a declared Forma unit into the metre frame of the GLB.
var unitMeters = map[string]float64{
	"m": 1, "cm": 0.01, "mm": 0.001, "um": 0.000001, "in": 0.0254, "ft": 0.3048,
}

// rotation is a quarter-turn multiple about one axis of the exported scene.
// The exported GLB is Y-up, the viewer shows that frame, so the axis is the
// one the user sees: X right, Y up, Z towards the viewer.
type rotation struct {
	axis    int
	quarter int
}

func newRotation(axis string, degrees int) (rotation, error) {
	axis = strings.ToLower(strings.TrimSpace(axis))
	index := strings.Index("xyz", axis)
	if len(axis) != 1 || index < 0 {
		return rotation{}, fmt.Errorf("%w: unknown rotation axis %q", ErrInvalidRequest, axis)
	}
	if degrees < -360 || degrees > 360 || degrees%90 != 0 {
		return rotation{}, fmt.Errorf("%w: rotation must be a multiple of 90 degrees within ±360", ErrInvalidRequest)
	}
	return rotation{axis: index, quarter: degrees / 90}, nil
}

// source returns the rotation in the Z-up Forma-Pipe frame. The export maps
// source (x, y, z) to scene (x, z, -y), so scene Y is source Z and scene Z is
// the negative source Y axis.
func (r rotation) source() (int, int, int) {
	degrees := r.quarter * 90
	switch r.axis {
	case 0:
		return degrees, 0, 0
	case 1:
		return 0, 0, degrees
	default:
		return 0, -degrees, 0
	}
}

// apply turns a scene point about a scene pivot.
func (r rotation) apply(point, pivot [3]float64) [3]float64 {
	cos, sin := 1.0, 0.0
	switch ((r.quarter % 4) + 4) % 4 {
	case 1:
		cos, sin = 0, 1
	case 2:
		cos, sin = -1, 0
	case 3:
		cos, sin = 0, -1
	}
	x, y, z := point[0]-pivot[0], point[1]-pivot[1], point[2]-pivot[2]
	switch r.axis {
	case 0:
		return [3]float64{pivot[0] + x, pivot[1] + y*cos - z*sin, pivot[2] + y*sin + z*cos}
	case 1:
		return [3]float64{pivot[0] + x*cos + z*sin, pivot[1] + y, pivot[2] - x*sin + z*cos}
	default:
		return [3]float64{pivot[0] + x*cos - y*sin, pivot[1] + x*sin + y*cos, pivot[2] + z}
	}
}

// RotateSource appends one reassignment per exported part so that the whole
// scene turns about the centre of its bounding box. The result builds to the
// same named parts with rotated geometry, keeps materials and groups, and
// stays the editable source of the new revision.
func RotateSource(source string, inspection Inspection, axis string, degrees int) (string, error) {
	turn, err := newRotation(axis, degrees)
	if err != nil {
		return "", err
	}
	scale, ok := unitMeters[strings.ToLower(strings.TrimSpace(inspection.Unit))]
	if !ok {
		return "", fmt.Errorf("%w: unknown unit %q", ErrRotateUnsupported, inspection.Unit)
	}
	if len(inspection.Parts) == 0 {
		return "", fmt.Errorf("%w: the scene has no parts", ErrRotateUnsupported)
	}
	pivot, err := sceneCentre(inspection.Bounds)
	if err != nil {
		return "", err
	}
	rx, ry, rz := turn.source()
	// Scene (x, y, z) in metres is source (x, -z, y) in source units.
	pivotX, pivotY, pivotZ := pivot[0]/scale, -pivot[2]/scale, pivot[1]/scale
	away := fmt.Sprintf("move(%s, %s, %s)", number(-pivotX), number(-pivotY), number(-pivotZ))
	turning := fmt.Sprintf("rot(%d, %d, %d)", rx, ry, rz)
	back := fmt.Sprintf("move(%s, %s, %s)", number(pivotX), number(pivotY), number(pivotZ))
	var out strings.Builder
	out.WriteString(source)
	if !strings.HasSuffix(source, "\n") {
		out.WriteString("\n")
	}
	for _, part := range inspection.Parts {
		if !sourceVariable.MatchString(part.Name) {
			return "", fmt.Errorf("%w: part %q is not a source variable", ErrRotateUnsupported, part.Name)
		}
		fmt.Fprintf(&out, "%s = %s | %s | %s | %s\n", part.Name, part.Name, away, turning, back)
	}
	if out.Len() > MaxSourceBytes {
		return "", fmt.Errorf("%w: the rotated source exceeds %d bytes", ErrLimit, MaxSourceBytes)
	}
	return out.String(), nil
}

// VerifyRotation reports whether a rebuilt scene is the rotated original. A
// quarter turn maps a bounding box onto a bounding box, so every part must
// keep its name and triangle count and reach exactly the rotated bounds.
func VerifyRotation(before, after Inspection, axis string, degrees int) error {
	turn, err := newRotation(axis, degrees)
	if err != nil {
		return err
	}
	pivot, err := sceneCentre(before.Bounds)
	if err != nil {
		return err
	}
	if len(after.Parts) != len(before.Parts) || after.Triangles != before.Triangles {
		return fmt.Errorf("%w: the rotated scene changed its parts", ErrRotateUnsupported)
	}
	original := make(map[string]Part, len(before.Parts))
	for _, part := range before.Parts {
		original[part.Name] = part
	}
	tolerance := boundsTolerance(before.Bounds, after.Bounds)
	for _, part := range after.Parts {
		was, ok := original[part.Name]
		if !ok || was.Triangles != part.Triangles {
			return fmt.Errorf("%w: part %q did not survive the rotation", ErrRotateUnsupported, part.Name)
		}
		want := rotatedBounds(was.Bounds, turn, pivot)
		for end := range 2 {
			for index := range 3 {
				if math.Abs(want[end][index]-part.Bounds[end][index]) > tolerance {
					return fmt.Errorf("%w: part %q did not rotate with the scene", ErrRotateUnsupported, part.Name)
				}
			}
		}
	}
	return nil
}

func sceneCentre(bounds [2][3]float64) ([3]float64, error) {
	var centre [3]float64
	for index := range 3 {
		low, high := bounds[0][index], bounds[1][index]
		if math.IsNaN(low) || math.IsNaN(high) || math.IsInf(low, 0) || math.IsInf(high, 0) || high < low {
			return centre, fmt.Errorf("%w: the scene has no usable bounds", ErrRotateUnsupported)
		}
		centre[index] = (low + high) / 2
	}
	return centre, nil
}

func rotatedBounds(bounds [2][3]float64, turn rotation, pivot [3]float64) [2][3]float64 {
	var out [2][3]float64
	first := true
	for _, x := range [2]float64{bounds[0][0], bounds[1][0]} {
		for _, y := range [2]float64{bounds[0][1], bounds[1][1]} {
			for _, z := range [2]float64{bounds[0][2], bounds[1][2]} {
				point := turn.apply([3]float64{x, y, z}, pivot)
				for index, value := range point {
					if first {
						out[0][index], out[1][index] = value, value
						continue
					}
					out[0][index] = min(out[0][index], value)
					out[1][index] = max(out[1][index], value)
				}
				first = false
			}
		}
	}
	return out
}

// boundsTolerance allows the float32 rounding of the exported vertices and
// still separates a rotated part from an untouched one.
func boundsTolerance(bounds ...[2][3]float64) float64 {
	largest := 0.0
	for _, box := range bounds {
		for _, corner := range box {
			for _, value := range corner {
				largest = max(largest, math.Abs(value))
			}
		}
	}
	return max(largest, 1e-9) * 1e-5
}

// number prints a source coordinate without an exponent, which Forma-Pipe
// does not accept in a call argument.
func number(value float64) string {
	if value == 0 {
		return "0"
	}
	return strconv.FormatFloat(value, 'f', -1, 64)
}
