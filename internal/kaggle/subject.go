package kaggle

import (
	"encoding/json"
	"strings"

	"aurago/internal/security"
)

// JobSubject names what a job works on. It is derived from a fixed whitelist of the stored request
// and never carries tokens, contents, descriptions or URLs.
type JobSubject struct {
	Ref     string `json:"ref,omitempty"`
	Title   string `json:"title,omitempty"`
	File    string `json:"file,omitempty"`
	Project string `json:"project_id,omitempty"`
	Run     bool   `json:"run,omitempty"`
}

const subjectRunes = 200

type subjectFields map[string]json.RawMessage

func (f subjectFields) text(key string) string {
	var v string
	if json.Unmarshal(f[key], &v) != nil {
		return ""
	}
	return v
}

func (f subjectFields) object(key string) subjectFields {
	var v subjectFields
	_ = json.Unmarshal(f[key], &v)
	return v
}

// first returns the first element of a list.
func (f subjectFields) first(key string) subjectFields {
	var v []subjectFields
	if json.Unmarshal(f[key], &v) != nil || len(v) == 0 {
		return nil
	}
	return v[0]
}

func joinRef(parts ...string) string {
	for _, p := range parts {
		if p == "" {
			return ""
		}
	}
	return strings.Join(parts, "/")
}

// frameworkName writes an SDK framework enum as Kaggle model references do (MODEL_FRAMEWORK_PY_TORCH: pyTorch).
func frameworkName(enum string) string {
	words := strings.Split(strings.ToLower(strings.TrimPrefix(enum, "MODEL_FRAMEWORK_")), "_")
	if words[0] == "unspecified" {
		return ""
	}
	for i := 1; i < len(words); i++ {
		if words[i] != "" {
			words[i] = strings.ToUpper(words[i][:1]) + words[i][1:]
		}
	}
	return strings.Join(words, "")
}

func subjectText(v string) string {
	if strings.Contains(v, "://") {
		return ""
	}
	runes := []rune(security.Scrub(v))
	if len(runes) > subjectRunes {
		runes = runes[:subjectRunes]
	}
	return string(runes)
}

func jobSubject(domain, operation string, request []byte) *JobSubject {
	op, ok := operations[domain+"/"+operation]
	var req Request
	if !ok || op.Grant == "read" || json.Unmarshal(request, &req) != nil {
		return nil
	}
	var p subjectFields
	_ = json.Unmarshal(req.Parameters, &p)
	var s JobSubject
	switch domain {
	case "datasets":
		switch operation {
		case "create_dataset":
			s.Ref, s.Title = joinRef(p.text("ownerSlug"), p.text("slug")), p.text("title")
		case "upload_dataset_file":
			s.File = p.text("fileName")
		case "update_dataset_metadata", "create_dataset_version", "delete_dataset", "download_dataset":
			s.Ref, s.File = joinRef(p.text("ownerSlug"), p.text("datasetSlug")), p.text("fileName")
		}
	case "models":
		owner, model := p.text("ownerSlug"), p.text("modelSlug")
		switch operation {
		case "create_model":
			s.Ref, s.Title = joinRef(owner, p.text("slug")), p.text("title")
		case "upload_model_file":
			s.File = p.text("fileName")
		case "update_model", "delete_model":
			s.Ref = joinRef(owner, model)
		case "create_model_instance", "create_model_instance_version", "update_model_instance", "delete_model_instance", "delete_model_instance_version", "download_model_instance_version":
			variation := p
			if operation == "create_model_instance" {
				variation = p.object("body")
			}
			s.Ref = joinRef(owner, model, frameworkName(variation.text("framework")), variation.text("instanceSlug"))
			if s.Ref == "" {
				s.Ref = joinRef(owner, model)
			}
			s.File = p.text("path")
		}
	case "notebooks":
		var owner, slug string
		switch operation {
		case "save_kernel":
			s.Ref, s.Title = p.text("slug"), p.text("newTitle")
			if o, n, ok := notebookRef(s.Ref); ok {
				s.Ref = o + "/" + n
			}
			s.Run = p.text("kernelExecutionType") == "SAVE_AND_RUN_ALL"
		case "delete_kernel", "get_kernel_session_logs_stream":
			owner, slug = p.text("userName"), p.text("kernelSlug")
		case "download_kernel_output":
			owner, slug, s.File = p.text("ownerSlug"), p.text("kernelSlug"), p.text("filePath")
		}
		if slug != "" {
			if s.Ref = joinRef(owner, slug); s.Ref == "" {
				s.Ref = slug
			}
		}
	case "competitions":
		s.Ref, s.File = p.text("competitionName"), p.text("fileName")
	case "benchmarks":
		switch operation {
		case "create_benchmark_task":
			slug := p.text("slug")
			s.Ref = slug[strings.LastIndex(slug, "/")+1:]
		case "update_benchmark_task", "update_benchmark_task_version", "publish_benchmark_task":
			s.Ref = p.object("slug").text("taskSlug")
		case "batch_schedule_benchmark_task_runs":
			s.Ref = p.first("taskSlugs").text("taskSlug")
		case "api_cancel_benchmark_task_runs":
			s.Ref = p.object("taskSlugs").first("slugs").text("taskSlug")
		}
		s.Run = op.Grant == "execute"
	}
	// The client's project file may be any string; only a project filename is shown.
	if s.File == "" && validFile(req.File) {
		s.File = req.File
	}
	if validID(req.ProjectID) {
		s.Project = req.ProjectID
	}
	s.Ref, s.Title, s.File = subjectText(s.Ref), subjectText(s.Title), subjectText(s.File)
	if s == (JobSubject{}) {
		return nil
	}
	return &s
}
