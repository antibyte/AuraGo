package chibisensei

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"

	"aurago/internal/fileutil"
)

// jobFacts are the job.json fields the later states need (read from runs.job_json, never from the catalog).
type jobFacts struct {
	Recipe   string   `json:"recipe"`
	TaskKind *string  `json:"task_kind"`
	Labels   []string `json:"labels"`
	Profile  struct {
		Base struct {
			Revision string `json:"revision"`
		} `json:"base"`
	} `json:"profile"`
	Deps struct {
		LlamaCpp struct {
			Tag string `json:"tag"`
		} `json:"llama_cpp"`
	} `json:"deps"`
}

func parseJobFacts(b []byte) (jobFacts, error) {
	var f jobFacts
	if err := json.Unmarshal(b, &f); err != nil {
		return jobFacts{}, fmt.Errorf("job facts: %w", err)
	}
	return f, nil
}

func (f jobFacts) converter() string { return BaseGGUFConverter(f.Deps.LlamaCpp.Tag) }

func (f jobFacts) taskKind() string {
	if f.TaskKind == nil {
		return ""
	}
	return *f.TaskKind
}

type exhaustedFunc func(ctx context.Context, r Run, t kaggleTurn) (stepResult, error)

// downloading: a final log read; chibi-status.json; chibi-manifest.json; the manifest's files (one call per step);
// then metrics, report and the next state.
func (o *Orchestrator) stepDownloading(ctx context.Context, r Run) (stepResult, error) {
	rem := r.Remote
	if !rem.FinalLogRead {
		return o.finalLog(ctx, r)
	}
	facts, err := parseJobFacts(r.JobJSON)
	if err != nil {
		return o.fail(ctx, r, "packaging_failed", "The job of the run is unreadable.", nil)
	}
	st := findOutput(rem.Outputs, OutStatus)
	if st == nil || !st.Copied {
		return o.fetch(ctx, r, facts, RunOutput{Path: OutStatus, Kind: "status", Bytes: -1},
			func(ctx context.Context, r Run, t kaggleTurn) (stepResult, error) {
				return o.fail(ctx, r, "status_missing", msgStatusMissing, t.save)
			}, false)
	}
	b, err := o.readOutput(r, facts, "status", smallOutputMax)
	var status Status
	if err == nil {
		status, err = ParseStatus(b)
	}
	if err != nil || status.RunID != r.ID {
		return o.fail(ctx, r, "status_missing", msgStatusMissing, nil)
	}
	mf := findOutput(rem.Outputs, OutManifest)
	if mf == nil || (!mf.Copied && !mf.Missing) {
		return o.fetch(ctx, r, facts, RunOutput{Path: OutManifest, Kind: "manifest", Bytes: -1},
			func(ctx context.Context, r Run, t kaggleTurn) (stepResult, error) {
				if status.Succeeded() {
					return o.fail(ctx, r, "download_failed", msgDownloadFailed, t.save)
				}
				_, err := o.commit(ctx, r, NewRunEvent("warn", map[string]any{"code": "manifest_missing"}), func(x *Run) {
					t.save(x)
					putOutput(x, RunOutput{Path: OutManifest, Kind: "manifest", Bytes: -1, Missing: true})
				})
				return stepResult{progressed: true}, err
			}, false)
	}
	if !rem.OutputsPlanned {
		return o.planOutputs(ctx, r, facts, status, *st, *mf)
	}
	for _, out := range rem.Outputs {
		if out.Copied || out.Missing || out.Kind == "status" || out.Kind == "manifest" {
			continue
		}
		// A3b: of a failed run only the metrics are required; every other file is kept when it can be, and skipped
		// with a warning when it cannot, without changing the run's end state.
		optional := !status.Succeeded() && out.Kind != "metrics"
		return o.fetch(ctx, r, facts, out, func(ctx context.Context, r Run, t kaggleTurn) (stepResult, error) {
			if optional {
				return o.skipOutput(ctx, r, out, "download_failed", t.save)
			}
			return o.fail(ctx, r, "download_failed", msgDownloadFailed, t.save)
		}, optional)
	}
	return o.finishDownloads(ctx, r, facts, status)
}

func (o *Orchestrator) finalLog(ctx context.Context, r Run) (stepResult, error) {
	l, err := o.readLog(ctx, r)
	if err != nil {
		return stepResult{}, err
	}
	if err := o.st.UpsertMetrics(ctx, r.ID, l.metrics); err != nil {
		return o.localError(ctx, r, err)
	}
	next, err := o.commit(ctx, r, RunEvent{}, func(x *Run) { l.apply(x); x.Remote.FinalLogRead = true })
	if err != nil {
		return o.localError(ctx, r, err)
	}
	o.afterLog(ctx, next, l)
	return stepResult{progressed: true}, nil
}

// fetch moves one output one call further. A new attempt first checks the limits, drops a stale staged copy and
// stores its request ID; then download_kernel_output into r<run12>-<name>; on completion the copy is verified into
// Chibi storage, registered and the staged copy removed. failed, unknown or a vanished staged copy → attempt+1
// (at most 3, then exhausted).
func (o *Orchestrator) fetch(ctx context.Context, r Run, facts jobFacts, out RunOutput, exhausted exhaustedFunc, optional bool) (stepResult, error) {
	rem := r.Remote
	// stop ends the fetch of a file that cannot be kept: an optional file is skipped, any other fails the run.
	stop := func(code, msg string, save func(*Run)) (stepResult, error) {
		if optional {
			return o.skipOutput(ctx, r, out, code, save)
		}
		return o.fail(ctx, r, code, msg, save)
	}
	// soft handles a call error of an optional file: it is counted per file, and after maxStepAttempts rounds the
	// file is skipped, so a failed run keeps the trainer's code and never waits on a file it can do without.
	soft := func(cause error) (stepResult, error) {
		if ctx.Err() != nil {
			return stepResult{}, ctx.Err()
		}
		key := "output_errors_" + out.Path
		n := rem.Attempts[key] + 1
		o.log.Warn("Chibi Sensei optional output call failed", "run", r.ID, "file", out.Path, "round", n, "error", cause)
		if n >= maxStepAttempts {
			return o.skipOutput(ctx, r, out, "download_failed", nil)
		}
		_, err := o.commit(ctx, r, RunEvent{}, func(x *Run) { setAttempt(x, key, n) })
		return stepResult{wait: o.iv.errorWait}, err
	}
	step := StepDownloadPrefix + out.Path
	attempt := rem.Attempts[step]
	id := KaggleRequestID(r.ID, step, attempt)
	staged := stagedOutputName(r.ID, out.Path)
	if rec := rem.Step(step); rec == nil || rec.RequestID != id {
		if code, msg := o.checkRoom(out); code != "" {
			return stop(code, msg, nil)
		}
		if err := o.drv.RemoveFile(rem.KaggleProject, staged); err != nil {
			if optional {
				return soft(err)
			}
			if isRefusal(err) {
				return o.blocked(ctx, r, err)
			}
			return o.localError(ctx, r, err)
		}
		prep := KaggleStep{Step: step, Attempt: attempt, RequestID: id, File: out.Path, Updated: ts(o.now())}
		_, err := o.commit(ctx, r, RunEvent{}, func(x *Run) { x.Remote.PutStep(prep); putOutput(x, out) })
		return stepResult{progressed: true}, err
	}
	params := map[string]any{"ownerSlug": rem.Owner, "kernelSlug": rem.NotebookSlug, "filePath": out.Path}
	if rem.KernelVersion > 0 {
		params["versionNumber"] = rem.KernelVersion
	}
	t, err := o.kaggleStep(ctx, r, step, "download_kernel_output", rem.KaggleProject, staged, params)
	if err != nil {
		if optional {
			return soft(err)
		}
		return o.localError(ctx, r, err)
	}
	if optional && t.blocked != nil {
		return soft(t.blocked)
	}
	if res, wait, err := o.pending(ctx, r, t); wait {
		return res, err
	}
	if after, limited := rateLimited(t.job); limited {
		if n := rem.Attempts[step] + 1; n < maxStepAttempts {
			_, err := o.commit(ctx, r, NewRunEvent("kaggle", map[string]any{"step": step, "attempt": n, "status": t.job.Status, "reason": "rate_limited"}),
				func(x *Run) { t.save(x); setAttempt(x, step, n) })
			if err != nil {
				return stepResult{}, err
			}
			return stepResult{wait: max(after, o.iv.errorWait)}, nil
		}
	}
	if t.job.Status != KaggleJobCompleted {
		return o.nextOutputAttempt(ctx, r, t, step, exhausted)
	}
	rel, err := outputRel(r, facts, out.Kind)
	if err != nil {
		return stop("manifest_invalid", msgManifestInvalid, t.save)
	}
	src, err := o.drv.OpenFile(rem.KaggleProject, staged)
	if errors.Is(err, fs.ErrNotExist) {
		return o.nextOutputAttempt(ctx, r, t, step, exhausted)
	}
	if err != nil {
		if optional {
			return soft(err)
		}
		if isRefusal(err) {
			return o.blocked(ctx, r, err)
		}
		return o.localError(ctx, r, err)
	}
	limit := out.Bytes
	if limit < 0 {
		limit = smallOutputMax
	}
	localFailure := func(err error) (stepResult, error) {
		if optional {
			return soft(err)
		}
		return o.localError(ctx, r, err)
	}
	root, err := openChibiRoot(o.dataDir)
	if err != nil {
		src.Close()
		return localFailure(err)
	}
	defer root.Close()
	target := rel
	if out.Kind == "gguf_base" {
		target += ".candidate"
	}
	n, sum, err := copyVerified(root, target, src, out.Bytes, out.SHA256, limit)
	src.Close()
	switch {
	case errors.Is(err, errChecksumMismatch):
		return stop("checksum_mismatch", msgChecksum, t.save)
	case errors.Is(err, errOutputTooLarge):
		return stop("artifact_too_large", "A result file is larger than its manifest entry.", t.save)
	case err != nil:
		return localFailure(err)
	}
	if target != rel {
		defer removeQuiet(root, target)
		valid, err := o.validBase(root, target, r.ProfileID)
		if err != nil {
			return localFailure(err)
		}
		if !valid {
			out.Missing = true
			_, err = o.commit(ctx, r, NewWarnRunEvent("base_gguf_invalid", "The base model failed verification."), func(x *Run) { t.save(x); putOutput(x, out) })
			return stepResult{progressed: true}, err
		}
		if err := root.Rename(target, rel); err != nil {
			return localFailure(err)
		}
	}
	got := out
	got.Bytes, got.SHA256, got.Copied = n, sum, true
	if err := o.register(ctx, r, facts, got, rel); err != nil {
		return localFailure(err)
	}
	// The copy is recorded before the staged file goes: a restart in between must not download the output again.
	// A failed removal is harmless, cleaning removes the staged names.
	_, err = o.commit(ctx, r, NewRunEvent("kaggle", map[string]any{"step": step, "status": KaggleJobCompleted, "bytes": n}),
		func(x *Run) { t.save(x); putOutput(x, got) })
	if err != nil {
		return stepResult{progressed: true}, err
	}
	if err := o.drv.RemoveFile(rem.KaggleProject, staged); err != nil {
		o.log.Warn("Chibi Sensei staged download not removed", "run", r.ID, "file", staged, "error", err)
	}
	return stepResult{progressed: true}, nil
}

// skipOutput gives up one optional file of a failed run: it is marked missing and a warning is recorded. The run's
// state and error stay as the trainer reported them.
func (o *Orchestrator) skipOutput(ctx context.Context, r Run, out RunOutput, code string, save func(*Run)) (stepResult, error) {
	skipped := RunOutput{Path: out.Path, Kind: out.Kind, Bytes: out.Bytes, SHA256: out.SHA256, Missing: true}
	_, err := o.commit(ctx, r, NewRunEvent("warn", map[string]any{"code": "output_skipped", "file": out.Path, "reason": code}),
		func(x *Run) {
			if save != nil {
				save(x)
			}
			putOutput(x, skipped)
		})
	return stepResult{progressed: true}, err
}

func (o *Orchestrator) nextOutputAttempt(ctx context.Context, r Run, t kaggleTurn, step string, exhausted exhaustedFunc) (stepResult, error) {
	n := r.Remote.Attempts[step] + 1
	if n >= maxStepAttempts {
		return exhausted(ctx, r, t)
	}
	_, err := o.commit(ctx, r, NewRunEvent("kaggle", map[string]any{"step": step, "attempt": n, "status": t.job.Status}),
		func(x *Run) { t.save(x); setAttempt(x, step, n) })
	return stepResult{progressed: true}, err
}

// checkRoom refuses a download that exceeds kaggle.max_transfer_mb, the storage cap or free disk, before anything
// is transferred.
func (o *Orchestrator) checkRoom(out RunOutput) (string, string) {
	cfg := o.cfg()
	need := out.Bytes
	if need < 0 {
		need = smallOutputMax
	}
	if cfg.MaxTransferBytes > 0 && need > cfg.MaxTransferBytes {
		return "artifact_too_large", "A result file is larger than kaggle.max_transfer_mb allows."
	}
	if cfg.StorageMaxBytes > 0 && StorageBytes(o.dataDir)+o.st.SizeBytes()+need > cfg.StorageMaxBytes {
		return "storage_full", "The Chibi Sensei storage limit cannot hold the results."
	}
	if free, err := fileutil.FreeDiskBytes(o.dataDir); err == nil && need > (free-minFreeDiskBytes)/2 {
		return "storage_full", "The disk has no room for the results."
	}
	return "", ""
}

// failedRunKeeps are the manifest kinds a failed run still downloads: what the trainer produced before it stopped.
// The base GGUF is a shared, profile-wide file and never comes from a failed run.
var failedRunKeeps = map[string]bool{"metrics": true, "eval_samples": true, "adapter": true, "adapter_config": true, "gguf_tuned": true}

// planOutputs puts the manifest's files into Outputs: all of them for a succeeded status (gguf_tuned required, the
// status entry must match the downloaded status), the failedRunKeeps kinds for a failed one.
func (o *Orchestrator) planOutputs(ctx context.Context, r Run, facts jobFacts, status Status, st, manifest RunOutput) (stepResult, error) {
	ok := status.Succeeded()
	var list []RunOutput
	if manifest.Copied {
		b, err := o.readOutput(r, facts, "manifest", smallOutputMax)
		var m Manifest
		if err == nil {
			m, err = ParseManifest(b)
		}
		if err == nil && (m.RunID != r.ID || m.ProfileID != r.ProfileID || m.ProfileSHA != r.ProfileSHA) {
			err = errors.New("the manifest belongs to another run")
		}
		if err != nil {
			if ok {
				return o.fail(ctx, r, "manifest_invalid", msgManifestInvalid, nil)
			}
			m = Manifest{}
		}
		for _, f := range m.Files {
			if f.Kind == "status" {
				if ok && (f.Bytes != st.Bytes || f.SHA256 != st.SHA256) {
					return o.fail(ctx, r, "checksum_mismatch", msgChecksum, nil)
				}
				continue
			}
			if !ok && !failedRunKeeps[f.Kind] {
				continue
			}
			out := RunOutput{Path: f.Path, Kind: f.Kind, Bytes: f.Bytes, SHA256: f.SHA256}
			list = append(list, out)
		}
	}
	if ok && findKind(list, "gguf_tuned") == nil {
		return o.fail(ctx, r, "manifest_invalid", msgManifestInvalid, nil)
	}
	if base := findKind(list, "gguf_base"); base != nil {
		reused, stored, err := o.reuseBaseGGUF(ctx, r, facts, *base)
		if err != nil {
			return o.localError(ctx, r, err)
		}
		*base = stored
		base.Copied, base.Reused = reused, reused
	}
	_, err := o.commit(ctx, r, NewRunEvent("kaggle", map[string]any{"step": "outputs", "files": len(list)}), func(x *Run) {
		for _, out := range list {
			putOutput(x, out)
		}
		x.Remote.OutputsPlanned = true
	})
	return stepResult{progressed: true}, err
}

// reuseBaseGGUF decides what a run does with the shared base GGUF of its profile revision. A stored file that
// still matches its row's size and hash is authoritative: the run gets its own artifact row for it, with the
// STORED size and hash, and downloads nothing. A manifest that declares another size or hash (a different
// converter build, say) only logs a warning: the finished run is not failed for a file it does not need, and the
// shared file and row stay alone. Without a row, or with a missing or damaged file, the run downloads and stores
// its own verified copy. The returned output is the one to plan when reused.
func (o *Orchestrator) reuseBaseGGUF(ctx context.Context, r Run, facts jobFacts, out RunOutput) (reused bool, stored RunOutput, err error) {
	b, found, err := o.st.GetBaseGGUF(ctx, r.ProfileID, facts.Profile.Base.Revision, facts.converter())
	if err != nil || !found {
		return false, out, err
	}
	root, err := openChibiRoot(o.dataDir)
	if err != nil {
		return false, out, err
	}
	defer root.Close()
	size, sum, err := hashRootFile(root, b.RelPath)
	if err != nil {
		if errors.Is(err, fs.ErrNotExist) {
			return false, out, nil
		}
		return false, out, err
	}
	if sum != b.SHA256 {
		return false, out, nil
	}
	if valid, err := o.validBase(root, b.RelPath, r.ProfileID); err != nil || !valid {
		return false, out, err
	}
	if b.SHA256 != out.SHA256 || size != out.Bytes {
		o.log.Warn("Chibi Sensei run declares another base GGUF than the stored one; using the stored file", "run", r.ID)
	}
	stored = out
	stored.Bytes, stored.SHA256 = size, sum
	return true, stored, o.st.AddArtifact(ctx, Artifact{RunID: r.ID, ProjectID: r.ProjectID, Kind: "gguf_base", RelPath: b.RelPath,
		Bytes: size, SHA256: sum})
}

// hashRootFile returns the size and sha256 of a file under root; an unreadable file reports an error.
// ValidBaseHeader performs the same bounded header check for preflight as publication.
func ValidBaseHeader(root *os.Root, rel string, prof *Profile) bool {
	info, err := readGGUFInRoot(root, rel)
	return err == nil && info.Architecture == prof.GGUF.ExpectedArch
}

func (o *Orchestrator) validBase(root *os.Root, rel, profile string) (bool, error) {
	info, err := readGGUFInRoot(root, rel)
	if errors.Is(err, ErrGGUFInvalid) || errors.Is(err, fs.ErrNotExist) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	prof, ok := o.cat.Get(profile)
	return ok && info.Architecture == prof.GGUF.ExpectedArch, nil
}

func hashRootFile(root *os.Root, rel string) (int64, string, error) {
	f, err := root.Open(rel)
	if err != nil {
		return 0, "", err
	}
	defer f.Close()
	h := sha256.New()
	n, err := io.Copy(h, f)
	if err != nil {
		return 0, "", err
	}
	return n, hex.EncodeToString(h.Sum(nil)), nil
}

func (o *Orchestrator) finishDownloads(ctx context.Context, r Run, facts jobFacts, status Status) (stepResult, error) {
	if out := findKind(r.Remote.Outputs, "metrics"); out != nil && out.Copied {
		f, err := o.openOutput(r, facts, "metrics")
		if err != nil {
			return o.localError(ctx, r, err)
		}
		points, err := ParseMetricsFile(f)
		f.Close()
		if err != nil {
			return o.localError(ctx, r, err)
		}
		if err := o.st.ReplaceMetrics(ctx, r.ID, points); err != nil {
			return o.localError(ctx, r, err)
		}
	}
	if out := findKind(r.Remote.Outputs, "eval_samples"); status.Succeeded() && out != nil && out.Copied {
		f, err := o.openOutput(r, facts, "eval_samples")
		if err != nil {
			return o.localError(ctx, r, err)
		}
		limit := 0
		if r.Remote.Plan != nil {
			limit = r.Remote.Plan.EvalSamples
		}
		samples, err := ParseEvalSamples(f, limit)
		f.Close()
		if err != nil {
			return o.localError(ctx, r, err)
		}
		rep := ScoreReport(facts.Recipe, facts.taskKind(), facts.Labels, status, samples)
		rep.RunID = r.ID
		if err := o.st.SaveReport(ctx, r.ID, "auto", rep); err != nil {
			return o.localError(ctx, r, err)
		}
	}
	if !status.Succeeded() {
		if changed, err := o.vetFailedTuned(ctx, r, facts); err != nil {
			return o.localError(ctx, r, err)
		} else if changed {
			return stepResult{progressed: true}, nil
		}
	}
	res := runResult(status)
	warning := status.WarningCode
	if base := findKind(r.Remote.Outputs, "gguf_base"); warning == "" && base != nil && base.Missing {
		warning = "base_gguf_invalid"
	}
	if warning == "" && status.Train.StopReason == "time_budget" {
		warning = "time_budget"
	}
	mut := func(x *Run) { x.Remote.Result, x.Remote.WarningCode = &res, warning }
	if !status.Succeeded() {
		code := status.Code
		if code == "" {
			code = "trainer_failed"
		}
		return o.fail(ctx, r, code, scrubText(status.Message, 500), mut)
	}
	return o.transition(ctx, r, RunVerifying, map[string]any{"stop_reason": status.Train.StopReason}, mut)
}

// vetFailedTuned applies the GGUF header check of stepVerifying to the tuned model a failed run kept. A file that
// fails it is removed again and skipped with a warning; the run stays failed with the trainer's code.
func (o *Orchestrator) vetFailedTuned(ctx context.Context, r Run, facts jobFacts) (bool, error) {
	out := findKind(r.Remote.Outputs, "gguf_tuned")
	if out == nil || !out.Copied {
		return false, nil
	}
	rel, err := outputRel(r, facts, "gguf_tuned")
	if err != nil {
		return false, err
	}
	root, err := openChibiRoot(o.dataDir)
	if err != nil {
		return false, err
	}
	defer root.Close()
	info, err := readGGUFInRoot(root, rel)
	valid := err == nil
	if err != nil && !errors.Is(err, ErrGGUFInvalid) && !errors.Is(err, fs.ErrNotExist) {
		return false, err
	}
	if prof, ok := o.cat.Get(r.ProfileID); valid && (!ok || info.Architecture != prof.GGUF.ExpectedArch) {
		valid = false
	}
	if valid {
		return false, nil
	}
	if err := removeQuiet(root, rel); err != nil {
		return false, err
	}
	if err := o.st.deleteArtifact(ctx, ArtifactID(r.ID, "gguf_tuned")); err != nil {
		return false, err
	}
	_, err = o.skipOutput(ctx, r, *out, "gguf_invalid", nil)
	return true, err
}

func (o *Orchestrator) readOutput(r Run, facts jobFacts, kind string, limit int64) ([]byte, error) {
	rel, err := outputRel(r, facts, kind)
	if err != nil {
		return nil, err
	}
	return readChibiFile(o.dataDir, rel, limit)
}

func (o *Orchestrator) openOutput(r Run, facts jobFacts, kind string) (*os.File, error) {
	rel, err := outputRel(r, facts, kind)
	if err != nil {
		return nil, err
	}
	root, err := os.OpenRoot(ChibiDir(o.dataDir))
	if err != nil {
		return nil, err
	}
	defer root.Close()
	return root.Open(rel)
}

func (o *Orchestrator) register(ctx context.Context, r Run, facts jobFacts, out RunOutput, rel string) error {
	if out.Kind == "manifest" {
		return nil
	}
	if err := o.st.AddArtifact(ctx, Artifact{RunID: r.ID, ProjectID: r.ProjectID, Kind: out.Kind, RelPath: rel,
		Bytes: out.Bytes, SHA256: out.SHA256}); err != nil {
		return err
	}
	if out.Kind != "gguf_base" {
		return nil
	}
	return o.st.PutBaseGGUF(ctx, BaseGGUF{ProfileID: r.ProfileID, BaseRevision: facts.Profile.Base.Revision,
		Converter: facts.converter(), RelPath: rel, SHA256: out.SHA256})
}

func findOutput(outs []RunOutput, p string) *RunOutput {
	for i := range outs {
		if outs[i].Path == p {
			return &outs[i]
		}
	}
	return nil
}

func findKind(outs []RunOutput, kind string) *RunOutput {
	for i := range outs {
		if outs[i].Kind == kind {
			return &outs[i]
		}
	}
	return nil
}

func putOutput(x *Run, out RunOutput) {
	if cur := findOutput(x.Remote.Outputs, out.Path); cur != nil {
		*cur = out
		return
	}
	x.Remote.Outputs = append(x.Remote.Outputs, out)
}

func runResult(s Status) RunResult {
	return RunResult{Steps: s.Train.Steps, Epochs: s.Train.Epochs, TrainLoss: finitePtr(s.Train.TrainLoss),
		EvalLossBase: finitePtr(s.Train.EvalLossBase), EvalLossTuned: finitePtr(s.Train.EvalLossTuned),
		StopReason: s.Train.StopReason, GPU: s.GPU.Name, Versions: &RunVersions{Python: s.Versions.Python,
			Torch: s.Versions.Torch, Transformers: s.Versions.Transformers, PEFT: s.Versions.PEFT, LlamaCpp: s.Versions.LlamaCpp}}
}

// verifying: GGUF header of the tuned model (and of the base model when present) against profile.gguf.expected_arch.
// A bad base GGUF is dropped with the warning base_gguf_invalid; a bad tuned model fails the run. With a Smoker set
// it then asks the tuned model for a short answer (a warning, never a failure). The result is committed only with
// the transition to cleaning: a restart before that repeats the checks and the smoke (the instance key is the
// same, so a warm instance is reused). A cancel during the smoke ends the smoke context (abortSmoke), nothing is
// committed and the next Step ends the run cancelled; a cancel stored later is caught by cancelWins.
func (o *Orchestrator) stepVerifying(ctx context.Context, r Run) (stepResult, error) {
	prof, ok := o.cat.Get(r.ProfileID)
	facts, err := parseJobFacts(r.JobJSON)
	if !ok || err != nil {
		return o.fail(ctx, r, "profile_changed", "The model profile is no longer available.", nil)
	}
	root, err := openChibiRoot(o.dataDir)
	if err != nil {
		return o.localError(ctx, r, err)
	}
	defer root.Close()
	rel, _ := outputRel(r, facts, "gguf_tuned")
	info, err := readGGUFInRoot(root, rel)
	if err != nil {
		if !errors.Is(err, ErrGGUFInvalid) && !errors.Is(err, fs.ErrNotExist) {
			return o.localError(ctx, r, err)
		}
		return o.fail(ctx, r, "gguf_failed", "The trained model is not a valid GGUF file.", nil)
	}
	if info.Architecture != prof.GGUF.ExpectedArch {
		return o.fail(ctx, r, "gguf_arch_mismatch", fmt.Sprintf("The model file has architecture %q instead of %q.",
			info.Architecture, prof.GGUF.ExpectedArch), nil)
	}
	warning := r.Remote.WarningCode
	if base := findKind(r.Remote.Outputs, "gguf_base"); base != nil && base.Copied {
		brel, err := outputRel(r, facts, "gguf_base")
		if err != nil {
			return o.localError(ctx, r, err)
		}
		binfo, err := readGGUFInRoot(root, brel)
		if err != nil && !errors.Is(err, ErrGGUFInvalid) && !errors.Is(err, fs.ErrNotExist) {
			return o.localError(ctx, r, err)
		}
		if err != nil || binfo.Architecture != prof.GGUF.ExpectedArch {
			if err := o.dropBaseGGUF(ctx, r, facts, root, brel, base.Reused); err != nil {
				return o.localError(ctx, r, err)
			}
			if err := o.st.AddRunEvent(ctx, r.ID, NewWarnRunEvent("base_gguf_invalid", "The base model file could not be verified and was dropped.")); err != nil {
				return o.localError(ctx, r, err)
			}
			if warning == "" {
				warning = "base_gguf_invalid"
			}
		}
	}
	var tunedBytes int64
	if out := findKind(r.Remote.Outputs, "gguf_tuned"); out != nil {
		tunedBytes = out.Bytes
	}
	smoke, aborted, err := o.runSmoke(ctx, r, prof, rel, tunedBytes)
	if err != nil {
		return stepResult{}, err // the loop's context ended; verifying runs again after a restart
	}
	if aborted {
		return stepResult{progressed: true}, nil // Cancel arrived during the smoke; the next Step ends the run cancelled
	}
	if smoke != nil && smoke.State == "failed" {
		if err := o.st.AddRunEvent(ctx, r.ID, NewWarnRunEvent("smoke_failed", "The trained model did not answer a short test prompt.")); err != nil {
			return o.localError(ctx, r, err)
		}
		if warning == "" {
			warning = "smoke_failed"
		}
	}
	data := map[string]any{"end_state": RunSucceeded, "gguf": info}
	if smoke != nil {
		data["smoke"] = smoke
	}
	return o.transition(ctx, r, RunCleaning, data, func(x *Run) {
		x.Remote.EndState, x.Remote.GGUF, x.Remote.WarningCode, x.Remote.Smoke = RunSucceeded, &info, warning, smoke
	})
}

// dropBaseGGUF removes a base GGUF this run found invalid. The shared file and its row go only when this run
// stored them (it did not reuse them) and no other run's artifact points at the file; otherwise only this run's
// own artifact row is removed.
func (o *Orchestrator) dropBaseGGUF(ctx context.Context, r Run, facts jobFacts, root *os.Root, rel string, reused bool) error {
	if !reused {
		others, err := o.st.otherRunsUse(ctx, r.ID, rel)
		if err != nil {
			return err
		}
		if !others {
			if err := removeQuiet(root, rel); err != nil {
				return err
			}
			if err := o.st.deleteBaseGGUF(ctx, r.ProfileID, facts.Profile.Base.Revision, facts.converter()); err != nil {
				return err
			}
		}
	}
	return o.st.deleteArtifact(ctx, ArtifactID(r.ID, "gguf_base"))
}
