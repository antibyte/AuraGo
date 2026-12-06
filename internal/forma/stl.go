package forma

import (
	"encoding/binary"
	"math"
)

// MillimeterSTL converts a binary Forma export to Layerling's millimetre coordinates.
// Facet normals and the optional attribute bytes are independent of the model unit.
func MillimeterSTL(data []byte, unit string) ([]byte, error) {
	var factor float32
	switch unit {
	case "m":
		factor = 1000
	case "cm":
		factor = 10
	case "mm":
		factor = 1
	default:
		return nil, ErrInvalidFormat
	}
	if len(data) < 84 || len(data) > MaxArtifactBytes {
		return nil, ErrInvalidFormat
	}
	count := binary.LittleEndian.Uint32(data[80:84])
	if count == 0 || count > MaxTriangles || len(data) != 84+50*int(count) {
		return nil, ErrInvalidFormat
	}
	out := append([]byte(nil), data...)
	for facet := 84; facet < len(out); facet += 50 {
		for pos := facet + 12; pos < facet+48; pos += 4 {
			value := math.Float32frombits(binary.LittleEndian.Uint32(out[pos:])) * factor
			if math.IsNaN(float64(value)) || math.IsInf(float64(value), 0) {
				return nil, ErrInvalidFormat
			}
			binary.LittleEndian.PutUint32(out[pos:], math.Float32bits(value))
		}
	}
	return out, nil
}
