package beyond

const (
	KindIncognito Kind = "incognito"
	KindOracle    Kind = "oracle"
)

// StartEpisode keeps an early stop from being overwritten by the goroutine.
func (r *Run) StartEpisode() bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.status != StatusStarting {
		return false
	}
	r.status = StatusRunning
	r.appendLocked("status", map[string]any{"status": string(r.status)})
	return true
}

// CompleteDay serialises the single conditional village write and the last
// poll response with Stop. The callback must never call back into this run.
func (r *Run) CompleteDay(save func() (frame, snapshot map[string]any, err error)) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.status != StatusRunning {
		return nil
	}
	frame, snapshot, err := save()
	if err != nil {
		return err
	}
	r.snapshot = snapshot
	r.appendLocked("frame", frame)
	r.status, r.reason = StatusFinished, ""
	r.appendLocked("status", map[string]any{"status": string(r.status)})
	return nil
}
