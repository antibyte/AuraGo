package wbapp

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"

	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/service"
)

type Definition struct {
	Schema
	Actions map[string]Action `json:"actions,omitempty"`
}
type Action struct {
	Source   string            `json:"source,omitempty"`
	Function string            `json:"function,omitempty"`
	Fields   map[string]string `json:"fields,omitempty"`
	Grants   []string          `json:"grants,omitempty"`
	Image    []byte            `json:"image,omitempty"`
}

func Compile(ctx context.Context, files []service.File) (Definition, error) {
	var config struct {
		Backend Definition `json:"backend"`
	}
	if _, err := service.Project(files, ""); err != nil {
		return Definition{}, err
	}
	sources := map[string]string{}
	for _, f := range files {
		if f.Path == "wasbas.json" && json.Unmarshal([]byte(f.Text), &config) != nil {
			return Definition{}, fmt.Errorf("invalid wasbas.json")
		}
		if strings.HasPrefix(f.Path, "server/") && strings.HasSuffix(f.Path, ".bas") {
			sources[f.Path] = f.Text
		}
	}
	d := config.Backend
	if len(d.Actions) > 16 || d.Schema.Validate() != nil {
		return Definition{}, fmt.Errorf("invalid backend schema")
	}
	total := 0
	for name, a := range d.Actions {
		if err := ctx.Err(); err != nil {
			return Definition{}, err
		}
		if !ValidID(name) || !ValidID(a.Function) || a.Image != nil || !a.validGrants() {
			return Definition{}, fmt.Errorf("invalid action %q", name)
		}
		for key, kind := range a.Fields {
			if !ValidID(key) {
				return Definition{}, denied
			}
			switch kind {
			case "string", "number", "boolean", "object", "array":
			default:
				return Definition{}, fmt.Errorf("invalid field type")
			}
		}
		if a.Source == "" {
			a.Source = "server/api.bas"
		}
		source, ok := sources[a.Source]
		if !ok {
			return Definition{}, fmt.Errorf("missing server module for %s", name)
		}
		// The argument and response use reserved slots in the worker. They are
		// never interpolated into BASIC source or sent to the command recorder.
		wrapper := "\nDim wbReturnSlot As Integer\nwbReturnSlot = ServerCall(\"response\", " + a.Function + "(HostResult(-1)))\n"
		r := compiler.IR(ctx, project.Single("action.bas", source+wrapper), ir.L1, ir.ProfileNone)
		if r.Module == nil {
			return Definition{}, fmt.Errorf("cannot compile %s: %v", name, r.Diagnostics)
		}
		if ok, reason := safeModule(r.Module); !ok {
			return Definition{}, fmt.Errorf("%s in %s", reason, name)
		}
		image, e := ir.EncodeImage(r.Module)
		if e != nil {
			return Definition{}, e
		}
		total += len(image)
		if total > 8<<20 {
			return Definition{}, fmt.Errorf("server images too large")
		}
		a.Image = image
		a.Source = ""
		a.Function = ""
		d.Actions[name] = a
	}
	return d, nil
}

func (a Action) validGrants() bool {
	if len(a.Fields) > 32 || len(a.Grants) > 32 {
		return false
	}
	for _, grant := range a.Grants {
		if !slices.ContainsFunc(host.Services, func(s host.Service) bool { return s.Job && s.Capability == grant && grant != "server" }) {
			return false
		}
		if grant == "database.named_queries" && !slices.Contains(a.Grants, "database.read") {
			return false
		}
	}
	return true
}

// safeModule reports whether a server image only imports the allowed host modules. A false result carries the reason.
// A wb_par import (threads) is named first, so the author sees why instead of a generic refusal.
func safeModule(m *ir.Module) (bool, string) {
	for _, h := range m.Hosts {
		if h.Module == "wb_par" {
			return false, "threads are not available in server actions"
		}
		if h.Module == "wb_mic" || h.Module == "wb_cam" || h.Module == "wb_ai" {
			return false, "the microphone, the camera and AI models are not available in server actions"
		}
		if h.Module == "wb_tts" {
			return false, "speech output is not available in server actions"
		}
	}
	for _, h := range m.Hosts {
		if h.Registry < 0 || h.Registry >= len(host.Registry) {
			return false, "forbidden server import"
		}
		ref := host.Registry[h.Registry]
		if ref.Name != h.Name || ref.Module != h.Module || len(h.Params) != len(ref.Params) || len(h.Results) != len(ref.Results) {
			return false, "forbidden server import"
		}
		switch h.Module {
		case "wb", "wb_host", "wb_data":
		default:
			return false, "forbidden server import"
		}
	}
	return true, ""
}
func (a Action) accepts(raw string) bool {
	var input map[string]any
	if len(raw) > 64<<10 || json.Unmarshal([]byte(raw), &input) != nil || input == nil || len(input) != len(a.Fields) {
		return false
	}
	for k, kind := range a.Fields {
		match := ""
		switch input[k].(type) {
		case string:
			match = "string"
		case float64:
			match = "number"
		case bool:
			match = "boolean"
		case []any:
			match = "array"
		case map[string]any:
			match = "object"
		}
		if match == "" || match != kind {
			return false
		}
	}
	return true
}
