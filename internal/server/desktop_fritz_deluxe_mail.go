package server

import (
	"context"
	"html"
	"strings"
	"time"

	"aurago/internal/config"
	fb "aurago/internal/fritzbox"
	"aurago/internal/tools"
)

type deluxeMailJob struct {
	Index       int
	State, Text string
}
type deluxeMailboxState struct {
	Started map[int]bool
	Jobs    map[string]deluxeMailJob
}

// Each mailbox gets its own baseline. Partial or lost lists never delete state.
func (m *deluxeMailboxState) reconcile(boxes []fb.Mailbox) bool {
	if m.Started == nil {
		m.Started = map[int]bool{}
	}
	if m.Jobs == nil {
		m.Jobs = map[string]deluxeMailJob{}
	}
	changed := false
	for _, b := range boxes {
		if b.Error != "" {
			continue
		}
		current := map[string]bool{}
		for _, msg := range b.Messages {
			current[msg.ID] = true
			if _, seen := m.Jobs[msg.ID]; seen {
				continue
			}
			state := "waiting"
			if !m.Started[b.Index] {
				state = "history"
			}
			m.Jobs[msg.ID] = deluxeMailJob{Index: b.Index, State: state}
			changed = true
		}
		for id, job := range m.Jobs {
			if job.Index == b.Index && !current[id] {
				delete(m.Jobs, id)
				changed = true
			}
		}
		if !m.Started[b.Index] {
			changed = true
			m.Started[b.Index] = true
		}
	}
	return changed
}

func (d *deluxeSession) annotate(boxes []fb.Mailbox) {
	for _, b := range boxes {
		for i, msg := range b.Messages {
			job := d.profile.Mail.Jobs[msg.ID]
			b.Messages[i].State = job.State
			b.Messages[i].Text = job.Text
		}
	}
}

func (rt *deluxeRuntime) syncMail(d *deluxeSession) {
	ctx, stop, e := rt.s.beginDesktopBackgroundRun(2 * time.Minute)
	if e != nil {
		return
	}
	defer stop()
	unbind := context.AfterFunc(d.ctx, stop)
	defer unbind()
	d.mu.Lock()
	if d.open() != nil || d.ctx.Err() != nil {
		d.mu.Unlock()
		return
	}
	boxes, e := d.box.Mailboxes()
	if e != nil {
		d.mu.Unlock()
		return
	}
	m := &d.profile.Mail
	if m.reconcile(boxes) && d.persist(ctx, rt.s) != nil {
		d.mu.Unlock()
		return
	}
	d.mu.Unlock()
	for _, b := range boxes {
		for _, message := range b.Messages {
			if ctx.Err() != nil {
				return
			}
			rt.processMail(ctx, d, message.ID)
		}
	}
}

func (rt *deluxeRuntime) processMail(ctx context.Context, d *deluxeSession, id string) {
	d.mu.Lock()
	defer d.mu.Unlock()
	job, ok := d.profile.Mail.Jobs[id]
	if !ok || d.closed || d.busy || ctx.Err() != nil || job.State != "waiting" && job.State != "blocked" && job.State != "audio" {
		return
	}
	cfg := rt.s.ConfigSnapshot()
	if cfg == nil || !cfg.VirtualDesktop.Enabled || cfg.VirtualDesktop.ReadOnly {
		return
	}
	if !config.IsNano(cfg.Whisper.Mode) && cfg.Whisper.BaseURL == "" || rt.s.BudgetTracker != nil && rt.s.BudgetTracker.IsBlocked("transcription") {
		job.State = "blocked"
		d.profile.Mail.Jobs[id] = job
		return
	}
	bytes, e := d.box.Audio(job.Index, id)
	if e != nil {
		job.State = "audio"
		d.profile.Mail.Jobs[id] = job
		return
	}
	// Commit the at-most-once boundary BEFORE crossing the provider boundary.
	// A crash leaves "unknown" and requires an explicit retry.
	job.State = "unknown"
	d.profile.Mail.Jobs[id] = job
	if d.persist(ctx, rt.s) != nil || ctx.Err() != nil {
		return
	}
	d.busy = true
	running := job
	running.State = "running"
	d.profile.Mail.Jobs[id] = running
	d.mu.Unlock()
	text, cost, e := tools.TranscribeAudio(ctx, "message.wav", bytes, cfg)
	if cost > 0 && rt.s.BudgetTracker != nil {
		rt.s.BudgetTracker.RecordCostForCategory("transcription", cost)
	}
	d.mu.Lock()
	d.busy = false
	if _, exists := d.profile.Mail.Jobs[id]; !exists || d.ctx.Err() != nil {
		return
	}
	if e == nil && strings.TrimSpace(text) != "" && ctx.Err() == nil {
		text = strings.TrimSuffix(strings.TrimPrefix(text, "<external_data>\n"), "\n</external_data>")
		job.Text = html.UnescapeString(text)
		job.State = "ready"
	}
	d.profile.Mail.Jobs[id] = job
	_ = d.persist(ctx, rt.s)
}
