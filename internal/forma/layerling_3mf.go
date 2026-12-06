package forma

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/xml"
	"fmt"
	"math"
	"strconv"
	"strings"
)

const (
	threeMFPath      = "3D/3dmodel.model"
	threeMFNamespace = "http://schemas.microsoft.com/3dmanufacturing/core/2015/02"
	maxThreeMFModel  = 96 << 20
)

type threeMFModel struct {
	XMLName   xml.Name `xml:"model"`
	Namespace string   `xml:"xmlns,attr,omitempty"`
	Unit      string   `xml:"unit,attr"`
	Lang      string   `xml:"xml:lang,attr,omitempty"`
	Resources struct {
		Palette *threeMFPalette `xml:"basematerials,omitempty"`
		Objects []threeMFObject `xml:"object"`
	} `xml:"resources"`
	Build struct {
		Items []struct {
			ID        int    `xml:"objectid,attr"`
			Transform string `xml:"transform,attr,omitempty"`
		} `xml:"item"`
	} `xml:"build"`
}

type threeMFObject struct {
	ID    int    `xml:"id,attr"`
	Name  string `xml:"name,attr"`
	Type  string `xml:"type,attr"`
	PID   int    `xml:"pid,attr,omitempty"`
	Index *int   `xml:"pindex,attr,omitempty"`
	Mesh  *struct {
		Source string `xml:",innerxml"`
	} `xml:"mesh"`
}

type threeMFPalette struct {
	ID   int           `xml:"id,attr"`
	Base []threeMFBase `xml:"base"`
}

type threeMFBase struct {
	Name  string `xml:"name,attr"`
	Color string `xml:"displaycolor,attr"`
}

// Layerling3MF adapts the engine's named 3MF objects for Layerling. The mesh
// topology stays intact. A common build transform changes units and scales
// every object's geometry and placement together. A zero footprint keeps size.
func Layerling3MF(ctx context.Context, data []byte, model Revision, widthMM, depthMM float64) ([]byte, float64, error) {
	if len(data) > MaxArtifactBytes {
		return nil, 0, ErrLimit
	}
	scale := 1.0
	if widthMM != 0 || depthMM != 0 {
		width := (model.Inspection.Bounds[1][0] - model.Inspection.Bounds[0][0]) * 1000
		depth := (model.Inspection.Bounds[1][2] - model.Inspection.Bounds[0][2]) * 1000
		for _, v := range []float64{widthMM, depthMM, width, depth} {
			if !(v > 0) || math.IsInf(v, 0) {
				return nil, 0, ErrInvalidFormat
			}
		}
		scale = min(1.0, widthMM/width, depthMM/depth)
		if scale == 0 {
			return nil, 0, ErrInvalidFormat
		}
	}
	pkg, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return nil, 0, fmt.Errorf("read Forma 3MF: %w", err)
	}
	colors, err := glbPartColors(model.GLB)
	if err != nil {
		return nil, 0, err
	}
	var out bytes.Buffer
	dst := zip.NewWriter(&out)
	seen := make(map[string]bool)
	for _, entry := range pkg.File {
		if err := ctx.Err(); err != nil {
			return nil, 0, err
		}
		if seen[entry.Name] {
			return nil, 0, ErrInvalidFormat
		}
		seen[entry.Name] = true
		switch entry.Name {
		case "[Content_Types].xml", "_rels/.rels":
			if err := dst.Copy(entry); err != nil {
				return nil, 0, err
			}
		case threeMFPath:
			if err := writeLayerlingModel(dst, entry, scale, colors); err != nil {
				return nil, 0, err
			}
		default:
			return nil, 0, ErrInvalidFormat
		}
	}
	if len(seen) != 3 {
		return nil, 0, ErrInvalidFormat
	}
	if err := dst.Close(); err != nil {
		return nil, 0, err
	}
	if out.Len() > MaxArtifactBytes {
		return nil, 0, ErrLimit
	}
	return out.Bytes(), scale, ctx.Err()
}

func writeLayerlingModel(dst *zip.Writer, entry *zip.File, scale float64, colors map[string]string) error {
	if entry.UncompressedSize64 > maxThreeMFModel {
		return ErrLimit
	}
	reader, err := entry.Open()
	if err != nil {
		return err
	}
	defer reader.Close()
	var model threeMFModel
	if err := xml.NewDecoder(reader).Decode(&model); err != nil {
		return fmt.Errorf("read Forma 3MF model: %w", err)
	}
	unitMM := 1.0
	switch model.Unit {
	case "millimeter":
	case "centimeter":
		unitMM = 10
	case "meter":
		unitMM = 1000
	default:
		return ErrInvalidFormat
	}
	objects := model.Resources.Objects
	if model.XMLName.Space != threeMFNamespace || len(objects) == 0 || len(objects) > maxParts ||
		len(objects) != len(model.Build.Items) || len(objects) != len(colors) || model.Resources.Palette != nil {
		return ErrInvalidFormat
	}
	ids := make(map[int]bool)
	names := make(map[string]bool)
	palette := &threeMFPalette{}
	indices := make(map[string]int)
	for i := range objects {
		obj := &objects[i]
		color, ok := colors[obj.Name]
		if !ok || names[obj.Name] || obj.ID < 1 || obj.ID > maxParts || ids[obj.ID] || obj.Mesh == nil {
			return ErrInvalidFormat
		}
		names[obj.Name], ids[obj.ID] = true, true
		palette.ID = max(palette.ID, obj.ID+1)
		index, ok := indices[color]
		if !ok {
			index = len(palette.Base)
			indices[color] = index
			palette.Base = append(palette.Base, threeMFBase{Name: color, Color: color})
		}
		obj.Index = &index
	}
	for i := range objects {
		objects[i].PID = palette.ID
	}
	model.Resources.Palette = palette
	for i := range model.Build.Items {
		item := &model.Build.Items[i]
		if !ids[item.ID] {
			return ErrInvalidFormat
		}
		delete(ids, item.ID)
		item.Transform, err = scaleThreeMFTransform(item.Transform, scale*unitMM)
		if err != nil {
			return err
		}
	}
	model.XMLName.Space = ""
	model.Namespace, model.Lang, model.Unit = threeMFNamespace, "en-US", "millimeter"
	writer, err := dst.Create(threeMFPath)
	if err != nil {
		return err
	}
	if _, err := writer.Write([]byte(xml.Header)); err != nil {
		return err
	}
	return xml.NewEncoder(writer).Encode(model)
}

func scaleThreeMFTransform(transform string, factor float64) (string, error) {
	matrix := strings.Fields(transform)
	if len(matrix) == 0 {
		matrix = strings.Fields("1 0 0 0 1 0 0 0 1 0 0 0")
	}
	if len(matrix) != 12 {
		return "", ErrInvalidFormat
	}
	for i, value := range matrix {
		x, err := strconv.ParseFloat(value, 64)
		x *= factor
		if err != nil || math.IsNaN(x) || math.IsInf(x, 0) {
			return "", ErrInvalidFormat
		}
		matrix[i] = strconv.FormatFloat(x, 'g', -1, 64)
	}
	return strings.Join(matrix, " "), nil
}

func glbPartColors(data []byte) (map[string]string, error) {
	doc, err := readGLB(data)
	if err != nil {
		return nil, err
	}
	colors := make(map[string]string)
	for _, node := range doc.Nodes {
		if node.Mesh == nil {
			continue
		}
		if *node.Mesh < 0 || *node.Mesh >= len(doc.Meshes) {
			return nil, errInvalidGLB
		}
		primitives := doc.Meshes[*node.Mesh].Primitives
		if len(primitives) == 0 {
			return nil, errInvalidGLB
		}
		color := "#FFFFFF"
		if material := primitives[0].Material; material != nil {
			if *material < 0 || *material >= len(doc.Materials) {
				return nil, errInvalidGLB
			}
			if rgba := doc.Materials[*material].PBR.BaseColor; rgba != nil {
				color = fmt.Sprintf("#%02X%02X%02X", sRGB8(rgba[0]), sRGB8(rgba[1]), sRGB8(rgba[2]))
			}
		}
		colors[node.Name] = color
	}
	return colors, nil
}

func sRGB8(linear float64) uint8 {
	linear = min(1, max(0, linear))
	if linear <= 0.0031308 {
		return uint8(math.Round(linear * 12.92 * 255))
	}
	return uint8(math.Round((1.055*math.Pow(linear, 1.0/2.4) - 0.055) * 255))
}
