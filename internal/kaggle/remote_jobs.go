package kaggle

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"
)

// identityTTL is how long the account name of one credential set is reused by the status poll and the log read.
const identityTTL = 5 * time.Minute

// identityCache keeps the last identity answer. The key hashes the credentials, so a credentials change misses.
type identityCache struct {
	mu      sync.Mutex
	key     string
	account string
	at      time.Time
}

// cachedIdentity returns the account of the current credentials, asking Kaggle at most every identityTTL.
// Only the poll and the log read use it; a mutation always asks Kaggle itself.
func (s *Service) cachedIdentity(ctx context.Context, snap Snapshot, c *Client) (string, error) {
	sum := sha256.Sum256([]byte(snap.Config.AuthMode + "|" + snap.Config.Token + "|" + snap.Config.Username + "|" + snap.Config.LegacyKey))
	key := hex.EncodeToString(sum[:])
	s.identity.mu.Lock()
	if s.identity.key == key && s.identity.account != "" && time.Since(s.identity.at) < identityTTL {
		account := s.identity.account
		s.identity.mu.Unlock()
		return account, nil
	}
	s.identity.mu.Unlock()
	account, err := c.Identity(ctx)
	if err != nil {
		return "", err
	}
	s.identity.mu.Lock()
	s.identity.key, s.identity.account, s.identity.at = key, account, time.Now()
	s.identity.mu.Unlock()
	return account, nil
}

func (s *Service) pollRemote() {
	ctx, cancel := context.WithTimeout(s.ctx, 45*time.Second)
	defer cancel()
	jobs, err := s.Store.List(ctx)
	if err != nil {
		return
	}
	tracked := jobs[:0]
	for _, j := range jobs {
		if s.reconcileReceipt(ctx, j) {
			continue
		}
		if j.Status == "remote_running" || j.Status == "cancel_requested" {
			tracked = append(tracked, j)
		}
	}
	if len(tracked) == 0 {
		return
	}
	snap, c, err := s.client()
	if err != nil || !snap.Access.Network {
		return
	}
	account, err := s.cachedIdentity(ctx, snap, c)
	if err != nil {
		return
	}
	for _, j := range tracked {
		if !strings.EqualFold(j.Account, account) {
			// The verified account differs: this run can neither be read nor cancelled from here.
			// Unknown lets the administrator resolution release its compute slot.
			_ = s.Store.update(ctx, j.ID, "unknown", j.Progress, j.Result, fmt.Sprintf("This run belongs to the previous Kaggle account %q; check it on Kaggle", j.Account))
			continue
		}
		if j.Domain == "benchmarks" && j.Status == "remote_running" {
			created, e := time.Parse(time.RFC3339Nano, j.Created)
			if e == nil && time.Since(created) >= time.Duration(snap.Config.RemoteTimeoutMinutes)*time.Minute {
				_ = s.cancelRemote(ctx, j)
				if refreshed, e := s.Store.Get(ctx, j.ID); e == nil {
					j = refreshed
				}
			}
		}
		var req Request
		var p, r map[string]any
		if json.Unmarshal(j.Request, &req) != nil || decodeResponse(req.Parameters, &p) != nil || decodeResponse(j.Result, &r) != nil {
			continue
		}
		if j.Domain == "notebooks" {
			_ = s.pollNotebook(ctx, c, j, p, r, account, snap.Config.RemoteTimeoutMinutes)
		} else if j.Domain == "benchmarks" {
			op, _ := Lookup("benchmarks", "list_benchmark_task_runs")
			tasks, _ := p["taskSlugs"].([]any)
			expected := benchmarkRunIDs(r)
			if len(tasks) == 0 || len(expected) == 0 {
				continue
			}
			states := map[string]string{}
			for _, task := range tasks {
				query := map[string]any{"taskSlug": task, "pageSize": 100}
				for page := 0; page < 20; page++ {
					b, e := c.Call(ctx, op, query)
					if e != nil {
						break
					}
					var response struct {
						Runs []map[string]any `json:"runs"`
						Next string           `json:"nextPageToken"`
					}
					if decodeResponse(b, &response) != nil {
						break
					}
					for _, run := range response.Runs {
						id := fmt.Sprint(run["id"])
						if expected[id] {
							states[id] = remoteState(stringValue(run, "state"))
						}
					}
					if response.Next == "" {
						break
					}
					query["pageToken"] = response.Next
				}
			}
			if len(states) != len(expected) {
				continue
			}
			status := "completed"
			for _, state := range states {
				if state == "" {
					status = ""
					break
				}
				if state == "failed" {
					status = "failed"
				}
				if state == "cancelled" && status == "completed" {
					status = "cancelled"
				}
			}
			if status != "" {
				s.Store.update(ctx, j.ID, status, j.Progress, j.Result, "")
			}
		}
	}
}

// notebookGoneGrace is how old a notebook job must be before a 403 for the own notebook means it was deleted.
var notebookGoneGrace = 2 * time.Minute

// A single 403 is not proof: Kaggle has answered one for a live notebook. The own notebook counts as gone only after
// notFoundNeeded not-found answers in a row that span at least notFoundSpan. The run is kept in the stored job result
// (not_found_count, not_found_since), so a restart does not lose it; a status read that answers resets it.
var (
	notFoundNeeded = 3
	notFoundSpan   = 60 * time.Second
)

// The messages of a job that endMissingNotebook ends. Other packages tell the two endings apart by them.
const (
	NotebookGoneMessage  = "The Kaggle notebook no longer exists"
	NotebookNoRunMessage = "Kaggle reports no run for this notebook"
)

const (
	notFoundCountKey = "not_found_count"
	notFoundSinceKey = "not_found_since"
)

// notebookRef splits a Kaggle notebook reference into owner and slug. save_kernel answers "/code/<owner>/<slug>",
// get_kernel and the request slug use "<owner>/<slug>".
func notebookRef(ref string) (owner, slug string, ok bool) {
	ref = strings.TrimPrefix(ref, "/")
	ref = strings.TrimPrefix(ref, "code/")
	parts := strings.Split(ref, "/")
	if len(parts) != 2 || parts[0] == "" || parts[1] == "" {
		return "", "", false
	}
	return parts[0], parts[1], true
}

// endMissingNotebook handles a not-found status read of a notebook job. The own notebook is gone when the 403 repeats
// (see notFoundNeeded) past the grace; Kaggle shows no run for it once the job is older than the remote timeout (any
// 403 or 404). Otherwise the answer is only counted and the job keeps waiting.
func (s *Service) endMissingNotebook(ctx context.Context, j Job, r map[string]any, owner, account string, readErr error, timeoutMinutes int) {
	created, err := time.Parse(time.RFC3339Nano, j.Created)
	if err != nil {
		return
	}
	age := time.Since(created)
	var api *APIError
	errors.As(readErr, &api)
	message := ""
	counted := false
	if api != nil && api.Status == 403 && strings.EqualFold(owner, account) {
		now := time.Now().UTC()
		count := 0.0
		switch v := r[notFoundCountKey].(type) {
		case float64:
			count = v
		case json.Number:
			count, _ = v.Float64()
		}
		since, perr := time.Parse(time.RFC3339Nano, stringValue(r, notFoundSinceKey))
		if count < 1 || perr != nil {
			count, since = 0, now
		}
		count++
		if int(count) >= notFoundNeeded && now.Sub(since) >= notFoundSpan && age >= notebookGoneGrace {
			message = NotebookGoneMessage
		} else {
			r[notFoundCountKey], r[notFoundSinceKey] = count, since.Format(time.RFC3339Nano)
			counted = true
		}
	}
	if message == "" && timeoutMinutes > 0 && age >= time.Duration(timeoutMinutes)*time.Minute {
		message = NotebookNoRunMessage
	}
	if message == "" {
		if counted {
			b, _ := json.Marshal(r)
			s.Store.update(ctx, j.ID, j.Status, j.Progress, cleanOutput(b), j.Error)
		}
		return
	}
	status := "failed"
	if j.Status == "cancel_requested" {
		status = "cancelled"
	}
	delete(r, notFoundCountKey)
	delete(r, notFoundSinceKey)
	r["remote_status"] = "NOT_FOUND"
	b, _ := json.Marshal(r)
	s.Store.update(ctx, j.ID, status, j.Progress, cleanOutput(b), message)
}

func remoteState(v string) string {
	v = strings.ToUpper(v)
	switch {
	case v == "COMPLETE" || v == "COMPLETED" || strings.HasSuffix(v, "_SUCCEEDED") || strings.HasSuffix(v, "_COMPLETED"):
		return "completed"
	case v == "ERROR" || v == "FAILED" || strings.HasSuffix(v, "_FAILED") || strings.HasSuffix(v, "_ERRORED"):
		return "failed"
	case v == "CANCELLED" || v == "CANCELED" || v == "CANCEL_ACKNOWLEDGED" || strings.HasSuffix(v, "_CANCELLED"):
		return "cancelled"
	}
	return ""
}
func benchmarkRunIDs(r map[string]any) map[string]bool {
	ids := map[string]bool{}
	items, _ := r["results"].([]any)
	for _, item := range items {
		m, _ := item.(map[string]any)
		if m["runId"] != nil {
			ids[fmt.Sprint(m["runId"])] = true
		}
	}
	return ids
}

func benchmarkAcceptance(raw json.RawMessage) (string, string) {
	var response map[string]any
	if decodeResponse(raw, &response) != nil {
		return "unknown", "Kaggle returned no verifiable benchmark receipt; do not replay"
	}
	results, _ := response["results"].([]any)
	allSkipped := len(results) > 0
	missingID := false
	for _, item := range results {
		r, _ := item.(map[string]any)
		scheduled, known := r["runScheduled"].(bool)
		if !known || scheduled {
			allSkipped = false
			if r["runId"] == nil || fmt.Sprint(r["runId"]) == "0" {
				missingID = true
			}
		}
	}
	if allSkipped {
		return "failed", "Kaggle skipped the requested benchmark run; inspect the receipt"
	}
	if missingID || len(benchmarkRunIDs(response)) == 0 {
		return "unknown", "Kaggle returned no verifiable benchmark run ID; do not replay"
	}
	return "remote_running", ""
}

func (s *Service) cancelRemote(ctx context.Context, j Job) error {
	snap, c, err := s.client()
	if err != nil {
		return err
	}
	if !snap.Access.Admin || !snap.Access.Network {
		return errors.New("administrative cancellation is unavailable")
	}
	account, err := c.Identity(ctx)
	if err != nil {
		return err
	}
	if !strings.EqualFold(account, j.Account) {
		return errors.New("job belongs to another Kaggle account")
	}
	_, err = s.sendCancellation(ctx, c, j, true)
	return err
}

func (s *Service) sendCancellation(ctx context.Context, c *Client, j Job, includeActive bool) (json.RawMessage, error) {
	var r map[string]any
	decodeResponse(j.Result, &r)
	var op Operation
	var params map[string]any
	if j.Domain == "notebooks" {
		if r["kernelSessionId"] == nil {
			return nil, errors.New("Kaggle did not return a verifiable session ID; cancel this run on Kaggle")
		}
		op, _ = Lookup("notebooks", "cancel_kernel_session")
		params = map[string]any{"kernelSessionId": r["kernelSessionId"]}
	} else if j.Domain == "benchmarks" {
		ids := benchmarkRunIDs(r)
		if len(ids) == 0 {
			return nil, errors.New("Kaggle did not return run IDs")
		}
		values := []any{}
		for id := range ids {
			values = append(values, json.Number(id))
		}
		op, _ = Lookup("benchmarks", "api_cancel_benchmark_task_runs")
		params = map[string]any{"runIds": map[string]any{"ids": values}, "includeActive": includeActive}
	} else {
		return nil, errors.New("job does not support remote cancellation")
	}
	raw, _ := json.Marshal(params)
	_, typed, err := Decode(op, raw)
	if err != nil {
		return nil, err
	}
	claimed, err := s.Store.claimCancellation(ctx, j.ID)
	if err != nil {
		return nil, err
	}
	if !claimed {
		current, err := s.Store.Get(ctx, j.ID)
		if err != nil {
			return nil, err
		}
		if current.Status != "cancel_requested" {
			return nil, errors.New("job is not active")
		}
		return json.RawMessage(`{"alreadyRequested":true}`), nil
	}
	response, err := c.Call(ctx, op, typed)
	if err != nil {
		final, done := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
		defer done()
		_ = s.Store.update(final, j.ID, "cancel_requested", j.Progress, j.Result, PublicError(err))
	}
	return response, err
}

// Keep the catalog acknowledgement separate from each original run. The same
// durable claim also protects Jobs, runtime cancellation and the timeout path.
func (s *Service) cancelTracked(ctx context.Context, c *Client, op Operation, p map[string]any, account string) (json.RawMessage, error) {
	jobs, err := s.Store.List(ctx)
	if err != nil {
		return nil, err
	}
	wanted := map[string]bool{}
	if op.Name == "cancel_kernel_session" {
		wanted[fmt.Sprint(p["kernelSessionId"])] = true
	} else {
		wrapper, _ := p["runIds"].(map[string]any)
		ids, _ := wrapper["ids"].([]any)
		for _, id := range ids {
			wanted[fmt.Sprint(id)] = true
		}
	}
	var targets []Job
	for _, job := range jobs {
		if job.Account != account {
			continue
		}
		var result map[string]any
		if decodeResponse(job.Result, &result) != nil {
			continue
		}
		var ids map[string]bool
		switch {
		case job.Operation == "save_kernel" && op.Name == "cancel_kernel_session" && result["kernelSessionId"] != nil:
			ids = map[string]bool{fmt.Sprint(result["kernelSessionId"]): true}
		case job.Operation == "batch_schedule_benchmark_task_runs" && op.Name == "api_cancel_benchmark_task_runs":
			ids = benchmarkRunIDs(result)
		default:
			continue
		}
		matched := 0
		for id := range ids {
			if wanted[id] {
				matched++
			}
		}
		if matched == 0 {
			continue
		}
		if matched != len(ids) {
			return nil, errors.New("cancellation must identify the complete tracked run")
		}
		for id := range ids {
			delete(wanted, id)
		}
		targets = append(targets, job)
	}
	if len(wanted) != 0 || len(targets) == 0 {
		return nil, errors.New("untracked cancellation")
	}
	var results []json.RawMessage
	for _, target := range targets {
		response, err := s.sendCancellation(ctx, c, target, boolValue(p, "includeActive"))
		if err != nil {
			// An earlier run of this batch was already cancelled on Kaggle.
			if len(results) > 0 && cancelledByUser(ctx) {
				return nil, &APIError{Uncertain: true}
			}
			return nil, err
		}
		results = append(results, response)
	}
	if len(results) == 1 {
		return results[0], nil
	}
	return json.Marshal(map[string]any{"acknowledgements": results})
}

// RefreshNotebook reads one receipt through the same account and version checks as the monitor.
func (s *Service) RefreshNotebook(ctx context.Context, id string) (Job, error) {
	ctx, cancel := context.WithTimeout(ctx, 45*time.Second)
	defer cancel()
	j, err := s.Store.Get(ctx, id)
	if err != nil || j.Status != "remote_running" && j.Status != "cancel_requested" {
		return j, err
	}
	snap, c, err := s.client()
	if err != nil {
		return Job{}, err
	}
	if !snap.Config.Enabled || !snap.Access.Network {
		return Job{}, errors.New("Kaggle is unavailable")
	}
	account, err := s.cachedIdentity(ctx, snap, c)
	if err != nil {
		return Job{}, err
	}
	if !strings.EqualFold(j.Account, account) {
		return Job{}, errors.New("Kaggle account changed")
	}
	var req Request
	var p, r map[string]any
	if j.Domain != "notebooks" || json.Unmarshal(j.Request, &req) != nil || decodeResponse(req.Parameters, &p) != nil || decodeResponse(j.Result, &r) != nil {
		return Job{}, errors.New("invalid notebook receipt")
	}
	pollErr := s.pollNotebook(ctx, c, j, p, r, account, snap.Config.RemoteTimeoutMinutes)
	fresh, err := s.Store.Get(ctx, id)
	if err != nil {
		return Job{}, err
	}
	if fresh.Status == "remote_running" || fresh.Status == "cancel_requested" {
		return fresh, pollErr
	}
	return fresh, nil
}

func (s *Service) pollNotebook(ctx context.Context, c *Client, j Job, p, r map[string]any, account string, timeout int) error {
	owner, slug, version, ok := notebookReceipt(p, r)
	if !ok || j.Operation != "save_kernel" {
		return errors.New(unverifiedNotebook)
	}
	op, _ := Lookup("notebooks", "get_kernel_session_status")
	body, err := c.Call(ctx, op, map[string]any{"userName": owner, "kernelSlug": slug})
	if err != nil {
		if NotFound(err) {
			s.endMissingNotebook(ctx, j, r, owner, account, err, timeout)
		}
		return err
	}
	var response map[string]any
	if err := json.Unmarshal(body, &response); err != nil {
		return err
	}
	state := strings.ToUpper(stringValue(response, "status"))
	if state == "" {
		return errors.New("empty notebook status")
	}
	status := remoteState(state)
	if status != "" && !s.verifyNotebookVersion(ctx, c, j, owner, slug, version, timeout) {
		return errors.New(unverifiedNotebook)
	}
	r["remote_status"] = state
	delete(r, notFoundCountKey)
	delete(r, notFoundSinceKey)
	b, _ := json.Marshal(r)
	if status == "" {
		if string(b) == string(j.Result) {
			return nil
		}
		status = j.Status
	}
	return s.Store.update(ctx, j.ID, status, j.Progress, cleanOutput(b), "")
}
