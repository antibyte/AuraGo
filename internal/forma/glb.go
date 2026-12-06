package forma

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"image/png"
	"math"
)

var errInvalidGLB = errors.New("invalid or non-contained Forma GLB")

// VerifyGLB checks the local geometry summary against the self-contained asset.
func (r BuildResult) VerifyGLB() error {
	if !r.OK || r.EngineVersion == "" {
		return errInvalidGLB
	}
	var geometry Inspection
	if err := inspectGLB(r.GLB, &geometry, observation{}); err != nil {
		return err
	}
	if geometry.Bounds != r.Bounds || geometry.Triangles != r.Triangles {
		return errInvalidGLB
	}
	return nil
}

type glbAccessor struct {
	BufferView    *int
	ByteOffset    int
	ComponentType int
	Count         int
	Type          string
}

type glbNode struct {
	Name        string
	Mesh        *int
	Matrix      json.RawMessage
	Translation []float64
	Scale       []float64
	Rotation    []float64
	Children    []int
}

type glbDocument struct {
	Asset   struct{ Version string }
	Buffers []struct {
		URI        json.RawMessage
		ByteLength int
	}
	Images         []struct{ URI json.RawMessage }
	ExtensionsUsed []string
	Scene          int
	Scenes         []struct{ Nodes []int }
	Nodes          []glbNode
	Meshes         []struct {
		Primitives []struct {
			Attributes map[string]int
			Indices    *int
			Mode       *int
			Material   *int
		}
	}
	Accessors   []glbAccessor
	BufferViews []struct {
		Buffer     int
		ByteOffset int
		ByteLength int
		ByteStride int
	}
	Materials []struct {
		Name string
		PBR  struct {
			BaseColor *[4]float64 `json:"baseColorFactor"`
		} `json:"pbrMetallicRoughness"`
	}
	bin []byte
}

func readGLB(data []byte) (glbDocument, error) {
	var doc glbDocument
	if len(data) < 28 || len(data) > MaxArtifactBytes ||
		string(data[:4]) != "glTF" || binary.LittleEndian.Uint32(data[4:8]) != 2 ||
		int(binary.LittleEndian.Uint32(data[8:12])) != len(data) {
		return doc, errInvalidGLB
	}
	jsonSize := int(binary.LittleEndian.Uint32(data[12:16]))
	if jsonSize <= 0 || jsonSize > maxMetadataBytes || jsonSize%4 != 0 ||
		jsonSize > len(data)-28 || string(data[16:20]) != "JSON" {
		return doc, errInvalidGLB
	}
	end := 20 + jsonSize
	binSize := int(binary.LittleEndian.Uint32(data[end : end+4]))
	if binSize <= 0 || binSize%4 != 0 || binSize != len(data)-end-8 ||
		!bytes.Equal(data[end+4:end+8], []byte{'B', 'I', 'N', 0}) {
		return doc, errInvalidGLB
	}

	if err := json.Unmarshal(data[20:end], &doc); err != nil {
		return doc, errInvalidGLB
	}
	if doc.Asset.Version != "2.0" || len(doc.Buffers) != 1 || len(doc.Buffers[0].URI) != 0 ||
		doc.Buffers[0].ByteLength > binSize || doc.Buffers[0].ByteLength < binSize-3 {
		return doc, errInvalidGLB
	}
	doc.bin = data[end+8 : end+8+doc.Buffers[0].ByteLength]
	for _, image := range doc.Images {
		if len(image.URI) != 0 {
			return doc, errInvalidGLB
		}
	}
	for _, ext := range doc.ExtensionsUsed {
		switch ext {
		case "KHR_materials_transmission", "KHR_materials_ior", "KHR_materials_emissive_strength":
		default:
			return doc, errInvalidGLB
		}
	}
	return doc, nil
}

func inspectGLB(data []byte, report *Inspection, obs observation) error {
	doc, err := readGLB(data)
	if err != nil {
		return err
	}
	if len(doc.Nodes) == 0 || len(doc.Nodes) > maxParts*16 || doc.Scene < 0 || doc.Scene >= len(doc.Scenes) {
		return errInvalidGLB
	}
	visited := make([]bool, len(doc.Nodes))
	names := make(map[string]bool)
	for _, root := range doc.Scenes[doc.Scene].Nodes {
		if err := doc.inspectNode(root, report, obs, visited, names); err != nil {
			return err
		}
	}
	for name := range obs.Parts {
		if !names[name] {
			return errInvalidGLB
		}
	}
	if report.Triangles == 0 {
		return errInvalidGLB
	}
	for _, material := range doc.Materials {
		color := [4]float64{1, 1, 1, 1}
		if material.PBR.BaseColor != nil {
			color = *material.PBR.BaseColor
		}
		report.Materials = append(report.Materials, Material{Name: material.Name, BaseColor: color})
	}
	return nil
}

func (d glbDocument) inspectNode(index int, report *Inspection, obs observation, visited []bool, names map[string]bool) error {
	if index < 0 || index >= len(d.Nodes) || visited[index] {
		return errInvalidGLB
	}
	visited[index] = true
	node := d.Nodes[index]
	if node.Mesh == nil {
		// Forma's hierarchy is made of untransformed group nodes and mesh leaves.
		if len(node.Matrix)+len(node.Rotation)+len(node.Scale)+len(node.Translation) != 0 {
			return errInvalidGLB
		}
		for _, child := range node.Children {
			if err := d.inspectNode(child, report, obs, visited, names); err != nil {
				return err
			}
		}
		return nil
	}
	if node.Name == "" || names[node.Name] || *node.Mesh < 0 || *node.Mesh >= len(d.Meshes) || len(node.Children) != 0 {
		return errInvalidGLB
	}
	if len(report.Parts) >= maxParts {
		return fmt.Errorf("%w: scene exceeds %d parts", ErrLimit, maxParts)
	}
	names[node.Name] = true
	part := Part{Name: node.Name}
	if topology, ok := obs.Parts[node.Name]; ok {
		part.Watertight = topology.Watertight
	}
	transform, err := nodeTransform(node)
	if err != nil {
		return err
	}
	for _, primitive := range d.Meshes[*node.Mesh].Primitives {
		positionIndex, ok := primitive.Attributes["POSITION"]
		if !ok || (primitive.Mode != nil && *primitive.Mode != 4) {
			return errInvalidGLB
		}
		position, vertices, err := d.readAccessor(positionIndex, 12)
		if err != nil || position.Type != "VEC3" || position.ComponentType != 5126 {
			return errInvalidGLB
		}
		count := position.Count
		if primitive.Indices != nil {
			idx := *primitive.Indices
			if idx < 0 || idx >= len(d.Accessors) || d.Accessors[idx].Type != "SCALAR" {
				return errInvalidGLB
			}
			count = d.Accessors[idx].Count
		}
		if count < position.Count || count%3 != 0 {
			return errInvalidGLB
		}
		if count/3 > MaxTriangles-report.Triangles {
			return ErrLimit
		}
		for offset := 0; offset < len(vertices); offset += 12 {
			var point [3]float64
			for axis := range 3 {
				bits := binary.LittleEndian.Uint32(vertices[offset+axis*4:])
				point[axis] = float64(math.Float32frombits(bits))
			}
			point = transform.apply(point)
			for axis, value := range point {
				if math.IsNaN(value) || math.IsInf(value, 0) {
					return errInvalidGLB
				}
				if part.Triangles == 0 && offset == 0 {
					part.Bounds[0][axis], part.Bounds[1][axis] = value, value
				} else {
					part.Bounds[0][axis] = min(part.Bounds[0][axis], value)
					part.Bounds[1][axis] = max(part.Bounds[1][axis], value)
				}
			}
		}
		part.Triangles += count / 3
		report.Triangles += count / 3
	}
	if part.Triangles == 0 {
		return errInvalidGLB
	}
	if len(report.Parts) == 0 {
		report.Bounds = part.Bounds
	} else {
		for axis := range 3 {
			report.Bounds[0][axis] = min(report.Bounds[0][axis], part.Bounds[0][axis])
			report.Bounds[1][axis] = max(report.Bounds[1][axis], part.Bounds[1][axis])
		}
	}
	report.Parts = append(report.Parts, part)
	return nil
}

func (d glbDocument) readAccessor(index, elementSize int) (glbAccessor, []byte, error) {
	if index < 0 || index >= len(d.Accessors) {
		return glbAccessor{}, nil, errInvalidGLB
	}
	a := d.Accessors[index]
	if a.BufferView == nil || *a.BufferView < 0 || *a.BufferView >= len(d.BufferViews) || a.Count <= 0 {
		return glbAccessor{}, nil, errInvalidGLB
	}
	v := d.BufferViews[*a.BufferView]
	if v.Buffer != 0 || v.ByteOffset < 0 || v.ByteLength < 0 || v.ByteOffset > len(d.bin)-v.ByteLength ||
		(v.ByteStride != 0 && v.ByteStride != elementSize) ||
		a.ByteOffset < 0 || a.ByteOffset > v.ByteLength || a.Count > (v.ByteLength-a.ByteOffset)/elementSize {
		return glbAccessor{}, nil, errInvalidGLB
	}
	start := v.ByteOffset + a.ByteOffset
	return a, d.bin[start : start+a.Count*elementSize], nil
}

type glbTransform struct {
	translation [3]float64
	scale       [3]float64
	rotation    [4]float64
}

func nodeTransform(node glbNode) (glbTransform, error) {
	t := glbTransform{scale: [3]float64{1, 1, 1}, rotation: [4]float64{0, 0, 0, 1}}
	if len(node.Matrix) != 0 ||
		(len(node.Translation) != 0 && len(node.Translation) != 3) ||
		(len(node.Scale) != 0 && len(node.Scale) != 3) ||
		(len(node.Rotation) != 0 && len(node.Rotation) != 4) {
		return t, errInvalidGLB
	}
	copy(t.translation[:], node.Translation)
	copy(t.scale[:], node.Scale)
	copy(t.rotation[:], node.Rotation)
	for _, coordinate := range t.scale {
		if coordinate == 0 {
			return t, errInvalidGLB
		}
	}
	return t, nil
}

func (t glbTransform) apply(position [3]float64) [3]float64 {
	x, y, z := position[0]*t.scale[0], position[1]*t.scale[1], position[2]*t.scale[2]
	qx, qy, qz, qw := t.rotation[0], t.rotation[1], t.rotation[2], t.rotation[3]
	// Rotate with the glTF quaternion, then translate in its Y-up frame.
	tx, ty, tz := 2*(qy*z-qz*y), 2*(qz*x-qx*z), 2*(qx*y-qy*x)
	return [3]float64{
		x + qw*tx + qy*tz - qz*ty + t.translation[0],
		y + qw*ty + qz*tx - qx*tz + t.translation[1],
		z + qw*tz + qx*ty - qy*tx + t.translation[2],
	}
}

func validatePNG(data []byte) error {
	if len(data) > maxPreviewBytes {
		return ErrLimit
	}
	dimensions, err := png.DecodeConfig(bytes.NewReader(data))
	if err != nil || dimensions.Width <= 0 || dimensions.Height <= 0 ||
		dimensions.Width > previewSize*2 || dimensions.Height > previewSize*2 {
		return errors.New("invalid Forma PNG preview")
	}
	return nil
}
