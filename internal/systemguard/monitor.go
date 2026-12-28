package systemguard

import (
	"cmp"
	"crypto/sha256"
	"encoding/hex"
	"net"
	"slices"
	"strconv"
	"strings"
	"time"
)

// A reference contains comparison keys, never addresses, process names or credentials.
type Reference struct {
	Key      string `json:"key"`
	Endpoint string `json:"endpoint,omitempty"`
	Label    string `json:"label"`
	Binding  string `json:"binding,omitempty"`
}

type Alert struct {
	Finding
	Source   string     `json:"source"`
	First    time.Time  `json:"first"`
	Accepted bool       `json:"accepted,omitempty"`
	Until    *time.Time `json:"until,omitempty"`
	Resolved *time.Time `json:"resolved,omitempty"`
}

type WeeklySummary struct {
	At       time.Time `json:"at"`
	Critical int       `json:"critical"`
	Warnings int       `json:"warnings"`
	Accepted int       `json:"accepted"`
	Resolved int       `json:"resolved"`
}

type Monitor struct {
	Radar       bool              `json:"radar"`
	Weekly      *WeeklySummary    `json:"weekly,omitempty"`
	Enabled     bool              `json:"enabled"`
	LastHealth  time.Time         `json:"last_health,omitzero"`
	LastNetwork time.Time         `json:"last_network,omitzero"`
	LastFull    time.Time         `json:"last_full,omitzero"`
	FullAttempt time.Time         `json:"full_attempt,omitzero"`
	Checks      map[string]string `json:"checks,omitempty"`
	Alerts      []Alert           `json:"alerts,omitempty"`
}

func (m Monitor) WeeklyDue(now time.Time) bool {
	return m.Weekly == nil || now.Sub(m.Weekly.At) >= 7*24*time.Hour
}

func (m *Monitor) Summarize(now time.Time) {
	w := &WeeklySummary{At: now}
	for _, a := range m.Alerts {
		switch {
		case a.Resolved != nil:
			if now.Sub(*a.Resolved) < 7*24*time.Hour {
				w.Resolved++
			}
		case a.Accepted && (a.Until == nil || now.Before(*a.Until)):
			w.Accepted++
		case a.Severity == "critical":
			w.Critical++
		case a.Severity == "warning":
			w.Warnings++
		}
	}
	m.Weekly = w
}

// State is private to the server. Only Monitor is included in the admin API.
type State struct {
	Monitor
	Version   int                    `json:"version"`
	Reference map[string][]Reference `json:"reference"`
}

func Key(parts ...string) string {
	sum := sha256.Sum256([]byte(strings.Join(parts, "\x00")))
	return hex.EncodeToString(sum[:16])
}

func SocketReferences(rows []Socket) []Reference {
	refs := make([]Reference, 0, len(rows))
	for _, s := range rows {
		port := strconv.Itoa(s.Port)
		label := strings.ToUpper(s.Protocol) + " " + port
		if s.Target != 0 {
			label += " → " + strconv.Itoa(s.Target)
		}
		addr, target := net.JoinHostPort(s.Address, port), strconv.Itoa(s.Target)
		ref := Reference{Key: Key(s.Protocol, addr, target, s.Service), Label: label, Binding: s.Binding}
		if s.Target == 0 {
			ref.Endpoint = Key(s.Protocol, addr, target, "")
		}
		refs = append(refs, ref)
	}
	return refs
}

func (r *Report) Status(check string) string {
	for _, c := range r.Checks {
		if c.ID == check {
			return c.Status
		}
	}
	return StatusUnknown
}

func (r *Report) Result(check string, start int) {
	status := StatusOK
	if len(r.Findings) > start {
		status = StatusFinding
	}
	r.AddCheck(check, status)
}

// Compare only complete sources. A partial socket snapshot cannot prove removal.
func (s State) Compare(r *Report, check, code string, current []Reference) {
	if status := r.Status(check); status == StatusUnknown || status == StatusPartial {
		return
	}
	previous, ok := s.Reference[check]
	if !ok {
		return
	}
	known := make(map[string]bool, len(previous))
	bindings := make(map[string]string)
	owners := make(map[string]string)
	for _, item := range previous {
		known[item.Key] = true
		if item.Endpoint != "" {
			owners[item.Endpoint] = item.Key
		}
		if binding, ok := bindings[item.Label]; ok && binding != item.Binding {
			bindings[item.Label] = ""
		} else {
			bindings[item.Label] = item.Binding
		}
	}
	active := make(map[string]Alert)
	for _, a := range s.Alerts {
		if a.Source == check && a.Code == code && a.Resolved == nil {
			active[a.ID] = a
		}
	}
	seen := make(map[string]bool)
	for i, item := range current {
		// Owner lookup is best effort. Preserve a known owner across a lookup gap.
		if owner, ok := owners[item.Key]; ok && item.Key == item.Endpoint {
			item.Key = owner
			current[i].Key = owner
		}
		if seen[item.Key] {
			continue
		}
		seen[item.Key] = true
		f := Finding{Check: check, Code: code, Severity: "warning", Detail: item.Label, Subject: item.Key, After: item.Binding}
		if item.Binding == "loopback" || strings.HasPrefix(item.Label, "UDP ") || check == "certificate" {
			f.Severity = "info"
		}
		if known[item.Key] || known[item.Endpoint] {
			old, open := active[f.key()]
			if !open && item.Endpoint != "" {
				// Keep an active finding raised before the owner was known.
				f.Subject = item.Endpoint
				old, open = active[f.key()]
			}
			if !open {
				continue
			}
			f.Before = old.Before
		} else if before := bindings[item.Label]; before != item.Binding {
			f.Before = before
		}
		r.Findings = append(r.Findings, f)
		for i, c := range r.Checks {
			if c.ID == check {
				r.Checks[i].Status = StatusFinding
			}
		}
	}
}

func (f Finding) key() string {
	return Key(f.Check, f.Code, f.Subject, f.Severity)
}

// Apply works on a detached state so a failed publication leaves the previous evidence intact.
func (s *State) Apply(r Report, refs map[string][]Reference, now time.Time) (notify int, critical bool) {
	for k, v := range refs {
		if status := r.Status(k); status == StatusOK || status == StatusFinding {
			s.Reference[k] = v
		}
	}
	for _, c := range r.Checks {
		s.Checks[c.ID] = c.Status
	}
	open := make(map[string]Alert)
	var closed []Alert
	for _, a := range s.Alerts {
		if a.Resolved == nil {
			open[a.ID] = a
		} else {
			closed = append(closed, a)
		}
	}
	next := make(map[string]Alert)
	for _, f := range r.Findings {
		id := f.key()
		if _, ok := next[id]; ok {
			continue
		}
		a, exists := open[id]
		if !exists {
			a = Alert{First: now, Source: f.Check}
		}
		expired := a.Until != nil && !now.Before(*a.Until)
		if expired {
			a.Accepted = false
			a.Until = nil
		}
		if (!exists || expired) && f.Severity != "info" {
			notify++
			critical = critical || f.Severity == "critical"
		}
		f.ID = id
		f.Description = ""
		a.Finding = f
		next[id] = a
		delete(open, id)
	}
	for id, a := range open {
		status := r.Status(a.Source)
		if status == StatusUnknown || status == StatusPartial {
			next[id] = a
			continue
		}
		a.Resolved = &now
		a.Accepted = false
		a.Until = nil
		closed = append(closed, a)
	}
	s.Alerts = nil
	for _, a := range next {
		s.Alerts = append(s.Alerts, a)
	}
	slices.SortFunc(s.Alerts, func(a, b Alert) int {
		if a.Accepted != b.Accepted {
			if a.Accepted {
				return 1
			}
			return -1
		}
		rank := func(v string) int {
			switch v {
			case "critical":
				return 0
			case "warning":
				return 1
			default:
				return 2
			}
		}
		return cmp.Or(cmp.Compare(rank(a.Severity), rank(b.Severity)), b.First.Compare(a.First), strings.Compare(a.ID, b.ID))
	})
	slices.SortStableFunc(closed, func(a, b Alert) int { return b.Resolved.Compare(*a.Resolved) })
	s.Alerts = append(s.Alerts, closed[:min(len(closed), 64)]...)
	return notify, critical
}
