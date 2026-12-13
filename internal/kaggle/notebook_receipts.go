package kaggle

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"
)

// A notebook status read observes the latest session only. Do not start a
// second version (including a quick save) while the first is being tracked.
func (s *Service) reserveNotebookSlug(ctx context.Context, job Job, params map[string]any) error {
	slug := stringValue(params, "slug")
	if slug == "" {
		return errors.New("notebook slug must be owner/name")
	}
	jobs, err := s.Store.List(ctx)
	if err != nil {
		return err
	}
	for _, other := range jobs {
		if other.ID == job.ID || other.Operation != "save_kernel" || !strings.EqualFold(other.Account, job.Account) {
			continue
		}
		switch other.Status {
		case "queued", "running", "remote_running", "cancel_requested", "unknown":
		default:
			continue
		}
		var req Request
		var p map[string]any
		if json.Unmarshal(other.Request, &req) != nil || decodeResponse(req.Parameters, &p) != nil {
			continue
		}
		var result map[string]any
		_ = decodeResponse(other.Result, &result)
		owner, name, _ := notebookRef(stringValue(result, "ref"))
		if strings.EqualFold(slug, stringValue(p, "slug")) || strings.EqualFold(slug, owner+"/"+name) {
			return errors.New("another version of this Kaggle notebook is active or unresolved")
		}
	}
	return nil
}

const unverifiedNotebook = "Kaggle returned no verifiable notebook version. Check the run on Kaggle before releasing the slot."

func notebookReceipt(params, result map[string]any) (owner, slug string, version int64, ok bool) {
	owner, slug, ok = notebookRef(stringValue(result, "ref"))
	if !ok {
		owner, slug, ok = notebookRef(stringValue(params, "slug"))
	}
	if !ok {
		return "", "", 0, false
	}
	version, err := strconv.ParseInt(fmt.Sprint(result["versionNumber"]), 10, 64)
	return owner, slug, version, err == nil && version > 0
}

// Incomplete and legacy receipts must be recoverable even without credentials.
// A standalone cancellation acknowledgement is not itself a running session.
func (s *Service) reconcileReceipt(ctx context.Context, j Job) bool {
	if j.Status != "remote_running" && j.Status != "cancel_requested" {
		return false
	}
	if j.Operation == "api_cancel_benchmark_task_runs" || j.Operation == "cancel_kernel_session" {
		state := "completed"
		if j.Error != "" {
			state = "unknown"
		}
		_ = s.Store.update(ctx, j.ID, state, j.Progress, j.Result, j.Error)
		return true
	}
	if j.Operation != "save_kernel" {
		return false
	}
	var req Request
	var p, r map[string]any
	_ = json.Unmarshal(j.Request, &req)
	_ = decodeResponse(req.Parameters, &p)
	_ = decodeResponse(j.Result, &r)
	if _, _, _, ok := notebookReceipt(p, r); ok {
		return false
	}
	_ = s.Store.update(ctx, j.ID, "unknown", j.Progress, j.Result, unverifiedNotebook)
	return true
}

// Read metadata after the terminal status so an intervening save cannot
// cause a newer session's terminal status to be assigned to an older job.
func (s *Service) verifyNotebookVersion(ctx context.Context, c *Client, j Job, owner, slug string, version int64, timeout int) bool {
	op, _ := Lookup("notebooks", "get_kernel")
	raw, err := c.Call(ctx, op, map[string]string{"userName": owner, "kernelSlug": slug})
	var answer struct {
		Metadata struct {
			Current json.Number `json:"currentVersionNumber"`
		} `json:"metadata"`
	}
	if err == nil {
		err = json.Unmarshal(raw, &answer)
	}
	current, _ := answer.Metadata.Current.Int64()
	if err == nil && current == version {
		return true
	}
	created, _ := time.Parse(time.RFC3339Nano, j.Created)
	if current > version || time.Since(created) >= time.Duration(timeout)*time.Minute {
		msg := unverifiedNotebook
		if current > version {
			msg = "A newer notebook version exists. Check this run on Kaggle before releasing the slot."
		}
		_ = s.Store.update(ctx, j.ID, "unknown", j.Progress, j.Result, msg)
	}
	return false
}
