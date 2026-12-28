package systemguard

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestSystemGuardExtensionIntegrity(t *testing.T) {
	dir := t.TempDir()
	if _, err := ExtensionDigest(t.Context(), filepath.Join(dir, "absent")); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("missing root not distinguished from incomplete reads", err)
	}
	write := func(name, content string) {
		t.Helper()
		if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0600); err != nil {
			t.Fatal(err)
		}
	}
	digest := func() string {
		t.Helper()
		d, err := ExtensionDigest(t.Context(), dir)
		if err != nil {
			t.Fatal(err)
		}
		return d
	}
	write("helper.py", "one")
	before := digest()
	write("readme.txt", "data")
	if digest() != before {
		t.Fatal("unrelated data changed executable digest")
	}
	write("helper.py", "two")
	if digest() == before {
		t.Fatal("missed script edit")
	}
	write("helper.py", "one")
	if digest() != before {
		t.Fatal("digest depends on file times")
	}
	write("SKILL.md", "instructions")
	if digest() == before {
		t.Fatal("missed new agent skill")
	}
	if err := os.Remove(filepath.Join(dir, "SKILL.md")); err != nil {
		t.Fatal(err)
	}
	if digest() != before {
		t.Fatal("removal did not restore baseline")
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if _, err := ExtensionDigest(ctx, dir); err == nil {
		t.Fatal("cancelled scan succeeded")
	}
	if _, err := BinaryDigest(ctx, filepath.Join(dir, "helper.py")); err == nil {
		t.Fatal("cancelled executable read succeeded")
	}
	if err := os.Symlink(filepath.Join(dir, "helper.py"), filepath.Join(dir, "link.py")); err == nil {
		if _, err := ExtensionDigest(t.Context(), dir); !errors.Is(err, errIncomplete) {
			t.Fatal("link included")
		}
	}
}

func TestSystemGuardWeeklyOverview(t *testing.T) {
	now := time.Now().UTC()
	m := Monitor{Alerts: []Alert{
		{Finding: Finding{Severity: "critical"}}, {Finding: Finding{Severity: "warning"}},
		{Finding: Finding{Severity: "critical"}, Accepted: true}, {Resolved: &now},
	}}
	if !m.WeeklyDue(now) {
		t.Fatal("no initial check")
	}
	m.Alerts = append(m.Alerts, Alert{Finding: Finding{Severity: "warning"}, Accepted: true, Until: &now})
	m.Summarize(now)
	if m.Weekly.Critical != 1 || m.Weekly.Warnings != 2 || m.Weekly.Accepted != 1 || m.Weekly.Resolved != 1 || m.WeeklyDue(now.Add(6*24*time.Hour)) || !m.WeeklyDue(now.Add(7*24*time.Hour)) {
		t.Fatal(m.Weekly)
	}
}
