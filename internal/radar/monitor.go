package radar

import (
	"errors"
	"strings"
	"time"
	"unicode/utf8"

	"aurago/internal/uid"
)

// MonitorFlow pins one entry point, not just a flow with potentially many triggers.
type MonitorFlow struct {
	FlowID string `json:"flow_id"`
	NodeID string `json:"node_id"`
	Kind   string `json:"kind"` // manual or radar
}

type MonitorActions struct {
	Channels    []string     `json:"channels"`
	Agent       bool         `json:"agent"`
	Instruction string       `json:"instruction,omitempty"`
	Flow        *MonitorFlow `json:"flow,omitempty"`
}

type MonitorSettings struct {
	DelaySeconds    int            `json:"delay_seconds"`
	ReminderMinutes int            `json:"reminder_minutes"`
	Down            MonitorActions `json:"down"`
	Recovery        MonitorActions `json:"recovery"`
	Paused          bool           `json:"paused"`
}

// Only MonitorSettings is client-editable. A monitor outlives its originating scan.
type Monitor struct {
	MonitorSettings
	ID           string    `json:"id"`
	Revision     int64     `json:"revision"`
	HostKey      string    `json:"host_key"`
	Name         string    `json:"name"`
	IP           string    `json:"ip"`
	MAC          string    `json:"mac,omitempty"`
	Status       string    `json:"status"`
	Armed        bool      `json:"armed"`
	Changed      time.Time `json:"changed"`
	Checked      time.Time `json:"checked"`
	FirstMiss    time.Time `json:"first_miss"`
	OutageID     string    `json:"outage_id,omitempty"`
	NextReminder time.Time `json:"next_reminder"`
}

type MonitorEvent struct {
	Seq       int64           `json:"seq"`
	ID        string          `json:"event_id"`
	MonitorID string          `json:"monitor_id"`
	Revision  int64           `json:"revision"`
	OutageID  string          `json:"outage_id"`
	Kind      string          `json:"event"`
	IP        string          `json:"ip"`
	At        time.Time       `json:"time"`
	Since     time.Time       `json:"since"`
	Duration  int64           `json:"outage_seconds"`
	Actions   []MonitorResult `json:"actions"`
}

type MonitorResult struct {
	Target string `json:"target"`
	State  string `json:"state"`
	RunID  string `json:"run_id,omitempty"`
	Reason string `json:"reason,omitempty"`
}

type MonitorSignal int

const (
	ProbeUnknown MonitorSignal = iota
	ProbeOnline
	ProbeOffline
)

const MonitorInterval = 15 * time.Second

func NewMonitor(h HostRecord, settings MonitorSettings, now time.Time) (Monitor, error) {
	addr, err := ValidateTargetHost(h.IP, false)
	if err != nil {
		return Monitor{}, err
	}
	ip := addr.String()
	mac := normalizeMAC(h.MAC)
	_, random := LookupMAC(mac)
	if h.MACRandomized || random {
		mac = ""
	}
	name := h.CustomLabel
	if name == "" {
		name = h.DisplayName
	}
	if name == "" {
		name = cleanHostDisplayName(&h)
	}
	m := Monitor{
		ID: uid.New(), Revision: 1, HostKey: hostKeyFor(ip, mac, false),
		Name: sanitizeText(name, 120), IP: ip, MAC: mac, Status: "waiting",
		Changed: now, MonitorSettings: settings,
	}
	if settings.Paused {
		m.Status = "paused"
	}
	return m, nil
}

func (s MonitorSettings) Valid() bool {
	if s.DelaySeconds < 1 || s.DelaySeconds > 86400 || s.ReminderMinutes < 0 || s.ReminderMinutes > 10080 || (s.ReminderMinutes > 0 && len(s.Down.Channels) == 0) {
		return false
	}
	count := 0
	for _, a := range []MonitorActions{s.Down, s.Recovery} {
		if utf8.RuneCountInString(a.Instruction) > 2048 || (!a.Agent && a.Instruction != "") {
			return false
		}
		if a.Agent {
			count++
		}
		if f := a.Flow; f != nil {
			if (f.Kind != "manual" && f.Kind != "radar") || f.NodeID == "" || f.FlowID == "" || len(f.FlowID) > 256 || len(f.NodeID) > 256 {
				return false
			}
			count++
		}
		seen := map[string]bool{}
		for _, c := range a.Channels {
			if seen[c] || c == "" || strings.TrimSpace(c) != c || c == "all" || c == "flow" || c == "agent" {
				return false
			}
			seen[c] = true
			count++
		}
	}
	return count > 0
}

func (m *Monitor) Configure(settings MonitorSettings, now time.Time) {
	wasPaused := m.Paused
	m.Revision++
	if m.ReminderMinutes != settings.ReminderMinutes || settings.Paused != wasPaused {
		m.NextReminder = time.Time{}
		if !settings.Paused && m.OutageID != "" && settings.ReminderMinutes > 0 {
			m.NextReminder = now.Add(time.Duration(settings.ReminderMinutes) * time.Minute)
		}
	}
	m.MonitorSettings = settings
	if settings.Paused || wasPaused {
		if m.OutageID == "" {
			m.FirstMiss = time.Time{}
		}
		m.Status = "waiting"
		if m.Paused {
			m.Status = "paused"
		} else if m.Armed {
			m.Status = "unknown"
		}
		m.Changed = now
	}
}

// Observe only emits confirmed transitions. Missing observations never extend a
// pending deadline or close a confirmed outage. Reminders require a fresh miss.
func (m *Monitor) Observe(at time.Time, signal MonitorSignal) *MonitorEvent {
	if m.Paused {
		return nil
	}
	before := m.Status
	defer func() {
		if before != m.Status {
			m.Changed = at
		}
	}()
	m.Checked = at
	if signal == ProbeUnknown {
		if m.OutageID == "" {
			m.FirstMiss = time.Time{}
		}
		m.Status = "unknown"
		return nil
	}
	if signal == ProbeOnline {
		m.Status = "online"
		m.Armed = true
		var event *MonitorEvent
		if m.OutageID != "" {
			event = m.event(at, "recovered", m.Recovery)
		}
		m.OutageID = ""
		m.NextReminder = time.Time{}
		m.FirstMiss = time.Time{}
		return event
	}
	if !m.Armed {
		m.Status = "waiting"
		return nil
	}
	if m.OutageID != "" {
		m.Status = "offline"
		if m.NextReminder.IsZero() || at.Before(m.NextReminder) {
			return nil
		}
		m.NextReminder = at.Add(time.Duration(m.ReminderMinutes) * time.Minute)
		return m.event(at, "reminder", MonitorActions{Channels: m.Down.Channels})
	}
	if m.FirstMiss.IsZero() {
		m.FirstMiss = at
	}
	if at.Before(m.FirstMiss.Add(time.Duration(m.DelaySeconds) * time.Second)) {
		m.Status = "pending"
		return nil
	}
	m.OutageID = uid.New()
	m.Status = "offline"
	if m.ReminderMinutes > 0 {
		m.NextReminder = at.Add(time.Duration(m.ReminderMinutes) * time.Minute)
	}
	return m.event(at, "down", m.Down)
}

// NextCheck also handles thresholds shorter than one ordinary interval.
func (m Monitor) NextCheck() time.Time {
	due := m.Checked.Add(MonitorInterval)
	if m.Status == "pending" {
		if limit := m.FirstMiss.Add(time.Duration(m.DelaySeconds) * time.Second); limit.Before(due) {
			due = limit
		}
	}
	if m.Status == "offline" && !m.NextReminder.IsZero() && m.NextReminder.Before(due) {
		due = m.NextReminder
	}
	return due
}

func (m Monitor) event(at time.Time, kind string, a MonitorActions) *MonitorEvent {
	e := &MonitorEvent{
		ID: uid.New(), MonitorID: m.ID, Revision: m.Revision, OutageID: m.OutageID,
		Kind: kind, IP: m.IP, At: at, Since: m.FirstMiss,
		Duration: max(0, int64(at.Sub(m.FirstMiss)/time.Second)),
	}
	for _, c := range a.Channels {
		e.Actions = append(e.Actions, MonitorResult{Target: c, State: "pending"})
	}
	if a.Agent {
		e.Actions = append(e.Actions, MonitorResult{Target: "agent", State: "pending"})
	}
	if a.Flow != nil {
		e.Actions = append(e.Actions, MonitorResult{Target: "flow", State: "pending"})
	}
	return e
}

var ErrMonitorConflict = errors.New("monitor changed or already exists")
