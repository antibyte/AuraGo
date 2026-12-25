package forma

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"unicode/utf8"
)

const (
	MaxSourceBytes   = 64 << 10
	MaxArtifactBytes = 16 << 20
	MaxTriangles     = 250_000
	maxParts         = 64
	maxMetadataBytes = 512 << 10
	maxPreviewBytes  = 2 << 20
	previewSize      = 384
	maxDiagnostics   = 32
)

var (
	ErrInvalidSource = errors.New("invalid Forma-Pipe source")
	ErrInvalidFormat = errors.New("unsupported Forma export format")
	ErrBusy          = errors.New("Forma engine is busy")
	ErrLimit         = errors.New("Forma resource limit exceeded")
)

type Diagnostic struct {
	Severity string `json:"severity"`
	Code     string `json:"code"`
	Message  string `json:"message"`
	Line     int    `json:"line,omitempty"`
	Part     string `json:"part,omitempty"`
}

type Part struct {
	Name       string        `json:"name"`
	Triangles  int           `json:"triangles"`
	Bounds     [2][3]float64 `json:"bounds"`
	Watertight bool          `json:"watertight"`
}

type Material struct {
	Name      string     `json:"name"`
	BaseColor [4]float64 `json:"base_color"`
}

type Inspection struct {
	OK            bool          `json:"ok"`
	Parts         []Part        `json:"parts"`
	Bounds        [2][3]float64 `json:"bounds"`
	Triangles     int           `json:"triangles"`
	Materials     []Material    `json:"materials"`
	Diagnostics   []Diagnostic  `json:"diagnostics"`
	Text          string        `json:"text"`
	Unit          string        `json:"unit"`
	EngineVersion string        `json:"engine_version"`
}

type BuildResult struct {
	Inspection
	GLB        []byte `json:"-"`
	PNG        []byte `json:"-"`
	sourceHash [32]byte
}

type observation struct {
	OK       bool   `json:"ok"`
	Text     string `json:"text"`
	Warnings []string
	Parts    map[string]struct {
		Triangles         int  `json:"tris"`
		Watertight        bool `json:"watertight"`
		ConsistentWinding bool `json:"consistent_winding"`
		NonManifoldEdges  int  `json:"non_manifold_edges"`
		NonManifoldVerts  int  `json:"non_manifold_verts"`
		NonFiniteVertices int  `json:"nan_verts"`
	}
}

func (e *Engine) Build(ctx context.Context, source string) (BuildResult, error) {
	return e.build(ctx, source, true)
}

func (e *Engine) Inspect(ctx context.Context, source string) (Inspection, error) {
	result, err := e.build(ctx, source, false)
	return result.Inspection, err
}

func (e *Engine) build(ctx context.Context, source string, preview bool) (BuildResult, error) {
	result := BuildResult{Inspection: Inspection{
		EngineVersion: Version,
		Parts:         []Part{}, Materials: []Material{}, Diagnostics: []Diagnostic{},
	}}
	if err := validateSource(source); err != nil {
		result.addDiagnostic(Diagnostic{Severity: "error", Code: "FORMA_SOURCE", Message: err.Error()})
		return result, err
	}
	err := e.run(ctx, func(ctx context.Context, w guest) error {
		id, obs, err := w.evaluate(ctx, source)
		if err != nil {
			var invalid guestError
			if errors.As(err, &invalid) {
				return result.sourceError(invalid.Error())
			}
			return err
		}
		result.Text = diagnosticText(obs.Text)
		_, unit, _ := strings.Cut(strings.SplitN(obs.Text, "\n", 2)[0], " unit=")
		if unit == "" {
			unit = "m"
		}
		result.Unit = unit
		for _, warning := range obs.Warnings {
			result.addDiagnostic(Diagnostic{Severity: "warning", Code: "FORMA_WARNING", Message: warning})
		}

		glb, err := w.result(ctx, MaxArtifactBytes, "sculta_session_export_scene", id)
		if err != nil {
			var invalid guestError
			if errors.As(err, &invalid) {
				return result.sourceError(invalid.Error())
			}
			return err
		}
		if err := inspectGLB(glb, &result.Inspection, obs); err != nil {
			return err
		}
		if err := w.lint(ctx, id, &result.Inspection); err != nil {
			return err
		}
		if preview {
			png, err := w.result(ctx, maxPreviewBytes, "sculta_session_export_scene_png", id, previewSize)
			if err != nil {
				return err
			}
			if err := validatePNG(png); err != nil {
				return err
			}
			result.PNG = png
			result.GLB = glb
			result.sourceHash = sha256.Sum256([]byte(source))
		}
		return nil
	})
	result.OK = err == nil
	if err != nil {
		result.GLB = nil
		result.PNG = nil
	}
	return result, err
}

// Reference returns the reference embedded in the pinned Forma runtime.
func (e *Engine) Reference(ctx context.Context, topic string) (string, error) {
	if len(topic) > 64 {
		return "", ErrInvalidRequest
	}
	var text []byte
	err := e.run(ctx, func(ctx context.Context, w guest) error {
		var err error
		if topic == "" {
			text, err = w.result(ctx, MaxSourceBytes, "sculta_spec", 0, 0)
			return err
		}
		ptr, size, err := w.input(ctx, topic)
		if err != nil {
			return err
		}
		text, err = w.result(ctx, MaxSourceBytes, "sculta_spec_topic", ptr, size)
		var unknownTopic guestError
		if errors.As(err, &unknownTopic) {
			return fmt.Errorf("%w: %s", ErrInvalidRequest, unknownTopic)
		}
		return err
	})
	return string(text), err
}

func (e *Engine) Export(ctx context.Context, source, format string) ([]byte, error) {
	format = strings.ToLower(strings.TrimPrefix(format, "."))
	switch format {
	case "forma", "glb", "png", "stl", "3mf":
	default:
		return nil, ErrInvalidFormat
	}
	if err := validateSource(source); err != nil {
		return nil, err
	}
	var data []byte
	err := e.run(ctx, func(ctx context.Context, w guest) error {
		id, obs, err := w.evaluate(ctx, source)
		if err != nil {
			return err
		}
		glb, err := w.result(ctx, MaxArtifactBytes, "sculta_session_export_scene", id)
		if err != nil {
			return err
		}
		if err := inspectGLB(glb, &Inspection{}, obs); err != nil {
			return err
		}
		switch format {
		case "forma":
			data = []byte(source)
		case "glb":
			data = glb
		case "png":
			data, err = w.result(ctx, maxPreviewBytes, "sculta_session_export_scene_png", id, previewSize)
			if err == nil {
				err = validatePNG(data)
			}
		default:
			ptr, size, inputErr := w.input(ctx, format)
			if inputErr != nil {
				return inputErr
			}
			data, err = w.result(ctx, MaxArtifactBytes, "sculta_session_export_scene_format", id, ptr, size)
		}
		return err
	})
	if err != nil {
		var invalid guestError
		if errors.As(err, &invalid) {
			return nil, fmt.Errorf("%w: %s", ErrInvalidSource, invalid)
		}
		return nil, err
	}
	return data, nil
}

func validateSource(source string) error {
	if len(source) > MaxSourceBytes {
		return fmt.Errorf("%w: source exceeds %d bytes", ErrLimit, MaxSourceBytes)
	}
	if strings.TrimSpace(source) == "" || !utf8.ValidString(source) || strings.ContainsRune(source, 0) {
		return fmt.Errorf("%w: expected non-empty UTF-8", ErrInvalidSource)
	}
	return nil
}

func (w guest) evaluate(ctx context.Context, source string) (uint64, observation, error) {
	var obs observation
	id, err := w.call(ctx, "sculta_session_new")
	if err != nil {
		return 0, obs, err
	}
	ptr, size, err := w.input(ctx, source)
	if err != nil {
		return 0, obs, err
	}
	// Dialect = Forma-Pipe, strict manifold validation = true.
	raw, err := w.result(ctx, maxMetadataBytes, "sculta_session_eval", id, ptr, size, 0, 1)
	if err != nil {
		return 0, obs, err
	}
	if err := json.Unmarshal(raw, &obs); err != nil {
		return 0, obs, fmt.Errorf("decode Forma observation: %w", err)
	}
	if !obs.OK {
		return 0, obs, guestError(diagnosticText(obs.Text))
	}
	if len(obs.Parts) > maxParts {
		return 0, obs, fmt.Errorf("%w: scene exceeds %d parts", ErrLimit, maxParts)
	}
	total := 0
	for name, part := range obs.Parts {
		if !part.Watertight || !part.ConsistentWinding || part.NonManifoldEdges != 0 ||
			part.NonManifoldVerts != 0 || part.NonFiniteVertices != 0 || part.Triangles <= 0 {
			return 0, obs, guestError(fmt.Sprintf("Part %q is not a finite, watertight manifold mesh.", name))
		}
		if part.Triangles > MaxTriangles-total {
			return 0, obs, fmt.Errorf("%w: scene exceeds %d triangles", ErrLimit, MaxTriangles)
		}
		total += part.Triangles
	}
	return id, obs, nil
}

func (w guest) lint(ctx context.Context, id uint64, result *Inspection) error {
	raw, err := w.result(ctx, maxMetadataBytes, "sculta_session_lint", id, 1)
	if err != nil {
		return err
	}
	var report struct{ Findings []Diagnostic }
	if err := json.Unmarshal(raw, &report); err != nil {
		return fmt.Errorf("decode Forma lint: %w", err)
	}
	for _, finding := range report.Findings {
		if finding.Severity == "warn" {
			finding.Severity = "warning"
		}
		result.addDiagnostic(finding)
	}
	return nil
}

func (i *Inspection) addDiagnostic(d Diagnostic) {
	if len(i.Diagnostics) < maxDiagnostics {
		d.Message = diagnosticText(d.Message)
		i.Diagnostics = append(i.Diagnostics, d)
	}
}

var sourceLine = regexp.MustCompile(`(?i)\bline\s+([0-9]+)\b`)

func (i *Inspection) sourceError(message string) error {
	line := 0
	if parts := sourceLine.FindStringSubmatch(message); len(parts) == 2 {
		line, _ = strconv.Atoi(parts[1])
	}
	i.addDiagnostic(Diagnostic{Severity: "error", Code: "FORMA_SOURCE", Message: message, Line: line})
	return fmt.Errorf("%w: %s", ErrInvalidSource, diagnosticText(message))
}

func diagnosticText(s string) string {
	const maxText = 8192
	if len(s) > maxText {
		s = s[:maxText]
	}
	return strings.TrimSpace(strings.ToValidUTF8(s, ""))
}
